import { Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

export class GokuKiBlast extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 16; p.height = 16; p.friendly = false; p.hostile = true;
        p.penetrate = 1; p.timeLeft = 100; p.aiStyle = 0;
        p.tileCollide = true; p.ignoreWater = true;
    }
    AI(proj) { if (new ProjAI(proj, false)[0] > 0) proj.scale = 1.3; }
    PostDraw(proj) { drawGlow(proj.Center.X, proj.Center.Y, 9, glow(80, 180, 255, 0.35)); }
}
