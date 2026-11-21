import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC, polylineHitsRect, hostileNPCs, NewProjectile } from './../../Sticks/StickProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

/**
 * Thrown phaseblade (heavy attack of every Phaseblade Stick, turn 29). One projectile, the gem decides how it flies:
 *   0 Amethyst - homes in on enemies until it lands        1 Topaz   - explodes where it lands, then flies back
 *   2 Sapphire - two small blades (45% each)                3 Emerald - thrown very fast
 *   4 Ruby     - two blades swirling around each other (45% each)
 *   5 Amber    - bounces off walls; when recalled it breaks apart and the pieces fly back and rebuild in your hand
 *   6 Diamond  - a much bigger blade
 * ai0 = mode (0 flying, 1 stuck, 2 returning), ai1 = kind + 8 * side (side 0/1 for the twin blades),
 * ai2 = projectile type whose texture is drawn (the held stick's sprite).
 * Pressing attack while holding a Phaseblade Stick recalls every thrown blade of that player.
 */
export const Gem = { Amethyst: 0, Topaz: 1, Sapphire: 2, Emerald: 3, Ruby: 4, Amber: 5, Diamond: 6 };
const GLOW = [[0.7, 0.3, 1.1], [1.1, 0.85, 0.2], [0.25, 0.55, 1.2], [0.3, 1.1, 0.4], [1.2, 0.25, 0.25], [1.1, 0.55, 0.15], [1.0, 1.0, 1.1]];
const DUST = [62, 64, 59, 61, 60, 158, 63];
const SCALE = [1.1, 1.1, 0.7, 1.1, 0.75, 1.1, 1.8];

const Mode = { Flying: 0, Stuck: 1, Returning: 2 };
const live = new Map();          // player -> last tick any thrown blade was alive
const recallAt = new Map();      // player -> tick of the last recall request
const lastBack = new Map();      // player -> tick a blade came back
const state = new Map();         // proj -> { t, bounces, hits: Map, cx, cy, mode }
const now = () => Number(Main.GameUpdateCount);

export function phasebladeOut(playerId) { const t = live.get(playerId); return t !== undefined && now() - t <= 2; }
export function requestPhasebladeRecall(player) { recallAt.set(player.whoAmI, now()); }
export function phasebladeJustReturned(playerId) { const t = lastBack.get(playerId); return t !== undefined && now() - t < 15; }

/** spawns the thrown blade(s) for `kind` (owner only). Returns nothing. */
export function throwPhaseblade(proj, player, kind, aim, dmg, kb, texType) {
    if (proj.owner !== Main.myPlayer) return;
    const type = ModProjectile.getTypeByName('PhasebladeThrown');
    const c = player.MountedCenter;
    const one = (a, speed, side, k) => NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(c.X, c.Y),
        Vector2.new(Math.cos(a) * speed, Math.sin(a) * speed), type, Math.max(1, Math.round(dmg * k)), kb, proj.owner, 0, kind + 8 * side, texType, null);
    if (kind === Gem.Sapphire) { one(aim - 0.1, 15, 0, 0.45); one(aim + 0.1, 15, 1, 0.45); }
    else if (kind === Gem.Ruby) { one(aim, 12, 0, 0.45); one(aim, 12, 1, 0.45); }
    else if (kind === Gem.Emerald) one(aim, 27, 0, 1);
    else if (kind === Gem.Amethyst) one(aim, 13, 0, 1);
    else if (kind === Gem.Diamond) one(aim, 13, 0, 1);
    else one(aim, 15, 0, 1);
    Effects.PlaySound(kind === Gem.Emerald ? SoundID.Item1 : SoundID.Item71, c.X, c.Y);
}

