import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawGlow, drawFX, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const GROW = 40;

// Chlorophyte Stick "Verdant Bloom": a chlorophyte bulb sprouts, swells for 2/3s, then bursts into
// ai0 razor leaves (its damage each) that fly out in a ring.
export class ChloroBulb extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 24;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = GROW + 2;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        proj.velocity = Vector2.new(0, 0);
        const g = Math.min(1, age / GROW);
        AddLight(proj.Center, 0.2 * g, 0.9 * g, 0.25 * g);
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2), r = 50 - 30 * g;
            const x = proj.Center.X + Math.cos(a) * r, y = proj.Center.Y + Math.sin(a) * r;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), Rand.Next(0, 2) ? 157 : 2, Vector2.new((proj.Center.X - x) / 12, (proj.Center.Y - y) / 12), 0, Color.White, 1.1);
            d.noGravity = true;
        }
        if (age === 1 && Main.netMode !== 2) Effects.PlaySound(SoundID.Item17, proj.Center.X, proj.Center.Y, 1, -0.3, 0.7);
        if (age >= GROW) this.burst(proj);
    }

    burst(proj) {
        const n = Math.max(1, Math.round(proj.ai.get_Item(0) || 8));
        if (proj.owner === Main.myPlayer) {
            try {
                for (let i = 0; i < n; i++) {
                    const a = i / n * Math.PI * 2 - Math.PI / 2, sp = 9;
                    NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp),
                        ModProjectile.getTypeByName('ChloroSpore'), proj.damage, 3, proj.owner, 0, 1, 0, null);
                }
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                    ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, 120, 1, 8, null);
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                    ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, 70, 2, 8, null);
            } catch (e) { }
        }
        if (Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Grass, proj.Center.X, proj.Center.Y, 1, -0.2, 0.3);
            for (let i = 0; i < 6; i++) sparkle(proj.Center.X, proj.Center.Y, Color.new(170, 255, 140, 0), 1.5, Math.cos(i) * 3, Math.sin(i) * 3, 28);
        }
        proj.Kill();
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const age = proj.localAI.get_Item(0), g = Math.min(1, age / GROW);
            const throb = 1 + 0.08 * Math.sin(age * (0.3 + g * 0.6));
            const s = (0.3 + 1.3 * (1 - Math.pow(1 - g, 2))) * throb;
            drawGlow(proj.Center.X, proj.Center.Y, 30 * s, glow(60, 230, 70, 0.35 + 0.3 * g));
            const swirl = fxTexture('Swirl');
            if (swirl) drawFX(swirl, proj.Center.X, proj.Center.Y, glow(100, 255, 110, 0.3 * g), -age * 0.1, swirl.Width / 2, swirl.Height / 2, s * 1.2, s * 1.2);
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.White, Math.sin(age * 0.2) * 0.1, Vector2.new(tex.Width / 2, tex.Height / 2), s, Modules.Effects.SpriteEffects.None, 0);
            drawGlow(proj.Center.X, proj.Center.Y, 8 * s, glow(230, 255, 200, 0.4 * g));
        } catch (e) { return true; }
        return false;
    }
}
