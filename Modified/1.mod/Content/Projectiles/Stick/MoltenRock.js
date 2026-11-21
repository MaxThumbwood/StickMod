import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// Molten rock flung by the Volcano Stick's wide swing: arcs down with gravity,
// burns what it hits and bursts into a small explosion on impact.
export class MoltenRock extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 14;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 120;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = false;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(14, proj.velocity.Y + 0.3));
        proj.rotation += 0.2 * (proj.velocity.X >= 0 ? 1 : -1);
        AddLight(proj.Center, 0.9, 0.4, 0.1);
        const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 3) === 0 ? DustID.Smoke : DustID.Torch, Vector2.new(0, 0), 0, Color.White, 1.2);
        d.noGravity = true;
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.OnFire, 180, false); } catch (e) { }
    }

    OnKill(proj, timeLeft) {
        Effects.PlaySound(SoundID.Item14, proj.Center.X, proj.Center.Y);
        for (let i = 0; i < 10; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, DustID.Torch, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4)), 0, Color.White, 1.6);
            d.noGravity = true;
        }
        if (proj.owner === Main.myPlayer) {
            NewProjectile(
                proj.GetProjectileSource_FromThis(), Vector2.new(proj.Center.X, proj.Center.Y), Vector2.new(0, 0),
                ModProjectile.getTypeByName('MagmaBlast'), proj.damage, 4, proj.owner,
                56, 0, 0, null
            );
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const frame = Rectangle.new(0, 0, texture.Width, texture.Height);
            const origin = Vector2.new(texture.Width / 2, texture.Height / 2);
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            EntitySpriteDraw(texture, pos, frame, Color.White, proj.rotation, origin, proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) {
            return true;
        }
    }
}
