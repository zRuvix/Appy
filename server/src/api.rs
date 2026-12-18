//! The routes under /api. All but unlocking need an unlocked device.

use crate::{
    App, backup,
    error::{AppError, Result},
    files, hidden, info,
    model::*,
    session::{self, Current},
    store::Store,
};
use axum::{
    Extension, Json, Router,
    extract::{DefaultBodyLimit, FromRequest, Path, Request, State},
    http::{HeaderValue, StatusCode, header},
    middleware,
    response::{IntoResponse, Response},
    routing::{delete, get, patch, post, put},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Value, json};
use std::sync::Arc;
use uuid::Uuid;

const MAX_JSON: usize = 16 * 1024 * 1024;
const MAX_FILE: u64 = 2 * 1024 * 1024 * 1024;
const MAX_SMALL_IMAGE: u64 = 20 * 1024 * 1024;
const MAX_IDS: usize = 500;

type AppState = State<Arc<App>>;

pub fn routes(app: &Arc<App>) -> Router<Arc<App>> {
    let private = Router::new()
        .route("/library", get(library))
        .route("/upload", post(start_upload).delete(cancel_upload))
        .route("/upload/{id}/{variant}", put(files::receive))
        .route(
            "/photos",
            post(add_photo).patch(change_photos).delete(delete_photos),
        )
        .route("/files/{id}/{variant}", get(files::send))
        .route("/albums", post(create_album))
        .route("/albums/{id}", patch(rename_album).delete(delete_album))
        .route("/folders", post(create_folder))
        .route("/folders/{id}", patch(change_folder).delete(delete_folder))
        .route("/settings", patch(change_settings))
        .route("/nudity", post(save_nudity))
        .route(
            "/faces",
            get(faces)
                .post(save_scan)
                .patch(assign_faces)
                .put(set_faces_enabled)
                .delete(delete_faces),
        )
        .route("/faces/people", patch(change_people))
        .route("/session/everyone", delete(session::lock_everyone))
        .route("/sessions", get(session::list))
        .route("/sessions/{id}", delete(session::end))
        .route("/hidden", get(hidden::show))
        .route("/hidden/open", post(hidden::open).delete(hidden::close))
        .route("/hidden/pin", put(hidden::set_pin))
        .route("/info", get(info::show))
        .route("/backup", get(backup::send))
        .route_layer(middleware::from_fn_with_state(
            app.clone(),
            session::require,
        ));

    Router::new()
        .route("/session", post(session::unlock).delete(session::relock))
        .route("/health", get(async || "ok"))
        .merge(private)
        .fallback(async || AppError::not_found("There is nothing at this address."))
        .layer(DefaultBodyLimit::max(MAX_JSON))
}

/// A JSON body. Mistakes in it give the app's own kind of error.
pub struct Body<T>(pub T);

impl<T: DeserializeOwned, S: Send + Sync> FromRequest<S> for Body<T> {
    type Rejection = AppError;

    async fn from_request(request: Request, state: &S) -> Result<Self> {
        match Json::from_request(request, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(_) => Err(AppError::invalid()),
        }
    }
}

/// Runs work that waits for the disk, without holding up other requests.
pub async fn with_store<T: Send + 'static>(
    app: &Arc<App>,
    work: impl FnOnce(&Store) -> Result<T> + Send + 'static,
) -> Result<T> {
    let app = app.clone();
    tokio::task::spawn_blocking(move || work(&app.store))
        .await
        .unwrap_or_else(|error| {
            eprintln!("A request failed: {error}");
            Err(AppError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Something went wrong on the server. Its log says more.",
            ))
        })
}

fn check(valid: bool) -> Result<()> {
    if valid {
        Ok(())
    } else {
        Err(AppError::invalid())
    }
}

fn check_ids(ids: &[Uuid]) -> Result<()> {
    check((1..=MAX_IDS).contains(&ids.len()))
}

