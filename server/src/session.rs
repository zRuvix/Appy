//! The password lock. A signed token proves that a device was unlocked, and
//! names its session, so that one device can be locked on its own.
//!
//! Browsers keep the token in a cookie. The Android app may send it as
//! `Authorization: Bearer <token>` instead; unlocking gives it the token.

use crate::{
    App,
    api::with_store,
    device,
    error::{AppError, Result},
    model::{MOST_UNLOCK_DAYS, Session},
};
use axum::{
    Json,
    extract::{ConnectInfo, Path, Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    net::{IpAddr, SocketAddr},
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;
use uuid::Uuid;

const COOKIE: &str = "appy_session";
const DAY: u64 = 24 * 60 * 60;

const WINDOW: Duration = Duration::from_secs(10 * 60);
const TRIES: u32 = 10;
/// For everyone together, so that many addresses do not help to guess.
const TRIES_IN_TOTAL: u32 = 200;

struct Failures {
    count: u32,
    since: Instant,
}

pub struct Lock {
    password: [u8; 32],
    key: [u8; 32],
    /// See `Store::locks`.
    locks: AtomicU64,
    /// Wrong passwords per address. None counts all of them together.
    failures: Mutex<HashMap<Option<IpAddr>, Failures>>,
}

fn seconds_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

impl Lock {
    /// The signing key comes from the password, so a new password locks
    /// every device.
    pub fn new(password: &str, locks: u64) -> Self {
        let mut key = [0; 32];
        let work = scrypt::Params::new(14, 8, 1).expect("the parameters are valid");
        scrypt::scrypt(password.as_bytes(), b"appy-session-v1", &work, &mut key)
            .expect("the key length is valid");
        Self {
            password: Sha256::digest(password).into(),
            key,
            locks: locks.into(),
            failures: Mutex::default(),
        }
    }

    fn sign(&self, id: &str, expires: &str) -> Hmac<Sha256> {
        let mut mac = Hmac::<Sha256>::new_from_slice(&self.key).expect("any key length works");
        let locks = self.locks.load(Ordering::Relaxed);
        mac.update(format!("{locks}.{id}.{expires}").as_bytes());
        mac
    }

    /// Makes every token that was given out so far useless.
    pub fn lock_everyone(&self, locks: u64) {
        self.locks.store(locks, Ordering::Relaxed);
    }

    fn new_token(&self, id: Uuid, expires: u64) -> String {
        let (id, expires) = (id.simple().to_string(), expires.to_string());
        let signature = self.sign(&id, &expires).finalize().into_bytes();
        format!("{id}.{expires}.{}", URL_SAFE_NO_PAD.encode(signature))
    }

    /// The session a token names, when the token is genuine and fresh.
    fn accepts(&self, token: &str) -> Option<Uuid> {
        let mut parts = token.splitn(3, '.');
        let (id, expires, signature) = (parts.next()?, parts.next()?, parts.next()?);
        let signature = URL_SAFE_NO_PAD.decode(signature).ok()?;
        self.sign(id, expires).verify_slice(&signature).ok()?;
        let expires: u64 = expires.parse().ok()?;
        // No token lasts longer than the ones made here.
        let now = seconds_now();
        if expires <= now || expires > now + u64::from(MOST_UNLOCK_DAYS) * DAY {
            return None;
        }
        Uuid::try_parse(id).ok()
    }

    /// The session of the token in a cookie or in an Authorization header.
    /// Whether it was ended since is for the store to say.
    fn session_id(&self, headers: &HeaderMap) -> Option<Uuid> {
        let bearer = headers
            .get_all(header::AUTHORIZATION)
            .iter()
            .filter_map(|value| value.to_str().ok()?.strip_prefix("Bearer "));
        let cookies = headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .flat_map(|value| value.split(';'))
            .filter_map(|pair| pair.trim().split_once('='))
            .filter(|(name, _)| *name == COOKIE)
            .map(|(_, value)| value);
        bearer
            .chain(cookies)
            .find_map(|token| self.accepts(token.trim()))
    }

    /// Whether this is APP_PASSWORD, without telling how close it was.
    pub fn is_password(&self, attempt: &str) -> bool {
        let attempt: [u8; 32] = Sha256::digest(attempt).into();
        bool::from(attempt.ct_eq(&self.password))
    }

    fn failures(&self) -> MutexGuard<'_, HashMap<Option<IpAddr>, Failures>> {
        self.failures
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    }

    pub fn too_many_tries(&self, address: IpAddr) -> bool {
        let mut failures = self.failures();
        failures.retain(|_, entry| entry.since.elapsed() < WINDOW);
        let count = |who| failures.get(&who).map_or(0, |entry| entry.count);
        count(Some(address)) >= TRIES || count(None) >= TRIES_IN_TOTAL
    }

    pub fn add_failure(&self, address: IpAddr) {
        let mut failures = self.failures();
        for who in [Some(address), None] {
            let entry = failures.entry(who).or_insert(Failures {
                count: 0,
                since: Instant::now(),
            });
            entry.count += 1;
        }
    }
}

/// The visitor's address. The header is only believed when it comes from a
/// proxy on this machine or in its private network, such as Caddy.
pub fn visitor(peer: SocketAddr, headers: &HeaderMap) -> IpAddr {
    let peer = peer.ip().to_canonical();
    let near = match peer {
        IpAddr::V4(ip) => ip.is_loopback() || ip.is_private(),
        IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local(),
    };
    if !near {
        return peer;
    }
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|list| list.rsplit(',').next()?.trim().parse().ok())
        .unwrap_or(peer)
}

