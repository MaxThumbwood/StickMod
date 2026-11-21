import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, drawFlare, fxTexture, glow } from './../../Sticks/StickFX.js';
import { movable } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 36, DROP = 6, HALF_W = 26, TOP = 420, BELOW = 40;

// Yang "Daybreak": a pillar of light slams down from the sky onto (x, y). Hits every enemy in the
// column once and launches movable ones upward.
export class LightPillar extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        proj.velocity = Vector2.new(0, 0);
        const age = LIFE - proj.timeLeft, c = proj.Center;
        const k = age < DROP ? age / DROP : proj.timeLeft / (LIFE - DROP);
        AddLight(c, 1.2 * k, 1.1 * k, 0.7 * k);
        if (age !== DROP) return;
        Effects.PlaySound(SoundID.Item122, c.X, c.Y, 1, 0.2, 0.9);
        for (let i = 0; i < 24; i++) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Rand.NextFloat(-HALF_W, HALF_W), c.Y + Rand.NextFloat(-10, 10)), i % 2 ? 228 : 63,
                Vector2.new(Rand.NextFloat(-6, 6), Rand.NextFloat(-5, -1)), 0, Color.White, 1.5);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer) return;
        const player = Main.player[proj.owner];
        for (const idx of hostileNPCs()) {
            const n = Main.npc[idx];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            if (n.position.X > c.X + HALF_W || n.position.X + n.width < c.X - HALF_W) continue;
            if (n.position.Y > c.Y + BELOW || n.position.Y + n.height < c.Y - TOP) continue;
            try { strikeNPC(player, n, proj.damage, 0, n.Center.X >= c.X ? 1 : -1); } catch (e) { }
            if (movable(n)) { n.velocity = Vector2.new(n.velocity.X * 0.5, -9 * Math.min(1, n.knockBackResist + 0.2)); n.netUpdate = true; }
        }
    }

    PreDraw(proj) {
        try {
            const ray = fxTexture('Ray'), c = proj.Center, age = LIFE - proj.timeLeft;
            if (!ray) return false;
            const drop = Math.min(1, age / DROP);
            const fade = age < DROP ? 1 : proj.timeLeft / (LIFE - DROP);
            const len = TOP * drop, top = c.Y - TOP;
            // the beam comes down from above: Ray drawn pointing down from the sky, bright at the top
            const w = (age < DROP ? 1 : 1 + 0.6 * (1 - fade)) * fade;
            drawFX(ray, c.X, top, glow(255, 200, 80, 0.85 * fade), Math.PI / 2, 0, ray.Height / 2, len * 1.6 / ray.Width, 3.4 * w);
            drawFX(ray, c.X, top, glow(255, 250, 220, 0.9 * fade), Math.PI / 2, 0, ray.Height / 2, len * 1.6 / ray.Width, 1.2 * w);
            // and a bright foot where it strikes, flaring sideways
            if (age >= DROP) {
                const f2 = Math.min(1, proj.timeLeft / (LIFE - DROP));
                drawFX(ray, c.X, c.Y, glow(255, 220, 120, 0.8 * f2), 0, 0, ray.Height / 2, 70 * (1.2 - f2 * 0.4) / ray.Width, 0.6);
                drawFX(ray, c.X, c.Y, glow(255, 220, 120, 0.8 * f2), Math.PI, 0, ray.Height / 2, 70 * (1.2 - f2 * 0.4) / ray.Width, 0.6);
                drawGlow(c.X, c.Y, 40 * f2 + 10, glow(255, 230, 150, 0.8 * f2));
                drawFlare(c.X, c.Y, 1.2 * f2, glow(255, 255, 230, f2));
            } else drawGlow(c.X, top + len, 14, glow(255, 250, 220, 1));
        } catch (e) { }
        return false;
    }
}
