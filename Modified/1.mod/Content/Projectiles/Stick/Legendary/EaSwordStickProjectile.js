import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, strikeLine, strikeCircle } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, drawGlow, glow, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo } from './../../../Sticks/StickTarget.js';
import {
    GOB_WEAPONS, rgba, addGlow, drawVortex, drawSpikeCrown, drawStarFlare, drawInGameLightningArc
} from './../../../Gilgamesh/GilgameshEngine.js';

const { Main } = Terraria;
const { Vector2, Color, Rectangle, Effects } = Modules;
const { SoundID } = Terraria.ID;
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

export class EaSwordStickProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaSwordStickProjectile'; }
    TapDPS = 165; BaseKnockback = 6; SizeScale = 1.15; Bend = 0;
    StabTime = 14; SwingTime = 18; WideTime = 28; HeavyTime = 44;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    WideDPSMult = 1.35; HeavyDPSMult = 1.85;
    Colors = [[190, 18, 46], [255, 52, 82], [255, 224, 112]];

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5);
        const aim = this.aimOf(proj);
        const c = player.Center;

        // Light Stab / Swing -> Opens golden Gate of Babylon portals firing randomized legendary treasury blades!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prev, t, 0.35) && this.once(proj, 'gob')) {
            const backDir = Math.cos(aim) >= 0 ? -1 : 1;
            const count = state === StickState.Swing ? 3 : 2;
            for (let i = 0; i < count; i++) {
                const offY = (i - (count - 1) * 0.5) * 44;
                const px = c.X + backDir * (42 + i * 10);
                const py = c.Y - 12 + offY;
                const target = nearestTo(tip.X, tip.Y, 640);
                const dir = target ? Math.atan2(target.Center.Y - py, target.Center.X - px) : aim;
                const wIdx = Math.floor(Math.random() * GOB_WEAPONS.length);
                const spd = GOB_WEAPONS[wIdx].speed * 1.25;
                this.shoot(proj, 'GobWeaponProj', px, py, Math.cos(dir) * spd, Math.sin(dir) * spd,
                    this.shareDamage(proj, state, 0.28), 3, wIdx, dir);
            }
            sound(SoundID.Item29, c.X, c.Y, 0.55, 0.35, 0.1);
        }

        // Wide Swing -> Three piercing Ea Spatial Rupture Slash Crescents!
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.42) && this.once(proj, 'ea-slash')) {
            for (let j = -1; j <= 1; j++) {
                const a = aim + j * 0.22;
                this.shoot(proj, 'EaPlayerSlash', tip.X, tip.Y, Math.cos(a) * 13.5, Math.sin(a) * 13.5,
                    this.shareDamage(proj, state, 0.34), 4, a);
            }
            shake(proj, 4.5, 10, aim);
            sound(SoundID.Item71, tip.X, tip.Y, 0.85, -0.2, 0.06);
        }

        // Heavy Swing -> Mini ENUMA ELISH! Sweeping value-layered crimson-black rupture beam!
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.42) && this.once(proj, 'enuma-beam')) {
            this.shoot(proj, 'EaPlayerBeam', tip.X, tip.Y, Math.cos(aim), Math.sin(aim),
                this.shareDamage(proj, state, 0.46), 7, aim, proj.whoAmI);
            shake(proj, 8.5, 16, aim);
            sound(SoundID.Item122, tip.X, tip.Y, 0.95, -0.25, 0);
        }
    }

    SignatureSpin(proj, player, ticks) {
        const c = player.Center;
        if (ticks % 7 === 0) {
            const a = Math.random() * Math.PI * 2;
            dust(c.X + Math.cos(a) * 44, c.Y + Math.sin(a) * 44, ticks % 14 === 0 ? 228 : 60,
                -Math.sin(a) * 2.5, Math.cos(a) * 2.5, 1.15, true);
        }
        // Every 16 spin ticks, strike nearby enemies with crimson rupture lightning!
        if (ticks % 16 === 0 && proj.owner === Main.myPlayer) {
            const near = nearestTo(c.X, c.Y, 210);
            if (near) {
                const dmg = this.shareDamage(proj, StickState.Spin, 0.35);
                strikeCircle(proj, near.Center.X, near.Center.Y, 62, dmg, 3, null, null, 0, true);
                sound(SoundID.Item125, near.Center.X, near.Center.Y, 0.48, 0.15, 0.12);
                sparkle(near.Center.X, near.Center.Y, Color.new(255, 42, 76, 0), 1.1, 0, 0, 16);
            }
        }
    }
}

