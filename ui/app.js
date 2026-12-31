const { invoke } = window.__TAURI__.core;
const win = window.__TAURI__.window.getCurrentWindow();
const { LogicalSize } = window.__TAURI__.window;

const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (ms = 0) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const icon = (name) => `<svg><use href="#i-${name}"/></svg>`;
const trackUri = (t) => t.uri ?? (String(t.id).startsWith("spotify:") ? t.id : `spotify:track:${t.id}`);
const artists = (t) => (t.artists || []).map((a) => a.name).join(", ");
const durOf = (t) => t.duration_ms ?? t.duration ?? 0;

/* ================= settings ================= */

const DEFAULTS = {
  accentMatch: false, accent: "#ffffff", gradientOn: true, accent2: "#fe9090",
  bgMode: "art", g1: "#0e1118", g2: "#3b4660", angle: 82,
  spotlight: true, spotSize: 226, spotStrength: 56,
  material: "tabbed", blur: 30, panelAlpha: 55, autostart: true, webPlayerBeta: false, edgePlayer: true, fade: true, discord: true, discordId: "1567260633156554803", lyricsOffset: 400, visualizer: true, saverMin: "5", welcome: true, friendNotify: true, laFiller: "auto", discordButtons: true, discordLyrics: true,
};
const SWATCHES = ["#22c55e", "#2dd4bf", "#38bdf8", "#6366f1", "#a855f7", "#ec4899", "#f43f5e", "#f97316", "#facc15", "#a3e635", "#ffffff", "#94a3b8"];
const PRESETS = {
  Dusk: ["#3b1d5e", "#d0587e"], Ocean: ["#0f2b46", "#1fa2c9"], Aurora: ["#0f3d3e", "#6d4af0"], Ember: ["#3a1410", "#f0722e"],
  Orchid: ["#2a1446", "#b04ee8"], Mint: ["#0d2b24", "#34d399"], Slate: ["#171c28", "#4b5568"], Candy: ["#5b2a6e", "#e9b27a"],
};

let S = { ...DEFAULTS };
try { Object.assign(S, JSON.parse(localStorage.getItem("prism.settings") || "{}")); } catch {}
let artAccent = null;
// Settings saved before Discord support existed: switch it on with Aura's Discord app.
if (!S.discordId) { S.discordId = DEFAULTS.discordId; S.discord = true; }

function save() { try { localStorage.setItem("prism.settings", JSON.stringify(S)); } catch {} }

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function applySettings() {
  const r = document.documentElement.style;
  const accent = S.accentMatch && artAccent ? artAccent : S.accent;
  r.setProperty("--accent", accent);
  r.setProperty("--accent2", S.accent2);
  r.setProperty("--fill", S.gradientOn ? `linear-gradient(135deg, ${accent}, ${S.accent2})` : accent);
  r.setProperty("--on-accent", luminance(accent) > 0.55 ? "#111" : "#fff");
  r.setProperty("--g1", S.g1);
  r.setProperty("--g2", S.g2);
  r.setProperty("--angle", `${S.angle}deg`);
  r.setProperty("--spot-size", `${S.spotSize}px`);
  r.setProperty("--spot-a", (S.spotStrength / 100) * 0.18);
  r.setProperty("--blur", `${S.blur}px`);
  r.setProperty("--bg-blur", `${20 + S.blur * 2}px`); // album-art background blur follows "Glass blur"
  r.setProperty("--panel", `rgba(30, 34, 48, ${S.panelAlpha / 100})`);
  document.body.classList.toggle("grad", S.gradientOn);
  document.body.classList.toggle("material", S.material !== "solid");
  $("spot").classList.toggle("hidden", !S.spotlight);
  applyBackground();
  syncSettingsUI();
  $$("input[type=range]").forEach(paintRange);
}

function applyBackground() {
  const bg = $("bg");
  bg.className = "";
  bg.style.backgroundImage = "";
  if (S.bgMode === "art" && current.cover) {
    bg.className = "art";
    bg.style.backgroundImage = `url("${current.cover}")`;
  } else if (S.bgMode === "gradient") {
    bg.className = "gradient";
  }
}

function paintRange(el) {
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty("--p", `${p}%`);
}

function syncSettingsUI() {
  $$("[data-set]").forEach((el) => el.classList.toggle("on", !!S[el.dataset.set]));
  $$("[data-color]").forEach((el) => (el.value = S[el.dataset.color]));
  $$("[data-hex]").forEach((el) => { if (document.activeElement !== el) el.value = S[el.dataset.hex].toUpperCase(); });
  $$("[data-seg]").forEach((seg) => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("sel", b.dataset.v === S[seg.dataset.seg])));
  $$("[data-range]").forEach((el) => (el.value = S[el.dataset.range]));
  $$("[data-out]").forEach((el) => {
    const k = el.dataset.out, v = S[k];
    el.textContent = k === "angle" ? `${v}°` : k === "spotSize" || k === "blur" ? `${v}px`
      : k === "lyricsOffset" ? `${v > 0 ? "+" : ""}${(v / 1000).toFixed(1)} s` : `${v}%`;
  });
  $$("#swatches button").forEach((b) => b.classList.toggle("sel", b.dataset.c.toLowerCase() === S.accent.toLowerCase()));
}

function set(key, value) {
  S[key] = value;
  save();
  applySettings();
  if (key === "material") invoke("set_material", { kind: value }).catch(() => {});
  if (key === "discord" || key === "discordButtons" || key === "discordLyrics") updateDiscord();
  if (key === "widgetHideIdle" || key === "widgetHideFullscreen") sendWidget();
  if (key === "autostart") invoke("set_autostart", { on: value }).catch((e) => toast(`Startup setting failed: ${e}`));
  if (key === "songWallpaper") {
    value ? updateWallpaper(true) : invoke("restore_wallpaper").catch((e) => toast(`Wallpaper: ${e}`));
    invoke("toggle_desk", { show: value }).then(() => value && setTimeout(sendWidget, 800)).catch((e) => toast(`Desktop layer: ${e}`));
  }
}

function buildSettings() {
  $("swatches").innerHTML = SWATCHES.map((c) => `<button data-c="${c}" style="background:${c}"></button>`).join("");
  $("swatches").onclick = (e) => { const c = e.target.dataset.c; if (c) { S.accentMatch = false; set("accent", c); } };
  $("presets").innerHTML = Object.entries(PRESETS)
    .map(([n, [a, b]]) => `<button data-p="${n}" style="background:linear-gradient(135deg,${a},${b})">${n}</button>`).join("");
  $("presets").onclick = (e) => {
    const p = PRESETS[e.target.dataset.p];
    if (p) { S.g1 = p[0]; S.g2 = p[1]; set("bgMode", "gradient"); }
  };
  $$("[data-set]").forEach((el) => {
    const target = el.closest(".switch-label") || el;
    target.onclick = () => set(el.dataset.set, !S[el.dataset.set]);
  });
  $$("[data-color]").forEach((el) => (el.oninput = () => {
    if (el.dataset.color === "accent") S.accentMatch = false;
    set(el.dataset.color, el.value);
  }));
  $$("[data-hex]").forEach((el) => (el.oninput = () => {
    const v = el.value.trim().replace(/^#?/, "#");
    if (/^#[0-9a-f]{6}$/i.test(v)) set(el.dataset.hex, v.toLowerCase());
  }));
  $$("[data-seg]").forEach((seg) => (seg.onclick = (e) => { const v = e.target.dataset.v; if (v) set(seg.dataset.seg, v); }));
  $$("[data-range]").forEach((el) => (el.oninput = () => set(el.dataset.range, +el.value)));

  $("btn-settings").onclick = () => $("settings-backdrop").classList.remove("hidden");
  $("settings-close").onclick = () => $("settings-backdrop").classList.add("hidden");
  $("settings-backdrop").onclick = (e) => { if (e.target.id === "settings-backdrop") e.target.classList.add("hidden"); };
}

/** Average a vivid color out of the album cover for "match album art". */
function extractAccent(url) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let best = null, bestScore = -1;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const score = (max - min) * (max / 255);
        if (score > bestScore && max > 70) { bestScore = score; best = [r, g, b]; }
      }
      if (best) {
        artAccent = "#" + best.map((v) => Math.min(255, Math.round(v * 1.15)).toString(16).padStart(2, "0")).join("");
        if (S.accentMatch) applySettings();
      }
    } catch { /* canvas tainted: keep custom accent */ }
  };
  img.src = url;
}

/* ================= spotlight ================= */

document.addEventListener("pointermove", (e) => {
  const r = document.documentElement.style;
  r.setProperty("--mx", `${e.clientX}px`);
  r.setProperty("--my", `${e.clientY}px`);
});

/* ================= window chrome ================= */

$$("[data-win]").forEach((b) => (b.onclick = () => {
  const a = b.dataset.win;
  if (a === "min") win.minimize();
  if (a === "max") win.toggleMaximize();
  if (a === "close") win.close();
}));
$("btn-full").onclick = async () => win.setFullscreen(!(await win.isFullscreen()));
$("toggle-panel").onclick = () => $("app").classList.toggle("no-panel");

let pinned = false;
$("btn-mini").onclick = async () => {
  $("app").classList.add("hidden");
  $("mini").classList.remove("hidden");
  // leave fullscreen/maximized first, otherwise the resize is ignored
  await win.setFullscreen(false).catch(() => {});
  if (await win.isMaximized().catch(() => false)) await win.toggleMaximize();
  await win.setSize(new LogicalSize(320, 460));
};
$("mini-exit").onclick = async () => {
  $("mini").classList.add("hidden");
  $("app").classList.remove("hidden");
  pinned = false;
  $("mini-pin").classList.remove("on");
  await win.setAlwaysOnTop(false);
  await win.setSize(new LogicalSize(1420, 890));
};
$("mini-pin").onclick = async () => {
  pinned = !pinned;
  $("mini-pin").classList.toggle("on", pinned);
  await win.setAlwaysOnTop(pinned);
};

function toast(msg) {
  if (!msg) return;
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 3500);
}

// Spotify's servers sometimes answer 500/502/503/504 for a moment; trying again almost always works.
const isServerHiccup = (e) => /\b50[0234]\b|Bad Gateway|Service Unavailable|Gateway Timeout/i.test(String(e));
const SERVER_HICCUP = "Spotify's servers didn't answer. Try again in a moment.";

async function call(cmd, args) {
  if (cmd === "seek" && !LA?.filler) laStop(); // you moved in the song yourself
  lastAction = Date.now();
  try {
    return await invoke(cmd, args).catch(async (e) => {
      if (!isServerHiccup(e)) throw e;
      await new Promise((r) => setTimeout(r, 800));
      return invoke(cmd, args);
    });
  } catch (e) {
    const s = String(e);
    toast(/NO_ACTIVE_DEVICE|404|No active device/i.test(s)
      ? "Nothing is playing yet. Press play or pick a song to start."
      : /403/.test(s) ? (reportLog(`spotify refused: ${s}`), "")
      : isServerHiccup(s) ? SERVER_HICCUP : s);
    throw e;
  }
}

/* ================= views ================= */

const navHist = { stack: [], idx: -1 };
let viewTracks = [];

function go(view, push = true) {
  if (!$("lyrics-view").classList.contains("hidden")) showLyrics(false);
  if (push) {
    navHist.stack = navHist.stack.slice(0, navHist.idx + 1);
    navHist.stack.push(view);
    navHist.idx = navHist.stack.length - 1;
  }
  $$("nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === view.kind));
  $$(".pl").forEach((p) => p.classList.toggle("active", view.kind === "playlist" && p.dataset.id === view.id));
  render(view);
  syncNavButtons();
}
function goBack() { if (navHist.idx > 0) go(navHist.stack[--navHist.idx], false); }
function goForward() { if (navHist.idx < navHist.stack.length - 1) go(navHist.stack[++navHist.idx], false); }
function syncNavButtons() {
  $("nav-back").classList.toggle("disabled", navHist.idx <= 0);
  $("nav-fwd").classList.toggle("disabled", navHist.idx >= navHist.stack.length - 1);
}
// Bind on pointerdown as well as click: the title bar is a window-drag region, and on some
// setups the click never arrives for buttons inside it.
// On a phone (the website added to the home screen) the menu slides over the page instead.
const isPhone = () => !!window.AURA_WEB && matchMedia("(max-width: 760px)").matches;
const toggleSide = () => $("app").classList.toggle(isPhone() ? "side-open" : "no-side");
for (const [id, fn] of [["nav-back", goBack], ["nav-fwd", goForward], ["toggle-side", toggleSide]]) {
  const b = $(id);
  b.onclick = null;
  b.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    invoke("report", { msg: `ui: ${id} pressed` }).catch(() => {});
    fn();
  });
}
// Phone: how much of the bottom the player and tab bar take, so the More sheet, popups and
// lyrics sit right above them on any phone (web.css reads --below).
function measureBelow() {
  if (!isPhone()) return;
  const h = document.querySelector(".player").offsetHeight + $("tabbar").offsetHeight;
  document.documentElement.style.setProperty("--below", `${h}px`);
}
addEventListener("resize", measureBelow);
new ResizeObserver(measureBelow).observe(document.querySelector(".player"));
// Phone tab bar: Search jumps to the search box, More opens the full menu (all pages and
// playlists). Home, Liked and Wrapped are ordinary nav links.
$("tab-search").onclick = () => { $("app").classList.remove("side-open"); $("search").focus(); };
$("tab-more").onclick = (e) => { e.stopPropagation(); $("app").classList.toggle("side-open"); };
// Phone: picking a page or playlist in the slide-over menu, or tapping beside it, closes it;
// tapping the song in the player opens the full-screen lyrics.
document.addEventListener("click", (e) => {
  if (!isPhone()) return;
  if ($("app").classList.contains("side-open")) {
    const inSide = e.target.closest("#side");
    if ((inSide && e.target.closest("[data-view], .pl")) || (!inSide && !e.target.closest("#toggle-side, #tab-more"))) {
      $("app").classList.remove("side-open");
    }
  }
  if (e.target.closest(".pl-left") && !e.target.closest("button, .artist-link")) openSheet();
});

/* ---------- phone: full-screen Now Playing ---------- */
// Big cover, title, like, progress, controls, shuffle/repeat, lyrics and devices. The play,
// skip and progress controls are the ordinary ones (data-toggle/data-act/data-seek), so they
// just work; the rest mirrors the player bar while the sheet is open.
const sheetOpen = () => !$("np-sheet").classList.contains("hidden");
function syncSheet() {
  if (!sheetOpen()) return;
  $("sheet-title").textContent = $("pb-title").textContent;
  $("sheet-artist").textContent = $("pb-artist").textContent;
  if (current.cover && $("sheet-cover").src !== current.cover) {
    $("sheet-cover").src = current.cover;
    $("sheet-bg").style.backgroundImage = `url("${current.cover}")`;
  }
  $("sheet-like").classList.toggle("liked", $("like").classList.contains("liked"));
  $("sheet-shuffle").classList.toggle("on", $("shuffle").classList.contains("on"));
  $("sheet-repeat").classList.toggle("on", $("repeat").classList.contains("on"));
  $("sheet-repeat").querySelector("i").textContent = $("repeat").querySelector("i").textContent;
}
function openSheet() {
  $("np-sheet").classList.remove("hidden", "closing");
  $("np-sheet").style.transform = "";
  syncSheet();
  updateWakeLock();
}
function closeSheet() {
  if (!sheetOpen()) return;
  $("np-sheet").classList.add("closing");
  setTimeout(() => { $("np-sheet").classList.add("hidden"); $("np-sheet").classList.remove("closing"); $("np-sheet").style.transform = ""; updateWakeLock(); }, 220);
}
// follow the player bar (new song, like, shuffle, repeat) while the sheet is open
new MutationObserver(syncSheet).observe(document.querySelector(".player"), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class"] });
$("sheet-close").onclick = closeSheet;
$("sheet-like").onclick = () => $("like").click();
$("sheet-shuffle").onclick = () => $("shuffle").click();
$("sheet-repeat").onclick = () => $("repeat").click();
$("sheet-queue").onclick = () => { closeSheet(); go({ kind: "queue" }); };
$("sheet-lyrics").onclick = () => { closeSheet(); showLyrics(true); };
$("sheet-devices").onclick = () => { closeSheet(); setTimeout(() => $("btn-devices").click(), 240); };

/* ---------- phone: swipes ---------- */
// Now Playing: swipe down to close. Player bar: swipe left/right to skip, up to open Now Playing.
function onSwipe(el, handler, { follow = false } = {}) {
  let x0 = 0, y0 = 0, t0 = 0, active = false;
  el.addEventListener("touchstart", (e) => {
    if (e.target.closest("[data-seek], input")) return; // dragging the progress bar isn't a swipe
    const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); active = true;
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (!active || !follow) return;
    const dy = e.touches[0].clientY - y0;
    if (dy > 0) el.style.transform = `translateY(${dy}px)`; // the sheet follows your finger down
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!active) return;
    active = false;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0, fast = Date.now() - t0 < 600;
    if (!handler(dx, dy, fast) && follow) el.style.transform = "";
  });
}
onSwipe($("np-sheet"), (dx, dy) => { if (dy > 110 && Math.abs(dx) < dy) { closeSheet(); return true; } return false; }, { follow: true });
onSwipe(document.querySelector(".player"), (dx, dy, fast) => {
  if (!isPhone() || !fast) return false;
  if (Math.abs(dx) > 60 && Math.abs(dy) < 40) { skip(dx < 0 ? "next" : "prev"); return true; }
  if (dy < -50 && Math.abs(dx) < 40) { openSheet(); return true; }
  return false;
});

/* ---------- phone: long-press a song for its menu (right-click on a computer) ---------- */
let pressTimer = null, pressed = false;
document.addEventListener("touchstart", (e) => {
  const el = e.target.closest("[data-uri]");
  if (!el || !isPhone()) return;
  const t = e.touches[0];
  pressed = false;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { pressed = true; openCtx(el.dataset.uri, t.clientX, t.clientY); }, 500);
}, { passive: true });
for (const ev of ["touchmove", "touchend", "touchcancel"]) document.addEventListener(ev, () => clearTimeout(pressTimer), { passive: true });
// the tap that ends a long-press must not also play the song
document.addEventListener("click", (e) => { if (pressed) { pressed = false; e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------- phone: keep the screen on while Now Playing or the lyrics are open ---------- */
let wakeLock = null;
async function updateWakeLock() {
  const want = isPhone() && document.visibilityState === "visible" && (sheetOpen() || !$("lyrics-view").classList.contains("hidden"));
  try {
    if (want && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; }
}
document.addEventListener("visibilitychange", updateWakeLock); // the lock ends when you leave the app
// Mouse side buttons and Alt+arrows navigate too.
document.addEventListener("mouseup", (e) => { if (e.button === 3) goBack(); if (e.button === 4) goForward(); });
document.addEventListener("keydown", (e) => {
  if (e.altKey && e.key === "ArrowLeft") goBack();
  if (e.altKey && e.key === "ArrowRight") goForward();
});
$$("nav a").forEach((a) => (a.onclick = () => go({ kind: a.dataset.view })));
$$("[data-view-btn]").forEach((b) => (b.onclick = () => go({ kind: b.dataset.viewBtn })));

const trackCache = new Map(); // uri -> track, so Up next can show songs added from any list
const normalize = (items) => items.map((i) => i.track ?? i.item ?? i)
  .filter((t) => t && t.name && t.type !== "episode")
  .map((t) => (trackCache.set(trackUri(t), t), t));

async function render(view) {
  const el = $("view");
  el.onclick = null; // a page's own click handler shouldn't leak into the next page
  el.innerHTML = `<div class="empty">Loading…</div>`;
  // if Spotify never answers, offer a retry instead of "Loading…" forever
  const loading = el.firstElementChild;
  setTimeout(() => {
    if (!loading.isConnected) return; // the page loaded (or you went elsewhere)
    loading.innerHTML = `Spotify isn't answering right now. <button class="pill" id="retry-view">Try again</button>`;
    $("retry-view").onclick = () => render(view);
  }, 25000);
  el.scrollTop = 0;
  try {
    // `await` matters: without it a page's error escaped this try, and you got "Spotify isn't
    // answering" after 25 s instead of the real reason
    if (view.kind === "home") return await renderHome(el);
    if (view.kind === "tiktok") return renderTikTok(el);
    if (view.kind === "listen") return renderListen(el);
    if (view.kind === "queue") return await renderQueue(el);
    if (view.kind === "stats") return await renderStats(el, view.range ?? "short_term");
    if (view.kind === "history") return await renderHistory(el);
    if (view.kind === "wrapped") return await renderWrapped(el, view.range ?? "week");
    if (view.kind === "artist") return await renderArtist(el, view.id);
    if (view.kind === "album") return await renderAlbum(el, view.id);
    if (view.kind === "search") {
      const r = await invoke("search", { query: view.q });
      trackView(el, "SEARCH", `“${view.q}”`, normalize(r.tracks?.items || []));
      insertArtistsAlbums(el, r);
      return await appendLyricHits(el, view.q);
    }
    const titles = { liked: ["LIBRARY", "Liked Songs"], recent: ["HISTORY", "Recently Played"], top: ["MADE FOR YOU", "Your Top Tracks"] };
    const [eyebrow, title] = view.kind === "playlist" ? ["PLAYLIST", view.name] : titles[view.kind];
    const page = await invoke("library", { kind: view.kind, id: view.id ?? null });
    let tracks = normalize(page.items || []);
    if (view.kind === "recent") {
      const seen = new Set();
      tracks = tracks.filter((t) => !seen.has(t.id) && seen.add(t.id));
    }
    trackView(el, eyebrow, title, tracks);
  } catch (e) {
    if (String(e).includes("NOT_OWNER")) return followedPlaylistView(el, view);
    // Spotify's "bad request" / "not found": say it plainly instead of showing the raw answer
    const msg = /\b(400|404)\b|invalid id|non existing id/i.test(String(e))
      ? "Spotify doesn't have a page for this." : String(e);
    el.innerHTML = `<div class="empty">${esc(msg)}</div>`;
  }
}

/** Followed playlists can be played but Spotify won't let apps list their songs. */
function followedPlaylistView(el, view) {
  viewTracks = [];
  const p = playlistCache.find((x) => x.id === view.id);
  el.innerHTML = `
    <div class="view-head">
      <div class="eyebrow">PLAYLIST · ${esc(p?.owner?.display_name ?? "")}</div><h1>${esc(view.name)}</h1>
      <div class="view-actions"><button class="big-play" id="play-all">${icon("play")}</button></div>
    </div>
    <div class="followed">
      ${p?.images?.length ? `<img src="${esc(imgOf(p.images))}" alt="">` : ""}
      <p>Spotify only lets apps show the songs in playlists you own. You can still play this one: press play and the songs will show up in the player and the queue.</p>
    </div>`;
  $("play-all").onclick = () => withDevice(() => invoke("play_playlist", { id: view.id })).then(() => setTimeout(refresh, 600));
}

/** "Good morning" and friends, by the time of day, plus a matching line for the welcome screen. */
function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return { hi: "Up late", sub: "The night is yours. Let's find something good." };
  if (h < 12) return { hi: "Good morning", sub: "Ready to start the day with some music?" };
  if (h < 18) return { hi: "Good afternoon", sub: "Hope your day is going well." };
  return { hi: "Good evening", sub: "Time to sit back and unwind." };
}
/** First name from the Spotify profile ("adam smith" → "Adam"), or "" if there isn't one. */
function firstName(profile) {
  const n = (profile?.display_name ?? "").trim().split(/\s+/)[0] ?? "";
  return n ? n[0].toUpperCase() + n.slice(1) : "";
}

async function renderHome(el) {
  const greet = greeting().hi;
  const [recent, top] = await Promise.all([
    invoke("library", { kind: "recent" }).catch(() => ({ items: [] })),
    invoke("library", { kind: "top" }).catch(() => ({ items: [] })),
  ]);
  const tile = (t) => `<div class="tile" data-uri="${esc(trackUri(t))}">
      <img src="${esc(t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url ?? "")}">
      <b>${esc(t.name)}</b><span>${esc(artists(t))}</span></div>`;
  const dedupe = (list) => { const s = new Set(); return list.filter((t) => !s.has(t.id) && s.add(t.id)); };
  const r = dedupe(normalize(recent.items || [])).slice(0, 12);
  const tp = normalize(top.items || []).slice(0, 12);
  el.innerHTML = `
    <div class="view-head"><div class="eyebrow">HOME</div><h1>${greet}${firstName(me) ? ", " + esc(firstName(me)) : ""}</h1></div>
    <h3 class="sub-head">Jump back in</h3><div class="grid" data-list="r">${r.map(tile).join("")}</div>
    <h3 class="sub-head">On repeat</h3><div class="grid" data-list="t">${tp.map(tile).join("")}</div>
    <h3 class="sub-head">Your playlists</h3><div class="grid" id="home-pl">${playlistCache.map((p) =>
      `<div class="tile" data-pl="${esc(p.id)}"><img src="${esc(imgOf(p.images))}" loading="lazy"><b>${esc(p.name)}</b><span>${esc(p.owner?.display_name ?? "")}</span></div>`).join("")}</div>`;
  el.querySelectorAll("[data-list]").forEach((g) => {
    const list = g.dataset.list === "r" ? r : tp;
    g.onclick = (e) => {
      const tile = e.target.closest("[data-uri]");
      if (tile) playList(list, tile.dataset.uri);
    };
  });
  $("home-pl").onclick = (e) => {
    const t = e.target.closest("[data-pl]");
    const p = t && playlistCache.find((x) => x.id === t.dataset.pl);
    if (p) go({ kind: "playlist", id: p.id, name: p.name });
  };
}

let viewIsSearch = false;
function trackView(el, eyebrow, title, tracks) {
  viewTracks = tracks;
  viewIsSearch = eyebrow === "SEARCH";
  el.innerHTML = `
    <div class="view-head">
      <div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1>
      <div class="view-actions">
        <button class="big-play" id="play-all">${icon("play")}</button>
        <label class="filter">${icon("search")}<input id="filter" placeholder="Filter" /></label>
      </div>
    </div>
    ${tracks.length ? `<table class="tracks">
      <thead><tr><th>#</th><th>TITLE</th><th>ALBUM</th><th class="plays-col">PLAYS</th><th>${icon("clock").replace("<svg>", '<svg style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2">')}</th></tr></thead>
      <tbody>${tracks.map((t, i) => `
        <tr class="trow" data-uri="${esc(trackUri(t))}" data-name="${esc((t.name + " " + artists(t) + " " + (t.album?.name ?? "")).toLowerCase())}">
          <td class="num"><span>${i + 1}</span></td>
          <td class="title"><div class="t-cell"><img src="${esc(t.album?.images?.at(-1)?.url ?? "")}" loading="lazy"><div>
            <b>${t.explicit ? '<span class="explicit">E</span>' : ""}${esc(t.name)}</b><span>${artistLinks(t)}</span></div></div></td>
          <td class="album-cell">${esc(t.album?.name ?? "")}</td>
          <td class="plays-col muted">${playsOf(trackUri(t)) || ""}</td>
          <td class="muted">${fmt(durOf(t))}</td>
        </tr>`).join("")}</tbody></table>` : `<div class="empty">Nothing here yet.</div>`}`;
  $("play-all").onclick = () => tracks.length && playList(tracks, null);
  el.querySelector("tbody")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-artist]")) return; // an artist name opens their page instead
    const row = e.target.closest("tr.trow");
    // Search results aren't a playlist: play only the clicked song.
    if (row) playList(eyebrow === "SEARCH" ? [{ uri: row.dataset.uri }] : viewTracks, row.dataset.uri);
  });
  $("filter").oninput = (e) => {
    const q = e.target.value.toLowerCase();
    el.querySelectorAll("tr.trow").forEach((r) => r.classList.toggle("hidden", !r.dataset.name.includes(q)));
  };
  markPlaying();
}

