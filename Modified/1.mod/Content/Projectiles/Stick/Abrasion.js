import { Terraria } from './../../../TL/ModImports.js';

const { Main } = Terraria;
// Sirocco Stick - ABRASION: sand ground into an enemy (0..MAX stacks, one wears off every DECAY ticks).
export const ABRASION_MAX = 6;
const DECAY = 90;
const stacks = new Map(); // npc -> { n, tick }

function fresh(npc) {
    const s = stacks.get(npc.whoAmI);
    if (!s || !npc.active) return null;
    const now = Number(Main.GameUpdateCount);
    if (now < s.tick) { stacks.delete(npc.whoAmI); return null; }
    const lost = Math.floor((now - s.tick) / DECAY);
    if (lost > 0) { s.n -= lost; s.tick += lost * DECAY; }
    if (s.n <= 0) { stacks.delete(npc.whoAmI); return null; }
    return s;
}
export function abrasionOf(npc) { const s = fresh(npc); return s ? s.n : 0; }
export function addAbrasion(npc, k = 1) {
    const s = fresh(npc), now = Number(Main.GameUpdateCount);
    const n = Math.min(ABRASION_MAX, (s ? s.n : 0) + k);
    stacks.set(npc.whoAmI, { n, tick: now });
    return n;
}
export function scourAbrasion(npc) { const n = abrasionOf(npc); stacks.delete(npc.whoAmI); return n; }
export function abradedNPCs() {
    const out = [];
    for (const [i] of stacks) { const n = Main.npc[i]; if (n && n.active && abrasionOf(n) > 0) out.push(n); }
    return out;
}
// Each stack: Sirocco hits ignore 4 defense (flat add of half of it) and deal +3%.
export function abrasionFlat(npc) { const n = abrasionOf(npc); let d = 0; try { d = Number(npc.defense) || 0; } catch (e) { } return 0.5 * Math.min(d, 4 * n); }
export function abrasionMult(npc) { return 1 + 0.03 * abrasionOf(npc); }
