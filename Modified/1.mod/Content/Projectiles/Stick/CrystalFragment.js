import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { bounceOffTiles, nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const TINTS = [[110, 200, 255], [255, 130, 220], [180, 130, 255]];
const DUST = [68, 69, 70];
const trails = new Map();
const chains = new Map(); // proj -> { target, last, hits }

// Crystallized Stick crystal.
//  ai0 = 0 "Refraction": ricochets enemy to enemy (ai1 hits, never the same enemy twice in a row;
//        with no one else around it loops back to the same enemy). Hits are done manually.
//  ai0 = 1 "Crystal Storm" shard: flies straight, bounces off walls ai1 times, pierces 2. ai2 = colour.
export class CrystalFragment extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 90;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); chains.delete(proj.whoAmI); }
    OnKill(proj) {
        trails.delete(proj.whoAmI); chains.delete(proj.whoAmI);
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, DUST[i % 3], Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        if (ai[0] === 0) this.ricochet(proj, ai, lai);
        else {
            const hit = bounceOffTiles(proj, 0.85);
            if (hit.x || hit.y) {
                ai[1] = ai[1] - 1;
                Effects.PlaySound(SoundID.Item10, proj.Center.X, proj.Center.Y, 1, 0.6, 0.3);
                if (ai[1] < 0) { proj.Kill(); return; }
            }
            if (proj.timeLeft > 50) proj.timeLeft = 50;
        }
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 8) tr.shift();
        if (proj.timeLeft < 10) proj.alpha = Math.min(255, proj.alpha + 25);
        const c = TINTS[Math.round(ai[0] === 0 ? lai[0] / 6 : ai[2]) % 3];
        AddLight(proj.Center, c[0] / 400, c[1] / 400, c[2] / 400);
    }

    ricochet(proj, ai, lai) {
        proj.friendly = false; // manual hits
        let ch = chains.get(proj.whoAmI);
        if (!ch) { ch = { target: -1, last: Math.round(ai[2]), hits: 0, wait: 8 }; chains.set(proj.whoAmI, ch); }
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (ch.wait > 0) { ch.wait--; vx *= 0.9; vy *= 0.9; proj.velocity = Vector2.new(vx, vy); return; }
        let t = ch.target >= 0 ? Main.npc[ch.target] : null;
        if (!t || !t.active || t.life <= 0) {
            t = nearestNPC(proj.Center.X, proj.Center.Y, 320, new Set([ch.last])) ?? nearestNPC(proj.Center.X, proj.Center.Y, 320);
            ch.target = t ? t.whoAmI : -1;
            if (!t) { if (proj.timeLeft > 15) proj.timeLeft = 15; return; }
        }
        const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
        const sp = 15;
        vx += (dx / d * sp - vx) * 0.35; vy += (dy / d * sp - vy) * 0.35;
        proj.velocity = Vector2.new(vx, vy);
        if (proj.owner !== Main.myPlayer) return;
        const p = proj.position;
        if (p.X + proj.width + vx < t.position.X || p.X + vx > t.position.X + t.width || p.Y + proj.height + vy < t.position.Y || p.Y + vy > t.position.Y + t.height) return;
        try { strikeNPC(Main.player[proj.owner], t, proj.damage, proj.knockBack, vx >= 0 ? 1 : -1); } catch (e) { }
        Effects.PlaySound(SoundID.Item27, t.Center.X, t.Center.Y, 1, 0.7, 0.35);
        for (let i = 0; i < 4; i++) {
            const q = Terraria.Dust.NewDustPerfect(t.Center, DUST[(i + ch.hits) % 3], Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            q.noGravity = true;
        }
        ch.hits++;
        ai[1] = ai[1] - 1;
        if (ai[1] <= 0) { proj.Kill(); return; }
        // bounce off: fling away, then pick the next enemy
        ch.last = t.whoAmI; ch.target = -1; ch.wait = 6;
        const a = Math.atan2(-dy, -dx) + Rand.NextFloat(-1, 1);
        proj.velocity = Vector2.new(Math.cos(a) * 8, Math.sin(a) * 8);
        proj.timeLeft = Math.max(proj.timeLeft, 45);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const f = (255 - proj.alpha) / 255;
            const tr = trails.get(proj.whoAmI) ?? [];
            const base = ai[0] === 0 ? Math.round(lai[0] / 6) : Math.round(ai[2]);
            // prismatic trail: each trail point takes the next colour
            for (let i = 0; i < tr.length; i++) {
                const k = (i + 1) / tr.length, c = TINTS[(base + i) % 3];
                drawGlow(tr[i].X, tr[i].Y, 2 + 5 * k, glow(c[0], c[1], c[2], 0.45 * k * f));
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const v = Math.round(255 * f);
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.new(v, v, v, v), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1.2, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
