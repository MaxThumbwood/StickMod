import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const HX = 2, HY = 47;                // butt pixel of the stick sprite
const HEAL = 1, HEAL_EVERY = 15, SPIN_COOLDOWN = 15, SPIRIT_LIFE = 120;

// ---- recordings of the real stick's moves (owner side) ----
let nextId = 1;
const recordings = new Map(); // id -> { cx, cy, aim, radius, spin, frames: [{pts, scale}], done, tick }
export function startRecording(cx, cy, aim, radius, spin) {
    const id = nextId++;
    if (nextId > 1000000) nextId = 1;
    recordings.set(id, { cx, cy, aim, radius, spin, frames: [], done: false, tick: Number(Main.GameUpdateCount) });
    if (recordings.size > 32) {
        const now = Number(Main.GameUpdateCount);
        for (const [k, r] of Array.from(recordings)) if (now - r.tick > 600 || now < r.tick) recordings.delete(k);
    }
    return id;
}
export function recordFrame(id, pts, scale) {
    const r = recordings.get(id);
    if (r && !r.done) r.frames.push({ pts: pts.map(p => ({ X: p.X, Y: p.Y })), scale });
}
export function endRecording(id) { const r = recordings.get(id); if (r) r.done = true; }

const lastHeal = new Map(); // player -> tick
const hitMem = new Map();   // proj -> Map(npc -> tick)