function markPlaying() {
  $$("tr.trow").forEach((r) => {
    if (!r.dataset.uri) return; // TikTok rows: ttSync marks those
    const on = r.dataset.uri === current.uri;
    r.classList.toggle("playing", on);
    r.classList.toggle("paused", on && !current.playing);
    const num = r.querySelector(".num");
    if (on && !num.querySelector(".eq")) num.innerHTML = `<span><span class="eq"><i></i><i></i><i></i></span></span>`;
    if (!on && num.querySelector(".eq")) num.innerHTML = `<span>${[...r.parentNode.children].indexOf(r) + 1}</span>`;
  });
}

const lastPlay = { uris: [] };
async function playList(tracks, startUri) {
  ttStop(); // a Spotify song takes over from a TikTok sound
  laStop();
  // Spotify takes a limited list per play request: send the 100 songs starting at the clicked one
  const all = tracks.map(trackUri);
  const from = Math.max(0, startUri ? all.indexOf(startUri) : 0);
  const uris = all.slice(from, from + 100);
  if (startUri && !uris.includes(startUri)) uris.unshift(startUri);
  lastPlay.uris = uris;
  await pickDeviceFor(startUri ?? uris[0]);
  await withFade(() => withDevice(() => invoke("play_uris", { uris, start: startUri })));
  setTimeout(refresh, 500);
}

/* Songs the Edge player has failed on are remembered, so they go straight to the Spotify app
   next time. Everything else goes back to Aura's own player, even after an earlier failure. */
let edgeBad = new Set();
try { edgeBad = new Set(JSON.parse(localStorage.getItem("aura.edgeBad") || "[]")); } catch {}
function markEdgeBad(uri) {
  edgeBad.add(uri);
  try { localStorage.setItem("aura.edgeBad", JSON.stringify([...edgeBad].slice(-2000))); } catch {}
}

/** Before playing: choose Aura's player or the Spotify app for this song. */
async function pickDeviceFor(uri) {
  if (!S.edgePlayer || !uri) return;
  const list = await invoke("devices").catch(() => []);
  const aura = ownDevice(list);
  const app = list.find((d) => d.name !== "Aura");
  const active = list.find((d) => d.is_active);
  if (edgeBad.has(uri)) {
    edgeHandedOff = true; // this song can't play in Aura's player
    if (app && active?.id !== app.id) await invoke("transfer", { deviceId: app.id, play: false }).catch(() => {});
    return;
  }
  edgeHandedOff = false;
  if (aura && active?.id !== aura.id) await invoke("transfer", { deviceId: aura.id, play: false }).catch(() => {});
}

const isNoDevice = (e) => /no active device|NO_ACTIVE_DEVICE|404/i.test(String(e));

/** Runs a playback action; if no device exists, opens the Spotify app and retries on it. */
let lastAction = 0; // when you last did something; Aura checks Spotify more often right after
function pollDelay() {
  // Aura's own player reports changes itself: only check with Spotify now and then
  if (Date.now() - edgeLiveAt < 120000) return 60000;
  if (Date.now() - lastAction < 8000) return 2000;
  if (document.hidden) return 60000;
  if (!current.playing) return 30000;
  const pos = current.pos + (performance.now() - current.at);
  const left = current.dur - pos;
  if (left < 8000) return 2000; // catch the next song starting
  return Math.min(15000, Math.max(2000, left - 6000));
}

async function withDevice(action, following = false) {
  if (!following && !edgeBusy) laStop(); // you took over; edgeBusy: Aura retrying a song by itself
  lastAction = Date.now();
  try { return await action(); } catch (e) {
    if (isServerHiccup(e)) {
      await new Promise((r) => setTimeout(r, 800));
      try { return await action(); } catch (e2) { if (!isNoDevice(e2)) { playbackError(e2); return; } }
    } else if (!isNoDevice(e)) { playbackError(e); return; }
  }
  // Prefer Aura's own player; only fall back to the Spotify app when it isn't available.
  const own = edgeHandedOff ? null : web.ready ? web.deviceId : ownDevice(await invoke("devices").catch(() => []))?.id;
  if (own) {
    await invoke("transfer", { deviceId: own }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    try { return await action(); } catch (e) { if (!isNoDevice(e)) { playbackError(e); return; } }
  }
  toast(window.AURA_MOBILE ? "Opening the Spotify app… start any song there, then come back to Aura." : "Opening Spotify in the background…");
  await invoke("open_spotify").catch(() => {});
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const list = await invoke("devices").catch(() => []);
    const dev = list.find((d) => d.name !== "Aura") ?? ownDevice(list);
    if (!dev) continue;
    await invoke("transfer", { deviceId: dev.id }).catch(() => {});
    await new Promise((r) => setTimeout(r, 800));
    try { await action(); $("toast").classList.add("hidden"); return; } catch (e) { if (!isNoDevice(e)) { playbackError(e); return; } }
  }
  toast("Couldn't find a Spotify device. Open the Spotify app and try again.");
}

/* search: Ctrl K */
let searchTimer;
$("search").oninput = (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (q) searchTimer = setTimeout(() => go({ kind: "search", q }), 350);
};
$("search").onkeydown = (e) => {
  const q = e.target.value.trim();
  if (e.key === "Enter" && q) { clearTimeout(searchTimer); go({ kind: "search", q }); }
};
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === "k") { e.preventDefault(); $("search").focus(); $("search").select(); }
  if (e.key === "Escape") { $("settings-backdrop").classList.add("hidden"); showLyrics(false); hideCtx(); }
  shortcuts(e);
  if (e.code === "Space" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); togglePlay(); }
});

/* ================= sidebar data ================= */

let me = null;
let playlistCache = [];

async function loadSidebar() {
  me = await invoke("me").catch(() => null);
  if (me) {
    $("username").textContent = me.display_name ?? me.id;
    $("avatar").src = me.images?.at(-1)?.url ?? ""; // smallest: it's shown tiny
    // `product` is no longer returned for new development-mode apps (Feb 2026)
    $("acct-info").textContent = [me.display_name ?? me.id, me.product].filter(Boolean).join(" · ");
  }
  const page = await invoke("playlists").catch(() => ({ items: [] }));
  playlistCache = page.items || [];
  $("pl-count").textContent = playlistCache.length;
  $("playlists").innerHTML = playlistCache.map((p) => `
    <div class="pl" data-id="${esc(p.id)}">
      ${p.images?.length ? `<img src="${esc(p.images.at(-1).url)}">` : `<div class="ph"></div>`}
      <div><b>${esc(p.name)}</b><span>${esc(p.owner?.display_name ?? "")}</span></div>
    </div>`).join("");
  $$(".pl").forEach((el) => (el.onclick = () => {
    const p = playlistCache.find((x) => x.id === el.dataset.id);
    go({ kind: "playlist", id: p.id, name: p.name });
  }));
}

$("signout").onclick = async () => {
  await invoke("sign_out").catch(() => {});
  location.reload(); // back to the Connect Spotify screen with a clean state
};
$("logout").onclick = () => $("settings-backdrop").classList.remove("hidden");

/* ================= playback ================= */

const current = { uri: null, id: null, playing: false, pos: 0, dur: 0, cover: null, shuffle: false, repeat: "off", liked: false, at: 0 };
let lyricLines = [];

/*
 * Development-mode apps share one request quota per developer account (July 2026), so poll
 * gently, slow down while the window is hidden, and pause when Spotify says "too many requests".
 */
let pauseUntil = 0;
function backOff(e) {
  const m = String(e).match(/RATE_LIMITED (\d+)/);
  if (!m) return;
  pauseUntil = Date.now() + Math.max(5, +m[1]) * 1000;
  reportLog(`rate limited, pausing ${m[1]}s`);
  showRateLimit(+m[1]);
}

/** A long block (the daily quota ran out) gets a banner saying how long, instead of silence. */
function showRateLimit(secs) {
  if (secs < 120 || $("ratelimit-bar")) return;
  const until = new Date(Date.now() + secs * 1000);
  const bar = document.createElement("div");
  bar.className = "resume-bar";
  bar.id = "ratelimit-bar";
  bar.innerHTML = `<span>⏳ Spotify has paused Aura's requests until <b>${until.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</b>
    (too many requests today). Music already playing keeps going.</span><button class="ic" id="ratelimit-x">${icon("x")}</button>`;
  $("app").append(bar);
  $("ratelimit-x").onclick = () => bar.remove();
  setTimeout(() => bar.remove(), secs * 1000);
}

async function refresh() {
  let ctx;
  if (Date.now() < pauseUntil) return;
  if (TT?.active) return; // a TikTok sound owns the player right now
  try { ctx = await invoke("now_playing"); } catch (e) { backOff(e); return; }
  if (!ctx || !ctx.item) return;
  const t = ctx.item;
  const uri = trackUri(t);
  current.playing = ctx.is_playing;
  current.pos = ctx.progress_ms ?? ctx.progress ?? 0;
  current.dur = durOf(t);
  current.at = performance.now();
  current.shuffle = ctx.shuffle_state;
  current.repeat = ctx.repeat_state ?? "off";

  if (uri !== current.uri) {
    current.uri = uri;
    current.id = t.id;
    current.cover = t.album?.images?.[0]?.url ?? null;
    onTrackChange(t);
  }
  $$("[data-toggle]").forEach((b) => (b.innerHTML = icon(current.playing ? "pause" : "play")));
  $("shuffle").classList.toggle("on", !!current.shuffle);
  $("repeat").classList.toggle("on", current.repeat !== "off");
  $("repeat").querySelector("i").textContent = current.repeat === "track" ? "1" : "";
  if (ctx.device && document.activeElement !== $("volume")) {
    $("volume").value = ctx.device.volume_percent ?? 50;
    paintRange($("volume"));
  }
  markPlaying();
}

function onTrackChange(t) {
  onTrackChangeExtras(t);
  const sub = `${artists(t)} — ${t.album?.name ?? ""}`;
  $("np-title").textContent = $("pb-title").textContent = $("mini-title").textContent = t.name;
  $("np-sub").innerHTML = `${artistLinks(t)} — ${esc(t.album?.name ?? "")}`; // same text as `sub`, artists clickable
  $("pb-artist").innerHTML = artistLinks(t);
  $("mini-artist").textContent = artists(t);
  $("lv-title").textContent = t.name;
  $("lv-artist").textContent = artists(t);
  $("lv-bg").style.backgroundImage = current.cover ? `url("${current.cover}")` : "";
  for (const id of ["np-cover", "pb-cover", "mini-cover", "lv-cover"]) $(id).src = current.cover ?? "";
  if (current.cover) extractAccent(current.cover);
  applyBackground();
  invoke("is_liked", { id: String(t.id) }).then((v) => { current.liked = v; $("like").classList.toggle("liked", v); }).catch(() => {});
  loadLyrics(t);
}

/** Smooth progress between polls: every frame while the window shows. */
function tick() {
  tickOnce();
  requestAnimationFrame(tick);
}
/** One step of progress, lyrics, widget updates, fades and Up next. Animation frames stop while
 *  the window is minimized, so then Aura's backend ticks it instead (twice a second); otherwise
 *  the widget froze and Up next didn't move on while Aura was minimized. */
function tickOnce() {
  if (TT?.active) {
    const pos = TT.audio.currentTime * 1000, dur = (TT.audio.duration || 0) * 1000;
    $$("[data-bar]").forEach((b) => (b.style.width = `${dur ? (pos / dur) * 100 : 0}%`));
    $$("[data-pos]").forEach((x) => (x.textContent = fmt(pos)));
    $$("[data-dur]").forEach((x) => (x.textContent = fmt(dur)));
    const heardAt = pos - ttFxDelay() * 1000;
    syncLyrics(heardAt);
    karaokeTick(heardAt);
    if (S.discord && !TT.audio.paused && Date.now() - discordSentAt > 4200 && discordLyric() !== discordLine) updateDiscord();
    return;
  }
  const pos = Math.min(current.dur, current.pos + (current.playing ? performance.now() - current.at : 0));
  const pct = current.dur ? (pos / current.dur) * 100 : 0;
  $$("[data-bar]").forEach((b) => (b.style.width = `${pct}%`));
  $$("[data-pos]").forEach((s) => (s.textContent = fmt(pos)));
  $$("[data-dur]").forEach((s) => (s.textContent = fmt(current.dur)));
  // Aura's position estimate trails the audio a little (network delay), so lyrics run early.
  syncLyrics(pos + (S.lyricsOffset ?? 400));
  tickExtras(pos);
}

function togglePlay() {
  if (TT?.active) return void (TT.audio.paused ? TT.audio.play() : TT.audio.pause());
  current.playing = !current.playing;
  current.pos += 0; current.at = performance.now();
  const action = current.playing ? "play" : "pause";
  withDevice(() => invoke("control", { action })).then(() => setTimeout(refresh, 300));
}
$$("[data-toggle]").forEach((b) => (b.onclick = togglePlay));
$$("[data-act]").forEach((b) => (b.onclick = () => skip(b.dataset.act)));
$$("[data-seek]").forEach((bar) => (bar.onclick = (e) => {
  const r = bar.getBoundingClientRect();
  if (TT?.active) return void (TT.audio.currentTime = ((e.clientX - r.left) / r.width) * (TT.audio.duration || 0));
  const ms = Math.round(((e.clientX - r.left) / r.width) * current.dur);
  current.pos = ms; current.at = performance.now();
  call("seek", { ms }).catch(() => {});
}));
$("shuffle").onclick = () => TT?.active ? (TT.shuffle = !TT.shuffle, ttSync()) : call("shuffle", { on: !current.shuffle }).then(refresh).catch(() => {});
$("repeat").onclick = () => {
  if (TT?.active) return (TT.repeat = !TT.repeat, ttSync());
  const next = { off: "context", context: "track", track: "off" }[current.repeat] ?? "off";
  call("repeat", { mode: next }).then(refresh).catch(() => {});
};
$("like").onclick = () => {
  if (!current.id) return;
  const on = !current.liked;
  call("set_liked", { id: String(current.id), on }).then(() => { current.liked = on; $("like").classList.toggle("liked", on); }).catch(() => {});
};

let volTimer;
$("volume").oninput = (e) => {
  paintRange(e.target);
  clearTimeout(volTimer);
  volTimer = setTimeout(() => call("set_volume", { percent: +e.target.value }).catch(() => {}), 200);
};

/* devices popover */
$("btn-devices").onclick = async (e) => {
  e.stopPropagation();
  const pop = $("devices");
  if (!pop.classList.toggle("hidden")) {
    pop.innerHTML = `<h4>CONNECT TO A DEVICE</h4><div class="dev"><small>Loading…</small></div>`;
    const all = await invoke("devices").catch(() => []);
    const mine = ownDevice(all);
    // only the live Aura player; older ones linger in Spotify's list for a while after restarts
    const list = all.filter((d) => d.name !== "Aura" || d === mine);
    pop.innerHTML = `<h4>CONNECT TO A DEVICE</h4>` + (list.length
      ? list.map((d) => `<div class="dev ${d.is_active ? "active" : ""}" data-id="${esc(d.id)}">${esc(d === mine ? "Aura (this PC)" : d.name)}<small>${esc(d._type ?? d.type ?? "")}</small></div>`).join("")
      : `<div class="dev"><small>No devices. Open Spotify on your PC or phone.</small></div>`);
    pop.querySelectorAll("[data-id]").forEach((d) => (d.onclick = () =>
      call("transfer", { deviceId: d.dataset.id }).then(() => { pop.classList.add("hidden"); setTimeout(refresh, 600); }).catch(() => {})));
  }
};
document.addEventListener("click", (e) => { if (!e.target.closest(".pop-wrap")) $("devices").classList.add("hidden"); });

/* ================= lyrics ================= */

/** Everywhere lyrics show; the TikTok page has a box of its own while a sound plays. */
const lyricBoxes = () => [$("lyrics"), $("mini-lyrics"), $("lv-lyrics"), TT?.active && $("tt-lyrics")].filter(Boolean);

/** Puts lyrics on screen: the timed `lyricLines`, or `other` when there are none. */
function paintLyrics(other) {
  const html = lyricLines.length ? lyricLines.map((l, i) => `<p data-i="${i}">${esc(l.text)}</p>`).join("") : other;
  lyricBoxes().forEach((b) => {
    b.innerHTML = html;
    b.style.paddingTop = lyricLines.length ? "" : "8px";
    b.onclick = (e) => {
      const i = e.target.closest("p")?.dataset.i;
      if (i == null) return;
      const ms = Math.round(lyricLines[i].t);
      if (TT?.active) return void (TT.audio.currentTime = ms / 1000);
      current.pos = ms; current.at = performance.now(); call("seek", { ms }).catch(() => {});
    };
  });
  lastLine = -1;
}

async function loadLyrics(t) {
  lyricLines = [];
  lyricBoxes().forEach((b) => (b.innerHTML = ""));
  const uri = current.uri;
  const res = await invoke("lyrics", {
    artist: t.artists?.[0]?.name ?? "", title: t.name, album: t.album?.name ?? "", duration: Math.round(durOf(t) / 1000),
    uri: trackUri(t), image: t.album?.images?.at(-1)?.url ?? "",
  }).catch(() => null);
  if (uri !== current.uri) return;

  if (res?.syncedLyrics) {
    lyricLines = res.syncedLyrics.split("\n").map((l) => {
      const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
      return m && { t: (+m[1] * 60 + +m[2]) * 1000, text: m[3] || "♪" };
    }).filter(Boolean);
  }
  paintLyrics(res?.plainLyrics
    ? res.plainLyrics.split("\n").map((l) => `<p class="past">${esc(l) || "&nbsp;"}</p>`).join("")
    : `<p class="none">${res?.instrumental ? "♪ Instrumental" : "No lyrics found for this track."}</p>`);
}

let lastLine = -1;
function syncLyrics(pos) {
  if (!lyricLines.length) return;
  let i = lyricLines.findIndex((l) => l.t > pos + 250) - 1;
  if (i === -2) i = lyricLines.length - 1;
  if (i === lastLine) return;
  lastLine = i;
  for (const box of lyricBoxes()) {
    box.querySelectorAll("p").forEach((p, j) => {
      p.classList.toggle("active", j === i);
      p.classList.toggle("past", j < i);
    });
    const el = box.querySelector(`p[data-i="${i}"]`);
    if (el && box.offsetParent) box.scrollTop = el.offsetTop - box.clientHeight * 0.38;
  }
}

/* ================= boot ================= */

/** A few short facts for the welcome screen from Aura's own play history: listening time
 *  yesterday (or today so far), this week's top artist and the day streak. */
