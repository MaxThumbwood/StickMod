import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, buff } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { addMark, MARK } from './StickMark.js';

const { Vector2 } = Modules;
const { BuffID } = Terraria.ID;
// mode: [dust, buff, buff time, gravity]
const MODES = [
    [46, BuffID.Venom, 240, 0.06],     // 0 tiki blowdart - Venom
    [148, BuffID.Poisoned, 300, 0.0],  // 1 lihzahrd super dart - Poisoned
    [61, BuffID.Venom, 180, 0.04],     // 2 totem dart - Venom
    [46, BuffID.Venom, 300, 0.02],     // 3 tiki voodoo dart - Venom + 2 voodoo pins (ai0 = pin damage)
];

// A small dart (Tiki Totem / Trapwarden Sticks). ai1 = mode (see MODES). Breaks on walls, pierces 1.
export class StickDart extends KitProj {
    Size = 8; Life = 70; Pierce = 1; Cooldown = -1; Updates = 1;

    Tick(proj, age, mode) {
        const m = MODES[mode] ?? MODES[0];
        if (age > 12) proj.velocity = Vector2.new(proj.velocity.X, Math.min(14, proj.velocity.Y + m[3]));
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        if (age % 3 === 0) dust(proj.Center.X, proj.Center.Y, m[0], 0, 0, 0.7);
        if (age > 2 && solidAt(proj.position.X, proj.position.Y, proj.width, proj.height)) proj.Kill();
    }
    OnHitNPC(proj, npc) {
        const m = MODES[this.mode(proj)] ?? MODES[0];
        buff(npc, m[1], m[2]);
        if (this.mode(proj) === 3) addMark(proj, npc, MARK.Pin, 2, Math.round(proj.ai.get_Item(0)));
    }
    PreDraw(proj, lightColor) {
        try { this.drawSelf(proj, lightColor, proj.rotation, this.mode(proj) === 3 ? 1.5 : 1); } catch (e) { return true; }
        return false;
    }
}
