import { api } from "../systems/api.js";
import { state } from "./state.js";

let unrecorded = 0;
export function recordPlayTime(seconds) {
  unrecorded += seconds;
  state.totalPlayTime += seconds;
  if (unrecorded >= 10) flushPlayTime();
}
export function pendingPlayTime() { return unrecorded; }
export function flushPlayTime() {
  const seconds = unrecorded;
  if (seconds <= 0) return;
  unrecorded = 0;
  // The local API writes synchronously, including on pagehide.
  api.heartbeat(seconds).catch(() => { unrecorded += seconds; });
}
