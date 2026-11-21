import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Spinning bone thrown by the Femur Stick: arcs with gravity, pierces 2, gives Broken Armor.
export class FemurBone extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 90;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = false;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(14, proj.velocity.Y + 0.3));
        proj.rotation += 0.35 * (proj.velocity.X >= 0 ? 1 : -1);
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.BrokenArmor, 180, false); } catch (e) { }
    }

    OnKill(proj, timeLeft) {
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, DustID.Bone, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 0)), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const frame = Rectangle.new(0, 0, texture.Width, texture.Height);
            const origin = Vector2.new(texture.Width / 2, texture.Height / 2);
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            EntitySpriteDraw(texture, pos, frame, lightColor, proj.rotation, origin, proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) {
            return true;
        }
    }
}
