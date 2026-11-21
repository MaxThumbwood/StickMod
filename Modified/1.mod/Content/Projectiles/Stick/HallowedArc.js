import { Modules } from './../../../TL/ModImports.js';
import { StickWave } from './../../Sticks/StickWave.js';

// Caliburn Stick holy sword beam. ai0 = size, ai1 = 0 beam (pierces 3) / 1 Radiant Arc
// (giant, pierces everything and passes through walls).
export class HallowedArc extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [255, 180, 50];
    Mid = [255, 235, 140];
    Core = [255, 255, 235];
    Light = [0.85, 0.7, 0.3];
    Dusts = [228, 297, 63];

    WaveInit(proj, size, mode) {
        if (mode === 1) { proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 64; }
    }
    WaveAI(proj, age) {
        // holy beams gently slow down, so they read as a swing not a bullet
        if (age > 20) proj.velocity = Modules.Vector2.new(proj.velocity.X * 0.985, proj.velocity.Y * 0.985);
    }
}