async function welcomeStats() {
  const { history = [], tracks = {} } = (await invoke("play_history").catch(() => null)) ?? {};
  if (!history.length) return [];
  const now = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
  const today = dayKey(now), yesterday = dayKey(y), weekAgo = now - 7 * 86400000;
  const fmtTime = (ms) => {
    const m = Math.round(ms / 60000), h = Math.floor(m / 60);
    return h ? `${h} h ${m % 60} min` : `${m} min`;
  };
  let msYesterday = 0, msToday = 0;
  const artistPlays = new Map(), days = new Set();
  for (const p of history) {
    const d = new Date(p.at), k = dayKey(d), t = tracks[p.uri];
    days.add(k);
    if (k === yesterday) msYesterday += t?.duration_ms || 0;
    if (k === today) msToday += t?.duration_ms || 0;
    const artist = t?.artists?.split(", ")[0];
    if (artist && d >= weekAgo) artistPlays.set(artist, (artistPlays.get(artist) ?? 0) + 1);
  }
  const out = [];
  if (msYesterday >= 60000) out.push(`🎧 ${fmtTime(msYesterday)} yesterday`);
  else if (msToday >= 60000) out.push(`🎧 ${fmtTime(msToday)} today so far`);
  const top = [...artistPlays].sort((a, b) => b[1] - a[1])[0];
  if (top) out.push(`⭐ Top artist this week: ${top[0]}`);
  const streak = streaks([...days]).current;
  if (streak >= 2) out.push(`🔥 ${streak}-day streak`);
  return out;
}

/** A short "Good morning, Adam / Welcome back" screen when Aura opens. Click to skip. */
async function showWelcome(profileLoaded) {
  if (!S.welcome) return;
  const w = $("welcome"), g = greeting();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  $("welcome-hi").textContent = g.hi;
  $("welcome-sub").textContent = g.sub;
  $("welcome-avatar").classList.add("hidden");
  $("welcome-stats").innerHTML = "";
  w.classList.remove("hidden", "out");
  const statsLoaded = welcomeStats().catch(() => []);
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    w.classList.add("out");
    setTimeout(() => w.classList.add("hidden"), 700);
  };
  w.onclick = close;
  // the name comes from Spotify; don't hold the screen up for long if it's slow
  await Promise.race([profileLoaded, wait(2500)]);
  const name = firstName(me);
  if (name) $("welcome-hi").textContent = `${g.hi}, ${name}`;
  const pic = me?.images?.[0]?.url;
  if (pic) { $("welcome-avatar").src = pic; $("welcome-avatar").classList.remove("hidden"); }
  const stats = await Promise.race([statsLoaded, wait(800).then(() => [])]);
  $("welcome-stats").innerHTML = stats.map((s, i) => `<span style="animation-delay:${0.15 + i * 0.15}s">${esc(s)}</span>`).join("");
  await wait(stats.length ? 3400 : 2200); // a little longer when there's something to read
  close();
}

let entered = false;
function enterApp() {
  $("login").classList.add("hidden");
  $("app").classList.remove("hidden");
  // signed in again after the sign-in was lost: everything below is already running
  if (entered) {
    $("login-msg").textContent = "";
    loadSidebar().then(() => go({ kind: "home" }));
    refresh();
    return;
  }
  entered = true;
  laConnect();
  syncSoon(4000);
  const profileLoaded = loadSidebar();
  showWelcome(profileLoaded);
  profileLoaded.then(() => go({ kind: "home" }));
  refresh();
  // Ask Spotify what's playing only when something can have changed: the progress bar runs on
  // its own in between. Often right after you act or near a song's end, rarely otherwise.
  let lastPoll = 0;
  setInterval(() => {
    if (Date.now() - lastPoll >= pollDelay()) { lastPoll = Date.now(); refresh(); }
  }, 1000);
  // On the website the browser plays Spotify itself; the desktop app uses a hidden Edge window.
  // (not on phones: Spotify's web player doesn't run there, music plays in the Spotify app)
  if (window.AURA_WEB) { if (!window.AURA_MOBILE) startWebPlayer(); }
  else if (S.edgePlayer) startEdgePlayer();
  requestAnimationFrame(tick);
}

$("connect").onclick = async () => {
  $("login-msg").textContent = "Finish signing in in your browser…";
  try {
    const m = await invoke("login");
    if (m.product && m.product !== "premium") toast("Heads up: playback control needs Spotify Premium.");
    enterApp();
  } catch (e) {
    $("login-msg").textContent = String(e);
  }
};

buildSettings();
applySettings();
invoke("set_material", { kind: S.material }).catch(() => {});
invoke("set_autostart", { on: S.autostart }).catch(() => {});
invoke("restore_session").then((ok) => ok && enterApp()).catch(() => {});

/* ================= extras: lyrics view, mute, menu, shortcuts ================= */

function showLyrics(on = $("lyrics-view").classList.contains("hidden")) {
  $("lyrics-view").classList.toggle("hidden", !on);
  $("btn-lyrics").classList.toggle("on", on);
  lastLine = -1; // force a scroll to the current line
  updateWakeLock(); // phones keep the screen on while the lyrics show
}
$("btn-lyrics").onclick = () => showLyrics();
$("lv-close").onclick = () => showLyrics(false);

let volBeforeMute = null;
function toggleMute() {
  if (TT?.active) { TT.audio.muted = !TT.audio.muted; return ttVolUI(); }
  const v = $("volume");
  if (volBeforeMute == null) { volBeforeMute = +v.value || 50; v.value = 0; }
  else { v.value = volBeforeMute; volBeforeMute = null; }
  paintRange(v);
  $("btn-mute").classList.toggle("on", volBeforeMute != null);
  $("btn-mute").innerHTML = icon(volBeforeMute != null ? "mute" : "vol");
  call("set_volume", { percent: +v.value }).catch(() => {});
}
$("btn-mute").onclick = toggleMute;

function nudgeVolume(delta) {
  if (TT?.active) return ttVolume(TT.vol + delta);
  const v = $("volume");
  v.value = Math.max(0, Math.min(100, +v.value + delta));
  v.oninput({ target: v });
}

function seekBy(ms) {
  if (TT?.active) return void (TT.audio.currentTime = Math.max(0, TT.audio.currentTime + ms / 1000));
  const pos = Math.max(0, Math.min(current.dur, current.pos + (current.playing ? performance.now() - current.at : 0) + ms));
  current.pos = pos; current.at = performance.now();
  call("seek", { ms: Math.round(pos) }).catch(() => {});
}

function shortcuts(e) {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === "l") showLyrics();
  else if (k === "m") toggleMute();
  else if (k === "s") $("shuffle").click();
  else if (k === "r") $("repeat").click();
  else if (e.key === "ArrowRight") e.ctrlKey ? $$("[data-act=next]")[0].click() : seekBy(5000);
  else if (e.key === "ArrowLeft") e.ctrlKey ? $$("[data-act=prev]")[0].click() : seekBy(-5000);
  else if (e.key === "ArrowUp") { e.preventDefault(); nudgeVolume(5); }
  else if (e.key === "ArrowDown") { e.preventDefault(); nudgeVolume(-5); }
}

/* right-click menu on any track row or tile */
let ctxUri = null;
function hideCtx() { $("ctx").classList.add("hidden"); }
function openCtx(uri, x, y) {
  ctxUri = uri;
  const m = $("ctx");
  m.classList.remove("hidden");
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`;
}
document.addEventListener("contextmenu", (e) => {
  const el = e.target.closest("[data-uri]");
  e.preventDefault();
  if (!el) return hideCtx();
  openCtx(el.dataset.uri, e.clientX, e.clientY);
});
document.addEventListener("click", (e) => { if (!e.target.closest("#ctx")) hideCtx(); });
$("ctx").onclick = async (e) => {
  const a = e.target.dataset.ctx;
  if (!a || !ctxUri) return;
  hideCtx();
  if (a === "play") playList(viewIsSearch || !viewTracks.length ? [{ uri: ctxUri }] : viewTracks, ctxUri);
  if (a === "queue") call("add_queue", { uri: ctxUri }).then(() => toast("Added to Spotify queue")).catch(() => {});
  if (a === "upnext") addUpNext(ctxUri);
  if (a === "playlist") pickPlaylist(ctxUri, e.clientX, e.clientY);
  if (a === "like") call("set_liked", { id: ctxUri, on: true }).then(() => toast("Saved to Liked Songs")).catch(() => {});
  if (a === "copy") {
    const url = `https://open.spotify.com/track/${ctxUri.split(":").pop()}`;
    navigator.clipboard.writeText(url).then(() => toast("Link copied")).catch(() => toast(url));
  }
};

/* Clicking a button leaves it focused, so Space would also "click" it and toggle twice. */
document.addEventListener("mouseup", (e) => { if (e.target.closest("button")) document.activeElement?.blur?.(); });

/* ================= built-in player: Spotify Web Playback SDK ================= */
// Spotify's official in-browser player. It plays audio inside Aura (Widevine DRM in WebView2),
// so the Spotify desktop app is only needed as a fallback.

const web = { player: null, deviceId: null, ready: false };
const reportLog = (m) => invoke("report", { msg: `webplayer: ${m}` }).catch(() => {});

function startWebPlayer() {
  if (web.player) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    const player = new Spotify.Player({
      name: "Aura",
      getOAuthToken: (cb) => invoke("web_token").then(cb).catch((e) => reportLog(`token error ${e}`)),
      volume: 0.7,
    });
    for (const ev of ["initialization_error", "authentication_error", "account_error"]) {
      player.addListener(ev, ({ message }) => {
        reportLog(`${ev}: ${message}`);
        web.ready = false;
        toast(`Built-in player: ${message}`);
      });
    }
    player.addListener("playback_error", (e) => {
      reportLog(`playback_error on ${web.lastTrack ?? "?"}: ${JSON.stringify(e)}`);
      const now = Date.now();
      web.errors = (web.errors ?? []).filter((t) => now - t < 10000).concat(now);
      if (web.errors.length >= 3) giveUpOnWebPlayer();
      else retryFailedTrack();
    });
    player.addListener("player_state_changed", (st) => {
      const t = st?.track_window?.current_track;
      if (!t) return;
      if (t.uri !== web.lastTrack) reportLog(`now ${t.name} (${t.uri}) paused=${st.paused}`);
      web.lastTrack = t.uri;
    });
    player.addListener("ready", async ({ device_id }) => {
      web.deviceId = device_id; web.ready = true;
      reportLog(`ready ${device_id}`);
      // Become the player if nothing else is playing right now.
      const list = await invoke("devices").catch(() => []);
      if (!list.some((d) => d.is_active)) await invoke("transfer", { deviceId: device_id, play: false }).catch(() => {});
    });
    player.addListener("not_ready", () => { web.ready = false; reportLog("not_ready"); });
    player.connect();
    web.player = player;
  };
  const s = document.createElement("script");
  s.src = "https://sdk.scdn.co/spotify-player.js";
  s.onerror = () => reportLog("sdk script failed to load");
  document.head.append(s);
}

/** Too many failures: drop the web player and hand the same song over to the Spotify app. */
async function giveUpOnWebPlayer() {
  if (!web.player) return;
  const uri = web.firstFailed ?? web.lastTrack;
  reportLog("too many playback errors, switching to the Spotify app");
  clearTimeout(retryTimer);
  web.ready = false;
  web.player.disconnect();
  web.player = null;
  toast("The built-in player can't play right now. Switching to the Spotify app…");
  const uris = lastPlay.uris.length ? lastPlay.uris : uri ? [uri] : [];
  if (uris.length) await withDevice(() => invoke("play_uris", { uris, start: uri && uris.includes(uri) ? uri : null }));
  else await withDevice(() => invoke("control", { action: "play" }));
}

/**
 * When a song fails, Spotify jumps to the next one. Failures come in bursts while the DRM
 * module warms up, so instead go back and replay the failed song (a few tries per song).
 */
const retries = new Map();
let retryTimer = null;
function retryFailedTrack() {
  const uri = web.lastTrack;
  if (!uri) return;
  const n = (retries.get(uri) ?? 0) + 1;
  retries.set(uri, n);
  if (n > 3) { reportLog(`giving up on ${uri}`); return; }
  clearTimeout(retryTimer);
  retryTimer = setTimeout(async () => {
    if (!lastPlay.uris.includes(uri)) return;
    reportLog(`retry ${n} for ${uri}`);
    await invoke("play_uris", { uris: lastPlay.uris, start: uri }).catch(() => {});
  }, 400 * n);
}

// Browsers only let audio start after a user gesture; unlock the SDK on the first click/key.
const unlockAudio = () => web.player?.activateElement?.();
document.addEventListener("pointerdown", unlockAudio);
document.addEventListener("keydown", unlockAudio);

/* ================= built-in player via hidden Edge window ================= */

/** Starts the off-screen Edge player and makes it the active device if nothing else plays. */
async function startEdgePlayer() {
  try { await invoke("start_edge_player"); } catch (e) { reportLog(`edge start failed: ${e}`); toast(`Built-in player: ${e}`); return; }
  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const list = await invoke("devices").catch(() => []);
    // Don't take over playback here: loading a song this early fails while Edge warms up.
    // Aura switches to the built-in player when you press play (see withDevice).
    if (list.some((d) => d.name === "Aura")) return;
  }
  reportLog("edge player never showed up as a device");
}

/* ================= play counts ================= */
// Spotify has no play-count API. Aura syncs "recently played" (last 50 plays, all devices)
// into its own tally, so counts start from when Aura was first used.

let playCounts = {};
const playsOf = (uri) => playCounts[uri]?.count ?? 0;

async function loadCounts() {
  await invoke("sync_plays").catch((e) => backOff(e));
  playCounts = (await invoke("play_counts").catch(() => null)) ?? playCounts;
  checkMilestones();
  if (current.uri) showPlays(current.uri);
  $$("tr.trow").forEach((r) => {
    const cell = r.querySelector(".plays-col");
    if (cell) cell.textContent = playsOf(r.dataset.uri) || "";
  });
}
function showPlays(uri) {
  const n = playsOf(uri);
  $("np-plays").textContent = n ? `Played ${n} ${n === 1 ? "time" : "times"}` : "";
}
setTimeout(loadCounts, 3000);
setInterval(loadCounts, 5 * 60 * 1000);

/* ================= stats ================= */

const RANGES = { short_term: "4 weeks", medium_term: "6 months", long_term: "All time" };

async function renderStats(el, range) {
  const [artistsRes, tracksRes] = await Promise.all([
    invoke("top_items", { kind: "artists", range }).catch(() => ({ items: [] })),
    invoke("top_items", { kind: "tracks", range }).catch(() => ({ items: [] })),
  ]);
  const topArtists = (artistsRes.items || []).slice(0, 12);
  const topTracks = normalize(tracksRes.items || []);
  const counted = Object.entries(playCounts).sort((a, b) => b[1].count - a[1].count).slice(0, 25);
  const total = Object.values(playCounts).reduce((s, t) => s + t.count, 0);

  el.innerHTML = `
    <div class="view-head">
      <div class="eyebrow">YOUR LISTENING</div><h1>Stats</h1>
      <div class="seg stats-tabs">${Object.entries(RANGES).map(([k, v]) =>
        `<button data-range="${k}" class="${k === range ? "sel" : ""}">${v}</button>`).join("")}</div>
    </div>
    <h3 class="sub-head">Top artists</h3>
    <div class="grid artists">${topArtists.map((a, i) => `
      <div class="tile artist"><img src="${esc(a.images?.[1]?.url ?? a.images?.[0]?.url ?? "")}">
        <b>${i + 1}. ${esc(a.name)}</b><span>${esc((a.genres || []).slice(0, 2).join(", "))}</span></div>`).join("") || `<div class="empty">No data yet.</div>`}
    </div>
    <h3 class="sub-head">Most played <small class="muted">· counted by Aura · ${total} plays</small></h3>
    <div class="counted">${counted.map(([uri, t], i) => `
      <div class="crow" data-uri="${esc(uri)}">
        <span class="rank">${i + 1}</span><img src="${esc(t.image)}">
        <div><b>${esc(t.name)}</b><span>${esc(t.artists)}</span></div>
        <span class="count">${t.count}×</span>
      </div>`).join("") || `<div class="empty">Aura starts counting from now. Listen for a while and your most played songs show up here.</div>`}
    </div>
    <div id="stats-songs"></div>`;
  el.querySelector(".stats-tabs").onclick = (e) => {
    const r = e.target.dataset.range;
    if (r) go({ kind: "stats", range: r });
  };
  el.querySelector(".counted").onclick = (e) => {
    const row = e.target.closest("[data-uri]");
    if (row) playList(counted.map(([uri]) => ({ uri })), row.dataset.uri);
  };
  trackView($("stats-songs"), `TOP SONGS · ${RANGES[range].toUpperCase()}`, "Top songs", topTracks);
}

/* ================= sleep timer ================= */

const sleep = { at: 0, endOfSong: false };
$("btn-sleep").onclick = (e) => { e.stopPropagation(); $("sleep-menu").classList.toggle("hidden"); };
$("sleep-menu").onclick = (e) => {
  const v = e.target.dataset.sleep;
  if (!v) return;
  $("sleep-menu").classList.add("hidden");
  sleep.at = 0; sleep.endOfSong = false;
  if (v === "end") sleep.endOfSong = true;
  else if (v !== "off") { sleep.at = Date.now() + +v * 60000; sleep.startVol = +$("volume").value || 50; }
  toast(v === "off" ? "Sleep timer off" : v === "end" ? "Pausing at the end of this song" : `Pausing in ${v} minutes`);
  updateSleepBadge();
};
document.addEventListener("click", (e) => { if (!e.target.closest("#btn-sleep, #sleep-menu")) $("sleep-menu").classList.add("hidden"); });
function updateSleepBadge() {
  const on = sleep.at || sleep.endOfSong;
  $("btn-sleep").classList.toggle("on", !!on);
  $("btn-sleep").querySelector(".sleep-left").textContent =
    sleep.endOfSong ? "1" : sleep.at ? Math.max(1, Math.ceil((sleep.at - Date.now()) / 60000)) : "";
}
async function sleepNow() {
  laStop();
  const vol = sleep.startVol || +$("volume").value || 50;
  sleep.at = 0; sleep.endOfSong = false; sleep.startVol = 0;
  updateSleepBadge();
  await fadeVolume(+$("volume").value, 0, 3000);
  // remember where you fell asleep, so you can pick up from there next time
  const pos = Math.max(0, current.pos + (performance.now() - current.at) - 15000);
  try {
    localStorage.setItem("aura.resume", JSON.stringify({
      uri: current.uri, pos, title: $("pb-title").textContent, artist: $("pb-artist").textContent,
      uris: lastPlay.uris.includes(current.uri) ? lastPlay.uris : [current.uri], at: Date.now(),
    }));
  } catch {}
  await invoke("control", { action: "pause" }).catch(() => {});
  await setVol(vol); // so tomorrow doesn't start silent
  $("volume").value = vol; paintRange($("volume"));
  toast("Sleep timer: paused. Good night");
}

/** Smart sleep: lower the volume gradually over the last 10 minutes of the timer. */
let lastSleepStep = 0;
function smartSleepFade() {
  const left = sleep.at - Date.now();
  const span = 10 * 60000;
  if (left > span || Date.now() - lastSleepStep < 20000) return;
  lastSleepStep = Date.now();
  const target = Math.max(3, Math.round((sleep.startVol || 50) * (left / span)));
  if (Math.abs(target - +$("volume").value) >= 2) {
    $("volume").value = target; paintRange($("volume"));
    setVol(target);
  }
}
setInterval(updateSleepBadge, 30000);

/* ================= fade between songs ================= */

let fading = false;
const setVol = (v) => invoke("set_volume", { percent: Math.round(v) }).catch(() => {});
async function fadeVolume(from, to, ms) {
  const steps = 3; // each step is a Spotify request
  for (let i = 1; i <= steps; i++) {
    await setVol(from + ((to - from) * i) / steps);
    await new Promise((r) => setTimeout(r, ms / steps));
  }
}
/** Fades out, runs the action (skip / play), then fades back in. */
async function withFade(action) {
  if (!S.fade || !current.playing || fading) return action();
  fading = true;
  const vol = +$("volume").value || 50;
  try {
    await fadeVolume(vol, 0, 700);
    await action();
    await new Promise((r) => setTimeout(r, 600));
    await fadeVolume(0, vol, 900);
  } finally { fading = false; }
}

/* ================= Up next (Aura's own queue) ================= */
// Spotify's API can only add to its queue, not remove or reorder. Aura keeps its own list and
// plays the next song from it when the current one ends (or when you press Next).

let upNext = [];
try { upNext = JSON.parse(localStorage.getItem("aura.upnext") || "[]"); } catch {}
const saveUpNext = () => { try { localStorage.setItem("aura.upnext", JSON.stringify(upNext)); } catch {} };
const onQueuePage = () => navHist.stack[navHist.idx]?.kind === "queue";

function addUpNext(uri) {
  const t = trackCache.get(uri);
  upNext.push({ uri, name: t?.name ?? "Song", artists: t ? artists(t) : "", image: t?.album?.images?.at(-1)?.url ?? "" });
  saveUpNext();
  toast(`Added to Up next (${upNext.length})`);
  if (onQueuePage()) renderQueue($("view"));
}

async function playNextFromUpNext() {
  const n = upNext.shift();
  saveUpNext();
  if (onQueuePage()) renderQueue($("view"));
  await pickDeviceFor(n.uri);
  await withFade(() => withDevice(() => invoke("play_uris", { uris: [n.uri], start: n.uri }), LA?.filler));
  setTimeout(refresh, 500);
}

async function skip(action) {
  if (TT?.active) return action === "prev" && TT.audio.currentTime > 3 ? void (TT.audio.currentTime = 0) : ttStep(action === "prev" ? -1 : 1);
  if (action === "next" && upNext.length) return playNextFromUpNext();
  await withFade(() => withDevice(() => invoke("control", { action }), LA?.filler));
  setTimeout(refresh, 400);
}

async function renderQueue(el) {
  const q = await invoke("queue").catch(() => ({ queue: [] }));
  const spotifyNext = normalize(q.queue || []).slice(0, 30);
  const row = (t, i, own) => `
    <div class="qrow" data-uri="${esc(t.uri ?? trackUri(t))}" data-i="${i}">
      <img src="${esc(own ? t.image : t.album?.images?.at(-1)?.url ?? "")}">
      <div><b>${esc(t.name)}</b><span>${esc(own ? t.artists : artists(t))}</span></div>
      ${own ? `<span class="qbtns">
        <button class="ic" data-q="up" title="Move up">${icon("up")}</button>
        <button class="ic" data-q="down" title="Move down">${icon("down")}</button>
        <button class="ic" data-q="remove" title="Remove">${icon("x")}</button></span>` : ""}
    </div>`;
  el.innerHTML = `
    <div class="view-head"><div class="eyebrow">PLAYING NEXT</div><h1>Queue</h1></div>
    <h3 class="sub-head">Up next <small class="muted">· ${upNext.length} songs · drag or use the arrows to reorder</small></h3>
    <div class="qlist" id="upnext-list">${upNext.map((t, i) => row(t, i, true)).join("") ||
      `<div class="empty">Right-click any song and choose <b>Add to Up next</b>.</div>`}</div>
    ${upNext.length ? `<div class="qactions"><button class="pill" id="upnext-clear">Clear Up next</button></div>` : ""}
    <h3 class="sub-head">Then from Spotify</h3>
    <div class="qlist" id="spotify-next">${spotifyNext.map((t, i) => row(t, i, false)).join("") || `<div class="empty">Nothing queued in Spotify.</div>`}</div>`;

  const list = $("upnext-list");
  list.onclick = (e) => {
    const r = e.target.closest(".qrow");
    if (!r) return;
    const i = +r.dataset.i, act = e.target.closest("[data-q]")?.dataset.q;
    if (act === "remove") upNext.splice(i, 1);
    else if (act === "up" && i > 0) [upNext[i - 1], upNext[i]] = [upNext[i], upNext[i - 1]];
    else if (act === "down" && i < upNext.length - 1) [upNext[i + 1], upNext[i]] = [upNext[i], upNext[i + 1]];
    else if (!act) { upNext.unshift(...upNext.splice(i, 1)); return playNextFromUpNext(); }
    saveUpNext();
    renderQueue(el);
  };
  // drag to reorder
  list.querySelectorAll(".qrow").forEach((r) => {
    r.draggable = true;
    r.ondragstart = (e) => { e.dataTransfer.setData("text/plain", r.dataset.i); r.classList.add("dragging"); };
    r.ondragend = () => r.classList.remove("dragging");
    r.ondragover = (e) => e.preventDefault();
    r.ondrop = (e) => {
      e.preventDefault();
      const from = +e.dataTransfer.getData("text/plain"), to = +r.dataset.i;
      if (from === to) return;
      upNext.splice(to, 0, ...upNext.splice(from, 1));
      saveUpNext();
      renderQueue(el);
    };
  });
  $("upnext-clear")?.addEventListener("click", () => { upNext = []; saveUpNext(); renderQueue(el); });
  $("spotify-next").querySelectorAll(".qrow").forEach((r) => (r.onclick = () => playList(spotifyNext, r.dataset.uri)));
}

