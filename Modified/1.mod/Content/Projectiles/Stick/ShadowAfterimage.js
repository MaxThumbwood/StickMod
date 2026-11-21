import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const LIFE = 40;

// Shadowstep remains (visual only): a dark silhouette left where you stood, coming apart into rising
// smoke, and a thin seam of night to where you reappeared. ai0/ai1 = where you went, ai2 = facing.
export class ShadowAfterimage extends ModProjectile {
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
        proj.velocity = Vector2.new(0, 0);
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Rand.NextFloat(-9, 9), proj.Center.Y + Rand.NextFloat(-20, 20)),
                Rand.Next(0, 4) === 0 ? 107 : 27, Vector2.new(0, -Rand.NextFloat(0.5, 2)), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), age = new ProjAI(proj, true)[0];
            const g = fxTexture('Glow');
            if (!g) return false;
            const k = Math.max(0, 1 - age / LIFE), x = proj.Center.X, y = proj.Center.Y, dir = ai[2] || 1;
            const rise = age * 0.6;
            const dark = (a) => Color.new(Math.round(18 * a), Math.round(4 * a), Math.round(30 * a), Math.round(230 * a));
            const blob = (bx, by, rx, ry, a) => drawFX(g, bx, by, dark(a), 0, g.Width / 2, g.Height / 2, rx * 2 / g.Width, ry * 2 / g.Height);
            // a crouched figure, dissolving upward from the feet
            const f = k * k;
            blob(x + dir * 2, y - 14 - rise * 0.3, 8, 8, f);                 // head
            blob(x, y + 2 - rise * 0.2, 10, 15 * (0.6 + 0.4 * k), f);        // body
            blob(x - dir * 6, y + 14, 6 * k, 6 * k, f * 0.8);               // trailing leg
            drawGlow(x + dir * 5, y - 15 - rise * 0.3, 2.5, glow(120, 255, 150, f));  // the eye
            // the seam to where you went
            const ray = fxTexture('Ray');
            if (ray && age < 16) {
                const ex = ai[0], ey = ai[1], a = Math.atan2(ey - y, ex - x), len = Math.hypot(ex - x, ey - y);
                const s = 1 - age / 16;
                drawFX(ray, x, y, glow(70, 220, 110, 0.6 * s), a, 0, ray.Height / 2, len / ray.Width, 0.22 * s);
                drawFX(ray, x, y, glow(200, 255, 210, 0.6 * s), a, 0, ray.Height / 2, len / ray.Width, 0.07 * s);
            }
        } catch (e) { }
        return false;
    }
}