/// A name without spaces around it, up to 80 characters.
fn clean_name(name: &str) -> Result<String> {
    let name = name.trim();
    check(name.chars().count() <= 80)?;
    Ok(name.to_string())
}

fn album_name(name: &str) -> Result<String> {
    let name = clean_name(name)?;
    check(!name.is_empty())?;
    Ok(name)
}

/// Always fresh, because it holds private data that changes.
fn fresh(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn done() -> Response {
    Json(json!({ "ok": true })).into_response()
}

// ---- Photos ----

async fn library(State(app): AppState) -> Result<Response> {
    Ok(fresh(with_store(&app, |store| Ok(store.library())).await?))
}

fn is_media_type(mime: &str) -> bool {
    mime.split_once('/').is_some_and(|(group, kind)| {
        matches!(group, "image" | "video")
            && (1..=100).contains(&kind.len())
            && kind
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._+-".contains(&c))
    })
}

async fn start_upload(State(app): AppState, Body(plan): Body<UploadPlan>) -> Result<Json<Value>> {
    check(is_media_type(&plan.original.mime))?;
    check((1..=MAX_FILE).contains(&plan.original.size))?;
    for small in [&plan.thumb, &plan.preview].into_iter().flatten() {
        check(matches!(small.mime.as_str(), "image/webp" | "image/jpeg"))?;
        check((1..=MAX_SMALL_IMAGE).contains(&small.size))?;
    }
    let id = with_store(&app, move |store| store.start_upload(&plan)).await?;
    Ok(Json(json!({ "id": id })))
}

#[derive(Deserialize)]
struct Id {
    id: Uuid,
}

async fn cancel_upload(State(app): AppState, Body(Id { id }): Body<Id>) -> Result<Response> {
    with_store(&app, move |store| store.discard_upload(id)).await?;
    Ok(done())
}

/// Whether a text looks like "2024-05-01T18:30:00".
fn is_local_time(text: &str) -> bool {
    text.len() == 19
        && text
            .bytes()
            .zip("0000-00-00T00:00:00".bytes())
            .all(|(c, pattern)| match pattern {
                b'0' => c.is_ascii_digit(),
                other => c == other,
            })
}

fn is_color(text: &str) -> bool {
    text.strip_prefix('#')
        .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|c| c.is_ascii_hexdigit()))
}

fn check_photo(photo: &Photo) -> Result<()> {
    let details = &photo.details;
    let positive = |value: f64| value.is_finite() && value > 0.0;
    let share = |value: f64| (0.0..=1.0).contains(&value);
    check(!photo.name.is_empty() && photo.name.chars().count() <= 255)?;
    check(is_media_type(&photo.mime))?;
    check(photo.mime.starts_with("video/") == (photo.kind == Kind::Video))?;
    check(positive(photo.width) && positive(photo.height))?;
    check(
        photo
            .duration
            .is_none_or(|value| value.is_finite() && value >= 0.0),
    )?;
    check(is_local_time(&photo.taken_at) && is_color(&photo.color))?;
    check(photo.album_ids.len() <= 50)?;
    check(photo.nudity.is_none_or(share))?;
    for text in [&details.camera, &details.lens, &details.shutter] {
        check(text.as_ref().is_none_or(|text| text.chars().count() <= 200))?;
    }
    for number in [details.aperture, details.iso, details.focal_length] {
        check(number.is_none_or(positive))?;
    }
    check(details.latitude.is_none_or(|value| value.abs() <= 90.0))?;
    check(details.longitude.is_none_or(|value| value.abs() <= 180.0))
}

async fn add_photo(
    State(app): AppState,
    Body(photo): Body<Photo>,
) -> Result<(StatusCode, Json<Photo>)> {
    check_photo(&photo)?;
    let photo = with_store(&app, move |store| store.add_photo(photo)).await?;
    Ok((StatusCode::CREATED, Json(photo)))
}

#[derive(Deserialize)]
struct Ids {
    ids: Vec<Uuid>,
}

