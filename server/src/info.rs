//! What the Settings page tells about this server.

use crate::{App, api::with_store, error::Result};
use axum::{
    extract::State,
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};
use serde::Serialize;
use std::{env::consts, sync::Arc, thread};

pub const VERSION: &str = env!("APPY_VERSION");

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Info {
    version: &'static str,
    system: String,
    processors: usize,
    /// Bytes this program uses. Only Linux tells it.
    memory: Option<u64>,
    uptime_seconds: u64,
    data_folder: String,
    /// Bytes in the data folder, with small versions and records.
    data_size: u64,
    unfinished_uploads: usize,
}

fn system_name() -> String {
    let system = match consts::OS {
        "linux" => "Linux",
        "windows" => "Windows",
        "macos" => "macOS",
        other => other,
    };
    let processor = match consts::ARCH {
        "x86_64" => "64-bit Intel or AMD",
        "aarch64" => "64-bit ARM",
        other => other,
    };
    format!("{system}, {processor}")
}

fn memory_used() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status.lines().find(|line| line.starts_with("VmRSS:"))?;
    let kilobytes: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
    Some(kilobytes * 1024)
}

pub async fn show(State(app): State<Arc<App>>) -> Result<Response> {
    let uptime_seconds = app.started.elapsed().as_secs();
    let info = with_store(&app, move |store| {
        Ok(Info {
            version: VERSION,
            system: system_name(),
            processors: thread::available_parallelism().map_or(1, usize::from),
            memory: memory_used(),
            uptime_seconds,
            data_folder: store.folder_name(),
            data_size: store.size_on_disk()?,
            unfinished_uploads: store.unfinished_uploads()?,
        })
    })
    .await?;
    let mut response = axum::Json(info).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}
