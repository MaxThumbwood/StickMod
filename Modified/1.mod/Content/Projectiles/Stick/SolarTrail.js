import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, buff } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand } = Modules;
const { BuffID } = Terraria.ID;

// Flarecrest ground fire. ai1 = 0 Selenian Roll trail (small, 1.5s) / 1 Crest Chop sunscar (wide, 3s).
// Burns whatever stands in it every 1/3s (Daybreak).
export class SolarTrail extends KitProj {
    Size = 22; Life = 90; Cooldown = 20;

    Init(proj, mode) {
        if (mode === 1) { this.resize(proj, 60); proj.timeLeft = 180; }
        proj.height = mode === 1 ? 26 : 18;
    }
    Tick(proj, age, mode) {
        this.setVel(proj, 0, 0);
        const x = proj.Center.X, y = proj.Center.Y, w = proj.width;
        light(x, y, 0.8, 0.4, 0.1);
        if (Rand.Next(0, mode === 1 ? 2 : 4) === 0) dust(x + Rand.NextFloat(-w / 2, w / 2), y + 6, Rand.Next(0, 3) ? 6 : 259, 0, Rand.NextFloat(-2.5, -0.5), 1.2);
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 12);
    }
    OnHitNPC(proj, npc) { buff(npc, BuffID.Daybreak, 120); }
    PreDraw(proj, lightColor) {
        try {
            const f = this.fade(proj), x = proj.Center.X, y = proj.Center.Y, flick = 0.85 + 0.15 * Math.sin(this.age(proj) * 0.6 + x);
            const w = proj.width;
            drawGlow(x, y + 4, w * 0.6 * flick, glow(255, 110, 20, 0.35 * f));
            drawGlow(x, y + 6, w * 0.35, glow(255, 220, 140, 0.4 * f));
            this.drawSelf(proj, glow(255, 200, 120, 0.8 * f), 0, w / 22 * flick, false, x, y);
        } catch (e) { return true; }
        return false;
    }
}
