import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, sound } from './../../Sticks/StickKit.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const LIFE = 600, RATE = 30, RANGE = 520;

// Tiki Totem Stick sentry: a carved totem stuck in the ground. Spits a venom dart at the nearest enemy
// every 0.5s for 10s (proj.damage per dart). Harmless itself.
export class TikiTotem extends KitProj {
    Size = 28; Life = LIFE; Friendly = false;

    Tick(proj, age, mode) {
        proj.velocity = Vector2.new(0, 0);
        light(proj.Center.X, proj.Center.Y - 10, 0.25, 0.4, 0.1);
        if (age < 12 && age % 2 === 0) dust(proj.Center.X + Rand.NextFloat(-12, 12), proj.position.Y + proj.height, 7, 0, -2, 1.2, false);
        if (age % RATE === 0 && proj.owner === Main.myPlayer) {
            const mouthX = proj.Center.X, mouthY = proj.position.Y + 8;
            const n = nearestTo(mouthX, mouthY, RANGE);
            if (n) {
                const dx = n.Center.X - mouthX, dy = n.Center.Y - mouthY, d = Math.hypot(dx, dy) || 1;
                sound(SoundID.Item63, mouthX, mouthY, 0.6, 0.2, 0.2);
                this.spawn(proj, 'StickDart', mouthX, mouthY, dx / d * 13, dy / d * 13 - d * 0.004, proj.damage, 2, 0, 2, 0);
                proj.direction = dx >= 0 ? 1 : -1;
            }
        }
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
    }

    OnKill(proj, timeLeft) {
        for (let i = 0; i < 10; i++) dust(proj.Center.X, proj.Center.Y, i % 2 ? 7 : 61, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.2, false);
    }

    PreDraw(proj, lightColor) {
        try {
            const age = this.age(proj), rise = Math.min(1, age / 10);
            const t = this.tex();
            const y = proj.Center.Y + (1 - rise) * 20;
            const eyes = (age % RATE) < 6 ? 0.9 : 0.4;
            this.drawSelf(proj, lightColor, 0, 1, proj.direction < 0, proj.Center.X, y);
            drawGlow(proj.Center.X, y - t.Height / 2 + 9, 6, glow(160, 255, 80, eyes * this.fade(proj)));
        } catch (e) { return true; }
        return false;
    }
}
