//! The password lock. A signed cookie proves that a device was unlocked.

use crate::{
    App,
    api::with_store,
    error::{AppError, Result},
    model::MOST_UNLOCK_DAYS,
};
use axum::{
    Json,
    extract::{ConnectInfo, Request, State},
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

    fn sign(&self, expires: &str) -> Hmac<Sha256> {
        let mut mac = Hmac::<Sha256>::new_from_slice(&self.key).expect("any key length works");
        let locks = self.locks.load(Ordering::Relaxed);
        mac.update(format!("{locks}.{expires}").as_bytes());
        mac
    }

    /// Makes every token that was given out so far useless.
    pub fn lock_everyone(&self, locks: u64) {
        self.locks.store(locks, Ordering::Relaxed);
    }

    fn new_token(&self, days: u16) -> String {
        let expires = (seconds_now() + u64::from(days) * DAY).to_string();
        let signature = self.sign(&expires).finalize().into_bytes();
        format!("{expires}.{}", URL_SAFE_NO_PAD.encode(signature))
    }

    fn accepts(&self, token: &str) -> bool {
        let Some((expires, signature)) = token.split_once('.') else {
            return false;
        };
        let Ok(signature) = URL_SAFE_NO_PAD.decode(signature) else {
            return false;
        };
        self.sign(expires).verify_slice(&signature).is_ok()
            && expires.parse().is_ok_and(|expires: u64| {
                // No token lasts longer than the ones made here.
                let now = seconds_now();
                expires > now && expires <= now + u64::from(MOST_UNLOCK_DAYS) * DAY
            })
    }

    pub fn is_open(&self, headers: &HeaderMap) -> bool {
        headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .flat_map(|value| value.split(';'))
            .filter_map(|pair| pair.trim().split_once('='))
            .any(|(name, value)| name == COOKIE && self.accepts(value))
    }

    fn failures(&self) -> MutexGuard<'_, HashMap<Option<IpAddr>, Failures>> {
        self.failures
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    }

    fn too_many_tries(&self, address: IpAddr) -> bool {
        let mut failures = self.failures();
        failures.retain(|_, entry| entry.since.elapsed() < WINDOW);
        let count = |who| failures.get(&who).map_or(0, |entry| entry.count);
        count(Some(address)) >= TRIES || count(None) >= TRIES_IN_TOTAL
    }

    fn add_failure(&self, address: IpAddr) {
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
fn visitor(peer: SocketAddr, headers: &HeaderMap) -> IpAddr {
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
    let token = cookie(&headers, &app.lock.new_token(days), u64::from(days) * DAY);
    let mut response = Json(json!({ "ok": true })).into_response();
    response.headers_mut().insert(header::SET_COOKIE, token);
    Ok(response)
}

/// Locks this and every other device.
pub async fn lock_everyone(State(app): State<Arc<App>>, headers: HeaderMap) -> Result<Response> {
    let locks = with_store(&app, |store| store.lock_everyone()).await?;
    app.lock.lock_everyone(locks);
    Ok(relock(headers).await)
}

pub async fn relock(headers: HeaderMap) -> Response {
    let mut response = Json(json!({ "ok": true })).into_response();
    let changes = response.headers_mut();
    changes.insert(header::SET_COOKIE, cookie(&headers, "", 0));
    // Photos are cached in the browser, so remove them when locking.
    changes.insert("clear-site-data", HeaderValue::from_static("\"cache\""));
    response
}

/// Lets only unlocked devices through. Every route with photos is behind it.
pub async fn require(State(app): State<Arc<App>>, request: Request, next: Next) -> Response {
    if app.lock.is_open(request.headers()) {
        next.run(request).await
    } else {
        AppError::new(StatusCode::UNAUTHORIZED, "Appy is locked.").into_response()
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

    #[test]
    fn only_its_own_tokens_open_it() {
        let lock = Lock::new("right", 0);
        let token = lock.new_token(30);
        assert!(lock.is_open(&with_cookie(&token)));
        assert!(!Lock::new("changed", 0).is_open(&with_cookie(&token)));
        assert!(!lock.is_open(&HeaderMap::new()));

        let (expires, signature) = token.split_once('.').unwrap();
        let later = expires.parse::<u64>().unwrap() + 1;
        assert!(!lock.is_open(&with_cookie(&format!("{later}.{signature}"))));
        assert!(!lock.is_open(&with_cookie(&format!("{expires}."))));
    }

    #[test]
    fn tokens_do_not_last_forever() {
        let lock = Lock::new("right", 0);
        let opens = |expires: u64| {
            let expires = expires.to_string();
            let signature = URL_SAFE_NO_PAD.encode(lock.sign(&expires).finalize().into_bytes());
            lock.is_open(&with_cookie(&format!("{expires}.{signature}")))
        };
        assert!(opens(seconds_now() + 60));
        assert!(!opens(seconds_now() - 60));
        assert!(!opens(seconds_now() + 91 * DAY));
    }

    #[test]
    fn locking_everyone_ends_all_tokens() {
        let lock = Lock::new("right", 0);
        let old = lock.new_token(30);
        lock.lock_everyone(1);
        assert!(!lock.is_open(&with_cookie(&old)));
        assert!(lock.is_open(&with_cookie(&lock.new_token(30))));
        // It stays that way after the server starts again.
        assert!(!Lock::new("right", 1).is_open(&with_cookie(&old)));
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
