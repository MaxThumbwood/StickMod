import { Terraria } from './../../TL/ModImports.js';

const { Main } = Terraria;

/**
 * Stick class - per-player stick bonuses from the Stickwright's accessories (Content/Items/Accessories/Stick).
 * Accessories call addStickStats(player, {...}) every tick from UpdateAccessory; the stick framework reads
 * stickStats(player). Values reset each tick (a stale entry = no accessories).
 *   damage  +x stick damage (0.1 = +10%)           speed  +x attack speed (combo / wide / heavy swings)
 *   reach   +x stick size / range                    crit   +x crit chance (percent points)
 *   kb      +x knockback                             pen    armor ignored by stick hits
 *   heal    life healed by a stick hit (0.5 s cooldown)
 *   inflict [[BuffID, ticks], ...] put on enemies by stick hits
 */
const EMPTY = Object.freeze({ damage: 0, speed: 0, reach: 0, crit: 0, kb: 0, pen: 0, heal: 0, inflict: [] });
const table = new Map(); // player -> { tick, s }
const now = () => Number(Main.GameUpdateCount);

export function stickStats(player) {
    const e = table.get(player.whoAmI);
    if (!e) return EMPTY;
    const t = now();
    return (t - e.tick <= 1 && t >= e.tick) ? e.s : EMPTY;
}

export function addStickStats(player, add) {
    const t = now();
    let e = table.get(player.whoAmI);
    if (!e || e.tick !== t) {
        // the previous tick's stats stay readable until this tick's accessories have all been added
        e = { tick: t, s: { damage: 0, speed: 0, reach: 0, crit: 0, kb: 0, pen: 0, heal: 0, inflict: [] } };
        table.set(player.whoAmI, e);
    }
    const s = e.s;
    for (const k of ['damage', 'speed', 'reach', 'crit', 'kb', 'pen', 'heal']) if (add[k]) s[k] += add[k];
    if (add.inflict) for (const b of add.inflict) s.inflict.push(b);
}

// Applied by strikeNPC to every stick hit (staff and side projectiles)
const healCd = new Map();
export function applyHitStats(player, npc) {
    const s = stickStats(player);
    if (s === EMPTY) return;
    for (const b of s.inflict) { try { npc.AddBuff(b[0], b[1], false); } catch (e) { } }
    if (s.heal > 0 && npc.lifeMax > 5 && !npc.immortal) {
        const t = now(), last = healCd.get(player.whoAmI);
        if (last === undefined || t - last >= 30 || t < last) {
            healCd.set(player.whoAmI, t);
            const n = Math.min(Math.round(s.heal), player.statLifeMax2 - player.statLife);
            if (n > 0) {
                player.statLife += n;
                try { player.HealEffect(n, true); } catch (e) { }
            }
        }
    }
}
