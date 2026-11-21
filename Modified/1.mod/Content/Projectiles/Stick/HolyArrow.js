import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Enchanted Coffer Stick "Stormbow Volley": a holy arrow falling from the sky (like the Daedalus
// Stormbow). It passes through blocks until it is near ai2 (the target height). Pierces 2.
export class HolyArrow extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 90;
        this.Projectile.extraUpdates = 1;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        if (!proj.tileCollide && proj.Center.Y > ai[2] - 40) proj.tileCollide = true;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        AddLight(proj.Center, 0.5, 0.5, 0.9);
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 2) ? 254 : 242, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 254 : 242, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0)), 0, Color.White, 1);
            d.noGravity = true;
        }
        sparkle(proj.Center.X, proj.Center.Y, Color.new(200, 220, 255, 0), 1.1, 0, 0, 18);
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const ray = fxTexture('Ray');
            const x = proj.Center.X, y = proj.Center.Y, r = proj.rotation;
            if (ray) drawFX(ray, x, y, glow(120, 170, 255, 0.6), r + Math.PI, 0, ray.Height / 2, 70 / ray.Width, 0.35);
            drawGlow(x, y, 9, glow(255, 140, 230, 0.35));
            // sprite points up
            EntitySpriteDraw(tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.White, r + Math.PI / 2, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
