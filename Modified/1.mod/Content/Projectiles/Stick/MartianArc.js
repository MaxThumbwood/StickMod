import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectileRaw, strikeNPC } from './../../Sticks/StickProjectile.js';
import { buff, alive } from './../../Sticks/StickKit.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 14, JUMP_RANGE = 350;
const arcs = new Map();   // proj -> { pts, overload }
const chains = new Map(); // chain id -> { hit: Set, tick }

// Conduit Stick Chain Lightning — instant reliable strikeNPC() on tick 1 (zero missed 3-tick collisions!)
// Plus Single-Target Boss Overload: if jumps remain and no second enemy exists, unleashes a +65% Sky Overload Bolt!
export class MartianArc extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 20;
        this.Projectile.friendly = false; // Instant manual strikeNPC avoids i-frame & hitbox misses!
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    chain(proj) {
        const id = Math.round(proj.ai.get_Item(2)), now = Number(Main.GameUpdateCount);
        let c = chains.get(id);
        if (!c || now - c.tick > 120 || now < c.tick) { c = { hit: new Set(), tick: now }; chains.set(id, c); }
        if (chains.size > 64) for (const [k, v] of Array.from(chains)) if (now - v.tick > 120 || now < v.tick) chains.delete(k);
        return c;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 1) {
            const n = Main.npc[Math.round(ai[0])];
            if (!alive(n)) { proj.Kill(); return; }
            const ox = proj.Center.X, oy = proj.Center.Y, tx = n.Center.X, ty = n.Center.Y;
            const len = Math.hypot(tx - ox, ty - oy), steps = Math.max(3, Math.round(len / 24));
            const nx = -(ty - oy) / (len || 1), ny = (tx - ox) / (len || 1), pts = [{ X: ox, Y: oy }];
            for (let i = 1; i < steps; i++) {
                const k = i / steps, j = Rand.NextFloat(-14, 14);
                pts.push({ X: ox + (tx - ox) * k + nx * j, Y: oy + (ty - oy) * k + ny * j });
            }
            pts.push({ X: tx, Y: ty });

            const c = this.chain(proj);
            c.hit.add(n.whoAmI);
            const from = nearestTo(ox, oy, 24);
            if (from) c.hit.add(from.whoAmI);

            // Instant reliable damage + Electrified!
            let overload = false;
            if (proj.owner === Main.myPlayer) {
                const player = Main.player[proj.owner];
                const jumps = Math.round(ai[1]);
                const next = jumps > 0 ? nearestTo(tx, ty, JUMP_RANGE, c.hit) : null;
                if (jumps > 0 && !next) {
                    // Single-target Boss Overload! Converts remaining jumps into a supercharged sky discharge!
                    overload = true;
                    const mult = 1 + Math.min(3, jumps) * 0.38;
                    try { strikeNPC(player, n, Math.round(proj.damage * mult), proj.knockBack + 2, tx >= ox ? 1 : -1, true); } catch (_) { }
                    buff(n, BuffID.Electrified, 240);
                    sparkle(tx, ty, Color.new(120, 255, 255, 0), 1.5, 0, 0, 16);
                } else {
                    try { strikeNPC(player, n, proj.damage, proj.knockBack, tx >= ox ? 1 : -1, true); } catch (_) { }
                    buff(n, BuffID.Electrified, 180);
                    if (next) {
                        NewProjectileRaw(proj.GetProjectileSource_FromThis(), n.Center, Vector2.new(0, 0), this.Type,
                            proj.damage, proj.knockBack, proj.owner, next.whoAmI, jumps - 1, ai[2], null);
                    }
                }
            }

            arcs.set(proj.whoAmI, { pts, overload });
            proj.position = Vector2.new(tx - proj.width / 2, ty - proj.height / 2);
            if (Main.netMode !== 2) for (const p of pts) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(p.X, p.Y), overload ? 229 : 226,
                    Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 1.5)), 0, Color.White, overload ? 1.0 : 0.75);
                d.noGravity = true;
            }
        }
        AddLight(proj.Center, 0.3, 0.88, 1.0);
    }

    OnKill(proj) { arcs.delete(proj.whoAmI); }

    PreDraw(proj) {
        try {
            const data = arcs.get(proj.whoAmI), ray = fxTexture('Ray');
            if (!data || !ray) return false;
            const { pts, overload } = data;
            const fade = Math.max(0, proj.timeLeft / LIFE);
            const thick = overload ? 0.85 : 0.55;
            for (let i = 0; i < pts.length - 1; i++) {
                const a = pts[i], b = pts[i + 1], len = Math.hypot(b.X - a.X, b.Y - a.Y), r = Math.atan2(b.Y - a.Y, b.X - a.X);
                drawFX(ray, a.X, a.Y, glow(overload ? 110 : 60, overload ? 255 : 205, 255, 0.92 * fade), r, 0, ray.Height / 2, (len + 2) / ray.Width, thick);
                drawFX(ray, a.X, a.Y, glow(235, 255, 255, fade), r, 0, ray.Height / 2, (len + 1) / ray.Width, thick * 0.36);
            }
            const end = pts[pts.length - 1];
            drawGlow(end.X, end.Y, (overload ? 28 : 16) * fade, glow(90, 240, 255, 0.75 * fade));
        } catch (_) { return true; }
        return false;
    }
}
