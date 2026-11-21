import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, buff } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { BuffID } = Terraria.ID;

// Dragonbreath "Fire Pinwheel" flame: one puff of the spiral of fire the spinning head breathes.
// Drifts outward, swells and fades. Hellfire.
export class DragonFlame extends KitProj {
    Size = 16; Life = 32; Cooldown = 20;

    Tick(proj, age, mode) {
        const v = proj.velocity;
        proj.velocity = Vector2.new(v.X * 0.95, v.Y * 0.95 - 0.04);
        const k = age / 32;
        this.resize(proj, Math.round(16 + 18 * k));
        light(proj.Center.X, proj.Center.Y, 0.8 * (1 - k), 0.35 * (1 - k), 0.05);
        if (Rand.Next(0, 5) === 0) dust(proj.Center.X, proj.Center.Y, 6, v.X * 0.3, v.Y * 0.3 - 0.5, 1.2);
        proj.alpha = Math.round(255 * Math.max(0, k - 0.4) / 0.6);
    }
    OnHitNPC(proj, npc) { buff(npc, BuffID.OnFire3, 180); }
    PreDraw(proj, lightColor) {
        try {
            const age = this.age(proj), k = age / 32, f = this.fade(proj), x = proj.Center.X, y = proj.Center.Y, r = proj.width / 2;
            drawGlow(x, y, r * 1.6, glow(255, 90 + 80 * (1 - k), 20, 0.45 * f));
            drawGlow(x, y, r * 0.8, glow(255, 230, 150, 0.6 * f * (1 - k)));
            this.drawSelf(proj, glow(255, 200, 120, 0.8 * f), age * 0.2, 0.6 + k, false, x, y);
        } catch (e) { return true; }
        return false;
    }
}
