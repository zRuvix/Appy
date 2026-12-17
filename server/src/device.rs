//! What kind of device unlocked Appy, told from its request headers.
//!
//! The Android app says who it is with `X-Appy-Client: android/<version>`,
//! or, inside a WebView, with `AppyApp/<version>` in its User-Agent. It may
//! add its model in `X-Appy-Device`. Browsers are told apart by their
//! User-Agent alone.

use axum::http::HeaderMap;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DeviceKind {
    /// Appy's own app, not a browser.
    App,
    Phone,
    Tablet,
    Computer,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Device {
    pub kind: DeviceKind,
    /// "Pixel 8", or "Chrome" for a browser.
    pub name: String,
    /// "Android 14", "Windows", "iOS".
    pub system: String,
    /// The app's version, only for the app.
    pub app_version: Option<String>,
}

pub const CLIENT_HEADER: &str = "x-appy-client";
const DEVICE_HEADER: &str = "x-appy-device";
const UA_MARK: &str = "AppyApp/";

fn header<'a>(headers: &'a HeaderMap, name: &str) -> &'a str {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
}

/// Short and printable, since it comes from the device itself.
fn clean(text: &str, most: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(most)
        .collect::<String>()
        .trim()
        .to_string()
}

/// "1.2.0" from "android/1.2.0" or from "... AppyApp/1.2.0 ...".
fn app_version(headers: &HeaderMap, agent: &str) -> Option<Option<String>> {
    let client = header(headers, CLIENT_HEADER);
    if !client.is_empty() {
        let version = client.split_once('/').map(|(_, version)| version);
        return Some(
            version
                .map(|version| clean(version, 20))
                .filter(|v| !v.is_empty()),
        );
    }
    let start = agent.find(UA_MARK)? + UA_MARK.len();
    let version = agent[start..].split_whitespace().next().unwrap_or("");
    Some(Some(clean(version, 20)).filter(|v| !v.is_empty()))
}

/// "14" from "Linux; Android 14; Pixel 8".
fn android_version(agent: &str) -> Option<&str> {
    let start = agent.find("Android ")? + "Android ".len();
    agent[start..]
        .split([';', ')'])
        .next()
        .map(str::trim)
        .filter(|version| !version.is_empty())
}

/// "Pixel 8" from "(Linux; Android 14; Pixel 8 Build/UQ1A)". Chrome hides
/// the model behind a "K" now, which says nothing.
fn android_model(agent: &str) -> Option<String> {
    let start = agent.find("Android ")?;
    let inside = agent[start..].split(')').next()?;
    let model = inside.split(';').nth(1)?.trim();
    let model = model.split(" Build/").next().unwrap_or(model).trim();
    (!model.is_empty() && model != "K" && model != "wv").then(|| clean(model, 60))
}

fn system(agent: &str) -> String {
    if agent.contains("Android") {
        android_version(agent).map_or("Android".into(), |version| format!("Android {version}"))
    } else if agent.contains("iPhone") || agent.contains("iPad") || agent.contains("iPod") {
        "iOS".into()
    } else if agent.contains("Windows") {
        "Windows".into()
    } else if agent.contains("CrOS") {
        "ChromeOS".into()
    } else if agent.contains("Mac OS X") || agent.contains("Macintosh") {
        "macOS".into()
    } else if agent.contains("Linux") {
        "Linux".into()
    } else {
        "Unknown system".into()
    }
}

fn browser(agent: &str) -> &'static str {
    // The order matters: most browsers also call themselves Chrome and Safari.
    [
        ("Edg", "Edge"),
        ("OPR/", "Opera"),
        ("SamsungBrowser", "Samsung Internet"),
        ("Firefox/", "Firefox"),
        ("FxiOS", "Firefox"),
        ("CriOS", "Chrome"),
        ("Chrome/", "Chrome"),
        ("Safari/", "Safari"),
    ]
    .into_iter()
    .find(|(mark, _)| agent.contains(mark))
    .map_or("Browser", |(_, name)| name)
}