fn cookie(headers: &HeaderMap, value: &str, seconds: u64) -> HeaderValue {
    let https = headers
        .get("x-forwarded-proto")
        .is_some_and(|value| value.as_bytes().starts_with(b"https"));
    let secure = if https { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "{COOKIE}={value}; Path=/; Max-Age={seconds}; HttpOnly; SameSite=Lax{secure}"
    ))
    .expect("a token only has plain characters")
}

#[derive(Deserialize)]
pub struct Attempt {
    password: String,
}

pub async fn unlock(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(attempt): Json<Attempt>,
) -> Result<Response> {
    let address = visitor(peer, &headers);
    if app.lock.too_many_tries(address) {
        return Err(AppError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many tries. Wait 10 minutes, then try again.",
        ));
    }
    let attempt: [u8; 32] = Sha256::digest(attempt.password).into();
    if !bool::from(attempt.ct_eq(&app.lock.password)) {
        app.lock.add_failure(address);
        return Err(AppError::new(
            StatusCode::UNAUTHORIZED,
            "That password is wrong.",
        ));
    }
    let days = app.store.settings().unlock_days;
    let now = seconds_now();
    let expires = now + u64::from(days) * DAY;
    let device = device::describe(&headers);
    let session = Session {
        id: Uuid::new_v4(),
        kind: device.kind,
        name: device.name,
        system: device.system,
        app_version: device.app_version,
        address: Some(address.to_string()),
        created_at: now,
        last_seen: now,
        expires_at: expires,
    };
    let token = app.lock.new_token(session.id, expires);
    let id = session.id;
    with_store(&app, move |store| store.add_session(session)).await?;

    // The app is given the token, since it may not keep cookies.
    let body = if device::is_app(&headers) {
        json!({ "ok": true, "session": id, "token": token, "expiresAt": expires })
    } else {
        json!({ "ok": true })
    };
    let mut response = Json(body).into_response();
    let cookie = cookie(&headers, &token, u64::from(days) * DAY);
    response.headers_mut().insert(header::SET_COOKIE, cookie);
    Ok(response)
}

/// The session that is open on this device, if any. It also notes that the
/// device was used.
pub fn open_session(app: &Arc<App>, headers: &HeaderMap) -> Option<Uuid> {
    let id = app.lock.session_id(headers)?;
    let worth_saving = app.store.saw_session(id, seconds_now())?;
    if worth_saving {
        let app = app.clone();
        tokio::spawn(async move {
            let _ = with_store(&app, |store| store.save_sessions()).await;
        });
    }
    Some(id)
}

/// The session of the request, put there by `require`.
#[derive(Clone, Copy)]
pub struct Current(pub Uuid);

/// Locks this and every other device.
pub async fn lock_everyone(State(app): State<Arc<App>>, headers: HeaderMap) -> Result<Response> {
    let locks = with_store(&app, |store| store.lock_everyone()).await?;
    app.lock.lock_everyone(locks);
    Ok(cleared(headers))
}