export class PhasebladeThrown extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/LightsaberStickThrown';
    }
    BladeLength = 64; HitThickness = 6; SpinSpeed = 0.5; ReturnSpeed = 21; MaxDistance = 2400;

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 30;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.timeLeft = 10;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    kind(proj) { return Math.round(new ProjAI(proj)[1]) % 8; }
    side(proj) { return Math.round(new ProjAI(proj)[1]) >= 8 ? 1 : -1; }
    st(proj) {
        let s = state.get(proj.whoAmI);
        if (!s) { s = { t: 0, bounces: 0, hits: new Map(), cx: proj.Center.X, cy: proj.Center.Y, mode: -1, vx: proj.velocity.X, vy: proj.velocity.Y }; state.set(proj.whoAmI, s); }
        return s;
    }
    setMode(proj, mode) { new ProjAI(proj)[0] = mode; const s = this.st(proj); s.t = 0; proj.netUpdate = true; }
    blade(proj) {
        const L = this.BladeLength * proj.scale, c = proj.Center, cos = Math.cos(proj.rotation), sin = Math.sin(proj.rotation);
        return [{ X: c.X - cos * L / 2, Y: c.Y - sin * L / 2 }, { X: c.X + cos * L / 2, Y: c.Y + sin * L / 2 }];
    }
    Colliding(proj, myRect, targetRect) {
        if (new ProjAI(proj)[0] === Mode.Stuck) return false;
        if (!targetRect || targetRect.Width === undefined) return null;
        return polylineHitsRect(this.blade(proj), this.HitThickness * proj.scale + 4, targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
    }
    OnHitNPC(proj, npc) { this.sparks(proj, 4); }
    OnKill(proj, timeLeft) { state.delete(proj.whoAmI); }

    // the stuck blade still burns whatever touches it (25%, every 0.5s)
    stuckHits(proj, player) {
        const s = this.st(proj), pts = this.blade(proj), r = this.HitThickness * proj.scale, t = now();
        for (const i of hostileNPCs()) {
            const npc = Main.npc[i];
            if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
            const last = s.hits.get(i);
            if (last !== undefined && t - last < 30) continue;
            if (!polylineHitsRect(pts, r, npc.position.X, npc.position.Y, npc.width, npc.height)) continue;
            s.hits.set(i, t);
            try { strikeNPC(player, npc, Math.max(1, Math.round(proj.damage * 0.25)), proj.knockBack * 0.3, npc.Center.X >= proj.Center.X ? 1 : -1); } catch (e) { return; }
            this.sparks(proj, 3);
        }
    }

    solidAt(x, y, w, h) { return SolidCollision(Vector2.new(x, y), w, h); }

    AI(proj) {
        const ai = new ProjAI(proj);
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        const s = this.st(proj), kind = this.kind(proj);
        proj.timeLeft = 10;
        proj.scale = SCALE[kind] ?? 1.1;
        live.set(proj.owner, now());
        s.t++;
        const mode = ai[0];
        const g = GLOW[kind] ?? GLOW[2];
        AddLight(proj.Center, g[0] * 0.5, g[1] * 0.5, g[2] * 0.5);
        const dx = player.Center.X - proj.Center.X, dy = player.Center.Y - proj.Center.Y, dist = Math.hypot(dx, dy) || 1;

        if (proj.owner === Main.myPlayer && mode !== Mode.Returning) {
            const req = recallAt.get(proj.owner);
            const recalled = req !== undefined && now() - req <= 2;
            const touching = mode === Mode.Stuck && s.t > 30 && dist < 40;
            if (recalled || touching || dist > this.MaxDistance || (mode === Mode.Flying && s.t > 160)) {
                if (kind === Gem.Topaz && mode === Mode.Flying) this.explode(proj);
                Effects.PlaySound(kind === Gem.Amber ? SoundID.Item27 : SoundID.Item15, proj.Center.X, proj.Center.Y);
                if (kind === Gem.Amber) this.sparks(proj, 14);
                this.setMode(proj, Mode.Returning);
                return;
            }
        }

        if (mode === Mode.Flying) this.fly(proj, player, s, kind);
        else if (mode === Mode.Stuck) {
            proj.velocity = Vector2.new(0, 0);
            if (Rand.Next(0, 8) === 0) this.sparks(proj, 1);
            if (proj.owner === Main.myPlayer) this.stuckHits(proj, player);
        } else {
            proj.rotation += this.SpinSpeed;
            const speed = Math.min(this.ReturnSpeed, 8 + s.t * 0.6);
            proj.velocity = Vector2.new(dx / dist * speed, dy / dist * speed);
            if (kind !== Gem.Amber) this.sparks(proj, 1);
            if (dist < 30) {
                lastBack.set(player.whoAmI, now());
                if (kind === Gem.Amber) { this.sparks(proj, 10); Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y); }
                proj.Kill();
                return;
            }
        }
        proj.friendly = new ProjAI(proj)[0] !== Mode.Stuck;
    }

    fly(proj, player, s, kind) {
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        const dir = (kind === Gem.Ruby ? s.vx : vx) >= 0 ? 1 : -1;
        proj.rotation += dir * this.SpinSpeed * (kind === Gem.Emerald ? 1.4 : 1);
        if (s.t % 8 === 1) Effects.PlaySound(SoundID.Item15, proj.Center.X, proj.Center.Y);
        this.sparks(proj, 1);

        if (kind === Gem.Amethyst) {
            // homing: steer toward the nearest enemy until it hits the ground
            let best = null, bd = 400 * 400;
            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || n.life <= 0 || n.dontTakeDamage || n.friendly) continue;
                const ex = n.Center.X - proj.Center.X, ey = n.Center.Y - proj.Center.Y, d = ex * ex + ey * ey;
                if (d < bd) { bd = d; best = n; }
            }
            const sp = Math.max(10, Math.hypot(vx, vy));
            if (best) {
                const want = Math.atan2(best.Center.Y - proj.Center.Y, best.Center.X - proj.Center.X), cur = Math.atan2(vy, vx);
                let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
                const a = cur + Math.max(-0.08, Math.min(0.08, d));
                vx = Math.cos(a) * sp; vy = Math.sin(a) * sp;
            } else if (s.t > 25) vy = Math.min(16, vy + 0.35);
            proj.velocity = Vector2.new(vx, vy);
            if (Rand.Next(0, 2) === 0) this.dust(proj.Center.X, proj.Center.Y, 62, 0.9);
            this.tryLand(proj, s, kind);
            return;
        }

        if (kind === Gem.Ruby) {
            // the centre flies like a normal throw; the blade swirls around it
            const gd = 22;
            if (s.t > gd) { s.vx *= 0.99; s.vy = Math.min(16, s.vy + 0.3); }
            s.cx += s.vx; s.cy += s.vy;
            const a = Math.atan2(s.vy, s.vx), px = -Math.sin(a), py = Math.cos(a);
            const off = Math.sin(s.t * 0.35) * 26 * this.side(proj);
            const tx = s.cx + px * off, ty = s.cy + py * off;
            proj.velocity = Vector2.new(tx - proj.Center.X, ty - proj.Center.Y);
            if (Rand.Next(0, 2) === 0) this.dust(proj.Center.X, proj.Center.Y, 60, 0.8);
            if (this.solidAt(s.cx - proj.width / 2 + s.vx, s.cy - proj.height / 2 + s.vy, proj.width, proj.height)) this.stick(proj, Math.atan2(s.vy, s.vx));
            return;
        }

        const gravityDelay = kind === Gem.Emerald ? 45 : 20;
        if (s.t > gravityDelay) { vx *= 0.99; vy = Math.min(16, vy + (kind === Gem.Emerald ? 0.25 : 0.4)); }
        proj.velocity = Vector2.new(vx, vy);
        if (kind === Gem.Emerald && Rand.Next(0, 1) === 0) this.dust(proj.Center.X, proj.Center.Y, 61, 1);
        this.tryLand(proj, s, kind);
    }

    // tile check along the movement; what happens depends on the gem
    tryLand(proj, s, kind) {
        const v = proj.velocity, w = proj.width, h = proj.height;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(v.X), Math.abs(v.Y)) / 4));
        for (let i = 1; i <= steps; i++) {
            const x = proj.position.X + v.X * i / steps, y = proj.position.Y + v.Y * i / steps;
            if (!this.solidAt(x, y, w, h)) continue;
            const px = proj.position.X + v.X * (i - 1) / steps, py = proj.position.Y + v.Y * (i - 1) / steps;
            if (kind === Gem.Amber && s.bounces < 5) {
                // bounce: flip whichever axis is blocked
                const bx = this.solidAt(px + v.X / steps, py, w, h), by = this.solidAt(px, py + v.Y / steps, w, h);
                let nvx = v.X, nvy = v.Y;
                if (bx || !by) nvx = -v.X * 0.9;
                if (by || !bx) nvy = -v.Y * 0.85;
                proj.position = Vector2.new(px, py);
                proj.velocity = Vector2.new(nvx, nvy);
                s.bounces++;
                s.t = Math.min(s.t, 15); // keeps flying a while after each bounce
                Effects.PlaySound(SoundID.Item10, proj.Center.X, proj.Center.Y);
                this.sparks(proj, 6);
                return;
            }
            proj.position = Vector2.new(px, py);
            if (kind === Gem.Topaz) {
                this.explode(proj);
                this.setMode(proj, Mode.Returning);
                return;
            }
            this.stick(proj, Math.atan2(v.Y, v.X));
            return;
        }
    }

    stick(proj, a) {
        proj.position = Vector2.new(proj.position.X + Math.cos(a) * 6, proj.position.Y + Math.sin(a) * 6);
        proj.rotation = a;
        proj.velocity = Vector2.new(0, 0);
        this.setMode(proj, Mode.Stuck);
        Effects.PlaySound(SoundID.Item52, proj.Center.X, proj.Center.Y);
        this.sparks(proj, 10);
    }

    explode(proj) {
        const s = this.st(proj);
        if (s.exploded) return;
        s.exploded = true;
        const x = proj.Center.X, y = proj.Center.Y;
        Effects.PlaySound(SoundID.Item14, x, y);
        for (let i = 0; i < 24; i++) this.dust(x, y, i % 2 ? 64 : 6, 1.4, Rand.NextFloat(-6, 6), Rand.NextFloat(-6, 6));
        if (proj.owner !== Main.myPlayer) return;
        try {
            NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0), ModProjectile.getTypeByName('MagmaBlast'),
                Math.max(1, Math.round(proj.damage * 0.6)), proj.knockBack * 1.5, proj.owner, 130, 7, 0, null);
        } catch (e) { }
    }

    dust(x, y, type, scale, vx = 0, vy = 0) {
        if (Main.netMode === 2) return;
        const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), type, Vector2.new(vx, vy), 0, Color.White, scale);
        d.noGravity = true;
    }
    sparks(proj, count) {
        const type = DUST[this.kind(proj)] ?? 59;
        for (let i = 0; i < count; i++) {
            const along = Rand.NextFloat(-0.5, 0.5) * this.BladeLength * proj.scale;
            this.dust(proj.Center.X + Math.cos(proj.rotation) * along, proj.Center.Y + Math.sin(proj.rotation) * along, type, 0.8,
                Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 1.5));
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tt = Math.round(new ProjAI(proj)[2]);
            const texture = (tt > 0 ? Terraria.GameContent.TextureAssets.Projectile[tt] : Terraria.GameContent.TextureAssets.Projectile[this.Type]).Value;
            if (!texture) return true;
            const W = texture.Width, H = texture.Height, rot = proj.rotation + Math.PI / 4;
            const sx = proj.Center.X - Main.screenPosition.X, sy = proj.Center.Y - Main.screenPosition.Y;
            const kind = this.kind(proj), mode = new ProjAI(proj)[0];
            if (kind === Gem.Amber && mode === Mode.Returning) {
                // broken apart: three pieces, spread out far from you and rebuilding as they arrive
                const player = Main.player[proj.owner];
                const dist = Math.hypot(player.Center.X - proj.Center.X, player.Center.Y - proj.Center.Y);
                const spread = Math.min(1, dist / 260) * 34;
                const a = Math.atan2(player.Center.Y - proj.Center.Y, player.Center.X - proj.Center.X), px = -Math.sin(a), py = Math.cos(a);
                const pieces = [[0, 30, 20, 20], [15, 15, 20, 20], [30, 0, 20, 20]];
                const cs = Math.cos(rot), sn = Math.sin(rot), k = proj.scale;
                pieces.forEach(([x0, y0, w, h], i) => {
                    const ox = (x0 + w / 2 - W / 2) * k, oy = (y0 + h / 2 - H / 2) * k;
                    const rx = ox * cs - oy * sn, ry = ox * sn + oy * cs;
                    const off = (i - 1) * spread, wob = Math.sin(this.st(proj).t * 0.4 + i * 2) * spread * 0.3;
                    const pos = Vector2.new(sx + rx + px * off + Math.cos(a) * wob, sy + ry + py * off + Math.sin(a) * wob);
                    EntitySpriteDraw(texture, pos, Rectangle.new(x0, y0, w, h), Color.White, rot + (i - 1) * spread * 0.03, Vector2.new(w / 2, h / 2), k, Effects.SpriteEffects.None, 0);
                });
                return false;
            }
            EntitySpriteDraw(texture, Vector2.new(sx, sy), Rectangle.new(0, 0, W, H), Color.White, rot, Vector2.new(W / 2, H / 2), proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) { return true; }
    }
}
