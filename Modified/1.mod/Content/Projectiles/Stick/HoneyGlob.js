import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { spawnBee } from './BeeStickProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Honey glob flung by the Bee Stick's wide swing: arcs, splashes on impact into 2 bees. ai0 = bee damage.
export class HoneyGlob extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 120;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = false;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        proj.velocity = Vector2.new(proj.velocity.X * 0.99, Math.min(12, proj.velocity.Y + 0.28));
        proj.rotation += 0.2;
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.4, 0.28, 0.05);
        if (Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 152, Vector2.new(0, 0.5), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.Poisoned, 180, false); } catch (e) { }
    }

    OnKill(proj, timeLeft) {
        Effects.PlaySound(Terraria.ID.SoundID.NPCDeath1, proj.Center.X, proj.Center.Y, 1, 0.4, 0.5);
        for (let i = 0; i < 12; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 152 : 147, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0)), 0, Color.White, 1.3);
            d.noGravity = false;
        }
        if (proj.owner !== Main.myPlayer) return;
        const dmg = new ProjAI(proj)[0] || 1;
        const player = Main.player[proj.owner];
        for (let i = 0; i < 2; i++) spawnBee(proj.GetProjectileSource_FromThis(), player, proj.Center.X, proj.Center.Y - 4, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), dmg);
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            EntitySpriteDraw(texture, pos, Rectangle.new(0, 0, texture.Width, texture.Height), lightColor, proj.rotation,
                Vector2.new(texture.Width / 2, texture.Height / 2), proj.scale, Effects.SpriteEffects.None, 0);
            return false;
        } catch (e) { return true; }
    }
}
