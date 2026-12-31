//! TikTok Sounds: paste a TikTok link, Aura saves the video's sound (mp3 + cover + song name)
//! in %APPDATA%\prism\tiktok\ and plays it inside Aura itself.
//!
//! The sound is looked up through the public tikwm.com API (TikTok has no official one).

use std::path::PathBuf;

use serde_json::{json, Value};
use tauri::ipc::Response;

fn dir() -> PathBuf {
    dirs::config_dir().unwrap_or_default().join("prism").join("tiktok")
}
fn db() -> PathBuf {
    dir().join("songs.json")
}
fn load() -> Vec<Value> {
    std::fs::read_to_string(db()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
fn save(list: &[Value]) -> Result<(), String> {
    std::fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
    let s = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    std::fs::write(db(), s).map_err(|e| e.to_string())
}
/// Ids come from TikTok and end up in file names: keep only digits/letters.
fn safe_id(id: &str) -> Result<String, String> {
    if !id.is_empty() && id.len() < 40 && id.chars().all(|c| c.is_ascii_alphanumeric()) {
        Ok(id.to_string())
    } else {
        Err("bad id".into())
    }
}
fn client() -> reqwest::Client {
    reqwest::Client::builder().user_agent("Mozilla/5.0").build().unwrap_or_default()
}

#[tauri::command]
pub fn tiktok_list() -> Vec<Value> {
    load()
}

/// Looks a TikTok link up; the answer's "data" part.
async fn lookup(http: &reqwest::Client, link: &str) -> Result<Value, String> {
    let mut r: Value = http
        .get("https://www.tikwm.com/api/")
        .query(&[("url", link), ("hd", "0")])
        .send().await.map_err(|e| format!("Couldn't reach the TikTok lookup service: {e}"))?
        .json().await.map_err(|_| "The TikTok lookup service sent a bad answer. Try again.".to_string())?;
    if r["code"].as_i64() != Some(0) {
        return Err(r["msg"].as_str().unwrap_or("Couldn't read that TikTok link.").to_string());
    }
    Ok(r["data"].take())
}

/// The pictures to try as a cover, best first.
fn cover_urls(d: &Value) -> Vec<&str> {
    [&d["music_info"]["cover"], &d["cover"], &d["origin_cover"], &d["author"]["avatar"]].into_iter().filter_map(|v| v.as_str()).collect()
}

/// A real image a webview can show (TikTok sometimes answers HEIC or an error page).
fn is_image(r: &reqwest::Response) -> bool {
    r.status().is_success()
        && r.headers().get("content-type").and_then(|v| v.to_str().ok())
            .is_some_and(|t| ["image/jpeg", "image/png", "image/webp", "image/gif"].iter().any(|x| t.starts_with(x)))
}

/// Keeps only the parts of a TikTok picture link that it needs to work: Discord takes at most
/// 256 characters and the full links are longer.
fn short_link(url: &str) -> Option<String> {
    let (base, query) = url.split_once('?').unwrap_or((url, ""));
    let needed: Vec<&str> = query.split('&').filter(|p| p.starts_with("x-expires=") || p.starts_with("x-signature=")).collect();
    let short = if needed.is_empty() { base.to_string() } else { format!("{base}?{}", needed.join("&")) };
    (short.starts_with("https://") && short.len() <= 256).then_some(short)
}

/// A public link to a sound's cover for the Discord status. It works for about a day.
#[tauri::command]
pub async fn tiktok_cover_link(link: String) -> Result<Option<String>, String> {
    let http = client();
    let d = lookup(&http, link.trim()).await?;
    for url in cover_urls(&d).into_iter().filter_map(short_link) {
        if http.get(&url).send().await.is_ok_and(|r| is_image(&r)) {
            return Ok(Some(url));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn tiktok_add(link: String) -> Result<Value, String> {
    let link = link.trim().to_string();
    if !link.to_lowercase().contains("tiktok.com") {
        return Err("That doesn't look like a TikTok link.".into());
    }
    let http = client();
    let d = &lookup(&http, &link).await?;
    let m = &d["music_info"];
    let id = safe_id(&match &d["id"] { Value::String(s) => s.clone(), v => v.to_string() })?;
    let mut list = load();
    if list.iter().any(|s| s["id"] == id.as_str()) {
        return Err("That song is already in your TikTok Sounds.".into());
    }
    let audio_url = m["play"].as_str().or(d["music"].as_str()).ok_or("This TikTok has no sound to save.")?;
    let audio = http.get(audio_url).send().await.map_err(|e| e.to_string())?;
    if !audio.status().is_success() {
        return Err("Couldn't download the sound.".into());
    }
    let bytes = audio.bytes().await.map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
    std::fs::write(dir().join(format!("{id}.mp3")), &bytes).map_err(|e| e.to_string())?;

    let mut has_cover = false;
    for cu in cover_urls(d) {
        let Ok(c) = http.get(cu).send().await else { continue };
        if !is_image(&c) { continue }
        if let Ok(b) = c.bytes().await {
            if !b.is_empty() && std::fs::write(dir().join(format!("{id}.jpg")), &b).is_ok() {
                has_cover = true;
                break;
            }
        }
    }
    let nonempty = |v: &Value| v.as_str().filter(|s| !s.trim().is_empty()).map(str::to_string);
    let song = json!({
        "id": id,
        "title": nonempty(&m["title"]).or(nonempty(&d["title"])).unwrap_or("Unknown sound".into()),
        "artist": nonempty(&m["author"]).or(nonempty(&d["author"]["nickname"])).unwrap_or("Unknown artist".into()),
        "duration": m["duration"].as_u64().or(d["duration"].as_u64()).unwrap_or(0),
        "cover": has_cover,
        "link": link,
        "added": chrono::Local::now().to_rfc3339(),
    });
    list.insert(0, song.clone());
    save(&list)?;
    Ok(song)
}

#[tauri::command]
pub fn tiktok_rename(id: String, title: String, artist: String) -> Result<(), String> {
    let mut list = load();
    let s = list.iter_mut().find(|s| s["id"] == id.as_str()).ok_or("Song not found")?;
    if !title.trim().is_empty() { s["title"] = json!(title.trim()); }
    if !artist.trim().is_empty() { s["artist"] = json!(artist.trim()); }
    save(&list)
}

#[tauri::command]
pub fn tiktok_remove(id: String) -> Result<(), String> {
    let id = safe_id(&id)?;
    let list: Vec<Value> = load().into_iter().filter(|s| s["id"] != id.as_str()).collect();
    let _ = std::fs::remove_file(dir().join(format!("{id}.mp3")));
    let _ = std::fs::remove_file(dir().join(format!("{id}.jpg")));
    save(&list)
}

/// Raw bytes of a saved file (`kind` = "mp3" or "jpg"); the UI turns them into a blob URL.
#[tauri::command]
pub fn tiktok_file(id: String, kind: String) -> Result<Response, String> {
    let id = safe_id(&id)?;
    if kind != "mp3" && kind != "jpg" {
        return Err("bad kind".into());
    }
    std::fs::read(dir().join(format!("{id}.{kind}"))).map(Response::new).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_link_keeps_only_what_is_needed() {
        assert_eq!(short_link("https://a.b/c:q75.jpeg?dr=1&x-expires=5&x-signature=ab%3D&t=2").as_deref(), Some("https://a.b/c:q75.jpeg?x-expires=5&x-signature=ab%3D"));
        assert_eq!(short_link("https://a.b/c.jpg").as_deref(), Some("https://a.b/c.jpg"));
        assert_eq!(short_link(&format!("https://a.b/{}", "x".repeat(300))), None);
        assert_eq!(short_link("http://a.b/c.jpg"), None);
    }

    /// Needs the internet: cargo test -- --ignored
    #[test]
    #[ignore]
    fn cover_link_works_live() {
        let link = load()[0]["link"].as_str().unwrap().to_string();
        let url = tauri::async_runtime::block_on(tiktok_cover_link(link)).unwrap().unwrap();
        println!("{} characters", url.len());
    }
}
