//! Everything Appy knows, kept in plain files.
//!
//! ```text
//! photos/<id>/original|preview|thumb   the files
//! photos/<id>/photo.json               what is known about the photo
//! photos/<id>/faces.json               the faces in it, once scanned
//! uploads/<id>/                        uploads that are not finished
//! albums.json, folders.json, people.json, settings.json
//! locks.json                           how often every device was locked
//! sessions.json                        the devices that are unlocked now
//! hidden.json                          the Hidden PIN, hashed
//! ```
//!
//! All records are also in memory, so reading never waits for the disk.
//! A record is written to a new file that then replaces the old one, so a
//! crash or a power cut cannot leave half a record.

use crate::{
    error::{AppError, Result},
    model::*,
};
use axum::http::StatusCode;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Map, Value};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, RwLock, RwLockReadGuard, RwLockWriteGuard},
    time::{Duration, SystemTime},
};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

/// More devices than anyone has. Unlocking is limited too.
const MOST_SESSIONS: usize = 200;
/// How often the time a device was last used is updated, in seconds.
const SEEN_EVERY: u64 = 5 * 60;
const UNFINISHED: Duration = Duration::from_secs(24 * 60 * 60);
/// Kept free, so the server itself can always go on working.
const RESERVED_SPACE: u64 = 512 * 1024 * 1024;

#[derive(Default)]
struct Records {
    photos: HashMap<Uuid, Photo>,
    faces: HashMap<Uuid, Vec<Face>>,
    albums: Vec<Album>,
    folders: Vec<Folder>,
    people: People,
    settings: Settings,
    locks: u64,
    sessions: Vec<Session>,
    hidden_pin: Option<HiddenPin>,
}

pub struct Store {
    root: PathBuf,
    records: RwLock<Records>,
    /// Held during a change, so two changes cannot undo each other.
    changing: Mutex<()>,
}

fn now() -> String {
    let now = OffsetDateTime::now_utc();
    now.replace_millisecond(now.millisecond())
        .unwrap_or(now)
        .format(&Rfc3339)
        .expect("the current time can be written")
}

fn read_json<T: DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|error| io::Error::other(format!("{}: {error}", path.display()))),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn write_json(path: &Path, value: &impl Serialize) -> io::Result<()> {
    let temporary = path.with_extension("new");
    let mut file = File::create(&temporary)?;
    file.write_all(&serde_json::to_vec(value)?)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temporary, path)?;
    sync_folder(path.parent().expect("records are inside a folder"));
    Ok(())
}

/// Makes a rename survive a power cut. Only Unix can and needs to do this.
fn sync_folder(_path: &Path) {
    #[cfg(unix)]
    if let Ok(folder) = File::open(_path) {
        let _ = folder.sync_all();
    }
}

