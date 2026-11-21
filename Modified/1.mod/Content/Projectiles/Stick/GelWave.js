import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture } from './../../Sticks/StickFX.js';
import { groundBelow } from './AdamantiteFissure.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 40, SPEED = 6.5, W = 36, H = 26;

// Royal Slam gel wave: a crest of pink gel rolling along the ground in direction ai0.
// Hugs slopes, stops at walls / drops. Hits each enemy once.
export class GelWave extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = W; this.Projectile.height = H;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const dir = ai[0] >= 0 ? 1 : -1;
        if (lai[0] === 0) {
            lai[0] = 1;
            const g = groundBelow(proj.Center.X, proj.Center.Y);
            if (g === null) { proj.Kill(); return; }
            lai[1] = g;
        }
        const x = proj.Center.X + dir * SPEED;
        const g = groundBelow(x, lai[1]);
        if (g === null || Math.abs(g - lai[1]) > 20) { proj.timeLeft = Math.min(proj.timeLeft, 6); proj.velocity = Vector2.new(0, 0); return; }
        lai[1] = g;
        proj.velocity = Vector2.new(0, 0);
        proj.position = Vector2.new(x - W / 2, g - H);
        AddLight(proj.Center, 0.5, 0.3, 0.6);
        if (Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Rand.NextFloat(-14, 14), g - 4), 243, Vector2.new(-dir * Rand.NextFloat(0, 2), Rand.NextFloat(-3, -1)), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, 243, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0)), 0, Color.White, 1.1);
            d.noGravity = false;
        }
    }

    PreDraw(proj) {
        try {
            const tex = fxTexture('GelCrest');
            if (!tex) return false;
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const dir = ai[0] >= 0 ? 1 : -1, age = LIFE - proj.timeLeft;
            const grow = Math.min(1, age / 6), fade = Math.min(1, proj.timeLeft / 10);
            const wob = 1 + 0.08 * Math.sin(age * 0.9);
            const a = Math.round(255 * fade);
            const sx = (W / tex.Width) * 1.2, sy = (H / tex.Height) * 1.2 * grow * wob;
            drawFX(tex, proj.Center.X, lai[1] + 2, Color.new(a, a, a, a), 0, tex.Width / 2, tex.Height, sx, sy, false, dir < 0);
        } catch (e) { }
        return false;
    }
}
