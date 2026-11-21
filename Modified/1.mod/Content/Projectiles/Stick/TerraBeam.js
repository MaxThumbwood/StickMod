import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, sound } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const trail = new Map(); // proj -> [{X, Y, r}]

// Terra Stick "Terra Beam": the sword of light loosed by the Terra Thrust. Flies point-first, spinning
// a half-turn as it slows down, pierces 3 enemies and leaves green afterimages.
export class TerraBeam extends KitProj {
    Size = 26; Pierce = 3; Life = 60; Updates = 1; Cooldown = -1;

    Tick(proj, age, mode) {
        const v = proj.velocity, sp = Math.hypot(v.X, v.Y);
        const flight = Math.atan2(v.Y, v.X);
        // straight at first, then it starts to tumble
        proj.rotation = flight + (age > 60 ? (age - 60) * 0.09 : 0);
        if (age > 40) proj.velocity = Modules.Vector2.new(v.X * 0.985, v.Y * 0.985);
        if (proj.timeLeft < 14) proj.alpha = Math.min(255, proj.alpha + 18);
        let h = trail.get(proj.whoAmI);
        if (!h) { h = []; trail.set(proj.whoAmI, h); }
        if (age % 2 === 0) { h.push({ X: proj.Center.X, Y: proj.Center.Y, r: proj.rotation }); if (h.length > 6) h.shift(); }
        light(proj.Center.X, proj.Center.Y, 0.25, 0.8, 0.35);
        if (age % 3 === 0) dust(proj.Center.X + Rand.NextFloat(-6, 6), proj.Center.Y + Rand.NextFloat(-6, 6), 107, -v.X * 0.1, -v.Y * 0.1, 1.1);
        if (sp < 1) proj.Kill();
    }

    OnHitNPC(proj, npc) {
        sound(SoundID.Item10, npc.Center.X, npc.Center.Y, 0.5, 0.4, 0.1);
        for (let i = 0; i < 8; i++) dust(npc.Center.X, npc.Center.Y, i % 2 ? 107 : 75, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.2);
    }

    OnKill(proj, timeLeft) {
        trail.delete(proj.whoAmI);
        for (let i = 0; i < 10; i++) dust(proj.Center.X, proj.Center.Y, 107, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
    }

    PreDraw(proj, lightColor) {
        try {
            const f = this.fade(proj), h = trail.get(proj.whoAmI) ?? [];
            // the sprite points right (tip at +x)
            for (let i = 0; i < h.length; i++) {
                const k = (i + 1) / (h.length + 1);
                this.drawSelf(proj, glow(60, 220, 110, 0.35 * k * f), h[i].r, 0.9 + 0.1 * k, false, h[i].X, h[i].Y);
            }
            drawGlow(proj.Center.X, proj.Center.Y, 26, glow(60, 220, 100, 0.3 * f));
            this.drawSelf(proj, glow(200, 255, 210, 0.95 * f), proj.rotation, 1);
        } catch (e) { return true; }
        return false;
    }
}
