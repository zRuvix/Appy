//! Serves the app itself: the files that `next build` made.

use crate::App;
use axum::{
    extract::{Request, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Redirect, Response},
};
use percent_encoding::percent_decode_str;
use std::{
    path::{Component, Path, PathBuf},
    sync::Arc,
};
use tower::ServiceExt;
use tower_http::services::ServeFile;

/// What the password page needs. None of it is private.
fn is_public(path: &str) -> bool {
    ["/_next/", "/unlock", "/icon", "/apple-icon", "/manifest."]
        .iter()
        .any(|start| path.starts_with(start))
}

/// The file for an address, such as `albums.html` for `/albums`. Addresses
/// that try to leave the folder give none.
fn find(web: &Path, address: &str) -> Option<PathBuf> {
    let address = percent_decode_str(address).decode_utf8().ok()?;
    let relative = Path::new(address.trim_start_matches('/'));
    let inside = relative.components().all(
        |part| matches!(part, Component::Normal(name) if !name.to_string_lossy().contains(':')),
    );
    if !inside {
        return None;
    }
    if relative.as_os_str().is_empty() {
        return Some(web.join("index.html"));
    }
    let exact = web.join(relative);
    let page = web.join(format!("{}.html", relative.to_str()?));
    [exact, page].into_iter().find(|path| path.is_file())
}

pub async fn serve(State(app): State<Arc<App>>, request: Request) -> Response {
    let address = request.uri().path().to_string();
    let open = crate::session::open_session(&app, request.headers()).is_some();
    if !open && !is_public(&address) {
        return Redirect::temporary("/unlock").into_response();
    }
    if open && address == "/unlock" {
        return Redirect::temporary("/").into_response();
    }

    let found = find(&app.web, &address);
    let missing = found.is_none();
    let path = found.unwrap_or_else(|| app.web.join("404.html"));
    let Ok(response) = ServeFile::new(path).oneshot(request).await;
    let mut response = response.into_response();
    if missing {
        *response.status_mut() = StatusCode::NOT_FOUND;
    }
    // Next puts a fingerprint into these names, so they never change.
    let caching = if address.starts_with("/_next/static/") && !missing {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(caching));
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_stay_inside_the_folder() {
        let web = Path::new(env!("CARGO_MANIFEST_DIR"));
        assert!(find(web, "/Cargo.toml").is_some());
        assert!(find(web, "/src/main.rs").is_some());
        assert!(find(web, "/../package.json").is_none());
        assert!(find(web, "/%2e%2e/package.json").is_none());
        assert!(find(web, "/src/%2e%2e/%2e%2e/package.json").is_none());
        assert!(find(web, "/C:/Windows/win.ini").is_none());
        assert!(find(web, "/..%5cpackage.json").is_none());
    }

    #[test]
    fn photos_and_models_are_not_public() {
        assert!(is_public("/unlock"));
        assert!(is_public("/_next/static/a.js"));
        assert!(!is_public("/"));
        assert!(!is_public("/albums"));
        assert!(!is_public("/nudity-model/marqo-nsfw-384.onnx"));
    }
}