/* ================= Discord status ================= */

$("discord-id").value = S.discordId;
$("discord-id").oninput = (e) => { S.discordId = e.target.value.trim(); save(); updateDiscord(); };
let discordWasPlaying = null, discordError = "", discordStart = null, discordSentAt = 0, discordLine = "";
/** The lyric being sung now, for the line under the artist on Discord ("" when there is none). */
function discordLyric() {
  if (!S.discordLyrics || (LA?.follow && LA.playing) || !lyricLines.length || lastLine < 0) return "";
  return `♪ ${lyricLines[lastLine]?.text ?? "♪"}`.slice(0, 128);
}
/** The buttons under the song on your Discord profile (Discord allows two). */
function discordLinks(song) {
  if (!S.discordButtons) return [];
  return [...(song ? [song] : []), ["Get Aura", "https://hejmedig1235432.github.io/aura/"]];
}
const DISCORD_LOGO = "https://hejmedig1235432.github.io/aura/logo.png";
const ttLinks = new Map(); // sound id -> { url, until }
/** A web address of the sound's cover, since Discord can't show the file saved on this PC.
 *  Until it's found (or if it can't be), Aura's logo. TikTok's picture links stop working after a day. */
function ttDiscordCover(s) {
  const known = ttLinks.get(s.id);
  if (known && Date.now() < known.until) return known.url;
  if (!s.cover || !s.link) return DISCORD_LOGO;
  ttLinks.set(s.id, { url: DISCORD_LOGO, until: Date.now() + 60000 }); // one lookup at a time; after a failure, a minute's rest
  invoke("tiktok_cover_link", { link: s.link }).then((url) => {
    if (!url) return;
    ttLinks.set(s.id, { url, until: Date.now() + 12 * 3600000 });
    if (TT.active && TT.songs[TT.idx]?.id === s.id) updateDiscord();
  }).catch(() => {});
  return DISCORD_LOGO;
}
function updateDiscord() {
  if (TT?.active) {
    const s = TT.songs[TT.idx], d = TT.audio.duration, on = S.discord && S.discordId && s && d && !TT.audio.paused;
    discordStart = null;
    if (!on) { invoke("discord_clear").catch(() => {}); return; }
    discordSentAt = Date.now(); discordLine = discordLyric();
    const from = Date.now() - TT.audio.currentTime * 1000;
    const line = (v) => String(v || "TikTok").slice(0, 120).padEnd(2); // Discord wants 2 to 128 characters
    invoke("discord_set", {
      appId: S.discordId, uri: "", title: line(s.title), artist: line(s.artist), album: discordLine || "TikTok sound", image: ttDiscordCover(s),
      // without the ?... part, which can hold details about who shared the link
      buttons: discordLinks(/^https:\/\/([\w-]+\.)*tiktok\.com\//i.test(s.link ?? "") ? ["Watch on TikTok", s.link.split(/[?#]/)[0]] : null),
      startMs: Math.round(from), endMs: Math.round(from + d * 1000),
    }).catch(() => {});
    return;
  }
  if (!S.discord || !S.discordId || !current.uri || !current.playing) { discordStart = null; invoke("discord_clear").catch(() => {}); return; }
  const start = Date.now() - current.pos - (performance.now() - current.at);
  discordStart = start; discordSentAt = Date.now(); discordLine = discordLyric();
  invoke("discord_set", {
    appId: S.discordId, uri: current.uri,
    title: $("pb-title").textContent, artist: $("pb-artist").textContent,
    // the line under the artist: who you're listening along with, otherwise the lyric or the album
    album: LA?.follow && LA.playing ? `Listening along with ${laName(LA.follow)}`.slice(0, 128) : discordLine || ($("np-sub").textContent.split(" — ")[1] ?? ""),
    image: current.cover ?? DISCORD_LOGO,
    buttons: discordLinks(/^spotify:track:\w+$/.test(current.uri) ? ["Play on Spotify", `https://open.spotify.com/track/${current.uri.split(":")[2]}`] : null),
    startMs: Math.round(start), endMs: Math.round(start + current.dur),
  }).then(() => { discordError = ""; }).catch((e) => {
    if (String(e) !== discordError) { discordError = String(e); toast(`Discord: ${e}`); }
  });
}

/* ================= hooks called from the player ================= */

const ends = { fadedFor: null, advancedFor: null, restoreVol: null };

function onTrackChangeExtras(t) {
  showPlays(trackUri(t));
  setTimeout(updateDiscord, 300);
  // the song that just finished shows up in "recently played"; at most every 2 minutes
  if (Date.now() - (onTrackChangeExtras.lastSync ?? 0) > 120000) {
    onTrackChangeExtras.lastSync = Date.now();
    setTimeout(loadCounts, 8000);
  }
  if (ends.restoreVol != null) {
    const v = ends.restoreVol;
    ends.restoreVol = null;
    setTimeout(() => fadeVolume(0, v, 1200), 400);
  }
}

function tickExtras(pos) {
  const left = current.dur - pos;
  if (current.playing !== discordWasPlaying) { discordWasPlaying = current.playing; updateDiscord(); }
  // jumped in the song: correct the time on Discord too, so friends listening along jump with you
  else if (discordStart && Date.now() - discordSentAt > 5000 && Math.abs(Date.now() - pos - discordStart) > 3000 && left > 0) updateDiscord();
  // Discord accepts 5 status updates per 20 seconds, so lines that come faster than that are skipped
  else if (discordStart && Date.now() - discordSentAt > 4200 && discordLyric() !== discordLine) updateDiscord();
  if (!current.playing || !current.dur) return;

  if (sleep.at && Date.now() >= sleep.at) { sleepNow(); return; }
  if (sleep.at) smartSleepFade();
  if (sleep.endOfSong && left < 1200 && ends.advancedFor !== current.uri) {
    ends.advancedFor = current.uri;
    sleep.endOfSong = false; updateSleepBadge();
    laStop();
    invoke("control", { action: "pause" }).then(() => toast("Sleep timer: paused. Good night")).catch(() => {});
    return;
  }
  // fade out the last seconds of a song; onTrackChangeExtras fades the next one in
  if (S.fade && !fading && current.dur > 15000 && left < 2600 && left > 300 && ends.fadedFor !== current.uri) {
    ends.fadedFor = current.uri;
    ends.restoreVol = +$("volume").value || 50;
    fadeVolume(ends.restoreVol, 0, 2200);
  }
  // play from Up next instead of letting Spotify continue
  if (upNext.length && (!LA?.follow || LA.filler) && left < 1200 && ends.advancedFor !== current.uri) {
    ends.advancedFor = current.uri;
    const n = upNext.shift();
    saveUpNext();
    withDevice(() => invoke("play_uris", { uris: [n.uri], start: n.uri }), LA?.filler).then(() => setTimeout(refresh, 500));
  }
}

/* Title-bar buttons react on press: the bar is a window-drag region, and on some setups a
   plain click never reaches buttons inside it. */
for (const b of $$("header.titlebar button")) {
  const handler = b.onclick;
  if (!handler) continue;
  b.onclick = null;
  b.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; e.stopPropagation(); handler.call(b, e); });
}

/* ================= history: timeline, streaks, this day last year ================= */

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayLabel = (key) => {
  const today = dayKey(new Date()), y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return "Today";
  if (key === dayKey(y)) return "Yesterday";
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};

/** Current and longest run of consecutive days with at least one play. */
function streaks(days) {
  const set = new Set(days);
  let longest = 0, run = 0, prev = null;
  for (const k of [...set].sort()) {
    const d = new Date(`${k}T12:00:00`);
    run = prev && (d - prev) / 86400000 === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  let current = 0;
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1); // today not started yet still counts
  while (set.has(dayKey(d))) { current++; d.setDate(d.getDate() - 1); }
  return { current, longest };
}

async function renderHistory(el) {
  await loadCounts();
  const { history = [], tracks = {} } = (await invoke("play_history").catch(() => null)) ?? {};
  const plays = history.map((p) => ({ ...p, date: new Date(p.at), t: tracks[p.uri] ?? { name: "Unknown", artists: "", image: "" } }))
    .sort((a, b) => b.date - a.date);
  const byDay = new Map();
  for (const p of plays) {
    const k = dayKey(p.date);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(p);
  }
  const s = streaks([...byDay.keys()]);
  const now = new Date();
  const lastYears = plays.filter((p) => p.date.getMonth() === now.getMonth() && p.date.getDate() === now.getDate() && p.date.getFullYear() < now.getFullYear());
  const first = plays.at(-1)?.date;
  const nextYear = new Date(now); nextYear.setFullYear(now.getFullYear() + 1);

  const row = (p) => `
    <div class="crow" data-uri="${esc(p.uri)}">
      <span class="time">${p.date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
      <img src="${esc(p.t.image)}"><div><b>${esc(p.t.name)}</b><span>${esc(p.t.artists)}</span></div>
      <span class="count muted">${playsOf(p.uri)}×</span>
    </div>`;

  el.innerHTML = `
    <div class="view-head"><div class="eyebrow">YOUR LISTENING</div><h1>History</h1></div>
    <div class="stat-cards">
      <div class="stat"><b>${plays.length}</b><span>plays recorded</span></div>
      <div class="stat"><b>${byDay.size}</b><span>days listened</span></div>
      <div class="stat"><b>${s.current}🔥</b><span>day streak</span></div>
      <div class="stat"><b>${s.longest}</b><span>longest streak</span></div>
    </div>
    <h3 class="sub-head">This day last year</h3>
    <div class="counted">${lastYears.length ? lastYears.map(row).join("") :
      `<div class="empty">Nothing yet. Aura started recording ${first ? `on ${first.toLocaleDateString()}` : "today"}, so check back on ${nextYear.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.</div>`}</div>
    ${[...byDay.entries()].map(([k, list]) => `
      <h3 class="sub-head">${dayLabel(k)} <small class="muted">· ${list.length} plays</small></h3>
      <div class="counted">${list.map(row).join("")}</div>`).join("") ||
      `<div class="empty">No plays recorded yet. Aura syncs your listening every few minutes.</div>`}`;
  el.onclick = (e) => {
    const r = e.target.closest(".crow[data-uri]");
    if (r) playList([{ uri: r.dataset.uri }], r.dataset.uri);
  };
}

/* ================= lyrics: karaoke, translation, search ================= */

S.karaoke ??= false;
S.translateTo ??= "";
function syncLangMenu() {
  const sel = $("lv-lang-menu").querySelector(`[data-lang="${S.translateTo}"]`);
  $("lv-lang-label").textContent = S.translateTo ? sel?.firstChild.textContent.trim() ?? S.translateTo : "Translate";
  $("lv-lang").classList.toggle("accent", !!S.translateTo);
  $("lv-lang-menu").querySelectorAll("[data-lang]").forEach((d) => d.classList.toggle("active", d.dataset.lang === S.translateTo));
}
syncLangMenu();
$("lv-lang").onclick = (e) => { e.stopPropagation(); $("lv-lang-menu").classList.toggle("hidden"); };
document.addEventListener("click", (e) => { if (!e.target.closest(".lang-wrap")) $("lv-lang-menu").classList.add("hidden"); });
function applyLyricsPrefs() {
  document.body.classList.toggle("karaoke", !!S.karaoke);
  $("lv-karaoke").classList.toggle("accent", !!S.karaoke);
}
applyLyricsPrefs();
$("lv-karaoke").onclick = () => { S.karaoke = !S.karaoke; save(); applyLyricsPrefs(); };
$("lv-lang-menu").onclick = (e) => {
  const item = e.target.closest("[data-lang]");
  if (!item) return;
  $("lv-lang-menu").classList.add("hidden");
  S.translateTo = item.dataset.lang; save();
  syncLangMenu();
  translatedFor = null;
  $$(".tr").forEach((x) => x.remove());
  if (S.translateTo) translateLyrics();
};

/** Karaoke: fill the active line from left to right as it's sung. */
function karaokeTick(pos) {
  if (!S.karaoke || !lyricLines.length || lastLine < 0) return;
  const line = lyricLines[lastLine], next = lyricLines[lastLine + 1];
  const end = next ? next.t : line.t + 4000;
  const k = Math.max(0, Math.min(1, (pos - line.t) / Math.max(400, end - line.t)));
  for (const box of lyricBoxes()) {
    box.querySelector(`p[data-i="${lastLine}"]`)?.style.setProperty("--k", `${(k * 100).toFixed(1)}%`);
  }
}

/** Shows a translation under each lyric line. */
let translatedFor = null;
async function translateLyrics() {
  const uri = current.uri;
  const box = $("lv-lyrics");
  const ps = [...box.querySelectorAll("p")].filter((p) => !p.classList.contains("none"));
  const lines = ps.map((p) => p.firstChild?.textContent?.trim() ?? "").filter(Boolean);
  if (!lines.length) return;
  translatedFor = uri;
  const target = S.translateTo;
  const unique = [...new Set(lines)];
  const out = await invoke("translate", { lines: unique, target }).catch((e) => { toast(`Translation failed: ${e}`); return null; });
  // the song or the language may have changed (or translation been switched off) meanwhile
  if (!out || uri !== current.uri || translatedFor !== uri || S.translateTo !== target) return;
  const map = new Map(unique.map((l, i) => [l, out[i]]));
  for (const b of lyricBoxes()) {
    b.querySelectorAll(".tr").forEach((x) => x.remove());
    b.querySelectorAll("p").forEach((p) => {
      const src = p.firstChild?.textContent?.trim();
      const tr = src && map.get(src);
      if (tr && tr.toLowerCase() !== src.toLowerCase()) p.insertAdjacentHTML("beforeend", `<small class="tr">${esc(tr)}</small>`);
    });
  }
}
// translate after each song's lyrics load
const loadLyricsBase = loadLyrics;
loadLyrics = async (t) => {
  await loadLyricsBase(t);
  if (S.translateTo) translateLyrics();
  sendWidget();
};

/** "Found in lyrics" section under search results, from Aura's local lyrics index. */
async function appendLyricHits(el, q) {
  const r = await invoke("lyrics_search", { query: q }).catch(() => null);
  if (!r) return;
  const hits = r.hits || [];
  const html = `
    <h3 class="sub-head">Found in lyrics <small class="muted">· searched ${r.indexed} of your songs</small></h3>
    <div class="counted lyric-hits">${hits.map((h) => `
      <div class="crow" data-uri="${esc(h.uri)}"><img src="${esc(h.image)}">
        <div><b>${esc(h.name)}</b><span>${esc(h.artists)}</span><span class="hit">“${esc(h.line)}”</span></div></div>`).join("") ||
      `<div class="empty">No lyric matches in your songs yet. Aura is still building its lyrics index in the background.</div>`}</div>`;
  el.insertAdjacentHTML("beforeend", html);
  el.querySelector(".lyric-hits").onclick = (e) => {
    const row = e.target.closest("[data-uri]");
    if (row) playList([{ uri: row.dataset.uri }], row.dataset.uri);
  };
}

/** Builds the lyrics index from your library in the background (once per start). */
async function indexLibrary() {
  const kinds = ["liked", "recent", "top"];
  const pages = await Promise.all(kinds.map((kind) => invoke("library", { kind }).catch(() => ({ items: [] }))));
  const seen = new Set();
  const songs = pages.flatMap((p) => normalize(p.items || [])).filter((t) => !seen.has(trackUri(t)) && seen.add(trackUri(t)))
    .map((t) => ({
      uri: trackUri(t), name: t.name, artist: t.artists?.[0]?.name ?? "", album: t.album?.name ?? "",
      duration: Math.round(durOf(t) / 1000), image: t.album?.images?.at(-1)?.url ?? "",
    }));
  const n = await invoke("index_lyrics", { songs }).catch(() => 0);
  reportLog(`lyrics index: fetching ${n} new songs`);
}
setTimeout(() => { if (!$("app").classList.contains("hidden")) indexLibrary(); }, 20000);

/* ================= smart sleep: resume where you fell asleep ================= */

function offerResume() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem("aura.resume") || "null"); } catch {}
  if (!r || Date.now() - r.at > 7 * 86400000) return;
  const bar = document.createElement("div");
  bar.className = "resume-bar";
  bar.innerHTML = `<span>🌙 You fell asleep to <b>${esc(r.title)}</b> · ${esc(r.artist)} at ${fmt(r.pos)}</span>
    <button class="pill accent" id="resume-go">Resume</button><button class="ic" id="resume-x">${icon("x")}</button>`;
  $("app").append(bar);
  const done = () => { bar.remove(); try { localStorage.removeItem("aura.resume"); } catch {} };
  $("resume-x").onclick = done;
  $("resume-go").onclick = async () => {
    done();
    lastPlay.uris = r.uris;
    await withDevice(() => invoke("play_uris", { uris: r.uris, start: r.uri }));
    setTimeout(() => invoke("seek", { ms: Math.round(r.pos) }).catch(() => {}), 1200);
    setTimeout(refresh, 1800);
  };
}
setTimeout(() => { if (!$("app").classList.contains("hidden")) offerResume(); }, 4000);

/* ================= desktop widget ================= */

const { emit, listen } = window.__TAURI__.event;
S.widget ??= false;
function sendWidget() {
  if (!S.widget && !S.songWallpaper) return; // the widget and the desktop layer both listen
  const line = lastLine >= 0 ? lyricLines[lastLine]?.text : "";
  const pos = Math.min(current.dur, current.pos + (current.playing ? performance.now() - current.at : 0));
  widgetSentAt = performance.now();
  emit("aura-np", {
    title: $("pb-title").textContent, artist: $("pb-artist").textContent, cover: current.cover,
    playing: current.playing, line: line || "", next: lyricLines[lastLine + 1]?.text ?? "",
    accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
    // progress bar: the widget moves it on its own from pos + the time this was sent
    hasSong: !!current.id, pos, dur: current.dur, sentAt: Date.now(), liked: current.liked,
    hideIdle: !!S.widgetHideIdle, hideFullscreen: !!S.widgetHideFullscreen,
  }).catch(() => {});
}
let widgetSentAt = 0;
async function setWidget(on) {
  S.widget = on; save();
  $("btn-widget").classList.toggle("on", on);
  await invoke("toggle_widget", { show: on }).catch((e) => toast(`Widget: ${e}`));
  if (on) setTimeout(sendWidget, 800);
}
$("btn-widget").addEventListener("pointerdown", (e) => { e.stopPropagation(); setWidget(!S.widget); });
listen("aura-widget-ready", () => sendWidget());
listen("aura-widget-action", (e) => {
  const a = e.payload;
  if (a === "toggle") togglePlay();
  else if (a === "next" || a === "prev") skip(a);
  else if (a === "close") setWidget(false);
  else if (a === "like") { $("like").click(); setTimeout(sendWidget, 700); }
  else if (typeof a === "string" && a.startsWith("seek:") && current.dur) {
    const ms = Math.round(Math.min(1, Math.max(0, +a.slice(5))) * current.dur);
    current.pos = ms; current.at = performance.now();
    call("seek", { ms }).catch(() => {});
    sendWidget();
  }
});
if (S.widget) setTimeout(() => setWidget(true), 3000);
if (S.songWallpaper) setTimeout(() => invoke("toggle_desk", { show: true }).catch(() => {}), 3000);

/* ================= sign-in lost ================= */
// The saved Spotify sign-in can't be renewed any more. Show the sign-in screen and say why,
// instead of carrying on quietly with offline copies (nothing fresh would load or save).
listen("aura-signed-out", () => {
  $("mini").classList.add("hidden");
  $("app").classList.add("hidden");
  $("login").classList.remove("hidden");
  $("login-msg").textContent = "Your Spotify sign-in has expired. Connect again to keep your music, history and stats up to date.";
});

/* ================= while minimized ================= */
// Keep playback extras going without animation frames (see tickOnce), and ask WebView2 to
// use less memory while the window can't be seen; back to normal when it shows again.
listen("aura-tick", () => { if (document.hidden && !$("app").classList.contains("hidden")) tickOnce(); });
document.addEventListener("visibilitychange", () => {
  invoke("low_memory", { on: document.hidden }).catch(() => {});
});

// keep the widget in step with lyrics and play/pause
let widgetLine = -2, widgetPlaying = null;
const tickExtrasBase = tickExtras;
tickExtras = (pos) => {
  tickExtrasBase(pos);
  karaokeTick(pos + (S.lyricsOffset ?? 400));
  // also every 2 s, so the widget's progress bar, like button and auto-hide stay in step
  if ((S.widget || S.songWallpaper) && (lastLine !== widgetLine || current.playing !== widgetPlaying
      || performance.now() - widgetSentAt > 2000)) {
    widgetLine = lastLine; widgetPlaying = current.playing;
    sendWidget();
  }
};

/* ================= quieter playback errors ================= */

/** Spotify answers 403 "restriction violated" for harmless things (play while already playing,
 *  previous on the first song). Log those; only show real problems. */
function playbackError(e) {
  const s = String(e);
  if (/403/.test(s)) { reportLog(`spotify refused: ${s}`); return; }
  if (isServerHiccup(s)) { reportLog(`spotify server error: ${s}`); toast(SERVER_HICCUP); return; }
  toast(s);
}

// When the Edge player can't play a song, continue that song in the Spotify app (opened in the
// background if needed) and stay there for this session, instead of skipping through songs.
// The first failure of a song gets one retry on the built-in player (failures are often
// temporary while Edge's DRM warms up); a second failure moves playback to the Spotify app.
let edgeHandedOff = false, edgeRetry = { uri: null, at: 0 }, edgeBusy = false;
listen("edge-player", async ({ payload }) => {
  const m = String(payload).match(/^failed (spotify:track:\w+)/);
  if (!m || edgeHandedOff || edgeBusy) return;
  edgeBusy = true;
  try {
    const uri = m[1];
    const uris = lastPlay.uris.includes(uri) ? lastPlay.uris : [uri];
    // known-bad songs don't get a retry; first-time failures do (they're often temporary)
    const retrying = !edgeBad.has(uri) && !(edgeRetry.uri === uri && Date.now() - edgeRetry.at < 60000);
    if (retrying) {
      edgeRetry = { uri, at: Date.now() };
      reportLog(`retrying ${uri} on the built-in player`);
      await new Promise((r) => setTimeout(r, 3000));
      const aura = ownDevice(await invoke("devices").catch(() => []));
      if (aura) { await invoke("transfer", { deviceId: aura.id, play: false }).catch(() => {}); }
      await invoke("play_uris", { uris, start: uri }).catch(() => {});
      return;
    }
    edgeHandedOff = true;
    markEdgeBad(uri);
    toast("The built-in player couldn't play this song. Continuing in the Spotify app…");
    const app = (await invoke("devices").catch(() => [])).find((d) => d.name !== "Aura");
    if (app) await invoke("transfer", { deviceId: app.id, play: false }).catch(() => {});
    await withDevice(() => invoke("play_uris", { uris, start: uri }));
    setTimeout(refresh, 800);
  } finally {
    setTimeout(() => { edgeBusy = false; }, 4000);
  }
});