fn ignore_missing(result: io::Result<()>) -> io::Result<()> {
    match result {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/// The browser makes small images as WebP, or as JPEG where it cannot.
fn small_image_type(path: &Path) -> &'static str {
    let mut start = [0; 3];
    match File::open(path).and_then(|mut file| file.read_exact(&mut start)) {
        Ok(()) if start == [0xff, 0xd8, 0xff] => "image/jpeg",
        _ => "image/webp",
    }
}

impl Store {
    pub fn open(root: PathBuf) -> io::Result<Self> {
        let photos_folder = root.join("photos");
        fs::create_dir_all(&photos_folder)?;
        fs::create_dir_all(root.join("uploads"))?;

        let mut records = Records {
            albums: read_json(&root.join("albums.json"))?.unwrap_or_default(),
            folders: read_json(&root.join("folders.json"))?.unwrap_or_default(),
            people: read_json(&root.join("people.json"))?.unwrap_or_default(),
            settings: read_json(&root.join("settings.json"))?.unwrap_or_default(),
            locks: read_json(&root.join("locks.json"))?.unwrap_or_default(),
            sessions: read_json(&root.join("sessions.json"))?.unwrap_or_default(),
            hidden_pin: read_json(&root.join("hidden.json"))?,
            ..Records::default()
        };
        for entry in fs::read_dir(&photos_folder)? {
            let folder = entry?.path();
            let photo: Photo = match read_json(&folder.join("photo.json")) {
                Ok(Some(photo)) => photo,
                Ok(None) => continue,
                Err(error) => {
                    // One damaged record must not keep the others away.
                    eprintln!("Skipped a photo: {error}");
                    continue;
                }
            };
            match read_json(&folder.join("faces.json")) {
                Ok(Some(faces)) => {
                    records.faces.insert(photo.id, faces);
                }
                Ok(None) => {}
                Err(error) => eprintln!("Skipped faces: {error}"),
            }
            records.photos.insert(photo.id, photo);
        }
        Ok(Self {
            root,
            records: RwLock::new(records),
            changing: Mutex::new(()),
        })
    }

    fn read(&self) -> RwLockReadGuard<'_, Records> {
        self.records
            .read()
            .unwrap_or_else(|error| error.into_inner())
    }

    fn write(&self) -> RwLockWriteGuard<'_, Records> {
        self.records
            .write()
            .unwrap_or_else(|error| error.into_inner())
    }

    fn change(&self) -> MutexGuard<'_, ()> {
        self.changing
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    }

    fn photo_folder(&self, id: Uuid) -> PathBuf {
        self.root.join("photos").join(id.to_string())
    }

    pub fn upload_folder(&self, id: Uuid) -> PathBuf {
        self.root.join("uploads").join(id.to_string())
    }

    pub fn photo_count(&self) -> usize {
        self.read().photos.len()
    }

    /// The path, type and name of a file, for photos that exist.
    pub fn file(&self, id: Uuid, variant: Variant) -> Option<(PathBuf, String)> {
        let path = self.photo_folder(id).join(variant.file_name());
        let records = self.read();
        let original = &records.photos.get(&id)?.mime;
        let mime = match variant {
            Variant::Original => original.clone(),
            _ => small_image_type(&path).to_string(),
        };
        Some((path, mime))
    }

    pub fn space(&self) -> Option<Space> {
        let stats = fs4::statvfs(&self.root).ok()?;
        Some(Space {
            free: stats.available_space(),
            total: stats.total_space(),
        })
    }

    pub fn library(&self) -> Library {
        let space = self.space();
        let records = self.read();
        let mut photos: Vec<Photo> = records
            .photos
            .values()
            .filter(|photo| !photo.hidden)
            .cloned()
            .collect();
        let mut albums = records.albums.clone();
        let mut folders = records.folders.clone();
        let settings = records.settings.clone();
        drop(records);

        photos.sort_by(|a, b| b.taken_at.cmp(&a.taken_at).then(a.id.cmp(&b.id)));
        albums.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        folders.sort_by_key(|folder| folder.name.to_lowercase());
        Library {
            photos,
            albums,
            folders,
            settings,
            space,
        }
    }

    // ---- Hidden ----

    pub fn hidden_photos(&self) -> Vec<Photo> {
        let mut photos: Vec<Photo> = self
            .read()
            .photos
            .values()
            .filter(|photo| photo.hidden)
            .cloned()
            .collect();
        photos.sort_by(|a, b| b.taken_at.cmp(&a.taken_at).then(a.id.cmp(&b.id)));
        photos
    }

    pub fn is_hidden(&self, id: Uuid) -> bool {
        self.read()
            .photos
            .get(&id)
            .is_some_and(|photo| photo.hidden)
    }

    pub fn any_hidden(&self, ids: &[Uuid]) -> bool {
        let records = self.read();
        ids.iter()
            .any(|id| records.photos.get(id).is_some_and(|photo| photo.hidden))
    }

    pub fn has_hidden(&self) -> bool {
        self.read().photos.values().any(|photo| photo.hidden)
    }

    pub fn hidden_pin(&self) -> Option<HiddenPin> {
        self.read().hidden_pin.clone()
    }

    pub fn set_hidden_pin(&self, pin: HiddenPin) -> Result<()> {
        let _change = self.change();
        write_json(&self.root.join("hidden.json"), &pin)?;
        self.write().hidden_pin = Some(pin);
        Ok(())
    }

    // ---- Uploads ----

    pub fn start_upload(&self, plan: &UploadPlan) -> Result<Uuid> {
        let needed = plan.size().saturating_add(RESERVED_SPACE);
        if self.space().is_some_and(|space| space.free < needed) {
            return Err(AppError::new(
                StatusCode::INSUFFICIENT_STORAGE,
                "There is not enough space left on the server.",
            ));
        }
        let id = Uuid::new_v4();
        let folder = self.upload_folder(id);
        fs::create_dir_all(&folder)?;
        write_json(&folder.join("plan.json"), plan)?;
        Ok(id)
    }

    pub fn upload_plan(&self, id: Uuid) -> Result<UploadPlan> {
        read_json(&self.upload_folder(id).join("plan.json"))?
            .ok_or_else(|| AppError::not_found("That upload was cancelled."))
    }

    pub fn discard_upload(&self, id: Uuid) -> Result<()> {
        Ok(ignore_missing(fs::remove_dir_all(self.upload_folder(id)))?)
    }

    /// Moves a finished upload into the library in one step.
    pub fn add_photo(&self, mut photo: Photo) -> Result<Photo> {
        let _change = self.change();
        // The answer to the first try can get lost. Then it is sent again.
        if let Some(existing) = self.read().photos.get(&photo.id) {
            return Ok(existing.clone());
        }
        let plan = self.upload_plan(photo.id)?;
        let folder = self.upload_folder(photo.id);
        let arrived = |variant: Variant| {
            let expected = plan.file(variant).map(|file| file.size);
            let found = fs::metadata(folder.join(variant.file_name())).map(|file| file.len());
            expected.is_some() && expected == found.ok()
        };
        if !arrived(Variant::Original)
            || photo.size != plan.original.size
            || photo.mime != plan.original.mime
            || (photo.has_thumb && !arrived(Variant::Thumb))
            || (photo.has_preview && !arrived(Variant::Preview))
        {
            return Err(AppError::new(
                StatusCode::CONFLICT,
                "The file did not finish uploading.",
            ));
        }
        photo.uploaded_at = now();
        photo.favorite = false;
        photo.trashed_at = None;
        photo.hidden = false;
        // The folder can be deleted on another device during the upload.
        photo.folder_id = photo.folder_id.filter(|id| self.has_folder(*id));
        write_json(&folder.join("photo.json"), &photo)?;
        fs::remove_file(folder.join("plan.json"))?;
        fs::rename(&folder, self.photo_folder(photo.id))?;
        sync_folder(&self.root.join("photos"));
        self.write().photos.insert(photo.id, photo.clone());
        Ok(photo)
    }

    // ---- Photos ----

    /// Changes some photos on disk, and then in memory.
    fn edit_photos(
        &self,
        ids: impl IntoIterator<Item = Uuid>,
        edit: impl Fn(&mut Photo),
    ) -> Result<Vec<Photo>> {
        let _change = self.change();
        let mut changed = Vec::new();
        for id in ids {
            let Some(mut photo) = self.read().photos.get(&id).cloned() else {
                continue;
            };
            edit(&mut photo);
            write_json(&self.photo_folder(id).join("photo.json"), &photo)?;
            self.write().photos.insert(id, photo.clone());
            changed.push(photo);
        }
        Ok(changed)
    }

    pub fn change_photos(&self, ids: Vec<Uuid>, change: &PhotoChange) -> Result<Vec<Photo>> {
        if let Some(Some(folder)) = change.folder_id
            && !self.has_folder(folder)
        {
            return Err(AppError::not_found("That folder no longer exists."));
        }
        self.edit_photos(ids, |photo| {
            photo.favorite = change.favorite.unwrap_or(photo.favorite);
            if let Some(caption) = &change.caption {
                photo.caption = Some(caption.clone());
            }
            photo.blur = change.blur.or(photo.blur);
            photo
                .album_ids
                .retain(|id| Some(*id) != change.add_album && Some(*id) != change.remove_album);
            photo.album_ids.extend(change.add_album);
            photo.hidden = change.hidden.unwrap_or(photo.hidden);
            photo.folder_id = change.folder_id.unwrap_or(photo.folder_id);
            match change.trashed {
                Some(true) if photo.trashed_at.is_none() => photo.trashed_at = Some(now()),
                Some(false) => photo.trashed_at = None,
                _ => {}
            }
        })
    }

    pub fn save_nudity(&self, results: Vec<NudityResult>) -> Result<()> {
        let by_id: HashMap<Uuid, NudityResult> =
            results.into_iter().map(|item| (item.id, item)).collect();
        self.edit_photos(by_id.keys().copied(), |photo| {
            let result = &by_id[&photo.id];
            photo.nudity = Some(result.nudity);
            photo.nudity_doubt = Some(result.nudity_doubt);
        })?;
        Ok(())
    }

    /// Deletes photos for good. Only photos already in the trash are deleted.
    pub fn delete_photos(&self, ids: &[Uuid]) -> Result<Vec<Uuid>> {
        let _change = self.change();
        let mut deleted = Vec::new();
        for &id in ids {
            let photo = self.read().photos.get(&id).cloned();
            if photo.is_none_or(|photo| photo.trashed_at.is_none()) {
                continue;
            }
            // Moving the folder away is one step. Should deleting its files
            // then fail, the hourly clean-up finishes it.
            let leaving = self.root.join("uploads").join(format!("{id}-deleted"));
            ignore_missing(fs::rename(self.photo_folder(id), &leaving))?;
            let mut records = self.write();
            records.photos.remove(&id);
            records.faces.remove(&id);
            drop(records);
            if let Err(error) = ignore_missing(fs::remove_dir_all(&leaving)) {
                eprintln!("Will delete {} later: {error}", leaving.display());
            }
            deleted.push(id);
        }
        Ok(deleted)
    }

    /// Empties old trash, removes uploads that were never finished and
    /// forgets devices whose unlock ran out.
    pub fn clean_up(&self) -> Result<()> {
        self.empty_old_trash()?;
        self.remove_unfinished()?;
        let now = OffsetDateTime::now_utc().unix_timestamp().max(0) as u64;
        self.forget_old_sessions(now)
    }

    fn empty_old_trash(&self) -> Result<()> {
        let days = self.read().settings.trash_days;
        if days == 0 {
            return Ok(());
        }
        let limit = OffsetDateTime::now_utc() - time::Duration::days(days.into());
        let is_old = |time: &str| OffsetDateTime::parse(time, &Rfc3339).is_ok_and(|t| t < limit);
        let expired: Vec<Uuid> = self
            .read()
            .photos
            .values()
            .filter(|photo| photo.trashed_at.as_deref().is_some_and(is_old))
            .map(|photo| photo.id)
            .collect();
        self.delete_photos(&expired)?;
        Ok(())
    }

    fn remove_unfinished(&self) -> Result<()> {
        for entry in fs::read_dir(self.root.join("uploads"))? {
            let entry = entry?;
            let modified = entry.metadata().and_then(|folder| folder.modified());
            let age = modified
                .ok()
                .and_then(|time| SystemTime::now().duration_since(time).ok())
                .unwrap_or_default();
            let deleted = entry.file_name().to_string_lossy().ends_with("-deleted");
            if deleted || age > UNFINISHED {
                ignore_missing(fs::remove_dir_all(entry.path()))?;
            }
        }
        Ok(())
    }

    // ---- Albums and settings ----

    fn edit_albums<T>(&self, edit: impl FnOnce(&mut Vec<Album>) -> Result<T>) -> Result<T> {
        let _change = self.change();
        let mut albums = self.read().albums.clone();
        let result = edit(&mut albums)?;
        write_json(&self.root.join("albums.json"), &albums)?;
        self.write().albums = albums;
        Ok(result)
    }

    pub fn create_album(&self, name: String) -> Result<Album> {
        self.edit_albums(|albums| {
            let album = Album {
                id: Uuid::new_v4(),
                name,
                created_at: now(),
            };
            albums.push(album.clone());
            Ok(album)
        })
    }

    pub fn rename_album(&self, id: Uuid, name: String) -> Result<Album> {
        self.edit_albums(|albums| {
            let album = albums
                .iter_mut()
                .find(|album| album.id == id)
                .ok_or_else(|| AppError::not_found("That album no longer exists."))?;
            album.name = name;
            Ok(album.clone())
        })
    }

    /// Deletes the album only. Its photos stay in the library.
    pub fn delete_album(&self, id: Uuid) -> Result<()> {
        self.edit_albums(|albums| {
            albums.retain(|album| album.id != id);
            Ok(())
        })
    }

    // ---- Folders ----

    fn has_folder(&self, id: Uuid) -> bool {
        self.read().folders.iter().any(|folder| folder.id == id)
    }

    fn edit_folders<T>(&self, edit: impl FnOnce(&mut Vec<Folder>) -> Result<T>) -> Result<T> {
        let _change = self.change();
        let mut folders = self.read().folders.clone();
        let result = edit(&mut folders)?;
        write_json(&self.root.join("folders.json"), &folders)?;
        self.write().folders = folders;
        Ok(result)
    }

    pub fn create_folder(&self, name: String) -> Result<Folder> {
        self.edit_folders(|folders| {
            let folder = Folder {
                id: Uuid::new_v4(),
                name,
                created_at: now(),
                show_in_photos: false,
            };
            folders.push(folder.clone());
            Ok(folder)
        })
    }

    pub fn change_folder(&self, id: Uuid, change: FolderChange) -> Result<Folder> {
        self.edit_folders(|folders| {
            let folder = folders
                .iter_mut()
                .find(|folder| folder.id == id)
                .ok_or_else(|| AppError::not_found("That folder no longer exists."))?;
            if let Some(name) = change.name {
                folder.name = name;
            }
            folder.show_in_photos = change.show_in_photos.unwrap_or(folder.show_in_photos);
            Ok(folder.clone())
        })
    }

    /// Deletes the folder only. Its photos go back to Photos.
    pub fn delete_folder(&self, id: Uuid) -> Result<()> {
        self.edit_folders(|folders| {
            folders.retain(|folder| folder.id != id);
            Ok(())
        })?;
        let inside: Vec<Uuid> = self
            .read()
            .photos
            .values()
            .filter(|photo| photo.folder_id == Some(id))
            .map(|photo| photo.id)
            .collect();
        self.edit_photos(inside, |photo| photo.folder_id = None)?;
        Ok(())
    }

    pub fn settings(&self) -> Settings {
        self.read().settings.clone()
    }

    pub fn change_settings(&self, changes: Map<String, Value>) -> Result<Settings> {
        let _change = self.change();
        let settings = self
            .settings()
            .with(changes)
            .ok_or_else(AppError::invalid)?;
        write_json(&self.root.join("settings.json"), &settings)?;
        self.write().settings = settings.clone();
        Ok(settings)
    }

    /// How often every device was locked at once. It is part of each token,
    /// so counting it up makes all of them useless.
    pub fn locks(&self) -> u64 {
        self.read().locks
    }

    pub fn lock_everyone(&self) -> Result<u64> {
        let _change = self.change();
        let locks = self.locks() + 1;
        write_json(&self.root.join("locks.json"), &locks)?;
        self.write().locks = locks;
        write_json(&self.root.join("sessions.json"), &Vec::<Session>::new())?;
        self.write().sessions.clear();
        Ok(locks)
    }

    // ---- Unlocked devices ----

    pub fn sessions(&self) -> Vec<Session> {
        self.read().sessions.clone()
    }

    /// Changes the sessions, then writes them down.
    fn edit_sessions<T>(&self, edit: impl FnOnce(&mut Vec<Session>) -> T) -> Result<T> {
        let _change = self.change();
        let mut sessions = self.sessions();
        let result = edit(&mut sessions);
        write_json(&self.root.join("sessions.json"), &sessions)?;
        self.write().sessions = sessions;
        Ok(result)
    }

    pub fn add_session(&self, session: Session) -> Result<()> {
        self.edit_sessions(|sessions| {
            sessions.push(session);
            // Only the ones used most lately are kept.
            if sessions.len() > MOST_SESSIONS {
                sessions.sort_by_key(|session| std::cmp::Reverse(session.last_seen));
                sessions.truncate(MOST_SESSIONS);
            }
        })
    }

    /// Whether it was there.
    pub fn end_session(&self, id: Uuid) -> Result<bool> {
        self.edit_sessions(|sessions| {
            let before = sessions.len();
            sessions.retain(|session| session.id != id);
            sessions.len() != before
        })
    }

    /// Notes that a device was used. None when the session was ended, and
    /// otherwise whether the change is worth writing down.
    pub fn saw_session(&self, id: Uuid, now: u64) -> Option<bool> {
        let stale = |session: &Session| now.saturating_sub(session.last_seen) >= SEEN_EVERY;
        let records = self.read();
        let session = records.sessions.iter().find(|session| session.id == id)?;
        if session.expires_at <= now {
            return None;
        }
        if !stale(session) {
            return Some(false);
        }
        drop(records);
        let mut records = self.write();
        let session = records
            .sessions
            .iter_mut()
            .find(|session| session.id == id)?;
        let stale = stale(session);
        if stale {
            session.last_seen = now;
        }
        Some(stale)
    }

    /// Writes down when each device was last used.
    pub fn save_sessions(&self) -> Result<()> {
        self.edit_sessions(|_| ())
    }

    fn forget_old_sessions(&self, now: u64) -> Result<()> {
        if self
            .read()
            .sessions
            .iter()
            .all(|session| session.expires_at > now)
        {
            return Ok(());
        }
        self.edit_sessions(|sessions| sessions.retain(|session| session.expires_at > now))
    }

    // ---- About this server ----

    pub fn folder_name(&self) -> String {
        let full = std::path::absolute(&self.root).unwrap_or_else(|_| self.root.clone());
        full.display().to_string()
    }

    pub fn size_on_disk(&self) -> Result<u64> {
        fn size(folder: &Path) -> io::Result<u64> {
            let mut total = 0;
            for entry in fs::read_dir(folder)? {
                let entry = entry?;
                // Files can be deleted while this counts.
                let Ok(found) = entry.metadata() else {
                    continue;
                };
                total += if found.is_dir() {
                    size(&entry.path()).unwrap_or(0)
                } else {
                    found.len()
                };
            }
            Ok(total)
        }
        Ok(size(&self.root)?)
    }

    pub fn unfinished_uploads(&self) -> Result<usize> {
        Ok(fs::read_dir(self.root.join("uploads"))?.count())
    }

    /// Every file worth keeping, with its name inside the data folder.
    pub fn files_to_back_up(&self) -> Vec<(PathBuf, String)> {
        let mut names: Vec<String> = [
            "albums.json",
            "folders.json",
            "people.json",
            "settings.json",
        ]
            .map(String::from)
            .into();
        for id in self.read().photos.keys() {
            for file in ["photo.json", "faces.json", "thumb", "preview", "original"] {
                names.push(format!("photos/{id}/{file}"));
            }
        }
        names
            .into_iter()
            .map(|name| (self.root.join(&name), name))
            .collect()
    }

    // ---- People ----

    /// Faces in hidden photos are left out, so People does not give them away.
    pub fn faces(&self) -> FaceLibrary {
        let records = self.read();
        let shown = |id: &Uuid| records.photos.get(id).is_none_or(|photo| !photo.hidden);
        FaceLibrary {
            people: records.people.clone(),
            photos: records
                .faces
                .iter()
                .filter(|(id, _)| shown(id))
                .map(|(id, faces)| (*id, faces.clone()))
                .collect(),
        }
    }

    fn save_people(&self, people: People) -> Result<()> {
        write_json(&self.root.join("people.json"), &people)?;
        self.write().people = people;
        Ok(())
    }

    fn save_faces(&self, id: Uuid, faces: Vec<Face>) -> Result<()> {
        write_json(&self.photo_folder(id).join("faces.json"), &faces)?;
        self.write().faces.insert(id, faces);
        Ok(())
    }

    pub fn set_faces_enabled(&self, enabled: bool) -> Result<()> {
        let _change = self.change();
        let mut people = self.read().people.clone();
        people.enabled = enabled;
        self.save_people(people)
    }

    /// Saves newly scanned photos, with the people first seen in them.
    pub fn save_scan(&self, photos: Vec<ScannedPhoto>, found: Vec<Person>) -> Result<()> {
        let _change = self.change();
        let mut people = self.read().people.clone();
        // Grouping can be turned off on another device in the meantime.
        if !people.enabled {
            return Err(AppError::new(StatusCode::CONFLICT, "Face grouping is off."));
        }
        if !found.is_empty() {
            people.people.extend(found);
            self.save_people(people)?;
        }
        for photo in photos {
            let exists = self.read().photos.contains_key(&photo.id);
            if exists {
                self.save_faces(photo.id, photo.faces)?;
            }
        }
        Ok(())
    }

    /// Corrects who some faces belong to. None leaves them without a person.
    pub fn assign_faces(
        &self,
        refs: Vec<FaceRef>,
        person: Option<Uuid>,
        new_person: Option<Person>,
    ) -> Result<()> {
        let _change = self.change();
        let mut people = self.read().people.clone();
        let is_new = new_person.is_some();
        people.people.extend(new_person);
        if person.is_some_and(|id| !people.people.iter().any(|known| known.id == id)) {
            return Err(AppError::not_found("That person no longer exists."));
        }
        if is_new {
            self.save_people(people)?;
        }

        let mut by_photo: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
        for item in refs {
            by_photo
                .entry(item.photo_id)
                .or_default()
                .insert(item.face_id);
        }
        for (id, chosen) in by_photo {
            let Some(mut faces) = self.read().faces.get(&id).cloned() else {
                continue;
            };
            for face in faces.iter_mut().filter(|face| chosen.contains(&face.id)) {
                face.person_id = person;
                face.checked = Some(true);
            }
            self.save_faces(id, faces)?;
        }
        Ok(())
    }

    pub fn change_people(&self, changes: Vec<PersonChange>) -> Result<()> {
        let _change = self.change();
        let mut people = self.read().people.clone();
        let mut by_id: HashMap<Uuid, PersonChange> =
            changes.into_iter().map(|item| (item.id, item)).collect();
        for person in &mut people.people {
            let Some(change) = by_id.remove(&person.id) else {
                continue;
            };
            if let Some(name) = change.name {
                person.name = name;
            }
            person.hidden = change.hidden.unwrap_or(person.hidden);
            person.separate = change.separate.or(person.separate);
            person.merged_into = change.merged_into.unwrap_or(person.merged_into);
        }
        self.save_people(people)
    }

    /// Erases everything known about faces, and leaves grouping off.
    pub fn delete_faces(&self) -> Result<()> {
        let _change = self.change();
        self.save_people(People {
            enabled: false,
            people: Vec::new(),
        })?;
        let ids: Vec<Uuid> = self.read().faces.keys().copied().collect();
        for id in ids {
            ignore_missing(fs::remove_file(self.photo_folder(id).join("faces.json")))?;
            self.write().faces.remove(&id);
        }
        Ok(())
    }
}
