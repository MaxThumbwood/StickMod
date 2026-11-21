import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const trails = new Map();

// Orichalcum petal: flutters along its path (side-to-side wobble, spinning), cutting through 3 enemies.
// ai0 = flutter phase, ai1 = 1 for a Full Bloom spiral petal (curls outward).
export class OrichalcumPetal extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.timeLeft = 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const t = lai[0];
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        const sp = Math.hypot(vx, vy) || 1;
        if (ai[1] === 1) {
            // curl: rotate the heading a little each tick, slowing down
            const turn = 0.07, c = Math.cos(turn), s = Math.sin(turn);
            const nx = vx * c - vy * s, ny = vx * s + vy * c;
            vx = nx * 0.985; vy = ny * 0.985;
        } else {
            // flutter: sideways sway around the flight line
            const sway = Math.cos(t * 0.35 + ai[0]) * 0.9;
            vx += -vy / sp * sway * 0.35; vy += vx / sp * sway * 0.35;
            const k = 13 / (Math.hypot(vx, vy) || 1);
            vx *= k; vy *= k;
        }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation = Math.atan2(vy, vx) + Math.sin(t * 0.4 + ai[0]) * 0.6;
        if (proj.timeLeft < 12) proj.alpha = Math.min(255, proj.alpha + 21);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 6) tr.shift();
        AddLight(proj.Center, 0.5, 0.15, 0.4);
        if (Rand.Next(0, 6) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 242, Vector2.new(0, 0), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        for (let i = 0; i < 3; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 166, Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 0.5)), 0, Color.White, 0.9);
            d.noGravity = false;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const f = (255 - proj.alpha) / 255;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length; i++) {
                const k = (i + 1) / tr.length;
                drawGlow(tr[i].X, tr[i].Y, 3 + 5 * k, glow(255, 90, 200, 0.3 * k * f));
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const v = Math.round(255 * f);
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.new(v, v, v, v), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
