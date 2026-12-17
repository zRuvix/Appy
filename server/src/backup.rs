//! Sends the whole library as one .tar file while it is being read, so a
//! backup needs no extra space on the server.

use crate::{
    App,
    api::with_store,
    error::{AppError, Result},
    session::Current,
};
use axum::{
    Extension,
    body::Body,
    extract::State,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use futures_util::stream;
use std::{
    fs::File,
    io::{self, BufWriter, Write},
    path::PathBuf,
    sync::Arc,
};
use time::OffsetDateTime;
use tokio::sync::mpsc::{Sender, channel};

const PART: usize = 256 * 1024;
const PARTS_WAITING: usize = 8;

/// Hands everything that is written to the download. Writing fails once the
/// visitor has left, and that ends the backup.
struct Download(Sender<io::Result<Vec<u8>>>);

impl Write for Download {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.0
            .blocking_send(Ok(bytes.to_vec()))
            .map_err(|_| io::ErrorKind::BrokenPipe)?;
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn write_archive(files: Vec<(PathBuf, String)>, output: impl Write) -> io::Result<()> {
    let mut archive = tar::Builder::new(BufWriter::with_capacity(PART, output));
    for (path, name) in files {
        let mut file = match File::open(&path) {
            Ok(file) => file,
            // It was deleted after the backup started.
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        let mut header = tar::Header::new_gnu();
        header.set_size(file.metadata()?.len());
        header.set_mode(0o644);
        header.set_mtime(OffsetDateTime::now_utc().unix_timestamp().unsigned_abs());
        archive.append_data(&mut header, format!("data/{name}"), &mut file)?;
    }
    archive.into_inner()?.flush()
}

/// Hidden photos are in the backup too, so it needs Hidden to be open when
/// there are any.
pub async fn send(
    State(app): State<Arc<App>>,
    Extension(Current(session)): Extension<Current>,
) -> Result<Response> {
    if app.store.has_hidden() && !app.hidden.is_open(session) {
        return Err(AppError::new(
            StatusCode::FORBIDDEN,
            "Open Hidden first, so the backup can include its photos.",
        ));
    }
    let files = with_store(&app, |store| Ok(store.files_to_back_up())).await?;
    let (sender, receiver) = channel(PARTS_WAITING);
    tokio::task::spawn_blocking(move || {
        if let Err(error) = write_archive(files, Download(sender.clone())) {
            // Breaks the download off, so half a backup never looks complete.
            let _ = sender.blocking_send(Err(error));
        }
    });
    let parts = stream::unfold(receiver, async |mut receiver| {
        receiver.recv().await.map(|part| (part, receiver))
    });

    let today = OffsetDateTime::now_utc().date();
    let name = format!("attachment; filename=\"appy-backup-{today}.tar\"");
    let mut response = Body::from_stream(parts).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/x-tar"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&name).map_err(|_| AppError::invalid())?,
    );
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}
