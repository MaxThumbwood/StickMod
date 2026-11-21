import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Queen Slime style crystal spike: tossed up, arcs over and rains down point-first. Shatters on tiles.
export class QueenSpike extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(14, proj.velocity.Y + 0.3));
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        AddLight(proj.Center, 0.5, 0.3, 0.6);
        if (Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 2) ? 68 : 69, Vector2.new(0, 0), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 68 + (i % 3), Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-3, 0)), 0, Color.White, 1);
            d.noGravity = i % 2 === 0;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            drawGlow(proj.Center.X, proj.Center.Y, 11, glow(220, 120, 255, 0.4));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.White, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1.1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
