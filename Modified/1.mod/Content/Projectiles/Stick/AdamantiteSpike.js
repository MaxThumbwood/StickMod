import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const RISE = 6, HOLD = 16, SINK = 12;
const W = 18, H = 48;

// Adamantite spike bursting out of the ground. Spawned with its base at the ground (position = base point).
// ai0 = scale, ai1 = tilt. All spikes share one immunity timer, so a fissure hits each enemy about once.
export class AdamantiteSpike extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = W; this.Projectile.height = H;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = RISE + HOLD + SINK;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesIDStaticNPCImmunity = true;
        this.Projectile.idStaticNPCHitCooldown = 24;
    }

    height(proj) {
        const age = RISE + HOLD + SINK - proj.timeLeft;
        if (age < RISE) return 1 - Math.pow(1 - age / RISE, 3);
        if (age < RISE + HOLD) return 1;
        return Math.max(0, 1 - (age - RISE - HOLD) / SINK);
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        if (lai[0] === 0) {
            // remember the base point (spawn position = ground under the spike)
            lai[0] = 1; lai[1] = proj.position.X + proj.width / 2; lai[2] = proj.position.Y + proj.height / 2;
        }
        const sc = ai[0] || 1, h = this.height(proj) * H * sc, w = W * sc * 0.8;
        proj.velocity = Vector2.new(0, 0);
        proj.width = Math.max(4, Math.round(w)); proj.height = Math.max(4, Math.round(h));
        proj.position = Vector2.new(lai[1] - proj.width / 2, lai[2] - proj.height);
        proj.friendly = this.height(proj) > 0.4;
        AddLight(Vector2.new(lai[1], lai[2] - h / 2), 0.6, 0.1, 0.15);
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, i % 2 ? 50 : 60, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0)), 0, Color.White, 1.2);
            d.noGravity = i % 2 === 0;
        }
    }

    OnKill(proj) {
        const lai = new ProjAI(proj, true);
        for (let i = 0; i < 4; i++) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(lai[1] + Rand.NextFloat(-6, 6), lai[2] - 4), 50, Vector2.new(Rand.NextFloat(-1, 1), Rand.NextFloat(-2, 0)), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const sc = ai[0] || 1, k = this.height(proj);
            const vis = Math.max(1, Math.round(tex.Height * k));    // only the part above ground
            const bx = lai[1] - Main.screenPosition.X, by = lai[2] - Main.screenPosition.Y;
            drawGlow(lai[1], lai[2] - vis * sc * 0.4, 14 * sc, glow(255, 30, 50, 0.35 * k));
            // adamantite glows faintly, so it reads even in dark caves
            let c = Color.new(225, 190, 190, 255);
            try { const r = Number(lightColor.R); if (Number.isFinite(r)) c = Color.new(Math.max(r, 140), Math.max(Number(lightColor.G), 100), Math.max(Number(lightColor.B), 100), 255); } catch (e) { }
            EntitySpriteDraw(tex, Vector2.new(bx, by), Modules.Rectangle.new(0, 0, tex.Width, vis), c,
                ai[1] || 0, Vector2.new(tex.Width / 2, vis), sc, Modules.Effects.SpriteEffects.None, 0);
            drawGlow(lai[1], lai[2] - 2, 10 * sc, glow(255, 80, 60, 0.4 * k));
        } catch (e) { return true; }
        return false;
    }
}
