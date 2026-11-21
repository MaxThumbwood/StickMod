import { Terraria } from './../../../TL/ModImports.js';

const { Main } = Terraria;
// Plunderer's Gaff - DOUBLOONS per player (0..8). Lost if you go 10s without plundering.
export const DOUBLOON_MAX = 8;
const KEEP = 600;
const purse = new Map(); // player -> { n, tick }
export function doubloonsOf(player) {
    const s = purse.get(player.whoAmI), now = Number(Main.GameUpdateCount);
    if (!s) return 0;
    if (now < s.tick || now - s.tick > KEEP) { purse.delete(player.whoAmI); return 0; }
    return s.n;
}
export function addDoubloon(player, k = 1) {
    const n = Math.min(DOUBLOON_MAX, doubloonsOf(player) + k);
    purse.set(player.whoAmI, { n, tick: Number(Main.GameUpdateCount) });
    return n;
}
export function spendDoubloons(player) {
    const n = doubloonsOf(player);
    purse.delete(player.whoAmI);
    return n;
}