/* ================= artists and albums ================= */

/** A cover of about 300 px (Spotify sends 640, 300 and 64), not the full 640: big pictures cost memory. */
function imgOf(images, i = 1) { return images?.[i]?.url ?? images?.[0]?.url ?? ""; }
const yearOf = (a) => (a.release_date || "").slice(0, 4);

function artistTile(a) {
  return `<div class="tile artist" data-artist="${esc(a.id)}"><img src="${esc(imgOf(a.images))}">
    <b>${esc(a.name)}</b><span>Artist</span></div>`;
}
function albumTile(a) {
  return `<div class="tile" data-album="${esc(a.id)}"><img src="${esc(imgOf(a.images))}">
    <b>${esc(a.name)}</b><span>${esc(yearOf(a))}${a.album_type && a.album_type !== "album" ? ` · ${esc(a.album_type)}` : ""} · ${esc((a.artists || []).map((x) => x.name).join(", "))}</span></div>`;
}

// clicking an artist or album tile anywhere opens its page
$("view").addEventListener("click", (e) => {
  const ar = e.target.closest("[data-artist]");
  if (ar) return go({ kind: "artist", id: ar.dataset.artist });
  const al = e.target.closest("[data-album]");
  if (al) return go({ kind: "album", id: al.dataset.album });
});

/** Artists and Albums rows at the top of search results. */
function insertArtistsAlbums(el, r) {
  const artistsList = (r.artists || []).filter((a) => a?.id).slice(0, 6);
  const albumsList = (r.albums || []).filter((a) => a?.id).slice(0, 6);
  if (!artistsList.length && !albumsList.length) return;
  const html = `
    ${artistsList.length ? `<h3 class="sub-head">Artists</h3><div class="grid artists row-grid">${artistsList.map(artistTile).join("")}</div>` : ""}
    ${albumsList.length ? `<h3 class="sub-head">Albums</h3><div class="grid row-grid">${albumsList.map(albumTile).join("")}</div>` : ""}
    <h3 class="sub-head">Songs</h3>`;
  el.querySelector(".view-head")?.insertAdjacentHTML("afterend", html);
}

async function renderArtist(el, id) {
  if (!isSpotifyId(id)) {
    el.innerHTML = `<div class="empty">This artist isn't on Spotify, so there's no artist page.
      Songs from your own files show “Unknown Artist” or the name saved in the file.</div>`;
    return;
  }
  const r = await invoke("artist", { id });
  const a = r.artist;
  const albumsList = (r.albums || []).filter(Boolean);
  const full = albumsList.filter((x) => x.album_type === "album");
  const singles = albumsList.filter((x) => x.album_type !== "album");
  el.innerHTML = `
    <div class="hero">
      <img class="hero-img round" src="${esc(imgOf(a.images, 0))}">
      <div>
        <div class="eyebrow">ARTIST</div><h1>${esc(a.name)}</h1>
        <p class="muted">${esc((a.genres || []).slice(0, 3).join(" · "))}</p>
        <div class="view-actions"><button class="big-play" id="play-artist">${icon("play")}</button></div>
      </div>
    </div>
    <div id="artist-songs"><div class="empty">Loading songs…</div></div>
    ${full.length ? `<h3 class="sub-head">Albums</h3><div class="grid">${full.map(albumTile).join("")}</div>` : ""}
    ${singles.length ? `<h3 class="sub-head">Singles and EPs</h3><div class="grid">${singles.map(albumTile).join("")}</div>` : ""}`;
  $("play-artist").onclick = () => withFade(() => withDevice(() => invoke("play_context", { uri: a.uri }))).then(() => setTimeout(refresh, 600));
  loadArtistSongs(a);
}

/* Spotify removed "artist top tracks" for apps in 2026, so search for the artist's songs
   (Spotify returns the most popular first) and keep the ones they're actually credited on. */
async function loadArtistSongs(a) {
  const box = $("artist-songs");
  const r = await invoke("search", { query: `artist:"${a.name}"` }).catch(() => null);
  if (!box.isConnected) return; // you've moved on to another page meanwhile
  const songs = normalize(r?.tracks?.items ?? []).filter((t) => (t.artists ?? []).some((x) => x.id === a.id));
  if (!songs.length) { box.innerHTML = ""; return; }
  trackView(box, "ARTIST", "Songs", songs);
}

/** Artist names as links that open the artist's page (several artists: one link each). */
/** A real Spotify ID: 22 letters and digits. Songs from your own files ("local files") and
 *  "Unknown Artist" have none, and used to link to an artist page that could never load. */
const isSpotifyId = (id) => /^[0-9A-Za-z]{22}$/.test(String(id ?? ""));
function artistLinks(t) {
  return (t.artists ?? []).map((x) => {
    const id = x.id ?? String(x.uri ?? "").split(":").pop();
    return isSpotifyId(id) ? `<a class="artist-link" data-artist="${esc(id)}">${esc(x.name)}</a>` : esc(x.name);
  }).join(", ");
}

async function renderAlbum(el, id) {
  const a = await invoke("album", { id });
  // album tracks come without album info; add it so covers and titles show in the list
  const tracks = (a.tracks?.items || []).map((t) => ({ ...t, album: { name: a.name, images: a.images, id: a.id } }));
  normalize(tracks);
  const total = tracks.reduce((s, t) => s + durOf(t), 0);
  el.innerHTML = `
    <div class="hero">
      <img class="hero-img" src="${esc(imgOf(a.images, 0))}">
      <div>
        <div class="eyebrow">${esc((a.album_type || "album").toUpperCase())}</div><h1>${esc(a.name)}</h1>
        <p class="muted">${(a.artists || []).map((x) => isSpotifyId(x.id) ? `<a class="link" data-artist="${esc(x.id)}">${esc(x.name)}</a>` : esc(x.name)).join(", ")}
          · ${esc(yearOf(a))} · ${tracks.length} songs · ${Math.round(total / 60000)} min</p>
      </div>
    </div>
    <div id="album-tracks"></div>`;
  trackView($("album-tracks"), "ALBUM", "Songs", tracks);
  // play the album itself, so Spotify continues through it in order
  $("play-all").onclick = () => withFade(() => withDevice(() => invoke("play_context", { uri: a.uri }))).then(() => setTimeout(refresh, 600));
}

/* ================= global hotkeys + overlay ================= */

const HOTKEY_LABEL = { toggle: "", next: "Next", prev: "Previous", volup: "Volume", voldown: "Volume", like: "" };

listen("aura-hotkey", async ({ payload: action }) => {
  reportLog(`hotkey received: ${action}`);
  if (action === "toggle") togglePlay();
  else if (action === "next" || action === "prev") skip(action);
  else if (action === "volup") nudgeVolume(10);
  else if (action === "voldown") nudgeVolume(-10);
  else if (action === "like") $("like").click();
  // let the action land, then show the result
  setTimeout(() => showOverlay(action), action === "next" || action === "prev" ? 1400 : 350);
});

function showOverlay(action) {
  let label = HOTKEY_LABEL[action] ?? "";
  if (action === "toggle") label = current.playing ? "Playing" : "Paused";
  if (action === "like") label = current.liked ? "Saved to Liked Songs" : "Removed from Liked Songs";
  invoke("show_overlay", {
    payload: {
      title: $("pb-title").textContent, artist: $("pb-artist").textContent, cover: current.cover,
      label, action, volume: TT?.active ? Math.min(100, TT.vol) : +$("volume").value, playing: current.playing, liked: current.liked,
      accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
    },
  }).catch((e) => reportLog(`overlay: ${e}`));
}

/* ================= auto-update ================= */
// Checks GitHub for a newer signed release; installing downloads it, verifies the signature,
// installs it and restarts Aura.

async function checkForUpdates(manual = false) {
  const info = $("update-info");
  if (manual) info.textContent = "Checking…";
  let r;
  try { r = await invoke("check_update"); } catch (e) {
    reportLog(`update check failed: ${e}`);
    if (manual) info.textContent = `Couldn't check for updates: ${e}`;
    return;
  }
  if (!r.version) {
    info.textContent = `You're on the newest version (${r.current})`;
    if (manual) toast("Aura is up to date");
    return;
  }
  info.textContent = `Version ${r.version} is available (you have ${r.current})`;
  // the Settings button installs it too, so you don't have to close Settings to find the bar
  const btn = $("check-updates");
  btn.textContent = `Update to ${r.version}`;
  btn.classList.add("accent");
  btn.onclick = () => installUpdate(btn);
  showUpdateBar(r);
}

async function installUpdate(btn) {
  btn.textContent = "Updating…";
  btn.disabled = true;
  try { await invoke("install_update"); } // Aura restarts when it's done
  catch (e) { toast(`Update failed: ${e}`); btn.disabled = false; btn.textContent = "Try again"; }
}

function showUpdateBar(r) {
  if ($("update-bar")) return;
  const bar = document.createElement("div");
  bar.className = "resume-bar";
  bar.id = "update-bar";
  bar.innerHTML = `<span>✨ <b>Aura ${esc(r.version)}</b> is available</span>
    <button class="pill accent" id="update-go">Update</button><button class="ic" id="update-x">${icon("x")}</button>`;
  // on the page itself (not inside the app view), so it also shows on the sign-in screen
  document.body.append(bar);
  $("update-x").onclick = () => bar.remove();
  $("update-go").onclick = () => installUpdate($("update-go"));
}

$("check-updates").onclick = () => checkForUpdates(true);
setTimeout(() => checkForUpdates(false), 8000);

/* ================= the live Aura device ================= */
// Each time the Edge player starts it gets a new Spotify device id, and Spotify keeps old
// "Aura" entries listed for a while. The player reports its id when ready; use only that one.

let edgeDeviceId = null;
listen("edge-player", ({ payload }) => {
  const m = String(payload).match(/^ready (\w+)/);
  if (m) edgeDeviceId = m[1];
});

/** Aura's own, live player in a device list (null if it isn't running). */
function ownDevice(list) {
  if (web.ready && web.deviceId) return list.find((d) => d.id === web.deviceId) ?? null; // website: the tab's player
  if (edgeDeviceId) return list.find((d) => d.id === edgeDeviceId) ?? null;
  return null; // not started yet: don't guess, older "Aura" entries are dead
}

/* ================= song as desktop background ================= */
// Draws the current song at your screen's resolution: a blurred, darkened cover filling the
// screen, the sharp cover in the middle, title and artist under it. Windows shows it as
// the wallpaper; Aura restores yours when the setting is turned off or Aura closes.

let wallpaperFor = null;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // Spotify's image server allows it, so the canvas can be saved
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shortens text with "…" so it fits the given width. */
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  while (text.length > 1 && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
  return text + "…";
}

async function updateWallpaper(force = false) {
  if (!S.songWallpaper || !current.cover) return;
  if (!force && wallpaperFor === current.uri) return;
  wallpaperFor = current.uri;
  const title = $("pb-title").textContent, artist = $("pb-artist").textContent;
  try {
    const img = await loadImage(current.cover);
    const scale = window.devicePixelRatio || 1;
    const W = Math.round(screen.width * scale), H = Math.round(screen.height * scale);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");

    // background: the cover, blown up to fill, blurred and dimmed
    const bg = Math.max(W, H) * 1.15;
    ctx.filter = `blur(${Math.round(H / 18)}px) saturate(1.35) brightness(.5)`;
    ctx.drawImage(img, (W - bg) / 2, (H - bg) / 2, bg, bg);
    ctx.filter = "none";
    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, Math.max(W, H) * 0.75);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,.55)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // the cover, with rounded corners and a soft shadow
    const size = Math.round(H * 0.4);
    const x = (W - size) / 2, y = H * 0.42 - size / 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.55)";
    ctx.shadowBlur = H / 25;
    ctx.shadowOffsetY = H / 70;
    roundRect(ctx, x, y, size, size, size * 0.06);
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, x, y, size, size, size * 0.06);
    ctx.clip();
    ctx.drawImage(img, x, y, size, size);
    ctx.restore();

    // title and artist
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${Math.round(H * 0.042)}px "Segoe UI Variable Display", "Segoe UI", sans-serif`;
    ctx.fillText(fit(ctx, title, W * 0.7), W / 2, y + size + H * 0.045);
    ctx.fillStyle = "rgba(255,255,255,.7)";
    ctx.font = `500 ${Math.round(H * 0.024)}px "Segoe UI Variable Text", "Segoe UI", sans-serif`;
    ctx.fillText(fit(ctx, artist, W * 0.6), W / 2, y + size + H * 0.105);

    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    if (wallpaperFor !== current.uri && !force) return; // the song changed while drawing
    await invoke("set_song_wallpaper", { image: bytes });
  } catch (e) {
    wallpaperFor = null;
    reportLog(`wallpaper: ${e}`);
    if (force) toast(`Couldn't set the wallpaper: ${e}`);
  }
}

// redraw on every song change
const onTrackChangeExtrasForWallpaper = onTrackChangeExtras;
onTrackChangeExtras = (t) => {
  onTrackChangeExtrasForWallpaper(t);
  setTimeout(() => updateWallpaper(), 600); // after the new cover is known
};

/* ================= request meter (Settings) ================= */
// Spotify doesn't publish the daily limit, so this shows how many requests Aura made today,
// how many it answered from its own copies instead, and whether Spotify is pausing it now.

async function updateMeter() {
  const s = await invoke("request_stats").catch(() => null);
  if (!s) return;
  const level = s.blockedSecs > 0 ? "paused" : s.sent < 600 ? "light" : s.sent < 1500 ? "moderate" : "heavy";
  const pill = $("req-pill");
  pill.textContent = { paused: "Paused", light: "Light", moderate: "Moderate", heavy: "Heavy" }[level];
  pill.className = `meter-pill ${level}`;
  const until = s.blockedSecs > 0
    ? ` · Spotify is pausing Aura until ${new Date(Date.now() + s.blockedSecs * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
    : "";
  $("req-meter").textContent = `${s.sent} sent · ${s.saved} answered from Aura's own copies${s.offlineItems ? ` · ${s.offlineItems} pages saved offline` : ""}${until}`;
}
$("btn-settings").addEventListener("pointerdown", () => setTimeout(updateMeter, 50));
setInterval(() => { if (!$("settings-backdrop").classList.contains("hidden")) updateMeter(); }, 15000);

/* ================= "What's new" after an update ================= */

async function showWhatsNew() {
  const version = await invoke("app_version").catch(() => null);
  if (!version || version === "web") return;
  let last = null;
  try { last = localStorage.getItem("aura.lastVersion"); localStorage.setItem("aura.lastVersion", version); } catch {}
  if (!last || last === version) return; // first run, or nothing new
  let notes = "";
  try {
    const r = await fetch(`https://api.github.com/repos/hejmedig1235432/aura/releases/tags/v${version}`);
    if (r.ok) notes = (await r.json()).body ?? "";
  } catch {}
  const box = document.createElement("div");
  box.id = "whatsnew";
  box.innerHTML = `<div class="whatsnew-card">
      <div class="eyebrow">UPDATED TO ${esc(version)}</div>
      <h2>What's new in Aura</h2>
      <p>${esc(notes || "Bug fixes and improvements.").replace(/\n/g, "<br>")}</p>
      <button class="pill accent" id="whatsnew-ok">Nice</button>
    </div>`;
  document.body.append(box);
  const close = () => box.remove();
  $("whatsnew-ok").onclick = close;
  box.onclick = (e) => { if (e.target === box) close(); };
}
setTimeout(showWhatsNew, 2500);

/* ================= Wrapped: weekly / monthly recap ================= */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

async function renderWrapped(el, range) {
  await loadCounts();
  const { history = [], tracks = {} } = (await invoke("play_history").catch(() => null)) ?? {};
  const now = Date.now(), span = (range === "week" ? 7 : 30) * 86400000;
  const all = history.map((p) => ({ uri: p.uri, at: new Date(p.at) }));
  const inRange = all.filter((p) => now - p.at < span);
  const before = all.filter((p) => now - p.at >= span && now - p.at < 2 * span);
  const t = (uri) => tracks[uri] ?? { name: "Unknown", artists: "", image: "", duration_ms: 0 };

  const minutes = Math.round(inRange.reduce((s, p) => s + (t(p.uri).duration_ms || 0), 0) / 60000);
  const countBy = (keyOf) => {
    const m = new Map();
    for (const p of inRange) for (const k of [].concat(keyOf(p))) if (k) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const topSongs = countBy((p) => p.uri).slice(0, 5);
  const topArtists = countBy((p) => t(p.uri).artists.split(", ")).slice(0, 5);
  const days = countBy((p) => dayKey(p.at));
  const firstSeen = new Map();
  for (const p of [...all].sort((a, b) => a.at - b.at)) if (!firstSeen.has(p.uri)) firstSeen.set(p.uri, p.at);
  const newFinds = [...new Set(inRange.map((p) => p.uri))].filter((u) => now - firstSeen.get(u) < span);
  const change = before.length ? Math.round(((inRange.length - before.length) / before.length) * 100) : null;

  // listening clock: plays per weekday and hour
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const p of inRange) grid[(p.at.getDay() + 6) % 7][p.at.getHours()]++;
  const peak = Math.max(1, ...grid.flat());
  let best = [0, 0];
  grid.forEach((row, d) => row.forEach((n, h) => { if (n > grid[best[0]][best[1]]) best = [d, h]; }));

  // Rediscover: songs you played a lot, not heard for 30+ days
  const forgotten = Object.entries(tracks)
    .filter(([, x]) => x.count >= 3 && now - new Date(x.last_played) > 30 * 86400000)
    .sort((a, b) => b[1].count - a[1].count).slice(0, 10);

  const label = range === "week" ? "in the last 7 days" : "in the last 30 days";
  const songRow = ([uri, n], i) => `
    <div class="crow" data-uri="${esc(uri)}"><span class="rank">${i + 1}</span><img src="${esc(t(uri).image)}">
      <div><b>${esc(t(uri).name)}</b><span>${esc(t(uri).artists)}</span></div><span class="count">${n}×</span></div>`;

  el.innerHTML = `
    <div class="view-head">
      <div class="eyebrow">YOUR RECAP</div><h1>Wrapped</h1>
      <div class="seg wrapped-tabs">
        <button data-range="week" class="${range === "week" ? "sel" : ""}">Last 7 days</button>
        <button data-range="month" class="${range === "month" ? "sel" : ""}">Last 30 days</button>
      </div>
    </div>
    ${inRange.length ? `
    <div class="stat-cards">
      <div class="stat"><b>${inRange.length}</b><span>plays ${label}${change != null ? ` · ${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}%` : ""}</span></div>
      <div class="stat"><b>${minutes}</b><span>minutes listened</span></div>
      <div class="stat"><b>${newFinds.length}</b><span>new songs found</span></div>
      <div class="stat"><b>${days[0] ? new Date(`${days[0][0]}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "–"}</b><span>busiest day${days[0] ? ` (${days[0][1]} plays)` : ""}</span></div>
    </div>
    <div class="wrapped-cols">
      <div><h3 class="sub-head">Top songs</h3><div class="counted">${topSongs.map(songRow).join("")}</div></div>
      <div><h3 class="sub-head">Top artists</h3><div class="counted">${topArtists.map(([a, n], i) => `
        <div class="crow"><span class="rank">${i + 1}</span><div><b>${esc(a)}</b></div><span class="count">${n}×</span></div>`).join("")}</div></div>
    </div>
    <h3 class="sub-head">Listening clock <small class="muted">· you listen most on ${DAYS[best[0]]}s around ${String(best[1]).padStart(2, "0")}:00</small></h3>
    <div class="clock">
      <div></div>${Array.from({ length: 24 }, (_, h) => `<span class="clock-h">${h % 3 ? "" : h}</span>`).join("")}
      ${grid.map((row, d) => `<span class="clock-d">${DAYS[d]}</span>${row.map((n, h) =>
        `<i style="--a:${n ? 0.15 + 0.85 * (n / peak) : 0}" title="${DAYS[d]} ${h}:00 · ${n} plays"></i>`).join("")}`).join("")}
    </div>
    ${newFinds.length ? `<h3 class="sub-head">New finds ${label}</h3>
      <div class="counted">${newFinds.slice(0, 8).map((u) => songRow([u, inRange.filter((p) => p.uri === u).length], newFinds.indexOf(u))).join("")}</div>` : ""}
    ` : `<div class="empty">No plays recorded ${label} yet. Aura records what you listen to (on any device) every few minutes.</div>`}
    <h3 class="sub-head">Rediscover <small class="muted">· songs you loved but haven't played in 30+ days</small></h3>
    <div class="counted">${forgotten.map(([uri, x], i) => `
      <div class="crow" data-uri="${esc(uri)}"><span class="rank">${i + 1}</span><img src="${esc(x.image)}">
        <div><b>${esc(x.name)}</b><span>${esc(x.artists)} · last played ${new Date(x.last_played).toLocaleDateString()}</span></div>
        <span class="count">${x.count}×</span></div>`).join("") ||
      `<div class="empty">Nothing forgotten yet. Songs show up here once you've played them a few times and then not for a month.</div>`}</div>`;

  el.querySelector(".wrapped-tabs").onclick = (e) => { const r = e.target.dataset.range; if (r) go({ kind: "wrapped", range: r }); };
  el.onclick = (e) => {
    const row = e.target.closest(".crow[data-uri]");
    if (row) playList([{ uri: row.dataset.uri }], row.dataset.uri);
  };
}

/* ================= milestones ================= */
// "🎉 25th play of Softcore" when a song reaches 10, 25, 50, 100, ... plays.

const MILESTONES = [10, 25, 50, 100, 250, 500, 1000];
const ordinal = (n) => n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] ?? "th");
let milestonesSeen = null;
function checkMilestones() {
  const first = milestonesSeen === null;
  if (first) { try { milestonesSeen = new Set(JSON.parse(localStorage.getItem("aura.milestones") || "null") ?? []); } catch { milestonesSeen = new Set(); } }
  const quiet = first && !localStorage.getItem("aura.milestones"); // first time ever: don't flood with old milestones
  const fresh = [];
  for (const [uri, x] of Object.entries(playCounts)) {
    for (const m of MILESTONES) {
      const key = `${uri}:${m}`;
      if (x.count >= m && !milestonesSeen.has(key)) { milestonesSeen.add(key); if (!quiet) fresh.push([m, x.name]); }
    }
  }
  try { localStorage.setItem("aura.milestones", JSON.stringify([...milestonesSeen])); } catch {}
  fresh.sort((a, b) => b[0] - a[0]);
  if (fresh[0]) toast(`🎉 ${ordinal(fresh[0][0])} play of ${fresh[0][1]}!`);
}

/* ================= live state from Aura's own player ================= */
// The Edge player reports every change (song, pause, seek, shuffle, repeat). While those
// reports come in, Aura shows them directly and barely needs to ask Spotify (see pollDelay).

var edgeLiveAt = 0; // var: pollDelay (earlier in the file) reads it
const REPEAT = ["off", "context", "track"];

listen("edge-state", ({ payload: s }) => {
  if (!s || !s.track) { edgeLiveAt = 0; return; } // playing elsewhere now: back to asking Spotify
  edgeLiveAt = Date.now();
  if (TT?.active) return; // a TikTok sound owns the player: don't let Spotify's pause overwrite it
  const t = s.track;
  current.playing = !s.paused;
  current.pos = s.position + (s.paused ? 0 : Date.now() - s.at);
  current.at = performance.now();
  current.dur = t.duration_ms;
  current.shuffle = s.shuffle;
  current.repeat = REPEAT[s.repeat] ?? "off";
  if (t.uri !== current.uri) {
    current.uri = t.uri;
    current.id = t.id;
    const imgs = [...(t.album?.images ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    current.cover = imgs[0]?.url ?? null;
    t.album.images = imgs;
    onTrackChange(t);
  }
  $$("[data-toggle]").forEach((b) => (b.innerHTML = icon(current.playing ? "pause" : "play")));
  $("shuffle").classList.toggle("on", !!current.shuffle);
  $("repeat").classList.toggle("on", current.repeat !== "off");
  $("repeat").querySelector("i").textContent = current.repeat === "track" ? "1" : "";
  markPlaying();
  planHandoffBefore(s.next);
});

/* When a playlist or album moves on by itself to a song the built-in player is known to fail
   on, move playback to the Spotify app just before that song starts, instead of letting it
   fail first (some songs used to fail dozens of times this way). */
let preHandoffTimer = null;
function planHandoffBefore(nextUri) {
  clearTimeout(preHandoffTimer);
  if (!nextUri || !edgeBad.has(nextUri) || edgeHandedOff || !current.playing || current.repeat === "track") return;
  const left = current.dur - current.pos;
  preHandoffTimer = setTimeout(async () => {
    if (!current.playing || edgeHandedOff) return;
    const app = (await invoke("devices").catch(() => [])).find((d) => d.name !== "Aura");
    if (!app) return; // no Spotify app open: the usual retry/hand-off after a failure still applies
    edgeHandedOff = true;
    reportLog(`handing off before ${nextUri}: the built-in player can't play it`);
    toast("The next song plays in the Spotify app (the built-in player can't play it)");
    await invoke("transfer", { deviceId: app.id, play: true }).catch(() => {});
    setTimeout(refresh, 1500);
  }, Math.max(0, left - 2500));
}

