import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickWave } from './../../Sticks/StickWave.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';

const { Vector2 } = Modules;
const { Main } = Terraria;

// True Caliburn Stick light wave. ai0 = size, ai1 = mode:
//   0 wave  - after a moment it splits into 2 homing Light Shards
//   1 dawn  - giant, passes through walls, bursts into 6 shards when it fades
//   2 lance - thin and fast, pierces 4, no split
// Every hit Judges the enemy (see TrueExcaliburStickProjectile).
export class TrueLightWave extends StickWave {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Outer = [255, 80, 180];
    Mid = [255, 210, 110];
    Core = [255, 250, 240];
    Light = [0.9, 0.5, 0.7];
    Dusts = [242, 228, 63];

    thin(proj) { return this.mode(proj) === 2 ? 1.9 : 1; }

    WaveInit(proj, size, mode) {
        if (mode === 1) { proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 70; }
        if (mode === 2) { proj.penetrate = 4; proj.timeLeft = 36; }
    }

    WaveAI(proj, age) {
        if (this.mode(proj) === 0 && age === 26) this.split(proj, 2, 0.4);
    }

    WaveHit(proj, npc) { }

    WaveKill(proj) { if (this.mode(proj) === 1) this.split(proj, 6, 0.25); }

    split(proj, n, share) {
        if (proj.owner !== Main.myPlayer) return;
        const base = proj.rotation, dmg = Math.max(1, Math.round(proj.damage * share));
        for (let i = 0; i < n; i++) {
            const a = n === 2 ? base + (i ? 0.5 : -0.5) : base + i / n * Math.PI * 2;
            const sp = 7;
            try {
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp),
                    ModProjectile.getTypeByName('LightShard'), dmg, 2, proj.owner, 10 + i * 2, 0, 0, null);
            } catch (e) { }
        }
        if (this.mode(proj) === 0) proj.Kill();
    }
}
