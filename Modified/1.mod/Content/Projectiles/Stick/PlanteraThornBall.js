import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { bounceOffTiles } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Thornbloom Stick spiky ball: a heavy thorn ball that bounces off walls and floors for 3s,
// hitting each enemy every 1/3s (up to 5 hits). Poisons.
export class PlanteraThornBall extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 5;
        this.Projectile.timeLeft = 180;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(12, proj.velocity.Y + 0.25));
        const hit = bounceOffTiles(proj, 0.7);
        if ((hit.x || hit.y) && Math.hypot(proj.velocity.X, proj.velocity.Y) > 2.5) {
            Effects.PlaySound(SoundID.Dig, proj.Center.X, proj.Center.Y, 1, 0.4, 0.3);
            for (let i = 0; i < 3; i++) this.dust(proj.Center, 40, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 0), 1);
        }
        if (hit.y) proj.velocity = Vector2.new(proj.velocity.X * 0.9, proj.velocity.Y);
        proj.rotation += proj.velocity.X * 0.06;
        if (proj.timeLeft < 15) proj.alpha = Math.min(255, proj.alpha + 17);
        if (Rand.Next(0, 8) === 0) this.dust(proj.Center, 166, 0, 0, 0.8);
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.Poisoned, 300, false); } catch (e) { }
        // rebound off the enemy
        proj.velocity = Vector2.new(-proj.velocity.X * 0.6 + Rand.NextFloat(-1, 1), -Math.abs(proj.velocity.Y) * 0.5 - 3);
    }

    OnKill(proj) {
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) this.dust(proj.Center, i % 2 ? 166 : 40, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 1);
    }

    dust(pos, type, vx, vy, scale) {
        const d = Terraria.Dust.NewDustPerfect(pos, type, Vector2.new(vx, vy), 0, Color.White, scale);
        d.noGravity = true;
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.Multiply(lightColor, (255 - proj.alpha) / 255), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
