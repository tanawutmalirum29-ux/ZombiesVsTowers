// Procedural Web Audio effects and music. No network audio assets required.
import { playerData } from "./playerData.js";

let ctx = null;
let masterGain = null;
let sfxGain = null;
let musicGain = null;
let musicTimer = null;
let musicStep = 0;
let initialized = false;
const lastSfx = new Map();

const NOTES = [220, 247, 277, 330, 370, 440, 494, 554];
const hidden = () => Boolean(globalThis.document?.hidden);
const volume = (value, fallback) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : fallback));
const enabled = () => playerData.settings.sound !== false || playerData.settings.music !== false;

function ensureContext() {
  if (!enabled()) return null;
  if (ctx && ctx.state !== "closed") return ctx;
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const audio = new AudioCtx();
    const master = audio.createGain(), effects = audio.createGain(), music = audio.createGain();
    effects.connect(master);
    music.connect(master);
    master.connect(audio.destination);
    ctx = audio;
    masterGain = master;
    sfxGain = effects;
    musicGain = music;
    audio.addEventListener("statechange", () => {
      if (audio !== ctx) return;
      if (audio.state === "running" && !hidden()) startMusic();
      else stopMusic();
    });
    syncVolumes();
    return audio;
  } catch {
    // Audio failure must not block navigation, saves or battle simulation.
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

// Called synchronously from a genuine input event, not from the combat loop.
// Safari touch activation is on pointerup/touchend; a one-shot pointerdown
// can be too early. Retain the listeners to recover from interruption as well.
export function unlockAudio() {
  const audio = ensureContext();
  if (!audio || hidden()) return Promise.resolve(false);
  syncVolumes();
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

function tone(freq, duration, type, gain, bus, when = 0) {
  // Never accumulate scheduled notes while suspended/interrupted. All tones
  // use a fully initialized bus and the audio clock of a running context.
  if (!ctx || ctx.state !== "running" || hidden() || !bus ||
      bus.gain.value <= 0 || masterGain.gain.value <= 0) return false;
  const now = ctx.currentTime + when;
  try {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g); g.connect(bus);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
    osc.start(now); osc.stop(now + duration + 0.02);
    return true;
  } catch {
    return false;
  }
}

export function playSFX(name) {
  if (!ctx || ctx.state !== "running" || hidden() || playerData.settings.sound === false) return false;
  const now = performance.now();
  const cooldowns = { shoot: 65, hit: 35, death: 80, towerDestroy: 150, upgrade: 120, button: 45, success: 100, fail: 100, boss: 300 };
  if (now - (lastSfx.get(name) ?? -Infinity) < (cooldowns[name] || 50)) return false;
  // More audible transients at the existing user volume settings. Keep peak
  // amplitudes conservative and the previous per-effect rate limits.
  const map = {
    shoot: [440, 0.045, "square", 0.075],
    hit: [180, 0.06, "triangle", 0.065],
    death: [110, 0.14, "sawtooth", 0.085],
    towerDestroy: [75, 0.22, "sawtooth", 0.12],
    upgrade: [330, 0.11, "triangle", 0.10],
    button: [520, 0.045, "square", 0.045],
    success: [660, 0.12, "triangle", 0.13],
    fail: [150, 0.16, "sawtooth", 0.085],
    boss: [90, 0.3, "sawtooth", 0.11],
  };
  const [freq, dur, type, gain] = map[name] || map.button;
  if (!tone(freq, dur, type, gain, sfxGain)) return false;
  lastSfx.set(name, now);
  if (name === "upgrade" || name === "success") tone(freq * 1.25, dur, type, gain * 0.8, sfxGain, dur * 0.7);
  return true;
}

function musicTick() {
  if (!ctx || ctx.state !== "running" || hidden() || playerData.settings.music === false) return;
  const n = NOTES[musicStep % NOTES.length];
  tone(n, 0.32, "sine", 0.12, musicGain);
  if (musicStep % 4 === 0) tone(n / 2, 0.5, "triangle", 0.045, musicGain, 0.02);
  musicStep++;
}

export function startMusic() {
  if (!ctx || ctx.state !== "running" || hidden() || playerData.settings.music === false || musicTimer !== null) return;
  musicTimer = setInterval(musicTick, 650);
  musicTick();
}

export function stopMusic() {
  if (musicTimer !== null) clearInterval(musicTimer);
  musicTimer = null;
}

export async function testSound() {
  const s = playerData.settings;
  const effects = s.sound !== false && volume(s.sfxVolume, 0.65) > 0;
  const music = s.music !== false && volume(s.musicVolume, 0.22) > 0;
  if ((!effects && !music) || volume(s.masterVolume, 0.8) <= 0) return "muted";
  let timeout;
  // A blocked Safari resume promise may remain pending until another tap.
  // Keep the settings control usable and never assert that speakers played.
  const ready = await Promise.race([
    unlockAudio(),
    new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); }),
  ]);
  clearTimeout(timeout);
  if (!ready) return "blocked";
  const bus = effects ? sfxGain : musicGain;
  const played = tone(660, 0.16, "triangle", 0.16, bus);
  if (played) tone(880, 0.20, "sine", 0.14, bus, 0.12);
  return played ? "playing" : "blocked";
}

export function initSoundSystem() {
  if (initialized) return;
  initialized = true;
  const unlock = event => {
    if (event.isTrusted === false) return;
    void unlockAudio();
  };
  // Mouse, touch, keyboard and assistive activation all use the same path.
  // Touch browsers may not grant activation until the end of the gesture.
  window.addEventListener("pointerup", unlock, { passive: true, capture: true });
  window.addEventListener("touchend", unlock, { passive: true, capture: true });
  window.addEventListener("keydown", unlock, { passive: true, capture: true });
  window.addEventListener("click", event => {
    if (event.isTrusted === false) return;
    const button = event.target?.closest?.("button:not(:disabled)");
    void unlockAudio().then(ready => {
      if (ready && button) playSFX("button");
    });
  }, { capture: true, passive: true });
  const refresh = () => {
    syncVolumes();
    if (hidden()) stopMusic();
    else if (ctx?.state === "running") startMusic();
  };
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
}
