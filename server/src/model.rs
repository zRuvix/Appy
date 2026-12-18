//! What is stored, and how it looks in the API and on disk.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    pub id: Uuid,
    pub name: String,
    #[serde(rename = "type")]
    pub mime: String,
    pub size: u64,
    pub kind: Kind,
    pub width: f64,
    pub height: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    pub taken_at: String,
    #[serde(default)]
    pub uploaded_at: String,
    pub color: String,
    pub has_thumb: bool,
    pub has_preview: bool,
    #[serde(default)]
    pub details: Details,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub album_ids: Vec<Uuid>,
    #[serde(default)]
    pub trashed_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nudity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nudity_doubt: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blur: Option<bool>,
    /// Kept out of the library, and only shown after the Hidden PIN.
    #[serde(default, skip_serializing_if = "is_false")]
    pub hidden: bool,
    /// The folder it lives in. Photos in a folder are kept out of Photos.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder_id: Option<Uuid>,
}

fn is_false(value: &bool) -> bool {
    !value
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Video,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Details {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub camera: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lens: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aperture: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shutter: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub iso: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focal_length: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latitude: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub longitude: Option<f64>,
}

#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PhotoChange {
    pub favorite: Option<bool>,
    pub caption: Option<String>,
    pub trashed: Option<bool>,
    pub blur: Option<bool>,
    pub add_album: Option<Uuid>,
    pub remove_album: Option<Uuid>,
    pub hidden: Option<bool>,
    /// Missing leaves it where it is, and null takes it out of its folder.
    #[serde(deserialize_with = "present")]
    pub folder_id: Option<Option<Uuid>>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Album {
    pub id: Uuid,
    pub name: String,
    pub created_at: String,
}

/// A folder has a name like an album, but its photos live inside it, and
/// stay out of Photos unless the folder says to show them there.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: Uuid,
    pub name: String,
    pub created_at: String,
    #[serde(default)]
    pub show_in_photos: bool,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FolderChange {
    pub name: Option<String>,
    pub show_in_photos: Option<bool>,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sensitivity {
    Low,
    Medium,
    High,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub blur_nudity: bool,
    pub sensitivity: Sensitivity,
    /// Zero keeps items in the trash until someone deletes them.
    pub trash_days: u16,
    /// How long a device stays unlocked after the password.
    pub unlock_days: u16,
    pub slide_seconds: u8,
    pub autoplay_videos: bool,
    pub loop_videos: bool,
    pub show_memories: bool,
    pub clock24: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            blur_nudity: true,
            sensitivity: Sensitivity::Medium,
            trash_days: 30,
            unlock_days: 30,
            slide_seconds: 5,
            autoplay_videos: true,
            loop_videos: false,
            show_memories: true,
            clock24: false,
        }
    }
}

/// The longest that a device can stay unlocked.
pub const MOST_UNLOCK_DAYS: u16 = 90;

impl Settings {
    /// These settings with some of them replaced, or none when a value makes
    /// no sense.
    pub fn with(&self, changes: serde_json::Map<String, serde_json::Value>) -> Option<Self> {
        let mut all = serde_json::to_value(self).ok()?;
        all.as_object_mut()?.extend(changes);
        let settings: Self = serde_json::from_value(all).ok()?;
        let valid = settings.trash_days <= 365
            && (1..=MOST_UNLOCK_DAYS).contains(&settings.unlock_days)
            && (2..=60).contains(&settings.slide_seconds);
        valid.then_some(settings)
    }
}

/// The Hidden PIN, as a salted scrypt hash.
#[derive(Clone, Serialize, Deserialize)]
pub struct HiddenPin {
    pub salt: String,
    pub hash: String,
}

/// A device that was unlocked with the password. Its token names it, so
/// it can be locked on its own.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: Uuid,
    pub kind: crate::device::DeviceKind,
    pub name: String,
    pub system: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub address: Option<String>,
    /// Seconds since 1970, like the times below.
    pub created_at: u64,
    pub last_seen: u64,
    pub expires_at: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NudityResult {
    pub id: Uuid,
    pub nudity: f64,
    pub nudity_doubt: bool,
}

/// One face in one photo.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Face {
    pub id: Uuid,
    #[serde(rename = "box")]
    pub area: [f64; 4],
    pub code: String,
    pub person_id: Option<Uuid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checked: Option<bool>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: Uuid,
    pub name: String,
    pub hidden: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub merged_into: Option<Uuid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub separate: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonChange {
    pub id: Uuid,
    pub name: Option<String>,
    pub hidden: Option<bool>,
    pub separate: Option<bool>,
    /// Missing leaves it as it is, and null undoes a merge.
    #[serde(default, deserialize_with = "present")]
    pub merged_into: Option<Option<Uuid>>,
}

