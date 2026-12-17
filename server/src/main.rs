//! Appy's server. It keeps the photos on this machine's disk and serves the
//! app, so nothing else has to run next to it.
//!
//! Settings, from the environment or from a `.env` file in this folder:
//! - `APP_PASSWORD`: opens the app. Required.
//! - `APPY_DATA`: where photos are kept. `data` by default.
//! - `APPY_WEB`: the built app. `web` by default.
//! - `APPY_ADDRESS`: where to listen. `127.0.0.1:1017` by default.

mod api;
mod backup;
mod device;
mod error;
mod files;
mod hidden;
mod info;
mod model;
mod pages;
mod session;
mod store;

use axum::{
    Router,
    http::{HeaderName, HeaderValue},
};
use std::{
    env, io,
    net::SocketAddr,
    path::PathBuf,
    process::ExitCode,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::net::TcpListener;
use tower_http::{
    compression::{CompressionLayer, DefaultPredicate, Predicate, predicate::NotForContentType},
    set_header::SetResponseHeaderLayer,
};

const CLEAN_UP_EVERY: Duration = Duration::from_secs(60 * 60);

pub struct App {
    pub store: store::Store,
    pub lock: session::Lock,
    pub hidden: hidden::Doors,
    pub web: PathBuf,
    pub started: Instant,
}

fn setting(name: &str, default: &str) -> String {
    env::var(name)
        .ok()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default.to_string())
}

fn router(app: Arc<App>) -> Router {
    let header = |name: &'static str, value: &'static str| {
        SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static(name),
            HeaderValue::from_static(value),
        )
    };
    // Photos and videos are compressed already. Models hardly get smaller.
    let worth_it = DefaultPredicate::new()
        .and(NotForContentType::const_new("video/"))
        .and(NotForContentType::const_new("application/octet-stream"))
        .and(NotForContentType::const_new("application/x-tar"));

    Router::new()
        .nest("/api", api::routes(&app))
        .fallback(pages::serve)
        .layer(CompressionLayer::new().compress_when(worth_it))
        .layer(header("x-content-type-options", "nosniff"))
        .layer(header("x-frame-options", "DENY"))
        .layer(header("referrer-policy", "same-origin"))
        .with_state(app)
}

async fn stop_signal() {
    let interrupted = tokio::signal::ctrl_c();
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        if let Ok(mut terminated) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = interrupted => {}
                _ = terminated.recv() => {}
            }
            return;
        }
    }
    let _ = interrupted.await;
}

async fn run() -> Result<(), String> {
    let password = setting("APP_PASSWORD", "");
    if password.is_empty() {
        return Err("Set APP_PASSWORD, then start Appy again.".into());
    }
    if password.chars().count() < 10 {
        eprintln!("APP_PASSWORD is short. Use at least 10 characters on the internet.");
    }
    let data = PathBuf::from(setting("APPY_DATA", "data"));
    let web = PathBuf::from(setting("APPY_WEB", "web"));
    if !web.join("index.html").is_file() {
        eprintln!("The app's pages are not in {}.", web.display());
    }
    let address: SocketAddr = setting("APPY_ADDRESS", "127.0.0.1:1017")
        .parse()
        .map_err(|_| "APPY_ADDRESS has to look like 127.0.0.1:1017.".to_string())?;

    let in_data = |error: io::Error| format!("Cannot use {}: {error}", data.display());
    let store = store::Store::open(data.clone()).map_err(in_data)?;
    println!(
        "Appy {}: {} photos in {}",
        info::VERSION,
        store.photo_count(),
        data.display()
    );
    let app = Arc::new(App {
        lock: session::Lock::new(&password, store.locks()),
        hidden: hidden::Doors::default(),
        store,
        web,
        started: Instant::now(),
    });

    let cleaner = app.clone();
    tokio::spawn(async move {
        let mut timer = tokio::time::interval(CLEAN_UP_EVERY);
        loop {
            timer.tick().await;
            // A failure is logged, and the next hour tries again.
            let _ = api::with_store(&cleaner, |store| store.clean_up()).await;
        }
    });

    let listener = TcpListener::bind(address)
        .await
        .map_err(|error| format!("Cannot listen on {address}: {error}"))?;
    println!("Listening on http://{address}");
    axum::serve(
        listener,
        router(app).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(stop_signal())
    .await
    .map_err(|error| error.to_string())
}

#[tokio::main]
async fn main() -> ExitCode {
    let _ = dotenvy::dotenv();
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
