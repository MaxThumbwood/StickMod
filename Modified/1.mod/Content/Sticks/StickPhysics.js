import { Terraria, Modules } from './../../TL/ModImports.js';

const { Vector2 } = Modules;
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];

export function solidAt(x, y, w, h) {
    try { return SolidCollision(Vector2.new(x, y), w, h); } catch (e) { return false; }
}

// For projectiles with tileCollide = false: reflects the velocity off solid tiles before the game moves it.
// bounce = kept speed fraction. Returns { x: bool, y: bool } for which axis hit a wall / floor.
export function bounceOffTiles(proj, bounce = 0.8) {
    const p = proj.position, w = proj.width, h = proj.height;
    let vx = proj.velocity.X, vy = proj.velocity.Y;
    const res = { x: false, y: false };
    if (solidAt(p.X + vx, p.Y, w, h)) { vx = -vx * bounce; res.x = true; }
    if (solidAt(p.X, p.Y + vy, w, h)) { vy = -vy * bounce; res.y = true; }
    if (!res.x && !res.y && solidAt(p.X + vx, p.Y + vy, w, h)) { vx = -vx * bounce; vy = -vy * bounce; res.x = res.y = true; }
    if (res.x || res.y) proj.velocity = Vector2.new(vx, vy);
    return res;
}

// Nearest valid enemy to (x, y) within range, skipping the indices in `skip`.
export function nearestNPC(x, y, range, skip = null, list = null) {
    const { Main } = Terraria;
    let best = null, bd = range * range;
    const max = Main.maxNPCs ?? 200;
    for (let i = 0; i < max; i++) {
        const n = Main.npc[i];
        if (!n || !n.active || n.friendly || n.dontTakeDamage || n.life <= 0 || n.lifeMax <= 5) continue;
        if (skip && skip.has(i)) continue;
        const dx = n.Center.X - x, dy = n.Center.Y - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = n; }
    }
    return best;
}

// Can this enemy be pushed / pulled around? (not bosses or knockback-immune enemies)
export function movable(npc) {
    try { return !npc.boss && npc.knockBackResist > 0; } catch (e) { return false; }
}