// Randomized 8-Weapon Gate of Babylon Player Projectile!
export class GobWeaponProj extends KitProj {
    Size = 20; Pierce = 1; Life = 85;
    Tick(proj, age) {
        const c = proj.Center;
        const wIdx = Math.abs(Math.round(proj.ai.get_Item(0))) % GOB_WEAPONS.length;
        const wd = GOB_WEAPONS[wIdx];
        proj.rotation = wd.spin ? (proj.rotation + wd.spin) : Math.atan2(proj.velocity.Y, proj.velocity.X);
        const [r, g, b] = wd.rgb;
        light(c.X, c.Y, r / 255 * 0.7, g / 255 * 0.7, b / 255 * 0.7);
        if (age === 1) {
            sparkle(c.X, c.Y, Color.new(255, 224, 112, 0), 0.9, 0, 0, 14);
        }
        if (age % 3 === 0) {
            dust(c.X, c.Y, age % 6 === 0 ? 228 : 60, -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 0.85, true);
        }
    }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const c = proj.Center;
            const wIdx = Math.abs(Math.round(proj.ai.get_Item(0))) % GOB_WEAPONS.length;
            const wd = GOB_WEAPONS[wIdx];
            const [r, g, b] = wd.rgb;
            const tex = fxTexture(wd.key);
            const portal = fxTexture('GobPortal');
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const age = 85 - Number(proj.timeLeft);
            if (age < 12 && portal) {
                const k = 1 - age / 12;
                sb[DRAW_V](portal, Vector2.new(c.X - proj.velocity.X * 1.4 - sx, c.Y - proj.velocity.Y * 1.4 - sy), null,
                    rgba(255, 255, 255, 210 * k), age * 0.15, Vector2.new(portal.Width * 0.5, portal.Height * 0.5),
                    Vector2.new(0.65 * k, 0.65 * k), Effects.SpriteEffects.None, 0);
            }
            drawGlow(c.X, c.Y, 16, glow(r, g, b, 0.42));
            if (tex) {
                sb[DRAW_V](tex, Vector2.new(c.X - sx, c.Y - sy), null, Color.new(255, 255, 255, 255),
                    proj.rotation, Vector2.new(tex.Width * 0.5, tex.Height * 0.5),
                    Vector2.new(wd.scale, wd.scale), Effects.SpriteEffects.None, 0);
            }
        } catch (_) { }
        return false;
    }
}

// Value-Paired Ea Crimson Rupture Slash Wave (Wide Swing)!
export class EaPlayerSlash extends KitProj {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaRuptureWave'; }
    Size = 36; Pierce = 4; Life = 42; Cooldown = 12;
    Tick(proj, age) {
        const c = proj.Center;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        proj.velocity = Vector2.new(proj.velocity.X * 1.015, proj.velocity.Y * 1.015);
        light(c.X, c.Y, 0.95, 0.16, 0.28);
        if (age % 2 === 0) {
            dust(c.X, c.Y, age % 4 === 0 ? 60 : 228, -proj.velocity.X * 0.15, -proj.velocity.Y * 0.15, 1.05, true);
        }
    }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const c = proj.Center;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const fade = Math.min(1, Number(proj.timeLeft) / 14);
            const slash = fxTexture('VfxSlash');
            const wave = fxTexture('EaRuptureWave');
            if (slash) {
                const o = Vector2.new(slash.Width * 0.5, slash.Height * 0.5);
                sb[DRAW_V](slash, Vector2.new(c.X - sx, c.Y - sy), null, rgba(12, 2, 10, 210 * fade), proj.rotation, o, Vector2.new(0.62, 0.62), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](slash, Vector2.new(c.X - sx, c.Y - sy), null, addGlow(255, 28, 66, 0.92 * fade), proj.rotation, o, Vector2.new(0.56, 0.56), Effects.SpriteEffects.None, 0);
            }
            if (wave) {
                sb[DRAW_V](wave, Vector2.new(c.X - sx, c.Y - sy), null, rgba(255, 240, 244, 240 * fade), proj.rotation,
                    Vector2.new(wave.Width * 0.5, wave.Height * 0.5), Vector2.new(1.18, 1.18), Effects.SpriteEffects.None, 0);
            }
        } catch (_) { }
        return false;
    }
}

