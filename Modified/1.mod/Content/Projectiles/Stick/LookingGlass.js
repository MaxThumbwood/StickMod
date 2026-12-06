import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { strikeCircle } from './../../Sticks/StickKit.js';
import { hostileProjectiles, nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle, shake } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const LIFE = 660, SHATTER = 24;

// ---- one floating mirror per player ----
const mirrors = new Map(); // player -> projectile index
const targets = new Map(); // proj -> { X, Y } where it is gliding to
export function mirrorOf(player) {
    const i = mirrors.get(player.whoAmI);
    if (i === undefined) return null;
    const p = Main.projectile[i];
    if (!p || !p.active || p.type !== ModProjectile.getTypeByName('LookingGlass') || p.owner !== player.whoAmI || Math.round(p.ai.get_Item(1)) === 1) return null;
    return p;
}

// Places (or moves) the mirror. source = any projectile of the owner.
export function placeMirror(source, player, x, y) {
    const m = mirrorOf(player);
    if (m) { m.Center = Vector2.new(x, y); targets.delete(m.whoAmI); new ProjAI(m, true)[0] = 1; m.timeLeft = LIFE; return m; }
    if (source.owner !== Main.myPlayer) return null;
    try {
        const i = NewProjectileRaw(source.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('LookingGlass'), 0, 0, source.owner, 0, 0, 0, null);
        mirrors.set(player.whoAmI, i);
        return Main.projectile[i];
    } catch (_) { return null; }
}
export function glideMirror(player, x, y) { const m = mirrorOf(player); if (m) targets.set(m.whoAmI, { X: x, Y: y }); }

// Kaleidoscope Shatter now deals HUGE real Prismatic Explosion damage + 8 radial Crystal Shards!
export function shatterMirror(player, sourceProj = null, shatterDmg = 0) {
    const m = mirrorOf(player);
    if (!m) return false;
    const cx = m.Center.X, cy = m.Center.Y;
    if (sourceProj && sourceProj.owner === Main.myPlayer && shatterDmg > 0) {
        strikeCircle(sourceProj, cx, cy, 170, shatterDmg, 7.5, null, null, 0, true);
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.2;
            NewProjectileRaw(sourceProj.GetProjectileSource_FromThis(), Vector2.new(cx, cy),
                Vector2.new(Math.cos(a) * 13.5, Math.sin(a) * 13.5), ProjectileID.CrystalShard,
                Math.max(1, Math.round(shatterDmg * 0.42)), 3, sourceProj.owner, 0, 0, 0, null);
        }
        sparkle(cx, cy, Color.new(235, 220, 255, 0), 2.1, 0, 0, 24);
        shake(sourceProj, 6.5, 14);
    }
    new ProjAI(m)[1] = 1;
    new ProjAI(m, true)[0] = 0;
    m.timeLeft = SHATTER;
    return true;
}