fn present<'de, D>(value: D) -> Result<Option<Option<Uuid>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Option::<Uuid>::deserialize(value).map(Some)
}

/// Who there is, and whether photos are grouped by face.
#[derive(Clone, Serialize, Deserialize)]
pub struct People {
    pub enabled: bool,
    pub people: Vec<Person>,
}

impl Default for People {
    fn default() -> Self {
        Self {
            enabled: true,
            people: Vec::new(),
        }
    }
}

#[derive(Serialize)]
pub struct FaceLibrary {
    #[serde(flatten)]
    pub people: People,
    pub photos: HashMap<Uuid, Vec<Face>>,
}

#[derive(Deserialize)]
pub struct ScannedPhoto {
    pub id: Uuid,
    pub faces: Vec<Face>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceRef {
    pub photo_id: Uuid,
    pub face_id: Uuid,
}

#[derive(Serialize)]
pub struct Space {
    pub free: u64,
    pub total: u64,
}

#[derive(Serialize)]
pub struct Library {
    pub photos: Vec<Photo>,
    pub albums: Vec<Album>,
    pub folders: Vec<Folder>,
    pub settings: Settings,
    pub space: Option<Space>,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Variant {
    Original,
    Preview,
    Thumb,
}

impl Variant {
    pub fn file_name(self) -> &'static str {
        match self {
            Self::Original => "original",
            Self::Preview => "preview",
            Self::Thumb => "thumb",
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Expected {
    #[serde(rename = "type")]
    pub mime: String,
    pub size: u64,
}

/// The files that an upload is going to send.
#[derive(Clone, Serialize, Deserialize)]
pub struct UploadPlan {
    pub original: Expected,
    pub thumb: Option<Expected>,
    pub preview: Option<Expected>,
}

impl UploadPlan {
    pub fn file(&self, variant: Variant) -> Option<&Expected> {
        match variant {
            Variant::Original => Some(&self.original),
            Variant::Preview => self.preview.as_ref(),
            Variant::Thumb => self.thumb.as_ref(),
        }
    }

    pub fn size(&self) -> u64 {
        [Variant::Original, Variant::Preview, Variant::Thumb]
            .into_iter()
            .filter_map(|variant| self.file(variant))
            .map(|file| file.size)
            .sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Map, Value, json};

    fn changes(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    #[test]
    fn settings_change_one_by_one() {
        let settings = Settings::default()
            .with(changes(json!({ "trashDays": 7 })))
            .and_then(|settings| settings.with(changes(json!({ "clock24": true }))))
            .unwrap();
        assert!(settings.trash_days == 7 && settings.clock24 && settings.blur_nudity);
    }

    #[test]
    fn settings_that_make_no_sense_are_refused() {
        for bad in [
            json!({ "trashDays": -1 }),
            json!({ "trashDays": null }),
            json!({ "unlockDays": 0 }),
            json!({ "unlockDays": 5000 }),
            json!({ "slideSeconds": 0 }),
            json!({ "sensitivity": "extreme" }),
        ] {
            assert!(Settings::default().with(changes(bad)).is_none());
        }
    }

    #[test]
    fn old_settings_files_still_work() {
        let settings: Settings = serde_json::from_str(r#"{"blurNudity":false}"#).unwrap();
        assert!(!settings.blur_nudity && settings.trash_days == 30);
    }

    #[test]
    fn older_folders_stay_out_of_photos() {
        let folder: Folder = serde_json::from_value(json!({
            "id": Uuid::new_v4(), "name": "Receipts", "createdAt": "2026-12-18T00:00:00Z"
        }))
        .unwrap();
        assert!(!folder.show_in_photos);
    }

    #[test]
    fn a_photo_change_can_leave_its_folder() {
        let id = Uuid::new_v4();
        let into: PhotoChange = serde_json::from_value(json!({ "folderId": id })).unwrap();
        let out: PhotoChange = serde_json::from_value(json!({ "folderId": null })).unwrap();
        let other: PhotoChange = serde_json::from_value(json!({ "favorite": true })).unwrap();
        assert_eq!(into.folder_id, Some(Some(id)));
        assert_eq!(out.folder_id, Some(None));
        assert_eq!(other.folder_id, None);
    }
}
