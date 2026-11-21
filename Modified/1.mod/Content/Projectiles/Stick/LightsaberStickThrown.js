import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC, polylineHitsRect, hostileNPCs } from './../../Sticks/StickProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// proj -> { mode, m: Map(npc -> tick) }
const hits = new Map();
// player -> tick the thrown saber was last alive (fast check for the item)
const live = new Map();
export function thrownSaberAlive(playerId) {
    const t = live.get(playerId);
    return t !== undefined && Number(Main.GameUpdateCount) - t <= 2;
}

export const ThrowMode = { Flying: 0, Stuck: 1, Returning: 2 };
// player.whoAmI -> GameUpdateCount when the saber came back (blocks an accidental attack right after)
export const lastReturn = new Map();
// player.whoAmI values that asked for the saber back (set by LightsaberStick.CanUseItem,
// which the game calls whenever you press attack - more reliable on mobile than reading controls)
export const recallRequests = new Set();
export function requestRecall(player) { recallRequests.add(player.whoAmI); }

// The thrown Lightsaber Stick: spins forward, sticks into the ground, comes back when recalled.
export class LightsaberStickThrown extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SpinSpeed = 0.5;
    GravityDelay = 20;   // ticks of straight flight before it starts to drop
    ReturnSpeed = 20;
    MaxDistance = 2400;  // comes back on its own if you get this far away
    Scale = 1.1;
    BladeLength = 64;    // hits along the actual blade, like the held stick
    HitThickness = 6;
    // damage per mode (x the throw damage) and how often each enemy can be hit (ticks, -1 = once)
    ModeDamage = { 0: 1, 1: 0.35, 2: 0.6 };
    ModeCooldown = { 0: -1, 1: 30, 2: -1 };

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 40;
        this.Projectile.friendly = true;  // flying / returning: the game's own hits (blade-shaped, see Colliding)
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.tileCollide = false; // tiles are checked manually in tryStick
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.timeLeft = 10;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    doHits(proj, player, mode) {
        const L = this.BladeLength * proj.scale, r = this.HitThickness * proj.scale;
        const c = proj.Center, cos = Math.cos(proj.rotation), sin = Math.sin(proj.rotation);
        const pts = [{ X: c.X - cos * L / 2, Y: c.Y - sin * L / 2 }, { X: c.X + cos * L / 2, Y: c.Y + sin * L / 2 }];
        let mem = hits.get(proj.whoAmI);
        if (!mem || mem.mode !== mode) { mem = { mode, m: new Map() }; hits.set(proj.whoAmI, mem); }
        const now = Number(Main.GameUpdateCount);
        const cd = this.ModeCooldown[mode];
        for (const i of hostileNPCs()) {
            const npc = Main.npc[i];
            if (!npc || !npc.active) continue;
            const pos = npc.position;
            if (Math.abs(pos.X + npc.width / 2 - c.X) > L + npc.width || Math.abs(pos.Y + npc.height / 2 - c.Y) > L + npc.height) continue;
            const last = mem.m.get(i);
            if (last !== undefined && (cd < 0 || now - last < cd)) continue;
            if (npc.dontTakeDamage || npc.life <= 0) continue;
            if (!polylineHitsRect(pts, r, pos.X, pos.Y, npc.width, npc.height)) continue;
            mem.m.set(i, now);
            const dmg = Math.max(1, Math.round(proj.damage * this.ModeDamage[mode] * Rand.NextFloat(0.92, 1.08)));
            const dir = mode === ThrowMode.Returning ? (npc.Center.X >= player.Center.X ? -1 : 1) : (npc.Center.X >= c.X ? 1 : -1);
            try { strikeNPC(player, npc, dmg, proj.knockBack * (mode === ThrowMode.Stuck ? 0.3 : 1), dir); } catch (e) { tl.log('[Stick] saber hit failed: ' + e); return; }
            this.sparks(proj, 4);
        }
    }

    // Blade-shaped hit area while flying / returning (the stuck saber hits manually, weaker)
    Colliding(proj, myRect, targetRect) {
        if (new ProjAI(proj)[0] === ThrowMode.Stuck) return false;
        if (!targetRect || targetRect.Width === undefined) return null; // unknown rect -> use the normal box
        const L = this.BladeLength * proj.scale, r = this.HitThickness * proj.scale + 4;
        const c = proj.Center, cos = Math.cos(proj.rotation), sin = Math.sin(proj.rotation);
        const pts = [{ X: c.X - cos * L / 2, Y: c.Y - sin * L / 2 }, { X: c.X + cos * L / 2, Y: c.Y + sin * L / 2 }];
        return polylineHitsRect(pts, r, targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
    }

    OnHitNPC(proj, npc) { this.sparks(proj, 4); }

    OnKill(proj, timeLeft) { hits.delete(proj.whoAmI); live.delete(proj.owner); }

    setMode(proj, mode) {
        const ai = new ProjAI(proj);
        ai[0] = mode;
        ai[1] = 0;
        proj.netUpdate = true;
    }

    recallPressed(player) {
        if (!player.controlUseItem || !player.releaseUseItem) return false;
        try {
            const held = player.HeldItem;
            return !!held && held.type === ModItem.getTypeByName('LightsaberStick');
        } catch (e) { return false; }
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        proj.timeLeft = 10;
        proj.scale = this.Scale;
        live.set(proj.owner, Number(Main.GameUpdateCount));
        ai[1] = ai[1] + 1;
        const mode = ai[0];
        const dx = player.Center.X - proj.Center.X, dy = player.Center.Y - proj.Center.Y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;

        AddLight(proj.Center, 0.3, 0.6, 1.2);

        const requested = recallRequests.has(proj.owner);
        recallRequests.delete(proj.owner);
        // Walking into the stuck saber also picks it up
        const touching = mode === ThrowMode.Stuck && ai[1] > 30 && dist < 40;
        if (proj.owner === Main.myPlayer && mode !== ThrowMode.Returning &&
            (requested || touching || this.recallPressed(player) || dist > this.MaxDistance || (mode === ThrowMode.Flying && ai[1] > 150))) {
            Effects.PlaySound(SoundID.Item15, proj.Center.X, proj.Center.Y);
            this.setMode(proj, ThrowMode.Returning);
            return;
        }

        if (mode === ThrowMode.Flying) {
            const dir = proj.velocity.X >= 0 ? 1 : -1;
            proj.rotation += dir * this.SpinSpeed;
            if (ai[1] > this.GravityDelay) proj.velocity = Vector2.new(proj.velocity.X * 0.99, Math.min(16, proj.velocity.Y + 0.4));
            if (ai[1] % 8 === 1) Effects.PlaySound(SoundID.Item15, proj.Center.X, proj.Center.Y);
            this.sparks(proj, 1);
            this.tryStick(proj);
        } else if (mode === ThrowMode.Stuck) {
            proj.velocity = Vector2.new(0, 0);
            if (Rand.Next(0, 8) === 0) this.sparks(proj, 1);
        } else {
            proj.rotation += this.SpinSpeed;
            const speed = Math.min(this.ReturnSpeed, 8 + ai[1] * 0.6);
            proj.velocity = Vector2.new(dx / dist * speed, dy / dist * speed);
            this.sparks(proj, 1);
            if (dist < 30) {
                lastReturn.set(player.whoAmI, Number(Main.GameUpdateCount));
                proj.Kill();
                return;
            }
        }
        proj.friendly = ai[0] !== ThrowMode.Stuck;
        if (proj.owner === Main.myPlayer && ai[0] === ThrowMode.Stuck) this.doHits(proj, player, ai[0]);
    }

    // Manual tile check (the framework's OnTileCollide only fires when the game would kill
    // the projectile, which is unreliable for sliding hits). Returns true if it got stuck.
    tryStick(proj) {
        const v = proj.velocity;
        const w = proj.width, h = proj.height;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(v.X), Math.abs(v.Y)) / 4));
        for (let i = 1; i <= steps; i++) {
            const x = proj.position.X + v.X * i / steps, y = proj.position.Y + v.Y * i / steps;
            if (SolidCollision(Vector2.new(x, y), w, h)) {
                const a = Math.atan2(v.Y, v.X);
                const px = proj.position.X + v.X * (i - 1) / steps, py = proj.position.Y + v.Y * (i - 1) / steps;
                // push it a little into the ground so one blade looks buried
                proj.position = Vector2.new(px + Math.cos(a) * 6, py + Math.sin(a) * 6);
                proj.rotation = a;
                proj.velocity = Vector2.new(0, 0);
                this.setMode(proj, ThrowMode.Stuck);
                Effects.PlaySound(SoundID.Item52, proj.Center.X, proj.Center.Y);
                this.sparks(proj, 10);
                return true;
            }
        }
        return false;
    }

    sparks(proj, count) {
        for (let i = 0; i < count; i++) {
            const along = Rand.NextFloat(-0.5, 0.5) * 64 * this.Scale;
            const x = proj.Center.X + Math.cos(proj.rotation) * along, y = proj.Center.Y + Math.sin(proj.rotation) * along;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), DustID.Electric, Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 1.5)), 0, Color.White, 0.7);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const frame = Rectangle.new(0, 0, texture.Width, texture.Height);
            const origin = Vector2.new(texture.Width / 2, texture.Height / 2);
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            // diagonal sprite points up-right, +PI/4 lines it up with proj.rotation
            EntitySpriteDraw(texture, pos, frame, Color.White, proj.rotation + Math.PI / 4, origin, proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) {
            return true;
        }
    }
}
