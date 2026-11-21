import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Mythril crystal shard flung out by a resonance shatter: flies out, slows, tumbles and falls.
export class MythrilShard extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 50;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const vx = proj.velocity.X * 0.975, vy = proj.velocity.Y * 0.975 + 0.18;
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation = Math.atan2(vy, vx);
        if (proj.timeLeft < 12) proj.alpha = Math.min(255, proj.alpha + 21);
        AddLight(proj.Center, 0.1, 0.4, 0.3);
        if (Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 89, Vector2.new(0, 0), 0, Color.White, 0.7);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        for (let i = 0; i < 4; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 49 : 89, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 1)), 0, Color.White, 0.9);
            d.noGravity = i % 2 === 0;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const f = (255 - proj.alpha) / 255;
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            drawGlow(proj.Center.X, proj.Center.Y, 10, glow(80, 255, 180, 0.4 * f));
            const v = Math.round(255 * f);
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.new(v, v, v, v), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
