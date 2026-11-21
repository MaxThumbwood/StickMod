import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Leaf blade fired by the Grass Stick: flies straight, pierces 2 enemies, fades out.
export class GrassLeafBlade extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 14;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 40;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        if (proj.timeLeft < 10) proj.alpha = Math.min(255, proj.alpha + 25);
        if (Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Terraria.ID.DustID.GrassBlades, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    // Leaf blades poison for 2s
    OnHitNPC(proj, npc) {
        try { npc.AddBuff(Terraria.ID.BuffID.Poisoned, 120, false); } catch (e) { }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const frame = Rectangle.new(0, 0, texture.Width, texture.Height);
            const origin = Vector2.new(texture.Width / 2, texture.Height / 2);
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            const color = Color.Multiply(lightColor, (255 - proj.alpha) / 255);
            EntitySpriteDraw(texture, pos, frame, color, proj.rotation, origin, proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) {
            return true;
        }
    }
}
