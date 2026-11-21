import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// Shroomite Stick mushrooms. ai1 = mode:
//   0 shed    - shed by the twirl: hangs in the air, bobbing, and pops after 0.75s (the pop is a small blast)
//   1 spore   - a slow drifting spore that lingers 3s and hurts enemies every 1/3s
//   2 sprout  - grows out of the floor after ai0 ticks, then pops
//   3 round   - flicked off the shaft by the Shroom Volley: a spinning round that pierces 2, then pops
export class ShroomiteMushroom extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 180;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    mode(proj) { return Math.round(proj.ai.get_Item(1)); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], mode = this.mode(proj);
        AddLight(proj.Center, 0.1, 0.25, 0.7);
        if (mode === 3) {
            if (age === 1) { proj.timeLeft = 50; proj.penetrate = 3; }
            proj.rotation += 0.35;
            if (Rand.Next(0, 3) === 0) this.dust(proj.Center, 41, 0, 0, 0.8);
            return;
        }
        if (mode === 1) {
            proj.velocity = Vector2.new(proj.velocity.X * 0.95 + Math.sin(age * 0.06) * 0.04, proj.velocity.Y * 0.95 - 0.01);
            proj.rotation += 0.03;
            if (proj.timeLeft < 25) proj.alpha = Math.min(255, proj.alpha + 10);
            if (Rand.Next(0, 10) === 0) this.dust(proj.Center, 41, 0, -0.3, 0.8);
            return;
        }
        proj.friendly = false;
        proj.velocity = Vector2.new(0, 0);
        let popAt = 45;
        if (mode === 0) proj.position = Vector2.new(proj.position.X, proj.position.Y + Math.sin(age * 0.2) * 0.3);
        else popAt = Math.round(ai[0]) + 16;
        if (age >= popAt) this.pop(proj);
    }

    pop(proj, dying = false) {
        if (!proj.active && !dying) return;
        Effects.PlaySound(SoundID.Item14, proj.Center.X, proj.Center.Y, 1, 0.6, 0.35);
        if (proj.owner === Main.myPlayer)
            NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('MagmaBlast'), proj.damage, proj.knockBack, proj.owner, this.mode(proj) === 0 ? 80 : 64, 23, 0, null);
        if (!dying) proj.Kill();
    }

    OnKill(proj) {
        if (this.mode(proj) === 3) this.pop(proj, true);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) this.dust(proj.Center, i % 2 ? 41 : 113, Rand.NextFloat(-2, 2), Rand.NextFloat(-2.5, 1), 1);
    }

    dust(pos, type, vx, vy, scale) {
        const d = Terraria.Dust.NewDustPerfect(pos, type, Vector2.new(vx, vy), 0, Color.White, scale);
        d.noGravity = true;
    }

    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), age = proj.localAI.get_Item(0), fade = (255 - proj.alpha) / 255;
            if (mode === 3) {
                // a spinning cap flicked off the shaft
                const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
                drawGlow(proj.Center.X, proj.Center.Y, 11, glow(60, 120, 255, 0.4));
                EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                    Color.White, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 0.85, Modules.Effects.SpriteEffects.None, 0);
                return false;
            }
        if (mode === 1) {
                const pulse = 0.8 + 0.2 * Math.sin(age * 0.2);
                drawGlow(proj.Center.X, proj.Center.Y, 12 * pulse, glow(50, 110, 255, 0.45 * fade));
                drawGlow(proj.Center.X, proj.Center.Y, 4 * pulse, glow(200, 230, 255, 0.8 * fade));
                return false;
            }
            // grows in, then swells just before popping
            const popAt = mode === 0 ? 45 : Math.round(proj.ai.get_Item(0)) + 16;
            const left = popAt - age;
            if (mode === 2 && age < popAt - 16) return false;
            const grow = Math.min(1, (16 - Math.max(0, left - (popAt - 16))) / 8);
            const swell = left < 6 ? 1 + 0.06 * (6 - left) : 1;
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            drawGlow(proj.Center.X, proj.Center.Y, 12 * swell, glow(60, 120, 255, 0.4));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y + tex.Height / 2 - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.White, Math.sin(age * 0.5) * 0.08, Vector2.new(tex.Width / 2, tex.Height), Math.max(0.1, grow) * swell, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
