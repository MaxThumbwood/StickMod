import { Terraria } from './../../../TL/ModImports.js';

const { Main } = Terraria;
// Permafrost Stick - CHILL (0..100) per enemy. At 100 -> FROZEN (bosses: BRITTLE FROSTBITE taking +35% & shattering!).
export const CHILL_MAX = 100;
export const FREEZE = 210;
const THAW = 24;
const DECAY_DELAY = 120, DECAY = 0.18;
const state = new Map();   // npc.whoAmI -> { type, chill, tick, frozenUntil, thawUntil }

function get(npc) {
    if (!npc) return null;
    let s = state.get(npc.whoAmI);
    const now = Number(Main.GameUpdateCount);
    // Validate npc.type to prevent slot-reuse leaks when new NPCs spawn in freed slots!
    if (s && (now < s.tick || !npc.active || s.type !== npc.type)) { state.delete(npc.whoAmI); s = null; }
    if (!s) return null;
    if (now - s.tick > DECAY_DELAY) { s.chill = Math.max(0, s.chill - (now - Math.max(s.tick + DECAY_DELAY, s.decayed ?? 0)) * DECAY); s.decayed = now; }
    return s;
}
export function chillOf(npc) { const s = get(npc); return s ? s.chill : 0; }
export function frozenOf(npc) { const s = get(npc); return !!s && Number(Main.GameUpdateCount) < s.frozenUntil; }
export function frozenLeft(npc) { const s = get(npc); return s ? Math.max(0, s.frozenUntil - Number(Main.GameUpdateCount)) : 0; }
// Returns true if this chill froze / brittled the target.
export function addChill(npc, amount) {
    if (!npc || !npc.active) return false;
    const now = Number(Main.GameUpdateCount);
    let s = get(npc);
    if (!s) { s = { type: npc.type, chill: 0, tick: now, frozenUntil: 0, thawUntil: 0 }; state.set(npc.whoAmI, s); }
    s.tick = now; s.decayed = now;
    if (now < s.frozenUntil || now < s.thawUntil) return false;
    s.chill = Math.min(CHILL_MAX, s.chill + amount);
    if (s.chill >= CHILL_MAX) { s.chill = 0; s.frozenUntil = now + FREEZE; s.thawUntil = now + FREEZE + THAW; return true; }
    return false;
}
// Ends freeze/brittle early for Glacial Shatter detonation. Returns true if frozen/brittle.
export function shatter(npc) {
    const s = get(npc), now = Number(Main.GameUpdateCount);
    if (!s || now >= s.frozenUntil) return false;
    s.frozenUntil = now; s.thawUntil = now + THAW;
    return true;
}
export function chilledNPCs() {
    const out = [];
    for (const [i, s] of Array.from(state)) {
        const n = Main.npc[i];
        if (!n || !n.active || n.type !== s.type) { state.delete(i); continue; }
        if (chillOf(n) > 0 || frozenOf(n)) out.push(n);
    }
    return out;
}
