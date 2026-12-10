import { playerData } from "./playerData.js";
import { EFFECTS, playTestChime, playVoice } from "./soundEffects.js";

const scoreUrl = new URL("../../assets/audio/outpost-patrol.flac", import.meta.url);
let ctx, masterGain, sfxGain, musicGain;
let score, loadingScore, musicSource;
let musicOffset = 0, musicStartedAt = 0;
let initialized = false;
const lastSfx = new Map();

const hidden = () => Boolean(globalThis.document?.hidden);
const volume = (value, fallback) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : fallback));
const enabled = () => playerData.settings.sound !== false || playerData.settings.music !== false;

function ensureContext() {
  if (!enabled()) return null;
  if (ctx && ctx.state !== "closed") return ctx;
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    // On supporting iPhones, route game audio to media playback on the same tap
    // that unlocks Web Audio (including when the ringer is silenced).
    if (globalThis.navigator?.audioSession) navigator.audioSession.type = "playback";
  } catch { /* Audio session selection is optional. */ }
  try {
    stopMusic();
    const audio = new AudioCtx({ latencyHint: "interactive" });
    const master = audio.createGain(), effects = audio.createGain(), music = audio.createGain();
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 6;
    effects.connect(master);
    music.connect(master);
    master.connect(limiter);
    limiter.connect(audio.destination);
    ctx = audio;
    masterGain = master;
    sfxGain = effects;
    musicGain = music;
    audio.addEventListener("statechange", () => {
      if (audio === ctx && audio.state === "running" && !hidden()) startMusic();
    });
    syncVolumes();
    // Prime the output inside the trusted gesture, before an asset fetch or
    // resume promise can yield the activation on older touch browsers.
    const primer = audio.createBufferSource();
    primer.buffer = audio.createBuffer(1, 1, audio.sampleRate);
    primer.connect(master);
    primer.onended = () => primer.disconnect();
    primer.start();
    return audio;
  } catch {
    return null;
  }
}

export function syncVolumes() {
  if (!ctx) return;
  const s = playerData.settings;
  masterGain.gain.value = hidden() ? 0 : volume(s.masterVolume, 0.8);
  sfxGain.gain.value = s.sound === false ? 0 : volume(s.sfxVolume, 0.65);
  musicGain.gain.value = s.music === false ? 0 : volume(s.musicVolume, 0.22);
}

// Call resume synchronously within the gesture. A later gesture can recover an
// interrupted Safari context without creating a second mixer or restarting the score.
export function unlockAudio() {
  const audio = ensureContext();
  if (!audio || hidden()) return Promise.resolve(false);
  function ready() {
    if (audio !== ctx || audio.state !== "running" || hidden()) return false;
    startMusic();
    return true;
  }
  if (audio.state === "running") return Promise.resolve(ready());
  try {
    return Promise.resolve(audio.resume()).then(ready, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

export function playSFX(name) {
  const effect = EFFECTS[name];
  if (!ctx || ctx.state !== "running" || hidden() || !effect ||
      sfxGain.gain.value <= 0 || masterGain.gain.value <= 0) return false;
  const [cooldown, voices] = effect;
  const now = performance.now();
  if (now - (lastSfx.get(name) ?? -Infinity) < cooldown) return false;
  const start = ctx.currentTime;
  try {
    for (const voice of voices) playVoice(ctx, sfxGain, voice, start);
  } catch {
    // An interrupted output device must never abort the combat step.
    return false;
  }
  lastSfx.set(name, now);
  return true;
}

function wantsMusic() {
  return ctx?.state === "running" && !hidden() && playerData.settings.music !== false;
}

function playScore() {
  if (!wantsMusic() || !score || musicSource) return;
  const source = ctx.createBufferSource();
  source.buffer = score;
  source.loop = true;
  source.connect(musicGain);
  musicStartedAt = ctx.currentTime;
  musicOffset %= score.duration;
  source.start(musicStartedAt, musicOffset);
  musicSource = source;
}

export function startMusic() {
  if (!wantsMusic() || musicSource) return;
  if (score) return playScore();
  if (loadingScore) return;
  const audio = ctx;
  loadingScore = fetch(scoreUrl)
    .then(response => {
      if (!response.ok) throw Error("Score unavailable");
      return response.arrayBuffer();
    })
    .then(bytes => audio.decodeAudioData(bytes))
    .then(buffer => { score = buffer; playScore(); })
    .catch(() => { /* A later gesture can retry. SFX have no asset dependency. */ })
    .finally(() => { loadingScore = null; });
}

export function stopMusic() {
  if (!musicSource) return;
  musicOffset = (musicOffset + Math.max(0, ctx.currentTime - musicStartedAt)) % score.duration;
  musicSource.stop();
  musicSource.disconnect();
  musicSource = null;
}

export async function testSound() {
  const s = playerData.settings;
  const effects = s.sound !== false && volume(s.sfxVolume, 0.65) > 0;
  const music = s.music !== false && volume(s.musicVolume, 0.22) > 0;
  if ((!effects && !music) || volume(s.masterVolume, 0.8) <= 0) return "muted";
  let timeout;
  const ready = await Promise.race([
    unlockAudio(),
    new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); }),
  ]);
  clearTimeout(timeout);
  if (!ready) return "blocked";
  playTestChime(ctx, effects ? sfxGain : musicGain);
  return "playing";
}

export function initSoundSystem() {
  if (initialized) return;
  initialized = true;
  // A reload in this tab resumes the phrase following the next user gesture.
  // Private browsing or unavailable session storage still allows a fresh score.
  try {
    const position = Number(sessionStorage.getItem("tvz_music_position"));
    if (Number.isFinite(position) && position > 0) musicOffset = position;
  } catch { /* Session storage is optional. */ }
  const unlock = event => {
    if (event.isTrusted) void unlockAudio();
  };
  // Touch browsers can grant activation only at the end of the gesture.
  for (const event of ["pointerup", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { passive: true, capture: true });
  }
  window.addEventListener("click", event => {
    if (!event.isTrusted) return;
    const button = event.target?.closest?.("button:not(:disabled)");
    void unlockAudio().then(ready => { if (ready && button) playSFX("button"); });
  }, { capture: true, passive: true });
  const refresh = () => {
    syncVolumes();
    if (hidden()) stopMusic();
    else if (ctx && enabled()) void unlockAudio();
  };
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pagehide", () => {
    stopMusic();
    try { sessionStorage.setItem("tvz_music_position", String(musicOffset)); }
    catch { /* Playback can continue in memory. */ }
  });
  window.addEventListener("pageshow", refresh);
}
