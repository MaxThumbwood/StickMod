import { Terraria } from './../../../TL/ModImports.js';

const { Main } = Terraria;
// Moonwinder Stick - mainspring TENSION per player (0..100). Unwinds slowly after 3s idle.
export const TENSION_MAX = 100;
const IDLE = 180, LEAK = 0.3;
const springs = new Map(); // player -> { t, tick }
export function tensionOf(player) {
    const s = springs.get(player.whoAmI), now = Number(Main.GameUpdateCount);
    if (!s) return 0;
    if (now < s.tick) { springs.delete(player.whoAmI); return 0; }
    if (now - s.tick > IDLE) { s.t = Math.max(0, s.t - (now - Math.max(s.tick + IDLE, s.leaked ?? 0)) * LEAK); s.leaked = now; }
    return s.t;
}
export function addTension(player, k) {
    const t = Math.max(0, Math.min(TENSION_MAX, tensionOf(player) + k)), now = Number(Main.GameUpdateCount);
    springs.set(player.whoAmI, { t, tick: now, leaked: now });
    return t;
}
export function fullMoonNight() {
    try { return Main.moonPhase === 0 && !Main.dayTime; } catch (e) { return false; }
}