/// The unlocked devices, the one asking first.
pub async fn list(State(app): State<Arc<App>>, request: Request) -> Response {
    let current = request
        .extensions()
        .get::<Current>()
        .map(|current| current.0);
    let mut sessions = app.store.sessions();
    sessions.sort_by_key(|session| {
        (
            Some(session.id) != current,
            std::cmp::Reverse(session.last_seen),
        )
    });
    let sessions: Vec<_> = sessions
        .into_iter()
        .map(|session| {
            let mut value = json!(session);
            value["current"] = json!(Some(session.id) == current);
            value
        })
        .collect();
    let mut response = Json(json!({ "sessions": sessions })).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// Locks one device. Locking this one also removes its cookie.
pub async fn end(
    State(app): State<Arc<App>>,
    Path(id): Path<Uuid>,
    request: Request,
) -> Result<Response> {
    let current = request
        .extensions()
        .get::<Current>()
        .map(|current| current.0);
    let found = with_store(&app, move |store| store.end_session(id)).await?;
    if !found {
        return Err(AppError::not_found("That device is locked already."));
    }
    if current == Some(id) {
        return Ok(cleared(request.headers().clone()));
    }
    Ok(Json(json!({ "ok": true })).into_response())
}

/// Locks this device.
pub async fn relock(State(app): State<Arc<App>>, headers: HeaderMap) -> Result<Response> {
    if let Some(id) = app.lock.session_id(&headers) {
        with_store(&app, move |store| store.end_session(id)).await?;
    }
    Ok(cleared(headers))
}

/// Removes the cookie and the photos that the browser keeps.
fn cleared(headers: HeaderMap) -> Response {
    let mut response = Json(json!({ "ok": true })).into_response();
    let changes = response.headers_mut();
    changes.insert(header::SET_COOKIE, cookie(&headers, "", 0));
    // Photos are cached in the browser, so remove them when locking.
    changes.insert("clear-site-data", HeaderValue::from_static("\"cache\""));
    response
}

/// Lets only unlocked devices through. Every route with photos is behind it.
pub async fn require(State(app): State<Arc<App>>, mut request: Request, next: Next) -> Response {
    match open_session(&app, request.headers()) {
        Some(id) => {
            request.extensions_mut().insert(Current(id));
            next.run(request).await
        }
        None => AppError::new(StatusCode::UNAUTHORIZED, "Appy is locked.").into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_cookie(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        let value = format!("other=1; {COOKIE}={value}");
        headers.insert(header::COOKIE, value.parse().unwrap());
        headers
    }

    fn in_days(days: u64) -> u64 {
        seconds_now() + days * DAY
    }

    #[test]
    fn only_its_own_tokens_open_it() {
        let lock = Lock::new("right", 0);
        let id = Uuid::new_v4();
        let token = lock.new_token(id, in_days(30));
        assert_eq!(lock.session_id(&with_cookie(&token)), Some(id));
        assert_eq!(
            Lock::new("changed", 0).session_id(&with_cookie(&token)),
            None
        );
        assert_eq!(lock.session_id(&HeaderMap::new()), None);

        let mut parts = token.split('.');
        let (name, expires, signature) = (
            parts.next().unwrap(),
            parts.next().unwrap(),
            parts.next().unwrap(),
        );
        let later = expires.parse::<u64>().unwrap() + 1;
        assert_eq!(
            lock.session_id(&with_cookie(&format!("{name}.{later}.{signature}"))),
            None
        );
        let other = Uuid::new_v4().simple();
        assert_eq!(
            lock.session_id(&with_cookie(&format!("{other}.{expires}.{signature}"))),
            None
        );
        assert_eq!(
            lock.session_id(&with_cookie(&format!("{name}.{expires}."))),
            None
        );
    }

    #[test]
    fn the_app_can_send_its_token_as_a_bearer() {
        let lock = Lock::new("right", 0);
        let id = Uuid::new_v4();
        let mut headers = HeaderMap::new();
        let value = format!("Bearer {}", lock.new_token(id, in_days(7)));
        headers.insert(header::AUTHORIZATION, value.parse().unwrap());
        assert_eq!(lock.session_id(&headers), Some(id));
    }

    #[test]
    fn tokens_do_not_last_forever() {
        let lock = Lock::new("right", 0);
        let opens = |expires: u64| {
            lock.session_id(&with_cookie(&lock.new_token(Uuid::new_v4(), expires)))
                .is_some()
        };
        assert!(opens(seconds_now() + 60));
        assert!(!opens(seconds_now() - 60));
        assert!(!opens(in_days(91)));
    }

    #[test]
    fn locking_everyone_ends_all_tokens() {
        let lock = Lock::new("right", 0);
        let old = lock.new_token(Uuid::new_v4(), in_days(30));
        lock.lock_everyone(1);
        assert!(lock.session_id(&with_cookie(&old)).is_none());
        assert!(
            lock.session_id(&with_cookie(&lock.new_token(Uuid::new_v4(), in_days(30))))
                .is_some()
        );
        // It stays that way after the server starts again.
        assert!(
            Lock::new("right", 1)
                .session_id(&with_cookie(&old))
                .is_none()
        );
    }

    #[test]
    fn guessing_stops_after_ten_tries() {
        let lock = Lock::new("right", 0);
        let address = "203.0.113.9".parse().unwrap();
        for _ in 0..TRIES {
            assert!(!lock.too_many_tries(address));
            lock.add_failure(address);
        }
        assert!(lock.too_many_tries(address));
        assert!(!lock.too_many_tries("203.0.113.10".parse().unwrap()));
    }

    #[test]
    fn strangers_cannot_fake_their_address() {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", "1.1.1.1, 2.2.2.2".parse().unwrap());
        let from = |peer: &str| visitor(peer.parse().unwrap(), &headers).to_string();
        assert_eq!(from("203.0.113.9:5000"), "203.0.113.9");
        assert_eq!(from("172.18.0.2:5000"), "2.2.2.2");
    }
}