// Looking-Glass Stick mirror: reflects swings anchored at its exact (X, Y) altitude, reflects minor projectiles as Crystal Shards,
// and detonates for massive Kaleidoscope Shatter damage on Heavy!
export class LookingGlass extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = 30;
        this.Projectile.height = 60;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const shattering = Math.round(ai[1]) === 1;
        const tg = targets.get(proj.whoAmI);
        if (tg && !shattering) {
            const x = proj.Center.X + (tg.X - proj.Center.X) * 0.16, y = proj.Center.Y + (tg.Y - proj.Center.Y) * 0.16;
            proj.Center = Vector2.new(x, y);
        }
        proj.velocity = Vector2.new(0, 0);

        // Reflect incoming minor hostile projectiles hitting the glass pane into Crystal Shards!
        if (!shattering && proj.owner === Main.myPlayer) {
            const mx = proj.Center.X, my = proj.Center.Y;
            for (const hi of hostileProjectiles(0)) {
                const hp = Main.projectile[hi];
                if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                if (Math.abs(hp.Center.X - mx) <= 28 && Math.abs(hp.Center.Y - my) <= 38 && hp.damage < 140) {
                    const target = nearestTo(mx, my, 520);
                    const a = target ? Math.atan2(target.Center.Y - my, target.Center.X - mx) : Math.atan2(-hp.velocity.Y, -hp.velocity.X);
                    NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(mx, my),
                        Vector2.new(Math.cos(a) * 14, Math.sin(a) * 14), ProjectileID.CrystalShard,
                        Math.max(40, Math.round(hp.damage * 1.35)), 3, proj.owner, 0, 0, 0, null);
                    sparkle(hp.Center.X, hp.Center.Y, Color.new(210, 225, 255, 0), 1.2, 0, 0, 14);
                    Effects.PlaySound(SoundID.Item27, mx, my, 1, 0.7, 0.4);
                    hp.Kill();
                }
            }
        }

        if (lai[0] === 1 && Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item29, proj.Center.X, proj.Center.Y, 1, 0.6, 0.5);
            for (let i = 0; i < 10; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X, proj.Center.Y + Rand.NextFloat(-28, 28)), i % 2 ? 254 : 242, Vector2.new(Rand.NextFloat(-2, 2), 0), 0, Color.White, 1);
                d.noGravity = true;
            }
        }
        if (shattering && lai[0] === 1 && Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, -0.1, 1);
            for (let i = 0; i < 28; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Rand.NextFloat(-14, 14), proj.Center.Y + Rand.NextFloat(-30, 30)),
                    i % 3 === 0 ? 242 : 254, Vector2.new(Rand.NextFloat(-6, 6), Rand.NextFloat(-6, 2)), 0, Color.White, 1.35);
                d.noGravity = i % 2 === 0;
            }
        }
        if (!shattering && proj.timeLeft === 1 && Main.netMode !== 2) Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, 0.5, 0.4);
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.4, 0.45, 0.72);
    }

    OnKill(proj) { targets.delete(proj.whoAmI); }

    PreDraw(proj) {
        try {
            const ai = new ProjAI(proj), age = new ProjAI(proj, true)[0];
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const ray = fxTexture('Ray');
            const x = proj.Center.X, y = proj.Center.Y + Math.sin(Number(Main.GameUpdateCount) * 0.05) * 2;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const shattering = Math.round(ai[1]) === 1;
            const appear = Math.min(1, age / 8);
            if (!shattering) {
                if (ray) {
                    const k = 0.22 * appear;
                    drawFX(ray, x, y - 360, glow(180, 200, 255, k), Math.PI / 2, 0, ray.Height / 2, 720 / ray.Width, 0.08);
                }
                const fade = proj.timeLeft < 60 ? proj.timeLeft / 60 : 1;
                const flick = proj.timeLeft < 60 && (proj.timeLeft % 8) < 3 ? 0.5 : 1;
                const c = Color.Multiply(Color.White, appear * fade * flick);
                EntitySpriteDraw(tex, Vector2.new(x - sx, y - sy), Rectangle.new(0, 0, tex.Width, tex.Height), c, 0,
                    Vector2.new(tex.Width / 2, tex.Height / 2), appear * 1.08, Effects.SpriteEffects.None, 0);
                const sweep = (age % 100) / 26;
                if (ray && sweep < 1) drawFX(ray, x - 8 + sweep * 16, y - 20 + sweep * 30, glow(255, 255, 255, 0.6 * Math.sin(Math.PI * sweep)), -Math.PI / 3, ray.Width / 2, ray.Height / 2, 24 / ray.Width, 0.18);
                drawGlow(x, y, 32, glow(165, 185, 255, 0.24 * appear));
            } else {
                const u = age / SHATTER, k = 1 - u;
                for (let i = 0; i < 8; i++) {
                    const a = i / 8 * Math.PI * 2 + 0.4, r = 6 + 52 * u;
                    const w = Math.round(6 + (i % 3) * 3);
                    EntitySpriteDraw(tex, Vector2.new(x + Math.cos(a) * r - sx, y + Math.sin(a) * r * 1.4 + u * u * 30 - sy),
                        Rectangle.new(5 + (i * 3) % 12, 8 + (i * 7) % 36, w, w), Color.Multiply(Color.White, k), a * 3 + u * 6,
                        Vector2.new(w / 2, w / 2), 1.1, Effects.SpriteEffects.None, 0);
                }
                drawGlow(x, y, 56 * k, glow(215, 225, 255, 0.68 * k));
            }
        } catch (_) { }
        return false;
    }
}
