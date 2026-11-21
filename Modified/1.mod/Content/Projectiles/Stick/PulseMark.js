import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Vector2 } = Modules;
const LIFE = 22;

// Heartstring "on the beat" hit (visual): a heart-monitor spike flashes across the hit and stretches
// out as it fades, with a ring of blood light. ai0 = size multiplier.
export class PulseMark extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(0, -0.3);
    }

    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], size = new ProjAI(proj)[0] || 1;
            const u = age / LIFE, k = 1 - u;
            const pulse = fxTexture('Pulse'), ring = fxTexture('Ring');
            const x = proj.Center.X, y = proj.Center.Y;
            if (pulse) {
                const sx = (0.7 + 0.9 * u) * size, sy = (1 - 0.3 * u) * size;
                drawFX(pulse, x, y, glow(255, 60, 70, k), 0, pulse.Width / 2, pulse.Height / 2, sx, sy);
                drawFX(pulse, x, y, glow(255, 220, 220, k * 0.8), 0, pulse.Width / 2, pulse.Height / 2, sx, sy * 0.5);
            }
            if (ring) {
                const r = (20 + 40 * Math.sqrt(u)) * size;
                drawFX(ring, x, y, glow(220, 30, 50, 0.5 * k), 0, ring.Width / 2, ring.Height / 2, r * 2 / ring.Width, r * 2 / ring.Height);
            }
            drawGlow(x, y, 10 * size * k, glow(255, 80, 90, 0.5 * k));
        } catch (e) { }
        return false;
    }
}