// Player Mini ENUMA ELISH Beam (Heavy Swing)!
const beamHits = new Map();
export class EaPlayerBeam extends KitProj {
    constructor() { super(); this.Texture = 'Projectiles/Stick/EaSwordStickProjectile'; }
    Size = 24; Friendly = false; Life = 32;
    Init(proj) { beamHits.set(proj.whoAmI, new Map()); }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const ang = Number(proj.ai.get_Item(0)) || 0;
        const x0 = player.MountedCenter.X + Math.cos(ang) * 46;
        const y0 = player.MountedCenter.Y + Math.sin(ang) * 46;
        this.moveTo(proj, x0, y0);
        this.setVel(proj, 0, 0);
        proj.rotation = ang;

        const len = 560;
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;
        if (proj.owner === Main.myPlayer && age <= 24) {
            strikeLine(proj, [{ X: x0, Y: y0 }, { X: x1, Y: y1 }], 28, proj.damage, 6, beamHits.get(proj.whoAmI), null, 6, true);
        }
        if (age % 2 === 0) {
            const d = 60 + Math.random() * (len - 80);
            const sx = x0 + Math.cos(ang) * d, sy = y0 + Math.sin(ang) * d;
            dust(sx, sy, Math.random() < 0.7 ? 60 : 228, Math.cos(ang) * 4, Math.sin(ang) * 4, 1.25, true);
            light(sx, sy, 1.0, 0.16, 0.28);
        }
    }
    OnKill(proj) { beamHits.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const sb = Main.spriteBatch;
            const ang = proj.rotation;
            const x0 = proj.Center.X, y0 = proj.Center.Y;
            const tl = Number(proj.timeLeft);
            const k = Math.min(1, (32 - tl + 1) / 4) * Math.min(1, tl / 10);
            if (k <= 0.02) return false;

            const L = 560;
            const bw = 44 * k;
            const body = fxTexture('BeamBody');
            const ribbon = fxTexture('EaRibbonStrip') || fxTexture('VfxWispTrail');
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const bx = x0 + Math.cos(ang) * 18, by = y0 + Math.sin(ang) * 18;
            if (body) {
                const o = Vector2.new(0, body.Height * 0.5);
                const p = Vector2.new(bx - sx, by - sy);
                sb[DRAW_V](body, p, null, rgba(10, 2, 10, 215 * k), ang, o, Vector2.new(L / body.Width, (bw * 1.8) / body.Height), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](body, p, null, rgba(212, 12, 46, 228 * k), ang, o, Vector2.new(L / body.Width, (bw * 1.25) / body.Height), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](body, p, null, addGlow(255, 246, 250, 0.94 * k), ang, o, Vector2.new(L / body.Width, (bw * 0.34) / body.Height), Effects.SpriteEffects.None, 0);
            }
            if (ribbon) {
                sb[DRAW_V](ribbon, Vector2.new(bx - sx, by - sy), null, addGlow(255, 42, 76, 0.82 * k), ang,
                    Vector2.new(0, ribbon.Height * 0.5), Vector2.new(L / ribbon.Width, (bw * 1.2) / ribbon.Height), Effects.SpriteEffects.None, 0);
            }
            drawSpikeCrown(sb, x0, y0, ang, 86 * k, bw * 2.0, [10, 1, 8], 0.88 * k, false);
            drawSpikeCrown(sb, x0, y0, ang, 76 * k, bw * 1.6, [255, 26, 66], 0.85 * k, true);
            drawVortex(sb, x0, y0, bw * 1.05, [10, 1, 9], tl * 0.25, 0.90 * k, false);
            drawVortex(sb, x0, y0, bw * 0.92, [255, 28, 70], -tl * 0.35, 0.94 * k, true);
            drawStarFlare(sb, x0, y0, bw * 1.35, [255, 250, 252], tl * 0.14, 0.95 * k);
            drawInGameLightningArc(sb, bx, by, x0 + Math.cos(ang) * 440, y0 + Math.sin(ang) * 440, [255, 34, 72], [255, 240, 244], 0.72, 0.82 * k, proj.whoAmI);
        } catch (_) { }
        return false;
    }
}