/* ================= visualizer ================= */
// Spotify's audio is copy-protected and its audio-analysis data isn't available to new apps,
// so these bars are an animation: they move while music plays, settle when paused, and take
// the song's colours.

function startViz(canvas, bars) {
  const ctx = canvas.getContext("2d");
  const h = new Float32Array(bars), target = new Float32Array(bars);
  let phase = Math.random() * 100, last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (ts - last < 33 || !canvas.offsetParent) return; // ~30 fps, and only when visible
    last = ts;
    const w = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const hh = (canvas.height = canvas.clientHeight * devicePixelRatio);
    const on = S.visualizer && current.playing;
    phase += 0.06;
    for (let i = 0; i < bars; i++) {
      if (on && Math.random() < 0.18) {
        // a slow wave across the bars plus random kicks feels like music without being audio
        const wave = 0.5 + 0.5 * Math.sin(phase + i * 0.35) * Math.sin(phase * 0.37 + i * 0.11);
        target[i] = 0.15 + 0.75 * wave * (0.55 + 0.45 * Math.random());
      } else if (!on) target[i] = 0.04;
      h[i] += (target[i] - h[i]) * (on ? 0.22 : 0.08);
    }
    ctx.clearRect(0, 0, w, hh);
    const styles = getComputedStyle(document.documentElement);
    const grad = ctx.createLinearGradient(0, hh, 0, 0);
    grad.addColorStop(0, (S.accentMatch && artAccent) || styles.getPropertyValue("--accent").trim() || "#fff");
    grad.addColorStop(1, styles.getPropertyValue("--accent2").trim() || "#fe9090");
    ctx.fillStyle = grad;
    const gap = w / bars, bw = Math.max(2, gap * 0.62), r = bw / 2;
    for (let i = 0; i < bars; i++) {
      const bh = Math.max(r * 2, h[i] * hh);
      const x = i * gap + (gap - bw) / 2, y = hh - bh;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, bw, bh, r) : ctx.rect(x, y, bw, bh);
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
}
startViz($("viz"), 36);
startViz($("saver-viz"), 64);
function applyVizSetting() { $("viz").classList.toggle("hidden", !S.visualizer); }
applyVizSetting();
document.addEventListener("click", (e) => { if (e.target.closest('[data-set="visualizer"]')) setTimeout(applyVizSetting, 0); });

/* ================= screensaver ================= */
// After a few idle minutes while music plays: full-screen cover, lyrics, visualizer and clock.
// Any mouse or keyboard input closes it.

let saverOn = false;
let lastLocalInput = Date.now(); // the website can only see input in its own tab
for (const ev of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(ev, () => (lastLocalInput = Date.now()), { passive: true });

async function idleSeconds() {
  if (window.AURA_WEB) return (Date.now() - lastLocalInput) / 1000;
  return invoke("idle_secs").catch(() => 0);
}

function fillSaver() {
  if (current.cover && $("saver-cover").src !== current.cover) $("saver-cover").src = current.cover;
  $("saver-cover").classList.toggle("hidden", !current.cover); // no empty box when there's no cover
  $("saver-bg").style.backgroundImage = current.cover ? `url("${current.cover}")` : "";
  $("saver-title").textContent = $("pb-title").textContent;
  $("saver-artist").textContent = $("pb-artist").textContent;
  const line = lastLine >= 0 ? lyricLines[lastLine]?.text : "";
  if ($("saver-line").textContent !== (line || "")) $("saver-line").textContent = line || "";
  $("saver-clock").textContent = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

async function enterSaver() {
  saverOn = true;
  fillSaver();
  $("saver").classList.remove("hidden");
  if (!window.AURA_WEB) {
    await win.setFullscreen(true).catch(() => {});
    await win.setAlwaysOnTop(true).catch(() => {});
  }
}

async function exitSaver() {
  saverOn = false;
  $("saver").classList.add("hidden");
  if (!window.AURA_WEB) {
    await win.setAlwaysOnTop(false).catch(() => {});
    await win.setFullscreen(false).catch(() => {});
  }
}

setInterval(async () => {
  const minutes = +S.saverMin || 0;
  if (saverOn) {
    fillSaver();
    if ((await idleSeconds()) < 2) exitSaver();
    return;
  }
  if (!minutes || !current.playing || $("app").classList.contains("hidden")) return;
  if ((await idleSeconds()) >= minutes * 60) enterSaver();
}, 1000);
$("saver").addEventListener("pointerdown", exitSaver);

/* ================= artist links outside the song lists ================= */
// The player bar and now-playing panel show artists as links too; the main view has its own
// handler (with album tiles), so this one covers everything else.
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-artist]");
  if (!a || a.closest("#view")) return;
  go({ kind: "artist", id: a.dataset.artist });
});

/* ================= TikTok Sounds ================= */
// Sounds saved from TikTok links, played by Aura itself (not Spotify). The audio element lives
// outside the page, so a song keeps playing while you browse other views.

var TT = { active: false, songs: [], idx: -1, shuffle: false, repeat: false, audio: new Audio(), urls: new Map() };

/** Volume of TikTok sounds in percent, 0 to 300. Above 100 Aura amplifies the sound,
 *  with a limiter and a soft clipper that keep the loud parts from crackling. */
function ttVolume(v, unmute = true) {
  TT.vol = Math.max(0, Math.min(300, Math.round(v)));
  TT.audio.volume = Math.min(1, TT.vol / 100);
  if (unmute) TT.audio.muted = false;
  if (TT.vol > 100 || eqGains().some(Boolean) || ttFx().mode !== "off") ttAmplify();
  if (TT.gain) {
    const boost = Math.max(1, TT.vol / 100);
    TT.gain.gain.value = boost;
    TT.drive.gain.value = (1 + (boost - 1) * 0.3) / 4; // the clipper's curve covers -4 to 4
  }
  localStorage.setItem("prism.ttVol", TT.vol / 100);
  ttVolUI();
}
/** Sends the sound through the equalizer and an amplifier. Only once it's needed: a sound can't be taken out of it again. */
function ttAmplify() {
  if (!TT.gain) {
    const ctx = TT.ctx = new AudioContext(), limit = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper();
    Object.entries({ threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.05 }).forEach(([k, x]) => (limit[k].value = x));
    clip.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * 4, a = Math.abs(x);
      return Math.sign(x) * (a < 0.65 ? a : 0.65 + 0.33 * Math.tanh((a - 0.65) / 0.33)); // unchanged up to 0.65, then bends towards 0.98
    });
    clip.oversample = "4x";
    TT.gain = ctx.createGain();
    TT.drive = ctx.createGain();
    TT.eq = EQ_BANDS.map((hz, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
      f.frequency.value = hz; f.Q.value = 1; f.gain.value = eqGains()[i];
      return f;
    });
    // the plain sound and its reverb side by side
    const from = TT.eq.reduce((a, f) => a.connect(f), ctx.createMediaElementSource(TT.audio));
    TT.dry = ctx.createDelay(1); TT.wet = ctx.createGain(); TT.room = ctx.createConvolver();
    from.connect(TT.dry).connect(TT.gain);
    from.connect(TT.room).connect(TT.wet).connect(TT.gain);
    fxApply();
    TT.gain.connect(limit).connect(TT.drive).connect(clip).connect(ctx.destination);
  }
  TT.ctx.resume().catch(() => {});
}
/* ---------- equalizer (TikTok sounds only: Spotify's own player is copy-protected, so its sound can't be changed) ---------- */

const EQ_BANDS = [60, 150, 400, 1000, 2400, 6000, 12000]; // Hz
const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0], "Bass boost": [7, 5, 1, 0, 0, 0, 0], "Extra bass": [12, 9, 2, -1, 0, 1, 1], Vocals: [-3, -2, 0, 4, 5, 2, 0],
  Treble: [0, 0, 0, 0, 2, 5, 7], "Bass + treble": [7, 4, -1, -2, 0, 4, 6], Soft: [2, 1, 0, 0, -2, -5, -7],
};
/** The chosen boost or cut per band, in dB (-12 to 12). */
function eqGains() { return EQ_BANDS.map((_, i) => Math.max(-12, Math.min(12, +S.eq?.[i] || 0))); }
function eqSet(gains) {
  S.eq = gains;
  save();
  if (TT.active && gains.some(Boolean)) ttAmplify(); // otherwise the next sound does this when it starts
  TT.eq?.forEach((f, i) => f.gain.setTargetAtTime(eqGains()[i], TT.ctx.currentTime, 0.03));
  eqPaint();
}
function eqPaint() {
  const box = $("tt-eq");
  if (!box) return;
  const g = eqGains(), name = Object.keys(EQ_PRESETS).find((k) => EQ_PRESETS[k].every((v, i) => v === g[i]));
  box.querySelectorAll(".eq-bands input").forEach((el, i) => {
    el.value = g[i]; paintRange(el);
    el.nextElementSibling.textContent = `${g[i] > 0 ? "+" : ""}${g[i]}`;
  });
  box.querySelectorAll("[data-eq]").forEach((b) => b.classList.toggle("sel", b.dataset.eq === name));
  $("tt-eq-name").textContent = name ?? "Your own";
}
function eqHtml() {
  const hz = (v) => (v < 1000 ? v : `${v / 1000}k`);
  return `<details class="tt-eq" id="tt-eq" ${S.eqClosed ? "" : "open"}>
    <summary><b>Equalizer</b><span id="tt-eq-name" class="muted"></span></summary>
    <div class="seg">${Object.keys(EQ_PRESETS).map((k) => `<button data-eq="${k}">${k}</button>`).join("")}</div>
    <div class="eq-bands">${EQ_BANDS.map((v) => `<label title="Double-click to reset"><input type="range" min="-12" max="12" step="1" aria-label="${v} Hz"><i></i><span>${hz(v)}</span></label>`).join("")}</div>
    <div class="tt-fx" id="tt-fx"><div class="seg">${Object.entries(FX_MODES).map(([k, v]) => `<button data-fx="${k}">${k === "off" ? "No reverb" : v}</button>`).join("")}</div>
      <input type="range" min="0" max="100" title="How much reverb" aria-label="Reverb amount"></div>
    <small class="muted">For TikTok sounds. Spotify doesn't let apps change the sound of its songs.</small></details>`;
}
function eqWire() {
  const box = $("tt-eq");
  box.ontoggle = () => { S.eqClosed = !box.open; save(); };
  box.querySelector(".seg").onclick = (e) => { const k = e.target.dataset.eq; if (k) eqSet([...EQ_PRESETS[k]]); };
  box.querySelectorAll(".eq-bands input").forEach((el, i) => {
    const put = (v) => eqSet(eqGains().map((g, j) => (j === i ? v : g)));
    el.oninput = () => put(+el.value);
    el.ondblclick = () => put(0);
  });
  $("tt-fx").onclick = (e) => { const m = e.target.dataset.fx; if (m) fxSet(m, ttFx().amount); };
  $("tt-fx").querySelector("input").oninput = (e) => fxSet(ttFx().mode, +e.target.value);
  eqPaint();
  fxPaint();
}

/* ---------- reverb (TikTok sounds) ---------- */

const FX_MODES = { off: "Off", reverb: "Reverb", reverse: "Reverse reverb" };
const FX_REVERSE = 0.6; // seconds a reversed echo swells up before the sound it belongs to
const ttFx = () => ({ mode: FX_MODES[S.fxMode] ? S.fxMode : "off", amount: Math.max(0, Math.min(100, +(S.fxAmount ?? 50))) });
/** How far the sound you hear runs behind the player: the swell has to come first. */
const ttFxDelay = () => (TT.room && ttFx().mode === "reverse" ? FX_REVERSE : 0);

function fxApply() {
  if (!TT.room) return;
  const { mode, amount } = ttFx(), ctx = TT.ctx;
  if (TT.roomMode !== mode || !TT.room.buffer === (mode !== "off")) {
    TT.roomMode = mode;
    if (mode === "off") TT.room.buffer = null;
    else {
      // an echo is noise that fades away; played backwards it swells up instead
      const secs = mode === "reverse" ? FX_REVERSE : 2.4, n = Math.round(secs * ctx.sampleRate), room = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = room.getChannelData(ch);
        for (let i = 0; i < n; i++) d[mode === "reverse" ? n - 1 - i : i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
      }
      TT.room.buffer = room;
    }
  }
  TT.dry.delayTime.value = mode === "reverse" ? FX_REVERSE : 0;
  TT.wet.gain.value = mode === "off" ? 0 : (amount / 100) * 2;
}
function fxSet(mode, amount) {
  S.fxMode = mode; S.fxAmount = amount;
  save();
  if (TT.active && mode !== "off") ttAmplify();
  fxApply();
  fxPaint();
}
function fxPaint() {
  const box = $("tt-fx");
  if (!box) return;
  const { mode, amount } = ttFx(), r = box.querySelector("input");
  box.querySelectorAll("[data-fx]").forEach((b) => b.classList.toggle("sel", b.dataset.fx === mode));
  r.value = amount; paintRange(r);
  r.disabled = mode === "off";
}

/** Shows the TikTok volume slider in the bottom bar instead of Spotify's while a TikTok sound is on. */
function ttVolUI() {
  $("volume").classList.toggle("hidden", TT.active);
  $("tt-bar-vol").classList.toggle("hidden", !TT.active);
  $("tt-bar-pct").classList.toggle("hidden", !TT.active);
  $("tt-bar-pct").textContent = `${TT.vol}%`;
  for (const el of [$("tt-bar-vol"), $("tt-vol")]) if (el) { el.value = TT.vol; paintRange(el); }
  const muted = TT.active ? TT.audio.muted : volBeforeMute != null;
  $("btn-mute").classList.toggle("on", muted);
  $("btn-mute").innerHTML = icon(muted ? "mute" : "vol");
}
TT.vol = Math.round(Math.min(3, Number(localStorage.getItem("prism.ttVol") ?? 1)) * 100);
TT.audio.volume = Math.min(1, TT.vol / 100);
$("tt-bar-vol").oninput = (e) => ttVolume(+e.target.value);

async function ttUrl(id, kind) {
  const key = id + kind;
  if (!TT.urls.has(key)) {
    const buf = await invoke("tiktok_file", { id, kind });
    TT.urls.set(key, URL.createObjectURL(new Blob([buf], { type: kind === "mp3" ? "audio/mpeg" : "image/jpeg" })));
  }
  return TT.urls.get(key);
}
const ttSec = (s = 0) => fmt(Math.max(0, s) * 1000);

async function ttPlay(i) {
  const s = TT.songs[i];
  if (!s) return;
  laStop();
  TT.idx = i;
  TT.active = true;
  current.playing = false;
  ttVolume(TT.vol, false);
  TT.audio.src = await ttUrl(s.id, "mp3");
  await TT.audio.play().catch(() => {});
  invoke("control", { action: "pause" }).catch(() => {}); // don't play over Spotify
  ttSync();
}
function ttStep(dir) {
  const n = TT.songs.length;
  if (!n) return;
  if (TT.shuffle && n > 1) {
    let j; do j = Math.floor(Math.random() * n); while (j === TT.idx);
    return ttPlay(j);
  }
  ttPlay((TT.idx + dir + n) % n);
}
TT.audio.onended = () => (TT.repeat ? ttPlay(TT.idx) : ttStep(1));
TT.audio.onplay = TT.audio.onpause = () => { if (TT.ctx && !TT.audio.paused) TT.ctx.resume().catch(() => {}); ttSync(); };
for (const ev of ["playing", "pause", "seeked"]) TT.audio.addEventListener(ev, () => {
  clearTimeout(TT.discord);
  TT.discord = setTimeout(() => TT.active && updateDiscord(), 400); // once per change of song
});
TT.audio.ontimeupdate = () => {
  const bar = $("tt-seek");
  if (!bar || bar.dragging) return;
  const d = TT.audio.duration || 0;
  bar.max = d || 1; bar.value = TT.audio.currentTime;
  bar.style.setProperty("--p", `${d ? (TT.audio.currentTime / d) * 100 : 0}%`);
  $("tt-cur").textContent = ttSec(TT.audio.currentTime);
  $("tt-dur").textContent = ttSec(d);
};

/** Updates the player card and the playing row on the TikTok page, if it's open. */
async function ttSync() {
  const s = TT.songs[TT.idx];
  const playing = s && !TT.audio.paused;
  if (TT.active && s) await ttBar(s, playing);
  const card = $("tt-player");
  if (!card) return;
  $("tt-title").textContent = s ? s.title : "Pick a sound";
  $("tt-artist").textContent = s ? s.artist : "Paste a TikTok link above to add one";
  $("tt-toggle").innerHTML = icon(playing ? "pause" : "play");
  $("tt-shuffle").classList.toggle("on", TT.shuffle);
  $("tt-repeat").classList.toggle("on", TT.repeat);
  card.classList.toggle("playing", !!playing);
  $$("#tt-list .trow").forEach((r) => {
    const on = TT.active && r.dataset.id === s?.id;
    r.classList.toggle("playing", on);
    r.classList.toggle("paused", on && !playing);
    const num = r.querySelector(".num");
    num.innerHTML = on ? `<span><span class="eq"><i></i><i></i><i></i></span></span>` : `<span>${Number(r.dataset.i) + 1}</span>`;
  });
  const art = $("tt-art");
  art.src = await ttCover(s);
}

/** Cover for a sound, or Aura's logo if there's none (or it won't load). */
async function ttCover(s) {
  return s?.cover ? ttUrl(s.id, "jpg").catch(() => "logo.png") : "logo.png";
}

/** Shows the TikTok sound in the bottom player, Now Playing panel, mini player and lyrics view. */
async function ttBar(s, playing) {
  $$("[data-toggle]").forEach((b) => (b.innerHTML = icon(playing ? "pause" : "play")));
  $("shuffle").classList.toggle("on", TT.shuffle);
  $("repeat").classList.toggle("on", TT.repeat);
  $("repeat").querySelector("i").textContent = TT.repeat ? "1" : "";
  if (ttBar.shown === s.id) return;
  ttBar.shown = s.id;
  current.uri = null; // so Spotify's song is shown again when it takes back over
  $("np-title").textContent = $("pb-title").textContent = $("mini-title").textContent = $("lv-title").textContent = s.title;
  $("pb-artist").textContent = $("mini-artist").textContent = $("lv-artist").textContent = s.artist;
  $("np-sub").textContent = `${s.artist} — TikTok`;
  $("np-plays").textContent = "";
  subsShow();
  $("like").classList.remove("liked");
  const cover = await ttCover(s);
  for (const id of ["np-cover", "pb-cover", "mini-cover", "lv-cover"]) $(id).src = cover;
  $("lv-bg").style.backgroundImage = `url("${cover}")`;
  markPlaying();
}

/* ---------- the full song of a TikTok sound, on Spotify ---------- */

const FULL = { id: null, q: "", hits: null, busy: false };