#[derive(Deserialize)]
struct PhotosChange {
    ids: Vec<Uuid>,
    change: PhotoChange,
}

/// Hidden photos can only be changed, and shown again, while Hidden is open.
/// Hiding takes a PIN to be set, so that the photos can be found again.
fn check_hidden(app: &App, session: uuid::Uuid, ids: &[Uuid], showing: bool) -> Result<()> {
    if showing || app.store.any_hidden(ids) {
        hidden::require_open(app, session)?;
    }
    Ok(())
}

async fn change_photos(
    State(app): AppState,
    Extension(Current(session)): Extension<Current>,
    Body(PhotosChange { ids, mut change }): Body<PhotosChange>,
) -> Result<Response> {
    check_ids(&ids)?;
    check_hidden(&app, session, &ids, change.hidden == Some(false))?;
    if change.hidden == Some(true) && app.store.hidden_pin().is_none() {
        return Err(AppError::new(
            StatusCode::CONFLICT,
            "Set a PIN for Hidden first, in Settings.",
        ));
    }
    if let Some(caption) = &mut change.caption {
        *caption = caption.trim().to_string();
        check(caption.chars().count() <= 500)?;
    }
    let photos = with_store(&app, move |store| store.change_photos(ids, &change)).await?;
    Ok(Json(json!({ "photos": photos })).into_response())
}

async fn delete_photos(
    State(app): AppState,
    Extension(Current(session)): Extension<Current>,
    Body(Ids { ids }): Body<Ids>,
) -> Result<Response> {
    check_ids(&ids)?;
    check_hidden(&app, session, &ids, false)?;
    let ids = with_store(&app, move |store| store.delete_photos(&ids)).await?;
    Ok(Json(json!({ "ids": ids })).into_response())
}

#[derive(Deserialize)]
struct Scores {
    scores: Vec<NudityResult>,
}

async fn save_nudity(
    State(app): AppState,
    Body(Scores { scores }): Body<Scores>,
) -> Result<Response> {
    check((1..=MAX_IDS).contains(&scores.len()))?;
    check(scores.iter().all(|item| (0.0..=1.0).contains(&item.nudity)))?;
    with_store(&app, move |store| store.save_nudity(scores)).await?;
    Ok(done())
}

// ---- Albums, folders and settings ----

#[derive(Deserialize)]
struct Name {
    name: String,
}

async fn create_album(
    State(app): AppState,
    Body(Name { name }): Body<Name>,
) -> Result<(StatusCode, Json<Album>)> {
    let name = album_name(&name)?;
    let album = with_store(&app, move |store| store.create_album(name)).await?;
    Ok((StatusCode::CREATED, Json(album)))
}

async fn rename_album(
    State(app): AppState,
    Path(id): Path<Uuid>,
    Body(Name { name }): Body<Name>,
) -> Result<Json<Album>> {
    let name = album_name(&name)?;
    let album = with_store(&app, move |store| store.rename_album(id, name)).await?;
    Ok(Json(album))
}

async fn delete_album(State(app): AppState, Path(id): Path<Uuid>) -> Result<Response> {
    with_store(&app, move |store| store.delete_album(id)).await?;
    Ok(done())
}

async fn create_folder(
    State(app): AppState,
    Body(Name { name }): Body<Name>,
) -> Result<(StatusCode, Json<Folder>)> {
    let name = album_name(&name)?;
    let folder = with_store(&app, move |store| store.create_folder(name)).await?;
    Ok((StatusCode::CREATED, Json(folder)))
}

/// Renames a folder, or chooses whether its photos show in Photos.
async fn change_folder(
    State(app): AppState,
    Path(id): Path<Uuid>,
    Body(mut change): Body<FolderChange>,
) -> Result<Json<Folder>> {
    if let Some(name) = &change.name {
        change.name = Some(album_name(name)?);
    }
    let folder = with_store(&app, move |store| store.change_folder(id, change)).await?;
    Ok(Json(folder))
}

