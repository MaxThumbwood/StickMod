import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickWave } from './../../Sticks/StickWave.js';

const { Vector2 } = Modules;
const { BuffID } = Terraria.ID;

// Hollowjack Stick "Scythe Wave": a flaming scythe crescent that pierces 4 enemies and sets them ablaze.
export class PumpkinScythe extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [220, 80, 10];
    Mid = [255, 160, 40];
    Core = [255, 240, 180];
    Light = [0.8, 0.45, 0.1];
    Dusts = [6, 174];

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.penetrate = 4;
        this.Projectile.timeLeft = 60;
    }

    WaveAI(proj, age) {
        // accelerates like a thrown scythe
        if (age < 30) proj.velocity = Vector2.new(proj.velocity.X * 1.02, proj.velocity.Y * 1.02);
    }

    WaveHit(proj, npc) { try { npc.AddBuff(BuffID.OnFire3, 300, false); } catch (e) { } }
}