fn kind(agent: &str) -> DeviceKind {
    if agent.contains("iPad") || agent.contains("Tablet") {
        DeviceKind::Tablet
    } else if agent.contains("Android") {
        // Android phones say "Mobile", tablets do not.
        if agent.contains("Mobile") {
            DeviceKind::Phone
        } else {
            DeviceKind::Tablet
        }
    } else if agent.contains("iPhone") || agent.contains("iPod") || agent.contains("Mobile") {
        DeviceKind::Phone
    } else {
        DeviceKind::Computer
    }
}

pub fn describe(headers: &HeaderMap) -> Device {
    let agent = header(headers, "user-agent");
    let system = system(agent);
    if let Some(app_version) = app_version(headers, agent) {
        let named = clean(header(headers, DEVICE_HEADER), 60);
        let name = Some(named)
            .filter(|name| !name.is_empty())
            .or_else(|| android_model(agent))
            .unwrap_or_else(|| "Android phone".into());
        let system = if agent.is_empty() || !agent.contains("Android") {
            "Android".into()
        } else {
            system
        };
        return Device {
            kind: DeviceKind::App,
            name,
            system,
            app_version,
        };
    }
    Device {
        kind: kind(agent),
        name: browser(agent).into(),
        system,
        app_version: None,
    }
}

/// Whether the request comes from the app, which may use a token instead of
/// a cookie.
pub fn is_app(headers: &HeaderMap) -> bool {
    !header(headers, CLIENT_HEADER).is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn from(pairs: &[(&'static str, &str)]) -> Device {
        let mut headers = HeaderMap::new();
        for (name, value) in pairs {
            headers.insert(*name, value.parse().unwrap());
        }
        describe(&headers)
    }

    const PIXEL_CHROME: &str = "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    const PIXEL_WEBVIEW: &str = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 AppyApp/1.2.0";

    #[test]
    fn browsers_on_phones_and_computers() {
        let phone = from(&[("user-agent", PIXEL_CHROME)]);
        assert_eq!(phone.kind, DeviceKind::Phone);
        assert_eq!(
            (phone.name.as_str(), phone.system.as_str()),
            ("Chrome", "Android 14")
        );

        let iphone = from(&[(
            "user-agent",
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        )]);
        assert_eq!(
            (iphone.kind, iphone.name.as_str(), iphone.system.as_str()),
            (DeviceKind::Phone, "Safari", "iOS")
        );

        let windows = from(&[(
            "user-agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        )]);
        assert_eq!(
            (windows.kind, windows.name.as_str(), windows.system.as_str()),
            (DeviceKind::Computer, "Edge", "Windows")
        );

        let tablet = from(&[(
            "user-agent",
            "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )]);
        assert_eq!(tablet.kind, DeviceKind::Tablet);
    }

    #[test]
    fn the_app_is_known_by_its_header_or_user_agent() {
        let native = from(&[
            ("x-appy-client", "android/1.0.3"),
            ("x-appy-device", "Galaxy S24"),
            ("user-agent", "okhttp/4.12.0"),
        ]);
        assert_eq!(native.kind, DeviceKind::App);
        assert_eq!(native.name, "Galaxy S24");
        assert_eq!(native.app_version.as_deref(), Some("1.0.3"));

        let webview = from(&[("user-agent", PIXEL_WEBVIEW)]);
        assert_eq!(webview.kind, DeviceKind::App);
        assert_eq!(
            (webview.name.as_str(), webview.system.as_str()),
            ("Pixel 8", "Android 14")
        );
        assert_eq!(webview.app_version.as_deref(), Some("1.2.0"));
    }

    #[test]
    fn nothing_known_still_gives_a_device() {
        let unknown = from(&[]);
        assert_eq!(
            (unknown.kind, unknown.name.as_str()),
            (DeviceKind::Computer, "Browser")
        );
    }
}
