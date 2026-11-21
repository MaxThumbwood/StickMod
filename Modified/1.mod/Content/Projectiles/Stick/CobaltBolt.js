import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const trails = new Map();

// Cobalt needle (Cobalt Quarter Stick "Needle Storm"): very fast, pierces 3 enemies,
// leaves a thin blue streak. ai0 = launch delay in ticks (needles leave one after another).
export class CobaltBolt extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.timeLeft = 70;
        this.Projectile.extraUpdates = 1;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        if (lai[0] === 0) { lai[0] = 1; lai[1] = proj.velocity.X; lai[2] = proj.velocity.Y; }
        if (ai[0] > 0) {          // waiting in the launcher: hold still, invisible
            ai[0] = ai[0] - 0.5;  // extraUpdates: 2 updates per tick
            proj.velocity = Vector2.new(0, 0);
            proj.friendly = false;
            proj.alpha = 255;
            return;
        }
        if (proj.alpha === 255) {
            proj.alpha = 0; proj.friendly = true;
            proj.velocity = Vector2.new(lai[1], lai[2]);
        }
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 10) tr.shift();
        AddLight(proj.Center, 0.1, 0.3, 0.8);
        if (Rand.Next(0, 5) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 59, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 48 : 59, Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5)), 0, Color.White, 1);
            d.noGravity = i % 2 === 0;
        }
    }

    PreDraw(proj, lightColor) {
        if (proj.alpha === 255) return false;
        try {
            const tr = trails.get(proj.whoAmI) ?? [];
            const ray = fxTexture('Ray');
            // streak: from the needle back to the oldest trail point
            if (ray && tr.length > 1) {
                const o = tr[0], x = proj.Center.X, y = proj.Center.Y;
                const len = Math.hypot(x - o.X, y - o.Y), a = Math.atan2(o.Y - y, o.X - x);
                drawFX(ray, x, y, glow(40, 120, 255, 0.8), a, 0, ray.Height / 2, len / ray.Width, 0.45);
                drawFX(ray, x, y, glow(200, 240, 255, 0.8), a, 0, ray.Height / 2, len * 0.6 / ray.Width, 0.15);
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.White, proj.rotation, Vector2.new(tex.Width * 0.75, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
