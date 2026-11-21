import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const LIFE = 34, SHING = 9;

// Caliburn "Riposte" afterimage (visual only): the straight golden line of the dash lingers, then a
// delayed cross-glint "shing" flashes across it. Spawned at the start point; ai0/ai1 = end point,
// ai2 = Radiance that was spent (brighter / wider).
export class RiposteTrail extends ModProjectile {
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
        const lai = new ProjAI(proj, true), ai = new ProjAI(proj);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === SHING && Main.netMode !== 2) {
            const mx = (proj.Center.X + ai[0]) / 2, my = (proj.Center.Y + ai[1]) / 2;
            Effects.PlaySound(SoundID.Item37, mx, my, 1, 0.9, 0.7);
            sparkle(mx, my, Color.new(255, 240, 200, 0), 2.2, 0, 0, 26);
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), age = new ProjAI(proj, true)[0];
            const ray = fxTexture('Ray');
            if (!ray) return false;
            const x0 = proj.Center.X, y0 = proj.Center.Y, x1 = ai[0], y1 = ai[1];
            const len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
            const k = Math.max(0, 1 - age / LIFE), boost = 1 + ai[2] / 100;
            const H = ray.Height;
            // the dash line (thins out as it fades)
            drawFX(ray, x0, y0, glow(255, 190, 70, 0.6 * k), a, 0, H / 2, (len + 30) / ray.Width, 0.5 * k * boost);
            drawFX(ray, x0, y0, glow(255, 250, 230, 0.8 * k), a, 0, H / 2, (len + 30) / ray.Width, 0.18 * k * boost);
            // the delayed cross-glint
            if (age >= SHING) {
                const u = (age - SHING) / (LIFE - SHING), f = Math.sin(Math.PI * Math.min(1, u * 1.4));
                const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, L = (60 + 50 * u) * boost;
                for (const d of [a + Math.PI / 4, a - Math.PI / 4]) {
                    drawFX(ray, mx - Math.cos(d) * L / 2, my - Math.sin(d) * L / 2, glow(255, 230, 160, f), d, 0, H / 2, L / ray.Width, 0.3 * f);
                    drawFX(ray, mx - Math.cos(d) * L / 2, my - Math.sin(d) * L / 2, glow(255, 255, 255, f), d, 0, H / 2, L / ray.Width, 0.1 * f);
                }
                drawGlow(mx, my, 18 * f * boost, glow(255, 220, 140, 0.6 * f));
            }
        } catch (e) { }
        return false;
    }
}
