import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickWave } from './../../Sticks/StickWave.js';

const { Vector2 } = Modules;
const { BuffID } = Terraria.ID;

// Evergloom Stick pine needle: a thin, fast needle of frosted pine that pierces 2 and gives Frostburn.
export class PineNeedle extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [30, 120, 60];
    Mid = [120, 220, 150];
    Core = [230, 255, 240];
    Light = [0.15, 0.4, 0.2];
    Dusts = [3, 76];
    Thin = 2.4;
    TrailLength = 6;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 40;
    }

    WaveAI(proj, age) { if (age > 30) proj.velocity = Vector2.new(proj.velocity.X * 0.97, proj.velocity.Y * 0.97 + 0.05); }
    WaveHit(proj, npc) { try { npc.AddBuff(BuffID.Frostburn2, 120, false); } catch (e) { } }
}
