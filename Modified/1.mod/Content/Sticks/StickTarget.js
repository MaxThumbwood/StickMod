import { Terraria } from './../../TL/ModImports.js';
import { hostileNPCs } from './StickProjectile.js';

const { Main } = Terraria;
function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

// Where should an aimed special land? The best enemy near the aim direction within range, else the cursor
// (if it is within range), else a point along the aim. Doesn't depend on the cursor still being held
// (on touch controls the cursor can be stale once you let go). Returns { X, Y, npc }.
export function aimTarget(proj, player, range = 400, cone = 0.7) {
    const c = player.MountedCenter, aim = proj.ai.get_Item(2);
    let best = null, bs = Infinity;
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || n.lifeMax <= 5) continue;
        const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y, d = Math.hypot(dx, dy);
        if (d > range) continue;
        const da = Math.abs(wrap(Math.atan2(dy, dx) - aim));
        if (da > cone && d > 90) continue;
        const s = d * (1 + da * 1.5);
        if (s < bs) { bs = s; best = n; }
    }
    if (best) return { X: best.Center.X, Y: best.Center.Y, npc: best };
    if (proj.owner === Main.myPlayer) {
        const m = Main.MouseWorld;
        if (Math.hypot(m.X - c.X, m.Y - c.Y) <= range) return { X: m.X, Y: m.Y, npc: null };
    }
    return { X: c.X + Math.cos(aim) * range * 0.5, Y: c.Y + Math.sin(aim) * range * 0.5, npc: null };
}

// Nearest enemy to a point (skipping a Set of indices).
export function nearestTo(x, y, range, skip = null) {
    let best = null, bd = range * range;
    for (const i of hostileNPCs()) {
        if (skip && skip.has(i)) continue;
        const n = Main.npc[i];
        if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || n.lifeMax <= 5) continue;
        const dx = n.Center.X - x, dy = n.Center.Y - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = n; }
    }
    return best;
}

// Shared list of live hostile projectiles, rebuilt at most every 8 ticks (scanning all 1000 projectiles
// every tick from script is slow).
let projCache = { tick: -100, list: [] };
export function hostileProjectiles(maxAge = 8) {
    const now = Number(Main.GameUpdateCount);
    if (now - projCache.tick < maxAge && now >= projCache.tick) return projCache.list;
    const list = [], max = Main.maxProjectiles ?? 1000;
    for (let i = 0; i < max; i++) {
        const p = Main.projectile[i];
        if (p && p.active && p.hostile) list.push(i);
    }
    projCache = { tick: now, list };
    return list;
}

// One of these per player. replace: kill the previous one first; otherwise don't spawn while one is alive.
import { ModProjectile } from './../../TL/ModProjectile.js';
const solo = new Map(); // name:player -> projectile index
export function shootSolo(stick, proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0, replace = true) {
    if (proj.owner !== Main.myPlayer) return -1;
    const key = name + ':' + proj.owner, old = solo.get(key);
    if (old !== undefined) {
        const p = Main.projectile[old];
        let alive = false;
        try { alive = !!p && p.active && p.owner === proj.owner && p.type === ModProjectile.getTypeByName(name); } catch (e) { }
        if (alive && !replace) return -1;
        if (alive) try { p.Kill(); } catch (e) { }
    }
    const idx = stick.shoot(proj, name, x, y, vx, vy, dmg, kb, a0, a1, a2);
    if (idx >= 0) solo.set(key, idx);
    return idx;
}