async fn delete_folder(State(app): AppState, Path(id): Path<Uuid>) -> Result<Response> {
    with_store(&app, move |store| store.delete_folder(id)).await?;
    Ok(done())
}

async fn change_settings(
    State(app): AppState,
    Body(changes): Body<Map<String, Value>>,
) -> Result<Json<Settings>> {
    let settings = with_store(&app, move |store| store.change_settings(changes)).await?;
    Ok(Json(settings))
}

// ---- People ----

const MAX_PEOPLE: usize = 4000;

async fn faces(State(app): AppState) -> Result<Response> {
    Ok(fresh(with_store(&app, |store| Ok(store.faces())).await?))
}

fn check_person(person: &mut Person) -> Result<()> {
    person.name = clean_name(&person.name)?;
    Ok(())
}

fn check_face(face: &Face) -> Result<()> {
    check(face.area.iter().all(|part| (0.0..=1.0).contains(part)))?;
    // 128 bytes in base64.
    let code = face.code.as_bytes();
    check(
        code.len() == 172
            && code[171] == b'='
            && code[..171]
                .iter()
                .all(|c| c.is_ascii_alphanumeric() || b"+/".contains(c)),
    )
}

#[derive(Deserialize)]
struct Scan {
    photos: Vec<ScannedPhoto>,
    people: Vec<Person>,
}

async fn save_scan(State(app): AppState, Body(mut scan): Body<Scan>) -> Result<Response> {
    check((1..=20).contains(&scan.photos.len()) && scan.people.len() <= MAX_PEOPLE)?;
    for photo in &scan.photos {
        check(photo.faces.len() <= 200)?;
        photo.faces.iter().try_for_each(check_face)?;
    }
    scan.people.iter_mut().try_for_each(check_person)?;
    with_store(&app, move |store| store.save_scan(scan.photos, scan.people)).await?;
    Ok(done())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Assignment {
    faces: Vec<FaceRef>,
    person_id: Option<Uuid>,
    new_person: Option<Person>,
}

async fn assign_faces(
    State(app): AppState,
    Body(mut change): Body<Assignment>,
) -> Result<Response> {
    check((1..=5000).contains(&change.faces.len()))?;
    change.new_person.iter_mut().try_for_each(check_person)?;
    with_store(&app, move |store| {
        store.assign_faces(change.faces, change.person_id, change.new_person)
    })
    .await?;
    Ok(done())
}

async fn change_people(
    State(app): AppState,
    Body(mut changes): Body<Vec<PersonChange>>,
) -> Result<Response> {
    check((1..=MAX_PEOPLE).contains(&changes.len()))?;
    for name in changes.iter_mut().filter_map(|change| change.name.as_mut()) {
        *name = clean_name(name)?;
    }
    with_store(&app, move |store| store.change_people(changes)).await?;
    Ok(done())
}

#[derive(Deserialize)]
struct Enabled {
    enabled: bool,
}

async fn set_faces_enabled(
    State(app): AppState,
    Body(Enabled { enabled }): Body<Enabled>,
) -> Result<Response> {
    with_store(&app, move |store| store.set_faces_enabled(enabled)).await?;
    Ok(done())
}

async fn delete_faces(State(app): AppState) -> Result<Response> {
    with_store(&app, |store| store.delete_faces()).await?;
    Ok(done())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_photos_and_videos_are_accepted() {
        assert!(is_media_type("image/svg+xml"));
        assert!(is_media_type("video/mp4"));
        assert!(!is_media_type("text/html"));
        assert!(!is_media_type("image/"));
        assert!(!is_media_type("image/png\r\nx: y"));
    }

    #[test]
    fn times_and_colors_have_one_form() {
        assert!(is_local_time("2024-05-01T18:30:00"));
        assert!(!is_local_time("2024-05-01 18:30:00"));
        assert!(!is_local_time("2024-05-01T18:30:00Z"));
        assert!(is_color("#12abEF"));
        assert!(!is_color("red"));
    }
}
