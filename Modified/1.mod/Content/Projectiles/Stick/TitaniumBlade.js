import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const trails = new Map();

// Titanium shard launched by "Shard Storm": spins up for a moment, then flies straight and pierces 2.
export class TitaniumBlade extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.timeLeft = 75;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const t = lai[0];
        const a = Math.atan2(proj.velocity.Y, proj.velocity.X);
        // a quick flip-spin as it leaves the orbit, then points straight
        proj.rotation = t < 10 ? a + (10 - t) * 0.6 : a;
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 7) tr.shift();
        AddLight(proj.Center, 0.35, 0.4, 0.5);
        if (Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 279, Vector2.new(0, 0), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 146 : 279, Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5)), 0, Color.White, 1);
            d.noGravity = i % 2 === 0;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tr = trails.get(proj.whoAmI) ?? [];
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            // silver afterimages
            for (let i = 0; i < tr.length - 1; i++) {
                const k = (i + 1) / tr.length;
                drawFX(tex, tr[i].X, tr[i].Y, glow(150, 170, 220, 0.35 * k), proj.rotation, tex.Width / 2, tex.Height / 2, 1, 1);
            }
            drawGlow(proj.Center.X, proj.Center.Y, 10, glow(140, 180, 255, 0.35));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.White, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
