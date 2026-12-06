import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, light, buff, strikeLine } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { drawLine } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const LIFE = 40, LEN = 76;
const jetHits = new Map();

// Afterburner "Backfire": the jet of flame the thruster leaves behind you. Hangs in the air for 2/3s,
// burning what's in it via manual strikeLine (every 10 ticks). ai0 = the jet's direction.
export class ExhaustJet extends KitProj {
    Size = 44; Life = LIFE; Friendly = false;

    Init(proj) { jetHits.set(proj.whoAmI, new Map()); }
    Tick(proj, age) {
        proj.velocity = Vector2.new(0, 0);
        const a = proj.ai.get_Item(0), k = 1 - age / LIFE;
        const cx = proj.Center.X, cy = proj.Center.Y;
        light(cx, cy, 0.9 * k, 0.45 * k, 0.1 * k);
        for (let i = 0; i < 2; i++) {
            const f = Rand.NextFloat(-0.5, 0.5);
            dust(cx + Math.cos(a) * f * LEN, cy + Math.sin(a) * f * LEN, Rand.Next(0, 3) ? 6 : 31, Math.cos(a) * 2, Math.sin(a) * 2 - 0.5, 1.3 * k + 0.4);
        }
        if (proj.owner === Main.myPlayer) {
            let hits = jetHits.get(proj.whoAmI);
            if (!hits) { hits = new Map(); jetHits.set(proj.whoAmI, hits); }
            const x0 = cx - Math.cos(a) * LEN * 0.5, y0 = cy - Math.sin(a) * LEN * 0.5;
            const x1 = cx + Math.cos(a) * LEN * 0.5, y1 = cy + Math.sin(a) * LEN * 0.5;
            strikeLine(proj, [{ X: x0, Y: y0 }, { X: x1, Y: y1 }], 22, proj.damage, 2, hits,
                (npc) => buff(npc, BuffID.OnFire3, 180), 10, true);
        }
    }
    OnKill(proj) { jetHits.delete(proj.whoAmI); }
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
