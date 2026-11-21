import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const LIFE = 22;

// Harmless crystal link from NPC ai0 to NPC ai1 (Mythril "Sympathetic Resonance"):
// a bright line that races from one enemy to the other, then fades.
export class MythrilLink extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) { proj.velocity = Vector2.new(0, 0); }

    PreDraw(proj) {
        try {
            const ai = new ProjAI(proj), ray = fxTexture('Ray');
            const A = Main.npc[Math.round(ai[0])], B = Main.npc[Math.round(ai[1])];
            if (!ray || !A || !B || !B.active) return false;
            const ax = A.active ? A.Center.X : proj.Center.X, ay = A.active ? A.Center.Y : proj.Center.Y;
            const bx = B.Center.X, by = B.Center.Y;
            const t = 1 - proj.timeLeft / LIFE, reach = Math.min(1, t * 4), f = t < 0.4 ? 1 : 1 - (t - 0.4) / 0.6;
            const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx);
            const hx = ax + dx * reach, hy = ay + dy * reach;
            // body of the link: two tapered beams meeting in the middle, plus a bright travelling head
            drawFX(ray, ax, ay, glow(80, 240, 170, 0.8 * f), a, 0, ray.Height / 2, d * reach / ray.Width, 0.35);
            if (reach >= 1) drawFX(ray, bx, by, glow(80, 240, 170, 0.8 * f), a + Math.PI, 0, ray.Height / 2, d * 0.6 / ray.Width, 0.35);
            drawFX(ray, ax, ay, glow(220, 255, 240, 0.7 * f), a, 0, ray.Height / 2, d * reach * 0.8 / ray.Width, 0.12);
            drawGlow(hx, hy, 7, glow(150, 255, 210, f));
            if (reach >= 1) drawGlow(bx, by, 14 * (1 - t * 0.5), glow(80, 240, 170, 0.5 * f));
        } catch (e) { }
        return false;
    }
}
