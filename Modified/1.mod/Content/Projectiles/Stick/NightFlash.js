import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, glow, drawFlare } from './../../Sticks/StickFX.js';

const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// Harmless visual: ai0 = size (radius in px), ai1 = 0 glow flash / 1 expanding ring / 2 flash + flare.
export class NightFlash extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Life = 18;

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = this.Life;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        proj.velocity = Modules.Vector2.new(proj.velocity.X * 0.85, proj.velocity.Y * 0.85);
        const size = new ProjAI(proj)[0] || 40;
        const k = proj.timeLeft / this.Life;
        AddLight(proj.Center, 0.5 * k * size / 40, 0.15 * k * size / 40, 0.8 * k * size / 40);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj);
            const size = ai[0] || 40, mode = ai[1];
            const t = 1 - proj.timeLeft / this.Life; // 0 -> 1
            const x = proj.Center.X, y = proj.Center.Y;
            if (mode === 1) {
                const tex = fxTexture('Ring');
                if (!tex) return false;
                const r = size * (0.25 + 0.75 * (1 - Math.pow(1 - t, 2.5)));
                const s = r * 2 / tex.Width, fade = 1 - t;
                drawFX(tex, x, y, glow(150, 60, 255, fade), 0, tex.Width / 2, tex.Height / 2, s, s);
                drawFX(tex, x, y, glow(120, 255, 160, fade * 0.6), 0, tex.Width / 2, tex.Height / 2, s * 0.92, s * 0.92);
                return false;
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!tex) return false;
            const grow = 0.6 + 0.4 * Math.sin(Math.min(1, t * 2) * Math.PI / 2);
            const fade = t < 0.2 ? 1 : 1 - (t - 0.2) / 0.8;
            const s = size * 2 * grow / tex.Width;
            drawFX(tex, x, y, glow(120, 40, 220, fade), 0, tex.Width / 2, tex.Height / 2, s, s);
            drawFX(tex, x, y, glow(200, 160, 255, fade), 0, tex.Width / 2, tex.Height / 2, s * 0.45, s * 0.45);
            if (mode === 2) drawFlare(x, y, size / 40 * (1.5 - t), glow(220, 200, 255, fade), t * 0.6);
            return false;
        } catch (e) {
            return false;
        }
    }
}
