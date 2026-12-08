// Sound & Music — Web Audio fallback. Replace generated tones with licensed assets later.
import { playerData } from "./playerData.js";

let ctx = null;
let masterGain = null;
let sfxGain = null;
let musicGain = null;
let musicTimer = null;
let musicStep = 0;
let lastSfx = new Map();

const NOTES = [220, 247, 277, 330, 370, 440, 494, 554];

function ensureContext() {
  if (!playerData.settings.sound && !playerData.settings.music) return null;
  if (!ctx) {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain.connect(masterGain);
    musicGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    syncVolumes();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

export function syncVolumes() {
  if (!ctx) return;
  const s = playerData.settings;
  masterGain.gain.value = Number.isFinite(s.masterVolume) ? s.masterVolume : 0.8;
  sfxGain.gain.value = s.sound === false ? 0 : (Number.isFinite(s.sfxVolume) ? s.sfxVolume : 0.65);
  musicGain.gain.value = s.music === false ? 0 : (Number.isFinite(s.musicVolume) ? s.musicVolume : 0.22);
}

function tone(freq, duration, type = "square", gain = 0.08, bus = sfxGain, when = 0) {
  const audio = ensureContext();
  if (!audio || !bus) return;
  const now = audio.currentTime + when;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(g); g.connect(bus);
  osc.start(now); osc.stop(now + duration + 0.02);
}

export function playSFX(name) {
  if (playerData.settings.sound === false) return;
  const now = performance.now();
  const cooldowns = { shoot: 65, hit: 35, death: 80, towerDestroy: 150, upgrade: 120, button: 45, gacha: 80, success: 100, fail: 100, boss: 300 };
  const last = lastSfx.get(name) || 0;
  if (now - last < (cooldowns[name] || 50)) return;
  lastSfx.set(name, now);

  const map = {
    shoot: [440, 0.035, "square", 0.025],
    hit: [180, 0.045, "triangle", 0.018],
    death: [110, 0.12, "sawtooth", 0.035],
    towerDestroy: [75, 0.22, "sawtooth", 0.055],
    upgrade: [330, 0.08, "triangle", 0.035],
    button: [520, 0.035, "square", 0.018],
    gacha: [660, 0.08, "triangle", 0.04],
    success: [660, 0.08, "triangle", 0.045],
    fail: [150, 0.16, "sawtooth", 0.035],
    boss: [90, 0.3, "sawtooth", 0.05],
  };
  const [freq, dur, type, gain] = map[name] || map.button;
  tone(freq, dur, type, gain);
  if (name === "upgrade" || name === "success") tone(freq * 1.25, dur, type, gain * 0.8, sfxGain, dur * 0.7);
}

function musicTick() {
  if (!ctx || document.hidden || playerData.settings.music === false) return;
  const scale = NOTES;
  const n = scale[musicStep % scale.length];
  tone(n, 0.28, "sine", 0.025, musicGain);
  if (musicStep % 4 === 0) tone(n / 2, 0.5, "triangle", 0.012, musicGain, 0.02);
  musicStep++;
}

export function startMusic() {
  if (playerData.settings.music === false) return;
  ensureContext();
  if (musicTimer) return;
  musicTimer = setInterval(musicTick, 650);
  musicTick();
}

export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}

export function initSoundSystem() {
  const unlock = () => {
    ensureContext();
    syncVolumes();
    if (playerData.settings.music !== false) startMusic();
  };
  window.addEventListener("pointerdown", unlock, { once: true, passive: true });
  window.addEventListener("keydown", unlock, { once: true, passive: true });
}