// Spectral Stick ghost twin. ai0 = recording id, ai1 = mode, ai2 = delay (ticks).
//   0 replay  - repeats the recorded move ai2 ticks later, at the same spot relative to the owner
//   1 mirror  - repeats it (almost) at once, mirrored across the aim line
//   2 spirit  - released: spins through enemies on its own for 2s (no recording)
// Twin hits pass through walls and heal the owner a little.
export class SpectreEcho extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 40;
        this.Projectile.friendly = false;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 300;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    mode(proj) { return Math.round(proj.ai.get_Item(1)); }

    // the frame to show this tick (already moved to follow the owner / mirrored), or null
    frame(proj) {
        const r = recordings.get(Math.round(proj.ai.get_Item(0)));
        if (!r) return null;
        const i = Math.round(proj.localAI.get_Item(0)) - Math.round(proj.ai.get_Item(2));
        const f = r.frames[i];
        if (!f) return null;
        const c = Main.player[proj.owner].MountedCenter, ox = c.X - r.cx, oy = c.Y - r.cy;
        let pts = f.pts.map(p => ({ X: p.X + ox, Y: p.Y + oy }));
        if (this.mode(proj) === 1) {
            const ux = Math.cos(r.aim), uy = Math.sin(r.aim);
            pts = pts.map(p => {
                const vx = p.X - c.X, vy = p.Y - c.Y, d = vx * ux + vy * uy;
                return { X: c.X + 2 * d * ux - vx, Y: c.Y + 2 * d * uy - vy };
            });
        }
        return { pts, scale: f.scale, radius: r.radius * f.scale, spin: r.spin };
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        if (this.mode(proj) === 2) { this.spiritAI(proj, lai[0]); return; }
        const r = recordings.get(Math.round(proj.ai.get_Item(0)));
        const i = Math.round(lai[0]) - Math.round(proj.ai.get_Item(2));
        if (!r || (r.done && i >= r.frames.length)) { proj.Kill(); return; }
        proj.velocity = Vector2.new(0, 0);
        const f = this.frame(proj);
        if (!f) return;
        const tip = f.pts[f.pts.length - 1];
        proj.position = Vector2.new(tip.X - proj.width / 2, tip.Y - proj.height / 2);
        AddLight(Vector2.new(tip.X, tip.Y), 0.15, 0.35, 0.8);
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(tip.X, tip.Y), 180, Vector2.new(0, -0.5), 0, Color.White, 0.9);
            d.noGravity = true;
        }
        if (proj.owner === Main.myPlayer) this.hits(proj, player, f);
    }

    hits(proj, player, f) {
        let mem = hitMem.get(proj.whoAmI);
        if (!mem) { mem = new Map(); hitMem.set(proj.whoAmI, mem); }
        const now = Number(Main.GameUpdateCount);
        for (const idx of hostileNPCs()) {
            const npc = Main.npc[idx];
            if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
            const last = mem.get(idx);
            if (last !== undefined && (!f.spin || now - last < SPIN_COOLDOWN)) continue;
            if (!polylineHitsRect(f.pts, f.radius, npc.position.X, npc.position.Y, npc.width, npc.height)) continue;
            mem.set(idx, now);
            try { strikeNPC(player, npc, proj.damage, proj.knockBack, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { continue; }
            this.onTwinHit(proj, npc);
        }
    }

    onTwinHit(proj, npc) {
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, i % 2 ? 180 : 15, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            d.noGravity = true;
        }
        const now = Number(Main.GameUpdateCount), last = lastHeal.get(proj.owner);
        if (last !== undefined && now >= last && now - last < HEAL_EVERY) return;
        lastHeal.set(proj.owner, now);
        try { Main.player[proj.owner].Heal(HEAL); } catch (e) { }
    }

    spiritAI(proj, age) {
        if (age === 1) { proj.timeLeft = SPIRIT_LIFE; hitMem.set(proj.whoAmI, new Map()); }
        proj.friendly = false;
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        const t = nearestNPC(proj.Center.X, proj.Center.Y, 680);
        if (t && age > 6) {
            const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            vx += (dx / d * 14 - vx) * 0.10; vy += (dy / d * 14 - vy) * 0.10;
        } else { vx *= 0.97; vy *= 0.97; }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation += 0.42;
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
        AddLight(proj.Center, 0.2, 0.45, 0.9);
        if (proj.owner === Main.myPlayer) {
            const a = proj.rotation, L = 36, c = proj.Center, player = Main.player[proj.owner];
            const pts = [{ X: c.X - Math.cos(a) * L, Y: c.Y - Math.sin(a) * L }, { X: c.X + Math.cos(a) * L, Y: c.Y + Math.sin(a) * L }];
            let mem = hitMem.get(proj.whoAmI);
            if (!mem) { mem = new Map(); hitMem.set(proj.whoAmI, mem); }
            const now = Number(Main.GameUpdateCount);
            for (const idx of hostileNPCs()) {
                const npc = Main.npc[idx];
                if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
                const last = mem.get(idx);
                if (last !== undefined && now - last < 16 && now >= last) continue;
                if (!polylineHitsRect(pts, 12, npc.position.X, npc.position.Y, npc.width, npc.height)) continue;
                mem.set(idx, now);
                try { strikeNPC(player, npc, proj.damage, proj.knockBack, npc.Center.X >= c.X ? 1 : -1, true); } catch (_) { continue; }
                this.onTwinHit(proj, npc);
            }
        }
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const a = proj.rotation, r = Rand.NextFloat(-30, 30);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Math.cos(a) * r, proj.Center.Y + Math.sin(a) * r), 180, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnKill(proj) { hitMem.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y, none = Modules.Effects.SpriteEffects.None;
            if (this.mode(proj) === 2) {
                const fade = (255 - proj.alpha) / 255;
                drawGlow(proj.Center.X, proj.Center.Y, 34, glow(70, 140, 255, 0.3 * fade));
                for (let k = 2; k >= 0; k--) {
                    // the stick spins around its middle; afterimages trail the spin
                    EntitySpriteDraw(tex, Vector2.new(proj.Center.X - sx, proj.Center.Y - sy), Rectangle.new(0, 0, tex.Width, tex.Height),
                        glow(120, 190, 255, (k === 0 ? 0.85 : 0.3 / k) * fade), proj.rotation - k * 0.35 + Math.PI / 4,
                        Vector2.new(tex.Width / 2, tex.Height / 2), 1.2, none, 0);
                }
                return false;
            }
            const f = this.frame(proj);
            if (!f) return false;
            const a = f.pts[0], b = f.pts[f.pts.length - 1];
            const rot = Math.atan2(b.Y - a.Y, b.X - a.X) + Math.PI / 4;
            const flick = 0.75 + 0.25 * Math.sin(proj.localAI.get_Item(0) * 0.7);
            EntitySpriteDraw(tex, Vector2.new(a.X - sx, a.Y - sy), Rectangle.new(0, 0, tex.Width, tex.Height),
                glow(90, 170, 255, 0.45 * flick), rot, Vector2.new(HX, HY), f.scale * 1.06, none, 0);
            EntitySpriteDraw(tex, Vector2.new(a.X - sx, a.Y - sy), Rectangle.new(0, 0, tex.Width, tex.Height),
                glow(200, 235, 255, 0.55 * flick), rot, Vector2.new(HX, HY), f.scale, none, 0);
        } catch (e) { return true; }
        return false;
    }
}
