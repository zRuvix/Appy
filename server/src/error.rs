use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde_json::json;
use std::io;

/// An error with a message that the person using the app can act on.
#[derive(Debug)]
pub struct AppError {
    pub status: StatusCode,
    message: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }

    pub fn invalid() -> Self {
        Self::new(StatusCode::BAD_REQUEST, "That request was not valid.")
    }

    pub fn not_found(message: &str) -> Self {
        Self::new(StatusCode::NOT_FOUND, message)
    }
}

impl From<io::Error> for AppError {
    fn from(error: io::Error) -> Self {
        eprintln!("Storage error: {error}");
        match error.kind() {
            io::ErrorKind::StorageFull => Self::new(
                StatusCode::INSUFFICIENT_STORAGE,
                "The server's disk is full.",
            ),
            io::ErrorKind::PermissionDenied => Self::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "The server may not write to its data folder. Check its permissions.",
            ),
            _ => Self::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "The server could not read or save a file. Its log says more.",
            ),
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.status, Json(json!({ "error": self.message }))).into_response()
    }
}
