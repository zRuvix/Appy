//! Hidden: photos kept out of the library that only open with a PIN.
//!
//! The PIN opens Hidden for one session at a time, and only for a while:
//! it closes after `OPEN_FOR` without use, or when the app closes it on
//! leaving the page. Setting or changing the PIN takes APP_PASSWORD, so a
//! device that is merely unlocked cannot take Hidden over.

use crate::{
    App,
    api::{Body, with_store},
    error::{AppError, Result},
    model::HiddenPin,
    session::{self, Current},
};
use axum::{
    Extension, Json,
    extract::{ConnectInfo, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;
use uuid::Uuid;

const OPEN_FOR: Duration = Duration::from_secs(15 * 60);

/// Which sessions opened Hidden, and until when.
#[derive(Default)]
pub struct Doors(Mutex<HashMap<Uuid, Instant>>);

impl Doors {
    fn doors(&self) -> MutexGuard<'_, HashMap<Uuid, Instant>> {
        self.0.lock().unwrap_or_else(|error| error.into_inner())
    }

    fn open(&self, session: Uuid) {
        let mut doors = self.doors();
        doors.retain(|_, until| *until > Instant::now());
        doors.insert(session, Instant::now() + OPEN_FOR);
    }

    fn close(&self, session: Uuid) {
        self.doors().remove(&session);
    }

    /// Whether Hidden is open for this session. Using it keeps it open.
    pub fn is_open(&self, session: Uuid) -> bool {
        let mut doors = self.doors();
        match doors.get_mut(&session) {
            Some(until) if *until > Instant::now() => {
                *until = Instant::now() + OPEN_FOR;
                true
            }
            _ => false,
        }
    }
}

pub fn closed() -> AppError {
    AppError::new(StatusCode::FORBIDDEN, "Hidden is locked.")
}

/// Fails unless Hidden is open for this session.
pub fn require_open(app: &App, session: Uuid) -> Result<()> {
    if app.hidden.is_open(session) {
        Ok(())
    } else {
        Err(closed())
    }
}

fn hash(pin: &str, salt: &[u8]) -> [u8; 32] {
    let mut key = [0; 32];
    let work = scrypt::Params::new(14, 8, 1).expect("the parameters are valid");
    scrypt::scrypt(pin.as_bytes(), salt, &work, &mut key).expect("the key length is valid");
    key
}

fn new_pin(pin: &str) -> HiddenPin {
    let salt = Uuid::new_v4().into_bytes();
    HiddenPin {
        salt: STANDARD.encode(salt),
        hash: STANDARD.encode(hash(pin, &salt)),
    }
}

fn pin_matches(stored: &HiddenPin, pin: &str) -> bool {
    let (Ok(salt), Ok(expected)) = (STANDARD.decode(&stored.salt), STANDARD.decode(&stored.hash))
    else {
        return false;
    };
    bool::from(hash(pin, &salt).as_slice().ct_eq(&expected))
}

fn is_valid_pin(pin: &str) -> bool {
    (4..=12).contains(&pin.len()) && pin.bytes().all(|c| c.is_ascii_digit())
}

fn no_store(value: serde_json::Value) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// Whether a PIN is set and Hidden is open, and its photos when it is.
pub async fn show(
    State(app): State<Arc<App>>,
    Extension(Current(session)): Extension<Current>,
) -> Result<Response> {
    let open = app.hidden.is_open(session);
    let (pin_set, photos) = with_store(&app, move |store| {
        let photos = open.then(|| store.hidden_photos());
        Ok((store.hidden_pin().is_some(), photos))
    })
    .await?;
    Ok(no_store(json!({
        "pinSet": pin_set,
        "open": open,
        "photos": photos.unwrap_or_default(),
    })))
}

#[derive(Deserialize)]
pub struct Pin {
    pin: String,
}

pub async fn open(
    State(app): State<Arc<App>>,
    Extension(Current(session)): Extension<Current>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Body(Pin { pin }): Body<Pin>,
) -> Result<Response> {
    let address = session::visitor(peer, &headers);
    if app.lock.too_many_tries(address) {
        return Err(AppError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many tries. Wait 10 minutes, then try again.",
        ));
    }
    let right = with_store(&app, move |store| {
        let stored = store
            .hidden_pin()
            .ok_or_else(|| AppError::new(StatusCode::CONFLICT, "Set a PIN for Hidden first."))?;
        Ok(pin_matches(&stored, &pin))
    })
    .await?;
    if !right {
        app.lock.add_failure(address);
        // Not 401: the app takes that to mean the whole device is locked.
        return Err(AppError::new(StatusCode::FORBIDDEN, "That PIN is wrong."));
    }
    app.hidden.open(session);
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn close(
    State(app): State<Arc<App>>,
    Extension(Current(session)): Extension<Current>,
) -> Response {
    app.hidden.close(session);
    Json(json!({ "ok": true })).into_response()
}

#[derive(Deserialize)]
pub struct NewPin {
    pin: String,
    password: String,
}

/// Sets or changes the PIN. Takes APP_PASSWORD, also to reset a forgotten PIN.
pub async fn set_pin(
    State(app): State<Arc<App>>,
    Extension(Current(session)): Extension<Current>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Body(NewPin { pin, password }): Body<NewPin>,
) -> Result<Response> {
    if !is_valid_pin(&pin) {
        return Err(AppError::new(
            StatusCode::BAD_REQUEST,
            "Use 4 to 12 digits for the PIN.",
        ));
    }
    let address = session::visitor(peer, &headers);
    if app.lock.too_many_tries(address) {
        return Err(AppError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many tries. Wait 10 minutes, then try again.",
        ));
    }
    if !app.lock.is_password(&password) {
        app.lock.add_failure(address);
        return Err(AppError::new(
            StatusCode::FORBIDDEN,
            "That password is wrong.",
        ));
    }
    with_store(&app, move |store| store.set_hidden_pin(new_pin(&pin))).await?;
    app.hidden.open(session);
    Ok(Json(json!({ "ok": true })).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_right_pin_matches() {
        let stored = new_pin("2468");
        assert!(pin_matches(&stored, "2468"));
        assert!(!pin_matches(&stored, "2469"));
        assert_ne!(
            new_pin("2468").hash,
            stored.hash,
            "each PIN gets its own salt"
        );
    }

    #[test]
    fn pins_are_4_to_12_digits() {
        assert!(is_valid_pin("1234") && is_valid_pin("123456789012"));
        assert!(!is_valid_pin("123") && !is_valid_pin("1234567890123"));
        assert!(!is_valid_pin("12a4") && !is_valid_pin(" 1234"));
    }

    #[test]
    fn opening_is_per_session() {
        let doors = Doors::default();
        let (mine, other) = (Uuid::new_v4(), Uuid::new_v4());
        doors.open(mine);
        assert!(doors.is_open(mine) && !doors.is_open(other));
        doors.close(mine);
        assert!(!doors.is_open(mine));
    }
}
