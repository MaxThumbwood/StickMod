import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { KitProj, dust, light, sound, strikeLine } from './../../Sticks/StickKit.js';
import { polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const RIFT_TIME = 14;
const OPEN = 8, THRUST = 16, REACH = 120;  // rift stab timing
const rifts = new Map(); // proj -> { x0, y0, x1, y1 }
const riftHits = new Map(); // proj -> Set (manual hits: the rift stabs always land)

export const RIFT = { Line: 1, Stab: 2, Portal: 3 };

// Riftwalker Stick rifts. ai1 = mode:
//  1 rift line - the line torn by the Blink Strike (velocity = the blink vector): hits everything on it.
//  3 portal    - just a rift opening and snapping shut (ai0 = size); harmless.
//  2 rift stab - a small rift opens (after ai2 ticks of delay) and a ghost of the stick thrusts out of it
//                along ai0 (angle), up to REACH px. Only the thrust hurts, once per enemy.
export class VortexSingularity extends KitProj {
    Size = 24; Life = 200; Cooldown = -1;

    Init(proj, mode) {
        proj.friendly = false;
        riftHits.set(proj.whoAmI, new Set());
        proj.velocity = Vector2.new(proj.velocity.X, proj.velocity.Y);
        if (mode === RIFT.Line) {
            const x0 = proj.Center.X, y0 = proj.Center.Y;
            rifts.set(proj.whoAmI, { x0, y0, x1: x0 + proj.velocity.X, y1: y0 + proj.velocity.Y });
            proj.velocity = Vector2.new(0, 0);
            proj.timeLeft = RIFT_TIME;
            return;
        }
        proj.velocity = Vector2.new(0, 0);
        if (mode === RIFT.Portal) { proj.friendly = false; proj.timeLeft = 22; return; }
        proj.timeLeft = Math.round(proj.ai.get_Item(2)) + OPEN + THRUST + 6;
    }

    // stab: how far the ghost stick is out of the rift (0..1)
    ext(proj) {
        const t = this.age(proj) - Math.round(proj.ai.get_Item(2)) - OPEN;
        if (t < 0 || t > THRUST) return 0;
        if (t < 5) return t / 5;
        if (t < 9) return 1;
        return 1 - (t - 9) / (THRUST - 9);
    }

    Tick(proj, age, mode) {
        proj.velocity = Vector2.new(0, 0);
        const x = proj.Center.X, y = proj.Center.Y;
        if (mode === RIFT.Line) {
            const r = rifts.get(proj.whoAmI);
            if (r && age % 2 === 0) { const k = Rand.NextFloat(0, 1); dust(r.x0 + (r.x1 - r.x0) * k, r.y0 + (r.y1 - r.y0) * k, 229, 0, 0, 1.3); }
            if (r) this.strikeNow(proj, [{ X: r.x0, Y: r.y0 }, { X: r.x1, Y: r.y1 }], 22);
            return;
        }
        if (mode === RIFT.Portal) {
            light(x, y, 0.1, 0.5, 0.45);
            if (age < 8) for (let i = 0; i < 2; i++) { const a = Rand.NextFloat(0, Math.PI * 2); dust(x + Math.cos(a) * 20, y + Math.sin(a) * 26, 229, -Math.cos(a) * 2, -Math.sin(a) * 2, 1.2); }
            return;
        }
        const t = age - Math.round(proj.ai.get_Item(2)), a = proj.ai.get_Item(0);
        if (t === 1) sound(SoundID.Item8, x, y, 0.5, 0.3, 0.2);
        if (t === OPEN) sound(SoundID.Item1, x, y, 0.9, 0.2, 0.1);
        if (t > 0) {
            light(x, y, 0.1, 0.5, 0.45);
            if (t % 3 === 0) {
                const s = Rand.NextFloat(-1, 1) * 16;
                dust(x - Math.sin(a) * s, y + Math.cos(a) * s, 229, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 1.1);
            }
        }
        const e = this.ext(proj);
        if (e >= 0.3) this.strikeNow(proj, [{ X: x, Y: y }, { X: x + Math.cos(a) * REACH * e, Y: y + Math.sin(a) * REACH * e }], 14);
        if (e > 0.9 && Rand.Next(0, 2) === 0) dust(x + Math.cos(a) * REACH * e, y + Math.sin(a) * REACH * e, 226, 0, 0, 1);
    }

    Colliding(proj, myRect, targetRect) {
        if (this.mode(proj) === RIFT.Portal) return false;
        if (this.mode(proj) === RIFT.Line) {
            const r = rifts.get(proj.whoAmI);
            if (!r) return false;
            return polylineHitsRect([{ X: r.x0, Y: r.y0 }, { X: r.x1, Y: r.y1 }], 22, targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
        }
        const e = this.ext(proj);
        if (e < 0.3) return false;
        const a = proj.ai.get_Item(0), x = proj.Center.X, y = proj.Center.Y;
        return polylineHitsRect([{ X: x, Y: y }, { X: x + Math.cos(a) * REACH * e, Y: y + Math.sin(a) * REACH * e }], 10,
            targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
    }

    strikeNow(proj, pts, r) {
        let set = riftHits.get(proj.whoAmI);
        if (!set) { set = new Set(); riftHits.set(proj.whoAmI, set); }
        strikeLine(proj, pts, r, proj.damage, proj.knockBack, set, (npc) => this.OnHitNPC(proj, npc));
    }

    OnHitNPC(proj, npc) {
        if (this.mode(proj) !== RIFT.Stab) return;
        sound(SoundID.Item10, npc.Center.X, npc.Center.Y, 0.6, 0.4, 0.2);
        for (let i = 0; i < 6; i++) dust(npc.Center.X, npc.Center.Y, i % 2 ? 229 : 226, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    OnKill(proj, timeLeft) { rifts.delete(proj.whoAmI); riftHits.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), age = this.age(proj), x = proj.Center.X, y = proj.Center.Y;
            if (mode === RIFT.Line) {
                const r = rifts.get(proj.whoAmI), bar = fxTexture('SmearBar');
                if (!r || !bar) return false;
                const k = 1 - age / RIFT_TIME, a = Math.atan2(r.y1 - r.y0, r.x1 - r.x0), len = Math.hypot(r.x1 - r.x0, r.y1 - r.y0);
                drawFX(bar, r.x0, r.y0, glow(40, 200, 180, 0.6 * k), a, 0, bar.Height / 2, len / bar.Width, 2.2 * k);
                drawFX(bar, r.x0, r.y0, glow(220, 255, 250, 0.8 * k), a, 0, bar.Height / 2, len / bar.Width, 0.7 * k);
                return false;
            }
            if (mode === RIFT.Portal) {
                const k = age < 6 ? age / 6 : Math.max(0, 1 - (age - 6) / 16), s = proj.ai.get_Item(0) || 1, sw = fxTexture('Swirl');
                drawGlow(x, y, 30 * s * k, glow(30, 160, 150, 0.5 * k));
                if (sw) drawFX(sw, x, y, glow(80, 240, 210, 0.9 * k), age * 0.3, sw.Width / 2, sw.Height / 2, 0.5 * s * k, 0.75 * s * k);
                return false;
            }
            const t = age - Math.round(proj.ai.get_Item(2));
            if (t <= 0) return false;
            const a = proj.ai.get_Item(0);
            const open = Math.min(1, t / OPEN) * (proj.timeLeft < 6 ? proj.timeLeft / 6 : 1);
            // the ghost of the stick, thrusting out of the rift
            const e = this.ext(proj);
            if (e > 0) {
                const type = ModProjectile.getTypeByName('VortexStickProjectile');
                const tex = Terraria.GameContent.TextureAssets.Projectile[type].Value, scale = 1.3, Ls = 65 * scale;
                const cx = x + Math.cos(a) * (REACH * e - Ls / 2), cy = y + Math.sin(a) * (REACH * e - Ls / 2);
                drawFX(tex, cx, cy, glow(140, 255, 230, 0.75), a + Math.PI / 4, tex.Width / 2, tex.Height / 2, scale, scale);
                const ray = fxTexture('Ray');
                if (ray) drawFX(ray, x, y, glow(80, 240, 210, 0.5 * e), a, 0, ray.Height / 2, REACH * e / ray.Width, 0.6);
            }
            // the rift: a thin teal tear across the thrust line
            const sw = fxTexture('Swirl');
            drawGlow(x, y, 22 * open, glow(30, 160, 150, 0.45));
            if (sw) drawFX(sw, x, y, glow(80, 240, 210, 0.8 * open), a, sw.Width / 2, sw.Height / 2, 0.35 * open, 1.1 * open);
            drawFX(this.tex(), x, y, glow(230, 255, 250, 0.9 * open), a, this.tex().Width / 2, this.tex().Height / 2, 0.6 * open, 2.2 * open);
        } catch (e) { return true; }
        return false;
    }
}
