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

#[tauri::command]
pub async fn tiktok_add(link: String) -> Result<Value, String> {
    let link = link.trim().to_string();
    if !link.to_lowercase().contains("tiktok.com") {
        return Err("That doesn't look like a TikTok link.".into());
    }
    let http = client();
    let r: Value = http
        .get("https://www.tikwm.com/api/")
        .query(&[("url", link.as_str()), ("hd", "0")])
        .send().await.map_err(|e| format!("Couldn't reach the TikTok lookup service: {e}"))?
        .json().await.map_err(|_| "The TikTok lookup service sent a bad answer. Try again.".to_string())?;
    if r["code"].as_i64() != Some(0) {
        return Err(r["msg"].as_str().unwrap_or("Couldn't read that TikTok link.").to_string());
    }
    let d = &r["data"];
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
    // Only keep a real image the webview can show (TikTok sometimes answers HEIC or an error page).
    for cu in [&m["cover"], &d["cover"], &d["origin_cover"], &d["author"]["avatar"]].into_iter().filter_map(|v| v.as_str()) {
        let Ok(c) = http.get(cu).send().await else { continue };
        let ok_type = c.headers().get("content-type").and_then(|v| v.to_str().ok())
            .is_some_and(|t| ["image/jpeg", "image/png", "image/webp", "image/gif"].iter().any(|x| t.starts_with(x)));
        if !c.status().is_success() || !ok_type { continue }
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
