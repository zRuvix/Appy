//! Receives uploads and sends photos, straight to and from the disk.

use crate::{
    App,
    api::with_store,
    error::{AppError, Result},
    hidden,
    model::Variant,
    session::Current,
};
use axum::{
    Extension,
    body::{Body, BodyDataStream},
    extract::{Path, Query, Request, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use futures_util::StreamExt;
use percent_encoding::{NON_ALPHANUMERIC, utf8_percent_encode};
use serde::Deserialize;
use std::{path::PathBuf, sync::Arc};
use tokio::{
    fs::{self, File},
    io::{AsyncWriteExt, BufWriter},
};
use tower::ServiceExt;
use tower_http::services::ServeFile;
use uuid::Uuid;

const WRITE_AT_ONCE: usize = 1024 * 1024;

/// Saves one file of an upload. It only gets its real name once it is
/// complete, so a broken connection never leaves half a file behind.
pub async fn receive(
    State(app): State<Arc<App>>,
    Path((id, variant)): Path<(Uuid, Variant)>,
    body: Body,
) -> Result<StatusCode> {
    let plan = with_store(&app, move |store| store.upload_plan(id)).await?;
    let expected = plan
        .file(variant)
        .ok_or_else(|| AppError::not_found("This file was not announced."))?;

    let folder = app.store.upload_folder(id);
    let partial = folder.join(format!("{}.part", Uuid::new_v4()));
    let saved = save(body.into_data_stream(), &partial, expected.size).await;
    let result = match saved {
        Ok(()) => fs::rename(&partial, folder.join(variant.file_name()))
            .await
            .map_err(AppError::from),
        Err(error) => Err(error),
    };
    if result.is_err() {
        let _ = fs::remove_file(&partial).await;
    }
    result.map(|()| StatusCode::NO_CONTENT)
}

async fn save(mut parts: BodyDataStream, path: &PathBuf, expected: u64) -> Result<()> {
    let mut file = BufWriter::with_capacity(WRITE_AT_ONCE, File::create(path).await?);
    let mut received = 0;
    while let Some(part) = parts.next().await {
        let part = part.map_err(|_| {
            AppError::new(StatusCode::BAD_REQUEST, "The connection was interrupted.")
        })?;
        received += part.len() as u64;
        if received > expected {
            break;
        }
        file.write_all(&part).await?;
    }
    if received != expected {
        return Err(AppError::new(
            StatusCode::BAD_REQUEST,
            "The file has a different size than announced.",
        ));
    }
    file.flush().await?;
    file.into_inner().sync_all().await?;
    Ok(())
}

#[derive(Deserialize)]
pub struct SendOptions {
    /// Saves the file under this name instead of showing it.
    download: Option<String>,
}

/// Sends a file, or the part of it that a video player asks for.
pub async fn send(
    State(app): State<Arc<App>>,
    Path((id, variant)): Path<(Uuid, Variant)>,
    Query(options): Query<SendOptions>,
    Extension(Current(session)): Extension<Current>,
    request: Request,
) -> Result<Response> {
    let is_hidden = app.store.is_hidden(id);
    if is_hidden {
        hidden::require_open(&app, session)?;
    }
    let (path, mime) = with_store(&app, move |store| {
        store
            .file(id, variant)
            .ok_or_else(|| AppError::not_found("File not found."))
    })
    .await?;

    let Ok(response) = ServeFile::new(path).oneshot(request).await;
    let mut response = response.into_response();
    if !(response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED) {
        return Ok(response);
    }
    let headers = response.headers_mut();
    let mime = HeaderValue::from_str(&mime).map_err(|_| AppError::invalid())?;
    headers.insert(header::CONTENT_TYPE, mime);
    // A file never changes after it was uploaded.
    // Hidden photos are not kept, so they are gone once Hidden closes.
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(if is_hidden {
            "no-store"
        } else {
            "private, max-age=31536000, immutable"
        }),
    );
    // An uploaded SVG can hold scripts. This keeps them from running.
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'; sandbox"),
    );
    if let Some(name) = options.download {
        let name = utf8_percent_encode(&name, NON_ALPHANUMERIC);
        let value = format!("attachment; filename*=UTF-8''{name}");
        headers.insert(
            header::CONTENT_DISPOSITION,
            HeaderValue::from_str(&value).map_err(|_| AppError::invalid())?,
        );
    }
    Ok(response)
}
