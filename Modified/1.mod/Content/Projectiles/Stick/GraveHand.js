import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { KitProj, dust, light, sound, alive, drawCentered } from './../../Sticks/StickKit.js';
import { movable, solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const RISE = 14, HOLD = 90;

// Gravecaller "Raise the Dead": a giant skeletal hand that bursts out of the ground under enemy ai0,
// grabs it and holds it in place (unless it's a boss / can't be moved) for 1.5s, squeezing it every 15
// ticks, then crumbles. ai1 = index (offsets the timing a little). localAI1 = ground Y.
export class GraveHand extends KitProj {
    Size = 40; Life = RISE + HOLD + 20; Cooldown = 15;

    target(proj) { const t = Math.round(proj.ai.get_Item(0)); return t >= 0 ? Main.npc[t] : null; }

    Init(proj, mode) {
        // the ground under the target (up to 20 tiles down)
        let x = proj.Center.X, y = proj.Center.Y;
        for (let k = 0; k < 40 && !solidAt(x - 4, y, 8, 8); k++) y += 8;
        new ProjAI(proj, true)[1] = y;
        proj.friendly = false;
        sound(SoundID.Item70, x, y, 0.8, -0.4, 0.2);
    }

    Tick(proj, age, mode) {
        const ground = proj.localAI.get_Item(1), n = this.target(proj);
        proj.velocity = Vector2.new(0, 0);
        const t = age - mode * 3;
        if (t < RISE) {
            // reaching up out of the ground toward the enemy
            const tx = alive(n) ? n.Center.X : proj.Center.X, ty = alive(n) ? n.Center.Y : ground - 50;
            const k = Math.max(0, t) / RISE;
            this.moveTo(proj, tx, ground + (ty - ground) * k);
            if (t % 2 === 0) dust(proj.Center.X + Rand.NextFloat(-14, 14), ground, 26, Rand.NextFloat(-2, 2), Rand.NextFloat(-4, -1), 1.2, false);
            return;
        }
        proj.friendly = t < RISE + HOLD;
        if (alive(n) && proj.friendly) {
            if (movable(n)) {
                // hold it in the fist
                n.velocity = Vector2.new(0, 0);
                n.position = Vector2.new(proj.Center.X - n.width / 2, proj.Center.Y - n.height / 2);
            } else this.moveTo(proj, n.Center.X, n.Center.Y);
        }
        light(proj.Center.X, proj.Center.Y, 0.15, 0.3, 0.55);
        if (Rand.Next(0, 4) === 0) dust(proj.Center.X + Rand.NextFloat(-16, 16), proj.Center.Y + Rand.NextFloat(-16, 16), 59, 0, -1, 1.2);
        if (t === RISE + HOLD) {
            // lets go and crumbles back into the ground
            sound(SoundID.NPCDeath6, proj.Center.X, proj.Center.Y, 0.6, 0.2, 0);
            for (let i = 0; i < 10; i++) dust(proj.Center.X + Rand.NextFloat(-16, 16), proj.Center.Y + Rand.NextFloat(-16, 16), 26, Rand.NextFloat(-2, 2), Rand.NextFloat(0, 3), 1.2, false);
        }
        if (t > RISE + HOLD) proj.alpha = Math.min(255, proj.alpha + 14);
    }

    OnHitNPC(proj, npc) { sound(SoundID.NPCHit2, npc.Center.X, npc.Center.Y, 0.6, -0.3, 0.2); }

    PreDraw(proj, lightColor) {
        try {
            const age = this.age(proj), t = age - this.mode(proj) * 3, ground = proj.localAI.get_Item(1), tex = this.tex();
            if (t < 0) return false;
            const fh = tex.Height / 2, closed = t >= RISE ? 1 : 0, fade = this.fade(proj);
            const x = proj.Center.X, y = proj.Center.Y;
            // the forearm reaching up out of the ground
            const arm = Math.max(0, ground - y - 10);
            for (let d = 16; d < arm + 6; d += 10) drawCentered('BoneSeg', x + Math.sin(d * 0.05 + age * 0.05) * 2, y + d, Modules.Color.Multiply(lightColor, 0.85 * fade), 0, 1);
            drawGlow(x, y, 20, glow(90, 170, 255, 0.25 * fade));
            const squeeze = t >= RISE ? 1 + 0.05 * Math.sin(t * 0.4) : 1;
            this.drawSelf(proj, Modules.Color.Multiply(lightColor, fade), Math.sin(age * 0.1) * 0.05, squeeze, false, x, y, Modules.Rectangle.new(0, closed * fh, tex.Width, fh));
        } catch (e) { return true; }
        return false;
    }
}
