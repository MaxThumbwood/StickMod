import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, buff } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { drawLine } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { BuffID } = Terraria.ID;
const LIFE = 40, LEN = 70;

// Afterburner "Backfire": the jet of flame the thruster leaves behind you. Hangs in the air for 2/3s,
// burning what's in it (hits every 1/5s). ai0 = the jet's direction.
export class ExhaustJet extends KitProj {
    Size = 44; Life = LIFE; Cooldown = 12;

    Tick(proj, age, mode) {
        proj.velocity = Vector2.new(0, 0);
        const a = proj.ai.get_Item(0), k = 1 - age / LIFE;
        light(proj.Center.X, proj.Center.Y, 0.9 * k, 0.45 * k, 0.1 * k);
        for (let i = 0; i < 2; i++) {
            const f = Rand.NextFloat(-0.5, 0.5);
            dust(proj.Center.X + Math.cos(a) * f * LEN, proj.Center.Y + Math.sin(a) * f * LEN, Rand.Next(0, 3) ? 6 : 31, Math.cos(a) * 2, Math.sin(a) * 2 - 0.5, 1.3 * k + 0.4);
        }
    }
    Colliding(proj, myRect, targetRect) {
        // a capsule along the jet
        const a = proj.ai.get_Item(0), cx = proj.Center.X, cy = proj.Center.Y;
        const tx = targetRect.X + targetRect.Width / 2, ty = targetRect.Y + targetRect.Height / 2;
        const dx = tx - cx, dy = ty - cy, along = Math.max(-LEN / 2, Math.min(LEN / 2, dx * Math.cos(a) + dy * Math.sin(a)));
        const px = cx + Math.cos(a) * along, py = cy + Math.sin(a) * along;
        const ex = Math.max(targetRect.X - px, 0, px - targetRect.X - targetRect.Width), ey = Math.max(targetRect.Y - py, 0, py - targetRect.Y - targetRect.Height);
        return ex * ex + ey * ey < 18 * 18;
    }
    OnHitNPC(proj, npc) { buff(npc, BuffID.OnFire3, 180); }
    PreDraw(proj, lightColor) {
        try {
            const a = proj.ai.get_Item(0), age = this.age(proj), k = 1 - age / LIFE, f = 0.85 + 0.15 * Math.sin(age * 1.1);
            const x0 = proj.Center.X - Math.cos(a) * LEN / 2, y0 = proj.Center.Y - Math.sin(a) * LEN / 2;
            const x1 = proj.Center.X + Math.cos(a) * LEN / 2 * f, y1 = proj.Center.Y + Math.sin(a) * LEN / 2 * f;
            drawLine(x0, y0, x1, y1, glow(255, 90, 20, 0.5 * k), 1.6 * k + 0.4, 'SmearBar');
            drawLine(x0, y0, x1, y1, glow(255, 220, 140, 0.6 * k), 0.6 * k + 0.2, 'SmearBar');
            drawGlow(x0, y0, 16 * k + 4, glow(255, 240, 200, 0.6 * k));
            this.drawSelf(proj, glow(255, 200, 120, 0.7 * k), a, 1, false, x1, y1);
        } catch (e) { return true; }
        return false;
    }
}
