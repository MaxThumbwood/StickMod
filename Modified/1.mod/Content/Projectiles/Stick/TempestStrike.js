import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, sound, buff } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const BOLT_H = 560, BOLT_LIFE = 16;
const bolts = new Map(); // proj -> jagged points (x offsets)

// Tempest Stick. ai1 = 0 Thunderhead lightning bolt: strikes the spot it's spawned on from the sky after
//   ai0 ticks, hitting everything in its column (and a small blast where it lands).
// ai1 = 1 hailstone: a little ice ball with gravity (Frostbite), shatters on walls.
export class TempestStrike extends KitProj {
    Size = 10; Life = 60; Cooldown = -1;

    Init(proj, mode) {
        if (mode === 0) {
            proj.timeLeft = Math.round(proj.ai.get_Item(0)) + BOLT_LIFE;
            proj.friendly = false;
            proj.penetrate = -1;
        } else { proj.penetrate = 1; }
    }

    strikeAge(proj) { return this.age(proj) - Math.round(proj.ai.get_Item(0)); }

    Tick(proj, age, mode) {
        if (mode === 1) {
            proj.velocity = Vector2.new(proj.velocity.X * 0.99, Math.min(14, proj.velocity.Y + 0.22));
            proj.rotation += 0.2;
            if (age % 3 === 0) dust(proj.Center.X, proj.Center.Y, 76, 0, 0, 0.8);
            if (age > 3 && solidAt(proj.position.X, proj.position.Y, proj.width, proj.height)) proj.Kill();
            return;
        }
        proj.velocity = Vector2.new(0, 0);
        const t = this.strikeAge(proj);
        if (t === 0) {
            const pts = [];
            for (let i = 0; i <= 14; i++) pts.push(i === 14 ? 0 : Rand.NextFloat(-18, 18) * (i / 14 + 0.3));
            bolts.set(proj.whoAmI, pts);
            sound(SoundID.Item122, proj.Center.X, proj.Center.Y, 0.8, -0.1, 0.3);
            sound(SoundID.Item14, proj.Center.X, proj.Center.Y, 0.6, 0.3, 0.2);
            this.blast(proj, proj.Center.X, proj.Center.Y, 80, Math.round(proj.damage * 0.4), 4, 35);
            for (let i = 0; i < 12; i++) dust(proj.Center.X, proj.Center.Y, 226, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 1), 1.3);
        }
        proj.friendly = t >= 0 && t < 4;
        if (t >= 0) light(proj.Center.X, proj.Center.Y - 100, 0.8, 0.9, 1.2);
        else if (age % 3 === 0) dust(proj.Center.X + Rand.NextFloat(-20, 20), proj.Center.Y, 16, 0, -1, 1);
    }

    Colliding(proj, myRect, targetRect) {
        if (this.mode(proj) !== 0) return null;
        const x = proj.Center.X, y = proj.Center.Y;
        return targetRect.X < x + 22 && targetRect.X + targetRect.Width > x - 22 && targetRect.Y < y + 20 && targetRect.Y + targetRect.Height > y - BOLT_H;
    }

    OnHitNPC(proj, npc) {
        if (this.mode(proj) === 1) buff(npc, BuffID.Frostburn2, 150);
    }

    OnKill(proj, timeLeft) {
        bolts.delete(proj.whoAmI);
        if (this.mode(proj) === 1) for (let i = 0; i < 4; i++) dust(proj.Center.X, proj.Center.Y, 76, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 1), 0.9);
    }

    PreDraw(proj, lightColor) {
        try {
            if (this.mode(proj) === 1) { this.drawSelf(proj, lightColor, proj.rotation, 1); return false; }
            const t = this.strikeAge(proj), pts = bolts.get(proj.whoAmI), x = proj.Center.X, y = proj.Center.Y;
            if (t < 0) {
                // a warning glow under the gathering cloud
                drawGlow(x, y, 12 + 8 * (1 + t / 20), glow(150, 180, 255, 0.25));
                return false;
            }
            if (!pts) return false;
            const k = 1 - t / BOLT_LIFE, bar = fxTexture('SmearBar') ?? fxTexture('Glow');
            const step = BOLT_H / (pts.length - 1);
            for (let i = 0; i < pts.length - 1; i++) {
                const ax = x + pts[i], ay = y - BOLT_H + i * step, bx = x + pts[i + 1], by = ay + step;
                const r = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay);
                drawFX(bar, ax, ay, glow(120, 160, 255, 0.6 * k), r, 0, bar.Height / 2, len / bar.Width, 10 / bar.Height * (1 + k));
                drawFX(bar, ax, ay, glow(240, 250, 255, 0.9 * k), r, 0, bar.Height / 2, len / bar.Width, 4 / bar.Height * (1 + k));
            }
            drawGlow(x, y, 30 * k + 10, glow(180, 210, 255, 0.6 * k));
        } catch (e) { return true; }
        return false;
    }
}
