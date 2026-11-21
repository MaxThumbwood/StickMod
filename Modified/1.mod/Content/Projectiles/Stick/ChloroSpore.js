import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const trails = new Map();

// Chlorophyte Stick projectile. ai1 = mode:
//   0 spore - a glowing chlorophyte spore that drifts, then slowly homes (like the Chlorophyte Saber's)
//   1 leaf  - a razor leaf from the Verdant Bloom; fast and homing
// Poisons on hit.
export class ChloroSpore extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 180;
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
        const age = lai[0], leaf = Math.round(ai[1]) === 1;
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        const wait = leaf ? 8 : 24, speed = leaf ? 13 : 6, turn = leaf ? 0.12 : 0.05;
        if (age === 1 && leaf) proj.timeLeft = 120;
        if (age < wait) { vx *= leaf ? 0.95 : 0.92; vy *= leaf ? 0.95 : 0.92; if (!leaf) vy -= 0.02; }
        else {
            const t = nearestNPC(proj.Center.X, proj.Center.Y, leaf ? 600 : 360);
            if (t) {
                const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                vx += (dx / d * speed - vx) * turn; vy += (dy / d * speed - vy) * turn;
            } else if (!leaf) { vx = vx * 0.96 + Math.sin(age * 0.07) * 0.05; vy = vy * 0.96 + Math.cos(age * 0.05) * 0.04; }
        }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation = leaf ? Math.atan2(vy, vx) : proj.rotation + 0.05;
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > (leaf ? 8 : 5)) tr.shift();
        AddLight(proj.Center, 0.15, 0.6, 0.2);
        if (Main.netMode !== 2 && Rand.Next(0, leaf ? 3 : 6) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 2) ? 157 : 107, Vector2.new(0, 0), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) { try { npc.AddBuff(BuffID.Poisoned, 240, false); } catch (e) { } }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 157 : 61, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const leaf = Math.round(proj.ai.get_Item(1)) === 1;
            const fade = (255 - proj.alpha) / 255;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) {
                const k = (i + 1) / tr.length;
                drawGlow(tr[i].X, tr[i].Y, (leaf ? 5 : 7) * k, glow(60, 220, 70, 0.4 * k * fade));
            }
            const pulse = 0.85 + 0.15 * Math.sin(proj.localAI.get_Item(0) * 0.3);
            if (!leaf) {
                drawGlow(proj.Center.X, proj.Center.Y, 11 * pulse, glow(70, 230, 80, 0.6 * fade));
                drawGlow(proj.Center.X, proj.Center.Y, 4.5 * pulse, glow(220, 255, 190, 0.9 * fade));
                const hex = fxTexture('Hex');
                if (hex) drawFX(hex, proj.Center.X, proj.Center.Y, glow(120, 255, 120, 0.5 * fade), proj.rotation, hex.Width / 2, hex.Height / 2, 0.9 * pulse, 0.9 * pulse);
                return false;
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            drawGlow(proj.Center.X, proj.Center.Y, 10, glow(60, 220, 70, 0.4 * fade));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.Multiply(Color.White, fade), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
