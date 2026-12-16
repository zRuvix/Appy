//! Takes the version from package.json, so the app and the server share one.

use std::fs;

fn main() {
    let path = "../package.json";
    println!("cargo:rerun-if-changed={path}");
    let version = fs::read_to_string(path)
        .ok()
        .and_then(|text| {
            let after = text.split_once("\"version\":")?.1;
            Some(after.split('"').nth(1)?.to_string())
        })
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());
    println!("cargo:rustc-env=APPY_VERSION={version}");
}
