import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const BLAST = 110;

// Hollowjack Stick jack-o'-lantern bomb: explodes into a burst of Hellfire on enemy / ground contact.
// ai1 = 0 lobbed (arcs under gravity) / 1 falling (drops through blocks until it reaches height ai0).
export class PumpkinBomb extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 18;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 120;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const falling = Math.round(ai[1]) === 1;
        if (falling) {
            proj.velocity = Vector2.new(proj.velocity.X, Math.min(16, proj.velocity.Y + 0.3));
            if (proj.Center.Y >= ai[0] || (proj.Center.Y > ai[0] - 120 && solidAt(proj.position.X, proj.position.Y, proj.width, proj.height))) { proj.Kill(); return; }
        } else {
            proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(14, proj.velocity.Y + 0.3));
            if (lai[0] > 3 && solidAt(proj.position.X + proj.velocity.X, proj.position.Y + proj.velocity.Y, proj.width, proj.height)) { proj.Kill(); return; }
        }
        proj.rotation += proj.velocity.X * 0.04 + 0.05;
        AddLight(proj.Center, 0.8, 0.45, 0.1);
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 3) ? 6 : 31, Vector2.new(-proj.velocity.X * 0.2, -proj.velocity.Y * 0.2), 0, Color.White, 1.2);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        Effects.PlaySound(SoundID.Item14, proj.Center.X, proj.Center.Y, 1, 0.1, 0.6);
        if (proj.owner === Main.myPlayer)
            NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('MagmaBlast'), proj.damage, proj.knockBack, proj.owner, BLAST, 24, 0, null);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 6, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 1)), 0, Color.White, 1.5);
            d.noGravity = false;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const tk = proj.localAI.get_Item(0);
            drawGlow(proj.Center.X, proj.Center.Y, 16 + 2 * Math.sin(tk * 0.6), glow(255, 120, 20, 0.45));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.White, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
