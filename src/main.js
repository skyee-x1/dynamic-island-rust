"use strict";
const $ = (id) => document.getElementById(id);
const island = $("island");
const tauri = window.__TAURI__ || null;
const invoke = tauri ? tauri.core.invoke : null;
const appWindow = tauri ? tauri.window.getCurrentWindow() : null;
const LogicalSize = tauri ? tauri.window.LogicalSize : null;
const LogicalPosition = tauri ? tauri.window.LogicalPosition : null;

/* Browser preview (no Tauri): fake a desktop so the design is visible. */
if (!tauri) {
  document.body.style.background =
    "linear-gradient(160deg,#1e3a5f,#3b2f63 55%,#0f766e)";
  document.body.style.paddingTop = "14px";
}

/* ---------------- Window size: spring between pill and card ---------------- */
const COMPACT = { w: 340, h: 52 };
const EXPANDED = { w: 540, h: 308 };
let cur = { ...COMPACT }, vel = { w: 0, h: 0 }, target = { ...COMPACT }, raf = null;

function applySize() {
  if (appWindow) {
    const x = Math.max(0, Math.round((screen.availWidth - cur.w) / 2));
    appWindow.setSize(new LogicalSize(Math.round(cur.w), Math.round(cur.h))).catch(() => {});
    appWindow.setPosition(new LogicalPosition(x, 10)).catch(() => {});
  } else {
    island.style.width = cur.w + "px";
    island.style.height = cur.h + "px";
  }
}
function springTo(t) {
  target = t;
  if (raf) return;
  const step = () => {
    let done = true;
    for (const k of ["w", "h"]) {
      const force = (target[k] - cur[k]) * 0.16;   // stiffness
      vel[k] = (vel[k] + force) * 0.72;            // damping -> macOS overshoot
      cur[k] += vel[k];
      if (Math.abs(target[k] - cur[k]) > 0.6 || Math.abs(vel[k]) > 0.6) done = false;
    }
    if (done) { cur = { ...target }; vel = { w: 0, h: 0 }; }
    applySize();
    raf = done ? null : requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

/* ---------------- Expand / collapse ---------------- */
let expanded = false, pinned = false, leaveTimer = null, enterTimer = null;
function setExpanded(on) {
  if (expanded === on) return;
  expanded = on;
  island.classList.toggle("expanded", on);
  island.classList.toggle("compact", !on);
  $("expanded").setAttribute("aria-hidden", String(!on));
  springTo(on ? EXPANDED : COMPACT);
}
island.addEventListener("mouseenter", () => {
  clearTimeout(leaveTimer);
  enterTimer = setTimeout(() => setExpanded(true), 110);
});
island.addEventListener("mouseleave", () => {
  clearTimeout(enterTimer);
  if (!pinned) leaveTimer = setTimeout(() => setExpanded(false), 420);
});
$("compact").addEventListener("click", () => { pinned = true; syncPin(); setExpanded(true); });
function syncPin() { $("pin-btn").classList.toggle("pinned", pinned); }
$("pin-btn").addEventListener("click", () => { pinned = !pinned; syncPin(); if (!pinned) setExpanded(false); });
$("hide-btn").addEventListener("click", async () => {
  pinned = false; syncPin(); setExpanded(false);
  if (appWindow) { try { await appWindow.hide(); } catch (e) { /* tray brings it back */ } }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { pinned = false; syncPin(); setExpanded(false); }
  if (e.key.toLowerCase() === "m") showTab("music");
  if (e.key.toLowerCase() === "f") showTab("focus");
});

/* ---------------- Tabs ---------------- */
function showTab(name) {
  $("tab-music").classList.toggle("active", name === "music");
  $("tab-focus").classList.toggle("active", name === "focus");
  $("panel-music").classList.toggle("hidden", name !== "music");
  $("panel-focus").classList.toggle("hidden", name !== "focus");
}
$("tab-music").addEventListener("click", () => showTab("music"));
$("tab-focus").addEventListener("click", () => showTab("focus"));

/* ---------------- Music (Windows SMTC via Rust) ---------------- */
let media = { available: false, title: "", artist: "", album: "", app: "", playing: false, position_secs: 0, duration_secs: 0 };
let mediaAt = Date.now();
const demo = { available: true, title: "Midnight City Drive", artist: "Demo Artist", album: "Preview", app: "Browser preview", playing: true, position_secs: 42, duration_secs: 214 };

async function pollMedia() {
  if (invoke) {
    try { media = await invoke("get_media"); }
    catch (e) { media = { ...media, available: false }; }
  } else {
    if (demo.playing) demo.position_secs = Math.min(demo.duration_secs, demo.position_secs + 1);
    media = { ...demo };
  }
  mediaAt = Date.now();
  renderMedia();
}
async function control(action) {
  if (invoke) {
    try { await invoke("media_control", { action }); } catch (e) { /* no session */ }
    setTimeout(pollMedia, 350);
  } else {
    if (action === "toggle") demo.playing = !demo.playing;
    if (action === "next") { demo.title = "Next Demo Track"; demo.position_secs = 0; }
    if (action === "prev") { demo.title = "Midnight City Drive"; demo.position_secs = 0; }
    pollMedia();
  }
}
$("play-btn").addEventListener("click", () => control("toggle"));
$("next-btn").addEventListener("click", () => control("next"));
$("prev-btn").addEventListener("click", () => control("prev"));

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
               : `${m}:${String(sec).padStart(2, "0")}`;
};
function livePosition() {
  let p = media.position_secs || 0;
  if (media.playing) p += (Date.now() - mediaAt) / 1000;
  return media.duration_secs > 0 ? Math.min(p, media.duration_secs) : p;
}
function renderMedia() {
  const has = media.available && media.title;
  $("track-title").textContent = has ? media.title : "No music playing";
  $("track-artist").textContent = has
    ? [media.artist, media.album].filter(Boolean).join(" — ") || "Unknown artist"
    : "Play something in Spotify, YouTube or Media Player";
  $("track-app").textContent = has && media.app ? media.app : "";
  $("artwork-letter").textContent = has ? media.title.trim().charAt(0).toUpperCase() : "♪";
  if (has) {
    let hash = 0; for (const c of media.title) hash = (hash * 31 + c.charCodeAt(0)) % 360;
    $("artwork").style.background =
      `linear-gradient(140deg, hsl(${hash} 72% 34%), hsl(${(hash + 70) % 360} 78% 42%) 60%, hsl(${(hash + 140) % 360} 72% 38%))`;
  }
  $("play-btn").textContent = media.playing ? "⏸" : "▶";
  island.classList.toggle("playing", !!media.playing);
  renderCompact();
}
function renderProgress() {
  const pos = livePosition(), dur = media.duration_secs || 0;
  $("pos-label").textContent = fmt(pos);
  $("dur-label").textContent = fmt(dur);
  $("progress-fill").style.width = dur > 0 ? `${(pos / dur) * 100}%` : "0%";
}

/* ---------------- Focus chrono ---------------- */
const CIRC = 326.7;
let mode = localStorage.getItem("di-mode") || "focus";           // focus | chrono
let presetMin = Number(localStorage.getItem("di-preset") || 25);
let totalMs = presetMin * 60000, remainMs = totalMs, elapsedMs = 0;
let running = false, endAt = 0, startedAt = 0, baseElapsed = 0;

function setMode(m) {
  mode = m; localStorage.setItem("di-mode", m);
  $("mode-focus").classList.toggle("active", m === "focus");
  $("mode-chrono").classList.toggle("active", m === "chrono");
  $("presets").style.visibility = m === "focus" ? "visible" : "hidden";
  $("focus-label").textContent = m === "focus" ? "Focus" : "Chrono";
  resetTimer();
}
$("mode-focus").addEventListener("click", () => setMode("focus"));
$("mode-chrono").addEventListener("click", () => setMode("chrono"));
document.querySelectorAll("#presets button").forEach((b) => {
  b.addEventListener("click", () => {
    presetMin = Number(b.dataset.min);
    localStorage.setItem("di-preset", String(presetMin));
    document.querySelectorAll("#presets button").forEach((x) =>
      x.classList.toggle("active", x === b));
    totalMs = presetMin * 60000;
    resetTimer();
  });
});
function resetTimer() {
  running = false; remainMs = totalMs; elapsedMs = 0; baseElapsed = 0;
  $("focus-start").textContent = "Start";
  $("focus-status").textContent = mode === "focus" ? `${presetMin} minutes. One thing only.` : "Count up, no pressure.";
  renderTimer();
}
$("focus-reset").addEventListener("click", resetTimer);
$("focus-start").addEventListener("click", () => {
  running = !running;
  if (running) {
    if (mode === "focus") { if (remainMs <= 0) remainMs = totalMs; endAt = Date.now() + remainMs; }
    else { startedAt = Date.now(); }
    $("focus-start").textContent = "Pause";
    $("focus-status").textContent = mode === "focus" ? "Focusing… island keeps the time." : "Chrono running…";
  } else {
    if (mode === "focus") remainMs = Math.max(0, endAt - Date.now());
    else { baseElapsed = elapsedMs; }
    $("focus-start").textContent = "Resume";
    $("focus-status").textContent = "Paused.";
  }
  renderTimer();
});
function tickTimer() {
  if (running && mode === "focus") {
    remainMs = endAt - Date.now();
    if (remainMs <= 0) { remainMs = 0; running = false; focusDone(); }
  } else if (running && mode === "chrono") {
    elapsedMs = baseElapsed + (Date.now() - startedAt);
  }
  renderTimer();
  renderProgress();
}
function focusDone() {
  $("focus-start").textContent = "Start again";
  $("focus-status").textContent = "Done. Take a breath, drink water.";
  pinned = true; syncPin(); showTab("focus"); setExpanded(true);
  island.classList.remove("done-flash"); void island.offsetWidth;
  island.classList.add("done-flash");
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880, 1100].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.16 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.16 + 0.42);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.16); o.stop(ctx.currentTime + i * 0.16 + 0.45);
    });
  } catch (e) { /* sound is a bonus */ }
}
function timerActive() {
  return running || (mode === "focus" && remainMs < totalMs && remainMs > 0) ||
         (mode === "chrono" && elapsedMs > 0);
}
function timerText() {
  return fmt((mode === "focus" ? remainMs : elapsedMs) / 1000);
}
function renderTimer() {
  $("focus-time").textContent = timerText();
  const frac = mode === "focus"
    ? (totalMs > 0 ? remainMs / totalMs : 0)
    : ((elapsedMs / 60000) % 1);
  $("ring-fg").style.strokeDashoffset = String(CIRC * (1 - Math.max(0, Math.min(1, frac))));
  island.classList.toggle("live", running || media.playing);
  renderCompact();
}

/* ---------------- Compact pill content ---------------- */
function renderCompact() {
  const hasMusic = media.available && media.title;
  const focusOn = timerActive();
  $("compact-dot").classList.toggle("hidden", !focusOn);
  $("compact-wave").classList.toggle("hidden", focusOn && !hasMusic);
  if (hasMusic) {
    $("compact-title").textContent = media.title;
    $("compact-right").textContent = focusOn ? timerText() : (media.playing ? "▶" : "⏸");
  } else if (focusOn) {
    $("compact-title").textContent = mode === "focus" ? "Focus" : "Chrono";
    $("compact-right").textContent = timerText();
  } else {
    $("compact-title").textContent = "Dynamic Island";
    const d = new Date();
    $("compact-right").textContent =
      `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  island.classList.toggle("live", running || media.playing);
}

/* ---------------- Init ---------------- */
document.querySelectorAll("#presets button").forEach((b) =>
  b.classList.toggle("active", Number(b.dataset.min) === presetMin));
setMode(mode);
applySize();
pollMedia();
setInterval(pollMedia, 1000);
setInterval(tickTimer, 250);
setInterval(renderCompact, 1000);
