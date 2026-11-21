import { Terraria } from './../../../TL/ModImports.js';

const { Main } = Terraria;
// Permafrost Stick - CHILL (0..100) per enemy. At 100 it is FROZEN for FREEZE ticks (bosses: brittle).
export const CHILL_MAX = 100;
export const FREEZE = 180;
const THAW = 60;           // after a freeze ends, chill can't build for a moment
const DECAY_DELAY = 60, DECAY = 0.25; // per tick, once you stop chilling it
const state = new Map();   // npc -> { chill, tick, frozenUntil, thawUntil }

function get(npc) {
    let s = state.get(npc.whoAmI);
    const now = Number(Main.GameUpdateCount);
    if (s && (now < s.tick || !npc.active)) { state.delete(npc.whoAmI); s = null; }
    if (!s) return null;
    if (now - s.tick > DECAY_DELAY) { s.chill = Math.max(0, s.chill - (now - Math.max(s.tick + DECAY_DELAY, s.decayed ?? 0)) * DECAY); s.decayed = now; }
    return s;
}
export function chillOf(npc) { const s = get(npc); return s ? s.chill : 0; }
export function frozenOf(npc) { const s = get(npc); return !!s && Number(Main.GameUpdateCount) < s.frozenUntil; }
export function frozenLeft(npc) { const s = get(npc); return s ? Math.max(0, s.frozenUntil - Number(Main.GameUpdateCount)) : 0; }
// Returns true if this chill froze it.
export function addChill(npc, amount) {
    const now = Number(Main.GameUpdateCount);
    let s = get(npc);
    if (!s) { s = { chill: 0, tick: now, frozenUntil: 0, thawUntil: 0 }; state.set(npc.whoAmI, s); }
    s.tick = now; s.decayed = now;
    if (now < s.frozenUntil || now < s.thawUntil) return false;
    s.chill = Math.min(CHILL_MAX, s.chill + amount);
    if (s.chill >= CHILL_MAX) { s.chill = 0; s.frozenUntil = now + FREEZE; s.thawUntil = now + FREEZE + THAW; return true; }
    return false;
}
// Ends a freeze early. Returns true if it was frozen.
export function shatter(npc) {
    const s = get(npc), now = Number(Main.GameUpdateCount);
    if (!s || now >= s.frozenUntil) return false;
    s.frozenUntil = now; s.thawUntil = now + THAW;
    return true;
}
export function chilledNPCs() {
    const out = [];
    for (const [i] of state) { const n = Main.npc[i]; if (n && n.active && (chillOf(n) > 0 || frozenOf(n))) out.push(n); }
    return out;
}