/** What to search for: the sound's name without the things TikTok users add to it. */
function fullQuery(s) {
  const clean = (v) => String(v ?? "").replace(/[\u3164\u115f\u1160\uffa0\u200b-\u200f\u2060\ufeff]/g, " ") // blank letters used as empty names
    .replace(/#\S+/g, " ").replace(/[([][^)\]]*(sped|speed|slow|reverb|remix|edit|tiktok|version|nightcore)[^)\]]*[)\]]/gi, " ")
    .replace(/\b(sped up|speed up|slowed( down)?|reverb|nightcore)\b|\s\+\s/gi, " ").replace(/\s+/g, " ").trim();
  const title = clean(s.title);
  if (/^(original sound|som original|sonido original|son original|originalton|original lyd|unknown sound)\b/i.test(title)) return "";
  return `${title} ${clean(s.artist).replace(/^unknown artist$/i, "")}`.trim();
}
async function fullFind(q) {
  const id = FULL.id;
  if (!q) return $("full-q")?.focus();
  Object.assign(FULL, { q, busy: true, hits: null });
  fullPaint();
  const r = await invoke("search", { query: q }).catch((e) => { toast(`Search: ${e}`); return null; });
  if (FULL.id !== id || FULL.q !== q) return; // another sound or another search by now
  FULL.busy = false;
  FULL.hits = r && normalize(r.tracks?.items || []).slice(0, 10);
  fullPaint();
}
/** The "Full song" card on the TikTok page. */
function fullPaint() {
  const box = $("tt-full"), s = TT.songs[TT.idx];
  if (s && FULL.id !== s.id) Object.assign(FULL, { id: s.id, q: fullQuery(s), hits: null, busy: false });
  if (!box) return;
  box.classList.toggle("hidden", !s);
  if (!s) return;
  box.innerHTML = `<div class="subs-head"><b>Full song on Spotify</b></div>
    <form class="full-find"><input id="full-q" placeholder="Song and artist" autocomplete="off" value="${esc(FULL.q)}"><button class="pill accent">${FULL.busy ? "Searching…" : "Find the full song"}</button></form>
    ${!FULL.hits ? "" : FULL.hits.length ? `<div class="qlist full-hits">${FULL.hits.map((t, i) => `<div class="qrow heard-row" data-hit="${i}">
        <img src="${esc(t.album?.images?.at(-1)?.url || "logo.png")}" alt="" onerror="this.onerror=null;this.src='logo.png'">
        <div><b>${esc(t.name)}</b><span>${esc(artists(t))} · ${fmt(durOf(t))}</span></div>
        <button class="ic" data-h="like" title="Save to Liked Songs">${icon("heart")}</button>
        <button class="ic" data-h="playlist" title="Add to playlist">${icon("plus")}</button></div>`).join("")}</div>`
      : `<small class="muted">Nothing found. Try the song's real name together with the artist.</small>`}`;
  box.querySelector("form").onsubmit = (e) => { e.preventDefault(); if (!FULL.busy) fullFind($("full-q").value.trim()); };
  box.onclick = (e) => {
    const t = FULL.hits?.[e.target.closest("[data-hit]")?.dataset.hit], act = e.target.closest("[data-h]")?.dataset.h;
    if (!t) return;
    if (act === "like") return call("set_liked", { id: trackUri(t), on: true }).then(() => toast(`Saved “${t.name}” to Liked Songs`)).catch(() => {});
    if (act === "playlist") return pickPlaylist(trackUri(t), e.clientX, e.clientY);
    playList([t], trackUri(t));
  };
}

/* ---------- subtitles for TikTok sounds ---------- */
// TikTok sounds are clips, often renamed, so lyrics services rarely know them. Aura listens to the
// sound itself instead, with a small speech recognition model that runs on this device.

let subs = {}; // sound id -> [{ t: ms, text }], empty when no singing was heard
try { subs = JSON.parse(localStorage.getItem("aura.ttSubs") || "{}"); } catch {}
const SUBS = { busy: null, status: "", editing: false, failed: new Set() };
const subsNow = () => (TT.active ? TT.songs[TT.idx] : null);
function subsSave(id, lines) {
  subs[id] = lines;
  try { localStorage.setItem("aura.ttSubs", JSON.stringify(subs)); } catch {}
}

/** Loads the playing sound's subtitles into every lyrics view. */
function subsShow() {
  const s = subsNow();
  SUBS.editing = false;
  subsPaint();
  if (TT.songs[TT.idx]?.id !== FULL.id || !$("tt-full")?.firstChild) fullPaint(); // keeps what's being typed
  if (!s) return;
  lyricLines = subs[s.id] ?? [];
  paintLyrics(`<p class="none">${subs[s.id] ? "No singing heard in this sound." : "No subtitles yet. Make them on the TikTok Sounds page."}</p>`);
  if (S.translateTo && lyricLines.length) translateLyrics();
  if (S.autoSubs && !subs[s.id] && !SUBS.failed.has(s.id)) subsMake(s);
}

/** The Subtitles card on the TikTok page. */
function subsPaint() {
  const box = $("tt-subs");
  if (!box) return;
  const s = subsNow(), have = s && subs[s.id], busy = s && SUBS.busy === s.id;
  box.innerHTML = `<div class="subs-head"><b>Subtitles</b>${s && !busy && !SUBS.editing
    ? `<button class="pill" data-subs="edit">${have?.length ? "Edit" : "Write them yourself"}</button>
       <button class="pill ${have ? "" : "accent"}" data-subs="make">${have ? "Listen again" : "Make subtitles"}</button>` : ""}</div>`
    + (!s ? `<small class="muted">Play a sound to see its words here.</small>`
      : busy ? `<small class="muted" id="subs-status">${esc(SUBS.status)}</small>`
      : SUBS.editing ? `<textarea id="subs-text" spellcheck="false" placeholder="[0:05.0] First line\n[0:08.5] Second line"></textarea>
        <div class="subs-head"><small class="muted">The time in front is when the line starts.</small><button class="pill" data-subs="cancel">Cancel</button><button class="pill accent" data-subs="save">Save</button></div>`
      : have?.length ? `<div class="lyrics" id="tt-lyrics"></div>`
      : have ? `<small class="muted">No singing heard in this sound.</small>`
      : `<small class="muted">Aura listens to the sound and writes down the words, on this device. The first time it downloads about 100 MB.</small>`);
  if (SUBS.editing && s) {
    const ta = $("subs-text");
    ta.value = (have ?? []).map((l) => `[${Math.floor(l.t / 60000)}:${((l.t % 60000) / 1000).toFixed(1).padStart(4, "0")}] ${l.text}`).join("\n");
    ta.focus();
  }
  box.onclick = (e) => {
    const a = e.target.dataset.subs;
    if (!a) return;
    if (a === "make") { S.autoSubs = true; save(); return subsMake(s); }
    if (a === "save") {
      const lines = $("subs-text").value.split("\n").map((l) => l.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.+)$/))
        .filter(Boolean).map((m) => ({ t: Math.round((+m[1] * 60 + +m[2]) * 1000), text: m[3].trim() })).sort((x, y) => x.t - y.t);
      if (!lines.length && $("subs-text").value.trim()) return toast("Start each line with its time, like [0:05.0]");
      subsSave(s.id, lines);
      return subsShow();
    }
    if (a === "cancel") return subsShow();
    SUBS.editing = true;
    subsPaint();
  };
}

/** Speech recognition in a worker, so the app stays smooth and the library can't reach the rest of Aura. */
const SUBS_WORKER = `
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5";
self.onmessage = async (e) => {
  try {
    const sizes = {};
    const asr = await pipeline("automatic-speech-recognition", "onnx-community/whisper-base", { dtype: "q8", device: "wasm", progress_callback: (p) => {
      if (p.status !== "progress" || !p.total) return;
      sizes[p.file] = [p.loaded, p.total];
      const [a, b] = Object.values(sizes).reduce((x, y) => [x[0] + y[0], x[1] + y[1]], [0, 0]);
      if (b > 5e6) self.postMessage({ progress: a / b });
    } });
    self.postMessage({ listening: true });
    const r = await asr(e.data, { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
    self.postMessage({ chunks: r.chunks });
  } catch (err) { self.postMessage({ error: String(err?.message ?? err) }); }
};`;

/** Turns what was recognized into subtitle lines: no "[Music]", and long stretches split up. */
function subsLines(chunks, durMs) {
  const out = [];
  for (const c of chunks) {
    let from = (c.timestamp?.[0] ?? 0) * 1000;
    const to = c.timestamp?.[1] != null ? c.timestamp[1] * 1000 : durMs;
    const parts = c.text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, "♪").split("♪").map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x))
      .flatMap((x) => (x.length > 60 ? x.match(/.{1,45}(?:\s|$)|\S+/g).map((y) => y.trim()).filter(Boolean) : [x]));
    const total = parts.reduce((n, x) => n + x.length, 0);
    // an instrumental intro counts as part of the first words: people sing about 11 letters a second
    if (to - from > 10000) from = Math.max(from, to - (total / 11) * 1000);
    let done = 0;
    for (const text of parts) {
      out.push({ t: Math.round(from + ((to - from) * done) / total), text });
      done += text.length;
    }
  }
  return out;
}

async function subsMake(s) {
  if (SUBS.busy) return;
  SUBS.busy = s.id;
  const say = (msg) => { SUBS.status = msg; const el = $("subs-status"); if (el) el.textContent = msg; };
  say("Getting ready…");
  subsPaint();
  let worker, src;
  try {
    const bytes = await (await fetch(await ttUrl(s.id, "mp3"))).arrayBuffer();
    const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes); // the model wants 16 kHz mono
    const mono = new Float32Array(audio.length);
    for (let ch = 0; ch < audio.numberOfChannels; ch++) audio.getChannelData(ch).forEach((v, i) => (mono[i] += v / audio.numberOfChannels));
    src = URL.createObjectURL(new Blob([SUBS_WORKER], { type: "text/javascript" }));
    worker = new Worker(src, { type: "module" });
    const chunks = await new Promise((ok, no) => {
      worker.onerror = () => no("couldn't load the speech recognition. Are you online?");
      worker.onmessage = ({ data }) => {
        if (data.progress) say(`Loading speech recognition… ${Math.round(data.progress * 100)}%`);
        else if (data.listening) say("Listening to the sound…");
        else if (data.error) no(data.error);
        else ok(data.chunks);
      };
      worker.postMessage(mono, [mono.buffer]);
    });
    subsSave(s.id, subsLines(chunks, audio.duration * 1000));
  } catch (e) {
    SUBS.failed.add(s.id); // don't try by itself again until Aura restarts
    toast(`Subtitles: ${e?.message ?? e}`);
  } finally {
    worker?.terminate(); // frees the memory
    if (src) URL.revokeObjectURL(src);
    SUBS.busy = null;
  }
  if (!SUBS.editing) subsShow(); // also starts on the sound playing by now, if that one has none yet
}

/** Hands the player back to Spotify. */
function ttStop() {
  if (!TT?.active) return;
  TT.active = false;
  ttBar.shown = null;
  TT.audio.pause();
  ttVolUI();
  subsPaint();
  ttSync();
  refresh();
  updateDiscord();
}

async function renderTikTok(el) {
  const playingId = TT.songs[TT.idx]?.id;
  TT.songs = await invoke("tiktok_list");
  if (Date.now() - SYNC.last > 60000) syncSoon(500);
  el.innerHTML = `<div class="tt-page">
    <div class="view-head">
      <div class="eyebrow">YOUR SOUNDS</div><h1>TikTok Sounds</h1>
      <form class="tt-add" id="tt-add">
        ${icon("note")}<input id="tt-link" placeholder="Paste a TikTok link (tiktok.com/@user/video/… or vm.tiktok.com/…)" autocomplete="off" />
        <button class="pill accent" id="tt-add-btn">Add song</button>
      </form>
    </div>
    <div class="tt-player" id="tt-player">
      <img id="tt-art" class="tt-art" alt="" onerror="this.onerror=null;this.src='logo.png'">
      <div class="tt-info">
        <div class="eyebrow">NOW PLAYING</div>
        <h2 id="tt-title"></h2><p id="tt-artist" class="muted"></p>
        <div class="tt-ctrl">
          <button class="ic" id="tt-shuffle" title="Shuffle">${icon("shuffle")}</button>
          <button class="ic" id="tt-prev" title="Previous">${icon("prev")}</button>
          <button class="big-play" id="tt-toggle"></button>
          <button class="ic" id="tt-next" title="Next">${icon("next")}</button>
          <button class="ic" id="tt-repeat" title="Repeat one">${icon("repeat")}</button>
          <input type="range" id="tt-vol" class="tt-vol" min="0" max="300" title="Volume (above 100% is extra loud)">
        </div>
        <div class="tt-seekrow"><span id="tt-cur">0:00</span><input type="range" id="tt-seek" min="0" max="1" step="0.1" value="0"><span id="tt-dur">0:00</span></div>
      </div>
    </div>
    <div class="tt-eq" id="tt-subs"></div>
    <div class="tt-eq hidden" id="tt-full"></div>
    ${eqHtml()}
    ${TT.songs.length ? `<table class="tracks" id="tt-list">
      <thead><tr><th>#</th><th>TITLE</th><th class="tt-added">ADDED</th><th class="tt-acts"></th><th>${icon("clock").replace("<svg>", '<svg style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2">')}</th></tr></thead>
      <tbody>${TT.songs.map((s, i) => `
        <tr class="trow" data-i="${i}" data-id="${esc(s.id)}">
          <td class="num"><span>${i + 1}</span></td>
          <td class="title"><div class="t-cell"><img data-cover="${s.cover ? esc(s.id) : ""}" src="logo.png" onerror="this.onerror=null;this.src='logo.png'"><div>
            <b>${esc(s.title)}</b><span>${esc(s.artist)}</span></div></div></td>
          <td class="muted tt-added">${esc(new Date(s.added).toLocaleDateString())}</td>
          <td class="tt-acts">
            <button class="ic" data-act-tt="rename" title="Edit song name">${icon("dots")}</button>
            <button class="ic" data-act-tt="remove" title="Remove">${icon("x")}</button></td>
          <td class="muted">${ttSec(s.duration)}</td>
        </tr>`).join("")}</tbody></table>`
      : `<div class="empty">No sounds yet. Paste a TikTok link above and press <b>Add song</b>: Aura saves the sound and its name so you can play it right here.</div>`}
    <div class="la-help" id="tt-sync"></div></div>`;
  renderSync();
  eqWire();
  subsShow();

  // keep the current song selected even though the list was reloaded
  TT.idx = TT.songs.findIndex((s) => s.id === playingId);
  el.querySelectorAll("img[data-cover]").forEach(async (img) => {
    if (img.dataset.cover) img.src = await ttUrl(img.dataset.cover, "jpg").catch(() => "logo.png");
  });

  $("tt-add").onsubmit = async (e) => {
    e.preventDefault();
    const link = $("tt-link").value.trim();
    if (!link) return;
    const btn = $("tt-add-btn");
    btn.disabled = true; btn.textContent = "Adding…";
    try {
      const s = await invoke("tiktok_add", { link });
      ttTouched(s.id);
      toast(`Added “${s.title}”`);
      await renderTikTok(el);
    } catch (err) {
      toast(String(err));
      btn.disabled = false; btn.textContent = "Add song";
    }
  };
  $("tt-toggle").onclick = () => (TT.idx < 0 ? ttPlay(0) : TT.audio.paused ? TT.audio.play() : TT.audio.pause());
  $("tt-prev").onclick = () => (TT.audio.currentTime > 3 ? (TT.audio.currentTime = 0) : ttStep(-1));
  $("tt-next").onclick = () => ttStep(1);
  $("tt-shuffle").onclick = () => { TT.shuffle = !TT.shuffle; ttSync(); };
  $("tt-repeat").onclick = () => { TT.repeat = !TT.repeat; ttSync(); };
  const vol = $("tt-vol");
  vol.value = TT.vol; paintRange(vol);
  vol.oninput = () => ttVolume(+vol.value);
  const seek = $("tt-seek");
  seek.oninput = () => { seek.dragging = true; $("tt-cur").textContent = ttSec(seek.value); };
  seek.onchange = () => { TT.audio.currentTime = seek.value; seek.dragging = false; };

  $("tt-list")?.addEventListener("click", async (e) => {
    const row = e.target.closest("tr.trow");
    if (!row) return;
    const s = TT.songs[row.dataset.i];
    const act = e.target.closest("[data-act-tt]")?.dataset.actTt;
    if (act === "remove") {
      if (!confirm(`Remove “${s.title}” from TikTok Sounds?`)) return;
      if (TT.songs[TT.idx]?.id === s.id) ttDrop();
      await invoke("tiktok_remove", { id: s.id });
      ttTouched(s.id, true);
      return renderTikTok(el);
    }
    if (act === "rename") {
      const title = prompt("Song name", s.title);
      if (title === null) return;
      const artist = prompt("Artist", s.artist);
      if (artist === null) return;
      await invoke("tiktok_rename", { id: s.id, title, artist });
      ttTouched(s.id);
      return renderTikTok(el);
    }
    if (TT.songs[TT.idx]?.id === s.id) TT.audio.paused ? TT.audio.play() : TT.audio.pause();
    else ttPlay(Number(row.dataset.i));
  });
  ttSync();
  TT.audio.ontimeupdate();
}

/* ================= Listen Along ================= */
// Follows a friend's music: Lanyard (lanyard.rest) shares the Discord status of people who joined
// its Discord server. Friends on normal Spotify show up through Discord's own Spotify status,
// friends on Aura through the song id Aura puts in its status (see discord.rs).

const LANYARD_INVITE = "https://discord.gg/UrXF2cfJ7F";
var LA = { friends: [], data: new Map(), follow: null, uri: null, start: 0, playing: false, fixes: 0, appliedAt: 0,
  ws: null, beat: null, retry: null, wait: 5000, pauseTimer: null, filler: false, gone: false, busy: false, again: false };
try { LA.friends = JSON.parse(localStorage.getItem("aura.friends") || "[]").filter((f) => /^\d{17,20}$/.test(f?.id)); } catch {}
const laSave = () => { try { localStorage.setItem("aura.friends", JSON.stringify(LA.friends)); } catch {} };
const onListenPage = () => navHist.stack[navHist.idx]?.kind === "listen";
const laNeeded = () => LA.friends.length > 0 && entered; // always: the sidebar and notifications use it too
const laAvatar = (id) => {
  const a = LA.data.get(id)?.discord_user?.avatar;
  return a ? `https://cdn.discordapp.com/avatars/${id}/${a}.png?size=96` : "logo.png";
};
const laName = (id) => LA.friends.find((f) => f.id === id)?.name ?? "your friend";

/** The song in someone's Discord status, or null. */
function laSong(p) {
  const s = laStatusSong(p);
  return s && s.end && Date.now() > s.end + 15000 ? null : s;
}
function laStatusSong(p) {
  const s = p?.spotify;
  if (s && /^[A-Za-z0-9]{22}$/.test(s.track_id ?? "") && s.timestamps?.start) {
    return { uri: `spotify:track:${s.track_id}`, title: s.song, artist: s.artist, art: s.album_art_url, start: +s.timestamps.start, end: +s.timestamps.end || 0 };
  }
  const a = (p?.activities ?? []).find((x) => /^spotify:track:[A-Za-z0-9]{22}$/.test(x.party?.id ?? "") && x.timestamps?.start);
  if (!a) return null;
  return {
    uri: a.party.id, title: a.details, artist: a.state, start: +a.timestamps.start, end: +a.timestamps.end || 0,
    art: (a.assets?.large_image ?? "").startsWith("mp:") ? a.assets.large_image.replace("mp:", "https://media.discordapp.net/") : "",
  };
}

/* ---------- live updates ---------- */

function laClose() {
  clearInterval(LA.beat); clearTimeout(LA.retry);
  LA.beat = LA.retry = null;
  const ws = LA.ws;
  LA.ws = null;
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
}
function laConnect() {
  laClose();
  if (!laNeeded()) return;
  const ws = LA.ws = new WebSocket("wss://api.lanyard.rest/socket");
  const say = (msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.op === 1) {
      LA.wait = 5000;
      say({ op: 2, d: { subscribe_to_ids: LA.friends.map((f) => f.id) } });
      LA.beat = setInterval(() => (laNeeded() ? say({ op: 3 }) : laClose()), m.d.heartbeat_interval);
    } else if (m.t === "INIT_STATE") {
      for (const f of LA.friends) LA.data.set(f.id, m.d[f.id] ?? null);
      laChanged();
    } else if (m.t === "PRESENCE_UPDATE") {
      const id = m.d.user_id ?? m.d.discord_user?.id;
      LA.data.set(id, m.d);
      laChanged(id);
    }
  };
  ws.onclose = () => { clearInterval(LA.beat); LA.ws = null; LA.retry = setTimeout(laConnect, LA.wait); LA.wait = Math.min(LA.wait * 2, 60000); };
}
function laChanged(id) {
  for (const f of LA.friends) if (!id || f.id === id) laNotice(f.id);
  laSide();
  if (onListenPage()) laPaint();
  if (LA.follow && (!id || id === LA.follow)) laSync();
}

/* ---------- following ---------- */

function laStart(id) {
  Object.assign(LA, { follow: id, uri: null, playing: false, fixes: 0, filler: false, gone: false });
  laBadge();
  if (onListenPage()) laPaint();
  if (!LA.ws) laConnect();
  laSync();
}
/** Stops following; the current song keeps playing. Called when you pick, skip, pause or seek yourself. */
function laStop() {
  if (!LA?.follow) return;
  const name = laName(LA.follow);
  LA.follow = null;
  LA.filler = LA.gone = false;
  clearTimeout(LA.pauseTimer);
  LA.pauseTimer = null;
  toast(`Stopped listening along with ${name}`);
  updateDiscord();
  laBadge();
  if (onListenPage()) laPaint();
}

/** Makes Aura play what the friend plays. One run at a time; changes meanwhile cause another run. */
async function laSync() {
  if (LA.busy) { LA.again = true; return; }
  LA.busy = true;
  try {
    do { LA.again = false; await laApply(LA.follow); } while (LA.again && LA.follow);
  } finally { LA.busy = false; }
}
async function laApply(id) {
  if (!id) return;
  const s = laSong(LA.data.get(id));
  if (!s) {
    // Discord drops the status when they pause, and sometimes briefly between songs: wait a little
    if (LA.gone) {
      LA.gone = LA.playing = false;
      await laFill(id);
    } else if (LA.playing && !LA.pauseTimer) {
      LA.pauseTimer = setTimeout(() => { LA.pauseTimer = null; LA.gone = true; laSync(); }, 5000);
    }
    return laBadge();
  }
  LA.gone = false;
  clearTimeout(LA.pauseTimer);
  LA.pauseTimer = null;
  if (s.end && Date.now() > s.end) return; // that song just finished: the next one is on its way
  if (s.uri !== LA.uri || !LA.playing) {
    if (s.uri !== LA.uri) LA.fixes = 0;
    Object.assign(LA, { uri: s.uri, start: s.start, playing: true, filler: false, since: Date.now(), logged: false });
    ttStop();
    lastPlay.uris = [s.uri];
    await pickDeviceFor(s.uri);
    if (LA.follow !== id) return;
    await withDevice(() => invoke("play_uris", { uris: [s.uri], start: s.uri }), true);
    await new Promise((r) => setTimeout(r, 700)); // the player needs a moment before it can seek
    if (LA.follow !== id) return;
    if (Date.now() - s.start > 2500) await laSeek(s.start);
    setTimeout(refresh, 500);
    setTimeout(updateDiscord, 1500); // same song as before: no song change to update the status
  } else if (Math.abs(s.start - LA.start) > 3000) { // they jumped in the song
    LA.start = s.start;
    await laSeek(s.start);
  }
  LA.appliedAt = Date.now();
  laBadge();
}
/** Your own playlists, the ones Spotify lets Aura read. */
const ownPlaylists = () => playlistCache.filter((p) => p.collaborative || (me?.id && p.owner?.id === me.id));

/** The friend stopped: play your own music, shuffled, until they play something again. */
async function laFill(id) {
  const tracksOf = (kind, plId) => invoke("library", { kind, id: plId ?? null }).then((r) => normalize(r.items || [])).catch(() => []);
  let tracks = [];
  if (S.laFiller !== "none") {
    const mine = ownPlaylists(), chosen = mine.find((p) => p.id === S.laFiller);
    // no choice made: your first playlist that has songs; Liked Songs if there's none
    const tryThese = S.laFiller === "liked" ? [] : chosen ? [chosen] : mine.slice(0, 5);
    for (const p of tryThese) if (!tracks.length && LA.follow === id) tracks = await tracksOf("playlist", p.id);
    if (!tracks.length && LA.follow === id) tracks = await tracksOf("liked");
  }
  if (LA.follow !== id || laSong(LA.data.get(id))) return; // stopped following, or they're back already
  const uris = tracks.map(trackUri).filter((u) => /^spotify:track:/.test(u));
  if (!uris.length) {
    await invoke("control", { action: "pause" }).catch(() => {});
    setTimeout(refresh, 400);
    return;
  }
  for (let i = uris.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [uris[i], uris[j]] = [uris[j], uris[i]]; }
  lastPlay.uris = uris.slice(0, 100);
  LA.filler = true;
  await pickDeviceFor(uris[0]);
  if (LA.follow !== id) return;
  await withDevice(() => invoke("play_uris", { uris: lastPlay.uris, start: uris[0] }), true);
  setTimeout(refresh, 500);
}
async function laSeek(start) {
  const ms = Math.max(0, Date.now() - start);
  await invoke("seek", { ms }).catch(() => {});
  current.pos = ms; current.at = performance.now();
}
// Buffering or a retry can leave Aura behind: line it up again, at most 3 times per song
setInterval(() => {
  if (LA.follow && LA.playing && !LA.pauseTimer && !laSong(LA.data.get(LA.follow))) laChanged(LA.follow); // song long over
  heardLog();
  if (!LA.follow || !LA.playing || LA.busy || !current.playing || current.uri !== LA.uri) return;
  if (LA.fixes >= 3 || Date.now() - LA.appliedAt < 8000) return;
  const off = Date.now() - LA.start - (current.pos + performance.now() - current.at);
  if (Math.abs(off) < 4000 || Date.now() - LA.start > current.dur) return;
  LA.fixes++;
  LA.appliedAt = Date.now();
  laSeek(LA.start);
}, 5000);

