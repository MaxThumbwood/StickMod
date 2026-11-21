import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ProjAI } from './../../TL/ProjAI.js';
import { drawFX, drawFlare, glow, sparkle } from './StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map(); // proj -> [{X, Y, r}]

/**
 * Stick class - shared energy-wave projectile (crescent sword beams) for the newer sticks.
 * ai0 = size, ai1 = mode (subclass defined), ai2 = free.  localAI0 = initialised, localAI1 = age.
 * Subclasses set the colours / dust and override WaveInit / WaveAI / WaveHit / WaveKill.
 */
export class StickWave extends ModProjectile {
    Outer = [255, 200, 70];
    Mid = [255, 240, 160];
    Core = [255, 255, 240];
    Light = [0.8, 0.7, 0.3];
    Dusts = [228];
    Thin = 1;          // >1 stretches the beam into a lance
    TrailLength = 10;

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 24;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.timeLeft = 50;
        this.Projectile.extraUpdates = 1;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    thin(proj) { return this.Thin; }
    size(proj) { return proj.ai.get_Item(0) > 0 ? proj.ai.get_Item(0) : 1; }
    mode(proj) { return Math.round(proj.ai.get_Item(1)); }
    age(proj) { return proj.localAI.get_Item(1); }

    WaveInit(proj, size, mode) { }
    WaveAI(proj, age) { }
    WaveHit(proj, npc) { }
    WaveKill(proj) { }
    // colours can depend on the mode
    colors(proj) { return { outer: this.Outer, mid: this.Mid, core: this.Core }; }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        const size = this.size(proj), mode = this.mode(proj);
        if (lai[0] === 0) {
            lai[0] = 1;
            const s = Math.max(8, Math.round(24 * size));
            const cx = proj.Center.X, cy = proj.Center.Y;
            proj.width = proj.height = s;
            proj.position = Vector2.new(cx - s / 2, cy - s / 2);
            proj.scale = size;
            this.WaveInit(proj, size, mode);
        }
        lai[1] = lai[1] + 1;
        this.WaveAI(proj, lai[1]);
        if (!proj.active) return;
        const v = proj.velocity;
        if (v.X !== 0 || v.Y !== 0) proj.rotation = Math.atan2(v.Y, v.X);
        if (proj.timeLeft < 14) proj.alpha = Math.min(255, proj.alpha + 18);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y, r: proj.rotation });
        if (tr.length > this.TrailLength) tr.shift();
        AddLight(proj.Center, this.Light[0] * size, this.Light[1] * size, this.Light[2] * size);
        if (Main.netMode !== 2 && lai[1] % 2 === 0) {
            const off = Rand.NextFloat(-14, 14) * size;
            const x = proj.Center.X - Math.sin(proj.rotation) * off, y = proj.Center.Y + Math.cos(proj.rotation) * off;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), this.Dusts[Rand.Next(0, this.Dusts.length)],
                Vector2.new(v.X * 0.2, v.Y * 0.2), 0, Color.White, 1.1 * Math.min(1.6, size));
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) {
        this.WaveHit(proj, npc);
        if (Main.netMode === 2) return;
        const c = this.colors(proj).core;
        sparkle(npc.Center.X, npc.Center.Y, Color.new(c[0], c[1], c[2], 0), 1.2, 0, 0, 25);
    }

    OnKill(proj, timeLeft) {
        trails.delete(proj.whoAmI);
        this.WaveKill(proj);
        if (Main.netMode === 2) return;
        const size = this.size(proj);
        const n = Math.round(10 * Math.min(2, size));
        for (let i = 0; i < n; i++) {
            const a = Rand.NextFloat(0, Math.PI * 2), s = Rand.NextFloat(1, 3.5) * Math.min(1.6, size);
            const d = Terraria.Dust.NewDustPerfect(proj.Center, this.Dusts[i % this.Dusts.length], Vector2.new(Math.cos(a) * s, Math.sin(a) * s), 0, Color.White, 1.3);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const C = this.colors(proj);
            const age = this.age(proj);
            const ox = texture.Width / 2, oy = texture.Height / 2;
            const fade = ((255 - proj.alpha) / 255) * Math.min(1, age / 4);
            const pulse = 1 + 0.06 * Math.sin(age * 0.5);
            const thin = this.thin(proj);
            const sx = proj.scale * thin * pulse, sy = proj.scale / Math.sqrt(thin) * pulse;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) {
                const p = tr[i], k = (i + 1) / tr.length;
                drawFX(texture, p.X, p.Y, glow(...C.outer, 0.4 * k * fade), p.r, ox, oy, sx * (0.7 + 0.3 * k), sy * (0.7 + 0.3 * k));
            }
            const x = proj.Center.X, y = proj.Center.Y, r = proj.rotation;
            drawFX(texture, x, y, glow(...C.outer, fade), r, ox, oy, sx * 1.15, sy * 1.2);
            drawFX(texture, x, y, glow(...C.mid, 0.6 * fade), r, ox, oy, sx * 0.95, sy * 0.95);
            drawFX(texture, x, y, glow(...C.core, 0.85 * fade), r, ox - 3, oy, sx * 0.7, sy * 0.75);
            const lead = 16 * proj.scale * thin;
            drawFlare(x + Math.cos(r) * lead, y + Math.sin(r) * lead, 0.6 * Math.min(1.8, proj.scale) * pulse, glow(...C.core, 0.7 * fade), r);
            this.WaveDraw(proj, fade);
            return false;
        } catch (e) {
            return true;
        }
    }
    WaveDraw(proj, fade) { }
}
