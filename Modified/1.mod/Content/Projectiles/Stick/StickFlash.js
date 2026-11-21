import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, glow, drawFlare } from './../../Sticks/StickFX.js';

const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// Harmless visual: ai0 = size (radius in px), ai1 = 0 glow flash / 1 expanding ring / 2 flash + flare,
// ai2 = palette (0 night, 1 blood, 2 ghost, 3 honey, 4 mech, 5 holy, 6 true night, 7 true excalibur,
// 8 chlorophyte, 9 plantera, 10 spectre, 11 shroomite, 12 pumpkin, 13 golem, 14 martian, 15 empress, 16 festive,
// 17 betsy, 18 cultist, 19 tiki, 20 beetle, 21 terra, 22 lihzahrd, 23 grave, 24 storm, 25 rocket, 26 solar, 27 vortex,
// 28 nebula, 29 stardust).
const PALETTES = [
    { body: [120, 40, 220], core: [200, 160, 255], ring: [150, 60, 255], ring2: [120, 255, 160], light: [0.5, 0.15, 0.8] },
    { body: [200, 25, 25], core: [255, 180, 160], ring: [230, 40, 40], ring2: [255, 210, 190], light: [0.8, 0.15, 0.1] },
    { body: [50, 160, 255], core: [210, 245, 255], ring: [90, 200, 255], ring2: [220, 255, 255], light: [0.2, 0.5, 0.9] },
    { body: [255, 160, 20], core: [255, 235, 160], ring: [255, 190, 40], ring2: [255, 245, 180], light: [0.8, 0.55, 0.1] },
    { body: [255, 110, 30], core: [255, 225, 170], ring: [255, 140, 40], ring2: [255, 235, 200], light: [0.9, 0.45, 0.1] },
    { body: [255, 200, 60], core: [255, 250, 220], ring: [255, 215, 90], ring2: [255, 255, 235], light: [0.9, 0.8, 0.35] },  // 5 holy (Excalibur)
    { body: [40, 200, 90], core: [215, 255, 225], ring: [150, 60, 255], ring2: [90, 255, 140], light: [0.35, 0.7, 0.45] },   // 6 true night
    { body: [255, 110, 200], core: [255, 245, 220], ring: [255, 200, 90], ring2: [255, 150, 230], light: [0.9, 0.55, 0.75] }, // 7 true excalibur
    { body: [60, 220, 80], core: [220, 255, 200], ring: [110, 240, 70], ring2: [230, 255, 160], light: [0.3, 0.85, 0.25] },   // 8 chlorophyte
    { body: [235, 60, 150], core: [255, 220, 240], ring: [255, 110, 190], ring2: [140, 230, 90], light: [0.8, 0.25, 0.55] },  // 9 plantera
    { body: [70, 140, 255], core: [230, 248, 255], ring: [120, 200, 255], ring2: [220, 245, 255], light: [0.25, 0.5, 0.95] }, // 10 spectre
    { body: [40, 90, 240], core: [200, 225, 255], ring: [70, 140, 255], ring2: [170, 210, 255], light: [0.15, 0.35, 0.9] },  // 11 shroomite
    { body: [255, 120, 20], core: [255, 235, 160], ring: [255, 150, 30], ring2: [255, 220, 120], light: [1.0, 0.55, 0.1] },   // 12 pumpkin
    { body: [255, 150, 40], core: [255, 250, 220], ring: [255, 190, 70], ring2: [255, 240, 190], light: [1.0, 0.6, 0.2] },    // 13 golem sun
    { body: [50, 200, 240], core: [230, 255, 255], ring: [90, 240, 220], ring2: [200, 255, 250], light: [0.25, 0.8, 0.95] },  // 14 martian
    { body: [230, 140, 255], core: [255, 250, 245], ring: [255, 170, 220], ring2: [150, 220, 255], light: [0.8, 0.6, 1.0] },  // 15 empress
    { body: [220, 60, 60], core: [255, 245, 200], ring: [80, 200, 100], ring2: [255, 220, 90], light: [0.8, 0.6, 0.3] },     // 16 festive
    { body: [255, 100, 30], core: [255, 235, 180], ring: [255, 140, 40], ring2: [255, 80, 40], light: [1.0, 0.45, 0.1] },     // 17 betsy
    { body: [90, 120, 255], core: [235, 240, 255], ring: [130, 160, 255], ring2: [255, 150, 60], light: [0.5, 0.55, 1.0] },   // 18 lunatic cultist
    { body: [110, 200, 50], core: [235, 255, 200], ring: [140, 220, 70], ring2: [200, 120, 50], light: [0.4, 0.75, 0.2] },    // 19 tiki
    { body: [140, 70, 220], core: [240, 225, 255], ring: [170, 110, 255], ring2: [220, 190, 255], light: [0.5, 0.3, 0.8] },   // 20 beetle
    { body: [60, 230, 100], core: [245, 255, 240], ring: [120, 255, 140], ring2: [255, 240, 140], light: [0.35, 0.9, 0.4] },  // 21 terra
    { body: [230, 140, 30], core: [255, 240, 190], ring: [255, 170, 50], ring2: [200, 110, 30], light: [0.8, 0.5, 0.15] },    // 22 lihzahrd
    { body: [80, 150, 255], core: [230, 245, 255], ring: [120, 190, 255], ring2: [220, 220, 200], light: [0.25, 0.5, 0.9] },  // 23 grave
    { body: [120, 160, 255], core: [250, 252, 255], ring: [170, 200, 255], ring2: [230, 240, 255], light: [0.5, 0.6, 1.0] },  // 24 storm
    { body: [255, 130, 30], core: [255, 245, 210], ring: [255, 170, 60], ring2: [200, 200, 200], light: [1.0, 0.55, 0.15] },  // 25 rocket
    { body: [255, 120, 20], core: [255, 250, 220], ring: [255, 180, 50], ring2: [255, 90, 20], light: [1.0, 0.6, 0.2] },      // 26 solar
    { body: [40, 220, 190], core: [230, 255, 250], ring: [80, 255, 220], ring2: [150, 255, 240], light: [0.2, 0.8, 0.7] },    // 27 vortex
    { body: [240, 80, 220], core: [255, 235, 255], ring: [255, 120, 230], ring2: [170, 120, 255], light: [0.8, 0.3, 0.8] },   // 28 nebula
    { body: [70, 160, 255], core: [240, 250, 255], ring: [120, 200, 255], ring2: [200, 240, 255], light: [0.3, 0.6, 1.0] },   // 29 stardust
];
const pal = (proj) => PALETTES[Math.round(new ProjAI(proj)[2]) || 0] ?? PALETTES[0];
export class StickFlash extends ModProjectile {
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
        const L = pal(proj).light, f = k * size / 40;
        AddLight(proj.Center, L[0] * f, L[1] * f, L[2] * f);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj);
            const size = ai[0] || 40, mode = ai[1];
            const t = 1 - proj.timeLeft / this.Life; // 0 -> 1
            const x = proj.Center.X, y = proj.Center.Y;
            const P = pal(proj);
            if (mode === 1) {
                const tex = fxTexture('Ring');
                if (!tex) return false;
                const r = size * (0.25 + 0.75 * (1 - Math.pow(1 - t, 2.5)));
                const s = r * 2 / tex.Width, fade = 1 - t;
                drawFX(tex, x, y, glow(...P.ring, fade), 0, tex.Width / 2, tex.Height / 2, s, s);
                drawFX(tex, x, y, glow(...P.ring2, fade * 0.6), 0, tex.Width / 2, tex.Height / 2, s * 0.92, s * 0.92);
                return false;
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!tex) return false;
            const grow = 0.6 + 0.4 * Math.sin(Math.min(1, t * 2) * Math.PI / 2);
            const fade = t < 0.2 ? 1 : 1 - (t - 0.2) / 0.8;
            const s = size * 2 * grow / tex.Width;
            drawFX(tex, x, y, glow(...P.body, fade), 0, tex.Width / 2, tex.Height / 2, s, s);
            drawFX(tex, x, y, glow(...P.core, fade), 0, tex.Width / 2, tex.Height / 2, s * 0.45, s * 0.45);
            if (mode === 2) drawFlare(x, y, size / 40 * (1.5 - t), glow(...P.core, fade), t * 0.6);
            return false;
        } catch (e) {
            return false;
        }
    }
}
