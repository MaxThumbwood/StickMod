import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickWave } from './../../Sticks/StickWave.js';

const { Vector2 } = Modules;
const { BuffID } = Terraria.ID;

// Spectral Stave "Phantom Rend": a huge spectral crescent. Flies through walls and pierces everything.
export class SpectreWave extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [50, 110, 230];
    Mid = [130, 200, 255];
    Core = [235, 250, 255];
    Light = [0.2, 0.45, 0.9];
    Dusts = [180, 15];
    TrailLength = 12;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.penetrate = -1;
        this.Projectile.tileCollide = false;
        this.Projectile.timeLeft = 70;
    }

    WaveAI(proj, age) {
        // slows a little as it fades
        if (age > 40) proj.velocity = Vector2.new(proj.velocity.X * 0.97, proj.velocity.Y * 0.97);
    }

    WaveHit(proj, npc) { try { npc.AddBuff(BuffID.Slow, 120, false); } catch (e) { } }
}