/** The "Listening along with …" pill above the player. */
function laBadge() {
  const b = $("la-badge");
  b.classList.toggle("hidden", !LA.follow);
  laSide();
  if (!LA.follow) return;
  $("la-badge-text").textContent = laSong(LA.data.get(LA.follow))
    ? `Listening along with ${laName(LA.follow)}`
    : LA.filler ? `Playing your music until ${laName(LA.follow)} is back` : `Waiting for ${laName(LA.follow)} to play something`;
}
$("la-badge-stop").onclick = laStop;

/* ---------- page ---------- */

function renderListen(el) {
  el.innerHTML = `
    <div class="view-head">
      <div class="eyebrow">WITH FRIENDS</div><h1>Listen Along</h1>
      <form class="tt-add" id="la-add">
        ${icon("users")}<input id="la-id" placeholder="Your friend's Discord user ID" autocomplete="off" inputmode="numeric" />
        <button class="pill accent" id="la-add-btn">Add friend</button>
      </form>
    </div>
    <div class="qlist" id="la-list"></div>
    <label class="la-filler">When their music stops, play
      <select id="la-filler"><option value="auto">my first playlist</option><option value="liked">Liked Songs</option>
        ${ownPlaylists().map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}<option value="none">nothing (wait)</option></select></label>
    <div id="heard"></div>
    <div class="la-help">
      <h3>How to add a friend</h3>
      <ol>
        <li>Your friend joins the Lanyard server on Discord once. <button class="pill" id="la-invite">Copy invite link</button></li>
        <li>In Discord, turn on <b>Settings → Advanced → Developer Mode</b>, right-click your friend and choose <b>Copy User ID</b>.</li>
        <li>Paste the ID above.</li>
      </ol>
      <p>Your friend needs Spotify linked to Discord, or Aura for Windows with its Discord status on.
        To let friends follow you, join the same server and send them your own user ID.</p>
      <p>Joining Lanyard makes someone's Discord status, including their music, visible to anyone who has their ID. Leaving the server stops it.</p>
    </div>`;
  $("la-filler").value = S.laFiller;
  if (!$("la-filler").value) $("la-filler").value = "auto"; // that playlist is gone
  $("la-filler").onchange = (e) => { S.laFiller = e.target.value; save(); };
  $("la-invite").onclick = () => navigator.clipboard.writeText(LANYARD_INVITE)
    .then(() => toast("Invite link copied. Send it to your friend.")).catch(() => toast(LANYARD_INVITE));
  $("la-add").onsubmit = async (e) => {
    e.preventDefault();
    const id = $("la-id").value.match(/\d{17,20}/)?.[0];
    if (!id) return toast("A Discord user ID is a long number, 17 to 20 digits.");
    if (LA.friends.some((f) => f.id === id)) return toast("That friend is already on your list.");
    const btn = $("la-add-btn");
    btn.disabled = true;
    try {
      const r = await (await fetch(`https://api.lanyard.rest/v1/users/${id}`)).json();
      if (!r.success) {
        return toast(r.error?.code === "user_not_monitored"
          ? "Lanyard can't see that person yet. They need to join its Discord server first." : r.error?.message ?? "Lanyard didn't accept that ID.");
      }
      const u = r.data.discord_user;
      LA.friends.push({ id, name: u.global_name || u.username });
      LA.data.set(id, r.data);
      laState.set(id, { on: !!laSong(r.data), offAt: 0 });
      laSave();
      laSide();
      laConnect();
      if ($("la-id")) $("la-id").value = "";
      if (onListenPage()) laPaint();
    } catch { toast("Couldn't reach Lanyard. Try again in a moment."); } finally { btn.disabled = false; }
  };
  $("la-list").onclick = (e) => {
    const id = e.target.closest("[data-friend]")?.dataset.friend;
    const act = e.target.closest("[data-la]")?.dataset.la;
    if (!id || !act) return;
    if (act === "follow") return LA.follow === id ? laStop() : laStart(id);
    const song = laSong(LA.data.get(id));
    if (act === "like") return song && call("set_liked", { id: song.uri, on: true }).then(() => toast(`Saved “${song.title}” to Liked Songs`)).catch(() => {});
    if (act === "playlist") return song && pickPlaylist(song.uri, e.clientX, e.clientY);
    if (LA.follow === id) laStop();
    LA.friends = LA.friends.filter((f) => f.id !== id);
    LA.data.delete(id);
    laState.delete(id);
    if ($("la-card").dataset.friend === id) $("la-card").classList.add("hidden");
    laSide();
    laSave();
    laConnect();
    laPaint();
  };
  laPaint();
  heardRender();
  if (!LA.ws) laConnect();
}

function laPaint() {
  const list = $("la-list");
  if (!list) return;
  list.innerHTML = LA.friends.map((f) => {
    const p = LA.data.get(f.id), s = laSong(p), on = LA.follow === f.id;
    const status = s ? `${s.title} · ${s.artist}` : p ? "Not playing anything right now" : LA.data.has(f.id) ? "Not in Lanyard's server" : "Loading…";
    return `<div class="qrow la-row${on ? " on" : ""}" data-friend="${f.id}"${s ? ` data-uri="${esc(s.uri)}"` : ""}>
      <img class="la-avatar" src="${esc(laAvatar(f.id))}" alt="">
      <div><b>${esc(f.name)}</b><span>${esc(status)}</span></div>
      ${s?.art ? `<img src="${esc(s.art)}" alt="">` : ""}
      ${s ? `<button class="ic" data-la="like" title="Save to Liked Songs">${icon("heart")}</button>
      <button class="ic" data-la="playlist" title="Add to playlist">${icon("plus")}</button>` : ""}
      <button class="pill${on ? "" : " accent"}" data-la="follow" ${s || on ? "" : "disabled"}>${on ? "Stop" : "Listen along"}</button>
      <button class="ic" data-la="remove" title="Remove ${esc(f.name)}">${icon("x")}</button>
    </div>`;
  }).join("") || `<div class="empty">No friends added yet.</div>`;
}

/* ================= friends: sidebar, notification, saving their songs ================= */

/** Friends who are playing something, in the sidebar. */
function laSide() {
  const live = LA.friends.filter((f) => laSong(LA.data.get(f.id)));
  $("friends-label").classList.toggle("hidden", !live.length);
  $("friends").innerHTML = live.slice(0, 3).map((f) => {
    const s = laSong(LA.data.get(f.id)), on = LA.follow === f.id;
    return `<div class="fr${on ? " on" : ""}" data-friend="${f.id}" title="${esc(`${s.title} · ${s.artist}`)}">
      <img src="${esc(laAvatar(f.id))}" alt=""><div><b>${esc(f.name)}</b><span>${esc(`${s.title} · ${s.artist}`)}</span></div>
      <button class="ic" title="${on ? "Stop listening along" : "Listen along"}">${icon(on ? "x" : "play")}</button></div>`;
  }).join("") + (live.length > 3 ? `<div class="fr more">${live.length - 3} more listening</div>` : "");
}
$("friends").onclick = (e) => {
  const id = e.target.closest("[data-friend]")?.dataset.friend;
  if (id && e.target.closest("button")) return LA.follow === id ? laStop() : laStart(id);
  go({ kind: "listen" });
};

/** Shows a card when a friend starts listening after at least 10 minutes without music (so not
 *  between songs, after a short pause, or for friends already listening when Aura opens). */
const laState = new Map(); // friend id -> { on, offAt }
function laNotice(id) {
  const s = laSong(LA.data.get(id)), was = laState.get(id);
  laState.set(id, { on: !!s, offAt: !s && was?.on ? Date.now() : was?.offAt ?? 0 });
  if (!s && $("la-card").dataset.friend === id) $("la-card").classList.add("hidden");
  if (!s || !was || was.on || Date.now() - was.offAt < 10 * 60000) return;
  if (!S.friendNotify || LA.follow) return;
  $("la-card").dataset.friend = id;
  $("la-card-img").src = laAvatar(id);
  $("la-card-name").textContent = `${laName(id)} started listening`;
  $("la-card-song").textContent = `${s.title} · ${s.artist}`;
  $("la-card").classList.remove("hidden");
  clearTimeout(laNotice.timer);
  const hide = () => { // while Aura is minimized the card waits for you
    if (document.hidden) laNotice.timer = setTimeout(hide, 5000);
    else $("la-card").classList.add("hidden");
  };
  laNotice.timer = setTimeout(hide, 12000);
}
$("la-card-play").onclick = () => { $("la-card").classList.add("hidden"); laStart($("la-card").dataset.friend); };
$("la-card-x").onclick = () => $("la-card").classList.add("hidden");

/** Menu with your own playlists, to add a song to one. */
function pickPlaylist(uri, x, y) {
  const mine = ownPlaylists();
  if (!mine.length) return toast("You don't have any playlists of your own yet. Make one in Spotify first.");
  const m = $("pl-pick");
  m.innerHTML = `<b>Add to playlist</b>` + mine.map((p) => `<button data-pl="${esc(p.id)}">${esc(p.name)}</button>`).join("");
  m.classList.remove("hidden");
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`;
  m.onclick = (e) => {
    const p = mine.find((q) => q.id === e.target.dataset.pl);
    if (!p) return;
    m.classList.add("hidden");
    addToPlaylist(p, uri);
  };
}
document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#pl-pick")) $("pl-pick").classList.add("hidden"); });

async function addToPlaylist(p, uri) {
  try {
    await invoke("playlist_add", { id: p.id, uri });
    toast(`Added to ${p.name}`);
  } catch (e) {
    if (!String(e).includes("NEEDS_PLAYLIST_PERMISSION")) return toast(isServerHiccup(e) ? SERVER_HICCUP : String(e));
    // people who signed in before this feature haven't allowed it yet
    if (!confirm("Aura needs your permission to change playlists. Sign in to Spotify again to allow it?")) return;
    toast("Finish signing in to Spotify, then the song is added.");
    try {
      await invoke("login"); // the website leaves the page here
      await invoke("playlist_add", { id: p.id, uri });
      toast(`Added to ${p.name}`);
    } catch (e2) { toast(String(e2)); }
  }
}

/* ================= TikTok sounds on your PC and phone ================= */
// The list (links and names, not the audio) is kept in your own Lanyard storage; each device
// downloads the sounds itself. Lanyard's storage is public, so the list is encrypted with a key
// made from your Lanyard API key, which only your devices have.

const SYNC = { cfg: null, busy: false, again: false, last: 0, timer: null, msg: "" };
try { SYNC.cfg = JSON.parse(localStorage.getItem("aura.sync") || "null"); } catch {}
// when each sound last changed on this device: { id: { u: time, d: 1 if removed } }
let ttMeta = {};
try { ttMeta = JSON.parse(localStorage.getItem("aura.ttMeta") || "{}"); } catch {}
const ttMetaSave = () => { try { localStorage.setItem("aura.ttMeta", JSON.stringify(ttMeta)); } catch {} };
function ttTouched(id, removed) {
  ttMeta[id] = removed ? { u: Date.now(), d: 1 } : { u: Date.now() };
  ttMetaSave();
  syncSoon();
}
function syncSoon(ms = 2000) {
  if (!SYNC.cfg) return;
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(ttCloud, ms);
}
function syncSay(msg) { SYNC.msg = msg; if ($("tt-sync-msg")) $("tt-sync-msg").textContent = msg; }

const syncCrypto = async (key) => crypto.subtle.importKey("raw",
  await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`aura-tiktok-sync:${key}`)), "AES-GCM", false, ["encrypt", "decrypt"]);
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
/** List -> compressed, encrypted text in pieces that fit Lanyard's 30,000 characters per value. */
async function syncPack(songs, key) {
  const zipped = await pipe(new TextEncoder().encode(JSON.stringify(songs)), new CompressionStream("gzip"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await syncCrypto(key), zipped));
  let bin = "";
  for (const b of [...iv, ...box]) bin += String.fromCharCode(b);
  const parts = btoa(bin).match(/.{1,29000}/g);
  return Object.fromEntries(parts.map((p, i) => [`aura_tt${i}`, i ? p : `${parts.length}.${p}`]));
}
async function syncUnpack(kv, key) {
  const [, n, first] = (kv?.aura_tt0 ?? "").match(/^(\d+)\.(.*)$/) ?? [];
  if (!n) return {};
  let text = first;
  for (let i = 1; i < +n; i++) text += kv[`aura_tt${i}`] ?? "";
  const raw = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const zipped = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await syncCrypto(key), raw.slice(12));
  return JSON.parse(new TextDecoder().decode(await pipe(zipped, new DecompressionStream("gzip"))));
}
async function lanyardMe(key, kv) {
  const r = await fetch(`https://api.lanyard.rest/v1/users/@me${kv ? "/kv" : ""}`, {
    method: kv ? "PATCH" : "GET", cache: "no-store",
    headers: { Authorization: key, ...(kv ? { "Content-Type": "application/json" } : {}) }, body: kv && JSON.stringify(kv),
  });
  if (r.status === 401 || r.status === 403) throw "Lanyard didn't accept the key. Get a new one with /apikey.";
  if (r.status === 429) throw "Lanyard is busy. Aura tries again in a few minutes.";
  const j = r.status === 204 ? { success: true } : await r.json();
  if (!j.success) throw j.error?.message ?? "Lanyard didn't answer properly.";
  return j.data;
}

/** One sync: compare this device with the online list, the newest change to each sound wins. */
async function ttCloud() {
  if (!SYNC.cfg) return;
  if (SYNC.busy) { SYNC.again = true; return; }
  SYNC.busy = true;
  SYNC.last = Date.now();
  const { key } = SYNC.cfg;
  let failed = 0, changed = false;
  try {
    syncSay("Syncing…");
    const data = await lanyardMe(key);
    // unreadable means it was written with an older API key: start again from this device's list
    const remote = await syncUnpack(data?.kv, key).catch(() => ({}));
    const local = Object.fromEntries((await invoke("tiktok_list")).map((s) => [s.id, s]));
    const merged = {}, incoming = [];
    let dirty = false;
    for (const id of new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(ttMeta).filter((i) => ttMeta[i].d)])) {
      const s = local[id], R = remote[id];
      const L = s ? { l: s.link, t: s.title, a: s.artist, u: ttMeta[id]?.u ?? (Date.parse(s.added) || 1) }
        : ttMeta[id]?.d ? { d: 1, u: ttMeta[id].u } : null;
      if (!R || (L && L.u > R.u)) { merged[id] = L; dirty = true; continue; }
      merged[id] = R;
      if (!L || R.u > L.u) incoming.push([id, R, s]);
    }
    if (dirty) await lanyardMe(key, await syncPack(merged, key));
    const adds = incoming.filter(([, R, s]) => !R.d && !s).length;
    let n = 0;
    // oldest first: new sounds go on top of the list
    for (const [id, R, s] of incoming.sort((a, b) => a[1].u - b[1].u)) {
      if (!SYNC.cfg) return;
      try {
        if (R.d) {
          if (s) {
            if (TT.songs[TT.idx]?.id === id) ttDrop();
            await invoke("tiktok_remove", { id });
            changed = true;
          }
        } else {
          if (!s) {
            if (n++) await new Promise((r) => setTimeout(r, 1200)); // the lookup service allows one a second
            syncSay(`Downloading ${n} of ${adds}…`);
            await invoke("tiktok_add", { link: R.l });
          }
          await invoke("tiktok_rename", { id, title: R.t, artist: R.a });
          changed = true;
        }
        ttMeta[id] = R.d ? { u: R.u, d: 1 } : { u: R.u };
        ttMetaSave();
      } catch { failed++; } // e.g. the TikTok was deleted: keep it in the list and try again next time
    }
    syncSay(failed ? `Synced, but ${failed} ${failed === 1 ? "sound" : "sounds"} couldn't be downloaded.`
      : `Synced at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
  } catch (e) {
    syncSay(e instanceof TypeError ? "Couldn't reach Lanyard. Aura tries again in a few minutes." : String(e?.message ?? e));
  } finally {
    SYNC.busy = false;
    if (changed) await ttReload();
    if (SYNC.again) { SYNC.again = false; syncSoon(); }
  }
}
/** Shows the changed list, keeping the playing sound and anything typed in the link box. */
async function ttReload() {
  if (navHist.stack[navHist.idx]?.kind === "tiktok") {
    const typed = $("tt-link")?.value ?? "";
    await renderTikTok($("view"));
    $("tt-link").value = typed;
    return;
  }
  const id = TT.songs[TT.idx]?.id;
  TT.songs = await invoke("tiktok_list");
  TT.idx = TT.songs.findIndex((s) => s.id === id);
}
/** The playing sound is being removed: stop it and give the player back to Spotify. */
function ttDrop() {
  ttStop();
  TT.audio.pause();
  TT.audio.removeAttribute("src");
  TT.idx = -1;
}
setInterval(() => { if (!document.hidden) syncSoon(0); }, 5 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - SYNC.last > 60000) syncSoon(0); });

/** The sync box under the TikTok list. */
function renderSync() {
  const box = $("tt-sync");
  if (!box) return;
  if (SYNC.cfg) {
    box.innerHTML = `<h3>Sync is on</h3><p id="tt-sync-msg">${esc(SYNC.msg)}</p>
      <p>Paste the same key in Aura on your other devices to get the same list there.</p>
      <div class="tt-sync-btns"><button class="pill" id="tt-sync-now">Sync now</button><button class="pill" id="tt-sync-off">Turn off on this device</button></div>`;
    $("tt-sync-now").onclick = () => syncSoon(0);
    $("tt-sync-off").onclick = () => {
      SYNC.cfg = null; SYNC.msg = "";
      localStorage.removeItem("aura.sync");
      renderSync();
    };
    return;
  }
  box.innerHTML = `<h3>Same list on your PC and phone</h3>
    <ol>
      <li>Join Lanyard's Discord server, if you haven't. <button class="pill" id="tt-sync-invite">Copy invite link</button></li>
      <li>In the server, type <b>/apikey</b>. The Lanyard bot gives you a key.</li>
      <li>Paste the key here and in Aura on your other devices.</li>
    </ol>
    <form class="tt-add" id="tt-sync-form"><input id="tt-sync-key" type="password" placeholder="Your Lanyard API key" autocomplete="off" />
      <button class="pill accent">Turn on sync</button></form>
    <p id="tt-sync-msg">${esc(SYNC.msg)}</p>
    <p>Keep the key to yourself, like a password. Your list is encrypted before it leaves this device.</p>`;
  $("tt-sync-invite").onclick = () => navigator.clipboard.writeText(LANYARD_INVITE).then(() => toast("Invite link copied")).catch(() => toast(LANYARD_INVITE));
  $("tt-sync-form").onsubmit = async (e) => {
    e.preventDefault();
    const key = $("tt-sync-key").value.trim();
    if (!key) return;
    syncSay("Checking the key…");
    try { await lanyardMe(key); } catch (err) { return syncSay(err instanceof TypeError ? "Couldn't reach Lanyard. Check the key and try again." : String(err)); }
    SYNC.cfg = { key };
    localStorage.setItem("aura.sync", JSON.stringify(SYNC.cfg));
    renderSync();
    ttCloud();
  };
}

/* ================= songs heard with friends ================= */
// Kept on this device, newest first: { f: friend id, n: friend's name, uri, t: title, a: artist, i: cover, at }

let heard = [];
try { heard = JSON.parse(localStorage.getItem("aura.heard") || "[]"); } catch {}
const heardSave = () => { try { localStorage.setItem("aura.heard", JSON.stringify(heard)); } catch {} };
let heardAll = false; // "Show all" pressed

/** Remembers the song once you've heard 20 seconds of it together, so skipped songs stay out. */
function heardLog() {
  if (!LA.follow || !LA.playing || LA.logged || !current.playing || Date.now() - LA.since < 20000) return;
  const s = laSong(LA.data.get(LA.follow));
  if (!s || s.uri !== LA.uri) return;
  LA.logged = true;
  const last = heard[0];
  if (last && last.uri === s.uri && last.f === LA.follow && Date.now() - last.at < 3600000) return; // paused, or on repeat
  heard.unshift({ f: LA.follow, n: laName(LA.follow), uri: s.uri, t: s.title ?? "", a: s.artist ?? "", i: s.art ?? "", at: Date.now() });
  heard.length = Math.min(heard.length, 1000);
  heardSave();
  if ($("heard-list")) heardPaint(); else if (onListenPage()) heardRender();
}

function heardRender() {
  const box = $("heard");
  if (!box) return;
  heardAll = false;
  if (!heard.length) {
    box.innerHTML = `<h3 class="sub-head">Heard together</h3><p class="heard-none">Songs you listen to with a friend show up here, so you can find and save them later.</p>`;
    return;
  }
  box.innerHTML = `<div class="heard-head"><h3 class="sub-head">Heard together</h3>
      <label class="filter">${icon("search")}<input id="heard-q" placeholder="Song, artist or friend" /></label></div>
    <div class="qlist" id="heard-list"></div>`;
  $("heard-q").oninput = heardPaint;
  $("heard-list").onclick = (e) => {
    const act = e.target.closest("[data-h]")?.dataset.h;
    if (act === "all") { heardAll = true; return heardPaint(); }
    if (act === "clear") {
      if (!confirm("Clear the whole list of songs heard with friends? This can't be undone.")) return;
      heard = [];
      heardSave();
      return heardRender();
    }
    const h = heard.find((x) => String(x.at) === e.target.closest("[data-at]")?.dataset.at);
    if (!h) return;
    if (act === "like") return call("set_liked", { id: h.uri, on: true }).then(() => toast(`Saved “${h.t}” to Liked Songs`)).catch(() => {});
    if (act === "playlist") return pickPlaylist(h.uri, e.clientX, e.clientY);
    if (act === "remove") {
      heard = heard.filter((x) => x !== h);
      heardSave();
      return heard.length ? heardPaint() : heardRender();
    }
    playList([{ uri: h.uri }], h.uri);
  };
  heardPaint();
}
function heardPaint() {
  const q = $("heard-q").value.trim().toLowerCase();
  const hits = heard.filter((h) => `${h.t} ${h.a} ${h.n}`.toLowerCase().includes(q));
  const show = heardAll || q ? hits : hits.slice(0, 20);
  let day = "";
  $("heard-list").innerHTML = show.map((h) => {
    const d = new Date(h.at), key = dayKey(d), head = key === day ? "" : `<div class="heard-day">${esc(dayLabel(key))}</div>`;
    day = key;
    return `${head}<div class="qrow heard-row" data-at="${h.at}" data-uri="${esc(h.uri)}">
      <img src="${esc(h.i || "logo.png")}" alt="" loading="lazy" onerror="this.onerror=null;this.src='logo.png'">
      <div><b>${esc(h.t)}</b><span>${esc(h.a)}</span><span>with ${esc(h.n)} · ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>
      <button class="ic" data-h="like" title="Save to Liked Songs">${icon("heart")}</button>
      <button class="ic" data-h="playlist" title="Add to playlist">${icon("plus")}</button>
      <button class="ic" data-h="remove" title="Remove from this list">${icon("x")}</button></div>`;
  }).join("") + (show.length ? `<div class="heard-foot">${show.length < hits.length ? `<button class="pill" data-h="all">Show all ${hits.length}</button>` : ""}
      <button class="pill" data-h="clear">Clear list</button></div>` : `<div class="empty">No songs match.</div>`);
}
