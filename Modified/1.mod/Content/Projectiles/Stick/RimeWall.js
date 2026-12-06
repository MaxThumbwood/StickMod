import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC, NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { buff } from './../../Sticks/StickKit.js';
import { hostileProjectiles, nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { addChill } from './Frost.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const LIFE = 300, EVERY = 12, W = 32, H = 96;

// Permafrost "Rime Wall" — uncached projectile blocking (hostileProjectiles(0) = zero leaks!),
// fires counter FrostBoltSword shards when absorbing shots, and chills/freezes foes in a glacial aura without knocking them out of range!
export class RimeWall extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = W; p.height = H; p.friendly = false; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    OnKill(proj) {
        if (Main.netMode === 2) return;
        Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, -0.2, 0.65);
        for (let i = 0; i < 12; i++) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X, proj.Center.Y + Rand.NextFloat(-H / 2, H / 2)), 80, Vector2.new(Rand.NextFloat(-3.5, 3.5), Rand.NextFloat(-3.5, 1)), 0, Color.White, 1.15);
            d.noGravity = false;
        }
    }
    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], player = Main.player[proj.owner];
        proj.velocity = Vector2.new(0, 0);
        const x0 = proj.position.X - 6, y0 = proj.position.Y - 4;
        const wPad = W + 12, hPad = H + 8;
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.16, 0.36, 0.56);

        // Uncached hostileProjectiles(0) so fast enemy shots NEVER slip through!
        for (const i of hostileProjectiles(0)) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile || p.friendly) continue;
            if (p.position.X > x0 + wPad || p.position.X + p.width < x0 || p.position.Y > y0 + hPad || p.position.Y + p.height < y0) continue;
            const px = p.Center.X, py = p.Center.Y;
            try { p.Kill(); } catch (_) { p.active = false; }
            sparkle(px, py, Color.new(165, 235, 255, 0), 1.1, 0, 0, 14);
            for (let j = 0; j < 4; j++) Terraria.Dust.NewDustPerfect(Vector2.new(px, py), 80, Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5)), 0, Color.White, 1.05);
            // Fire a counter FrostBoltSword shard at the nearest enemy!
            if (proj.owner === Main.myPlayer) {
                const target = nearestTo(px, py, 560);
                if (target) {
                    const a = Math.atan2(target.Center.Y - py, target.Center.X - px);
                    NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(px, py),
                        Vector2.new(Math.cos(a) * 12, Math.sin(a) * 12), ProjectileID.FrostBoltSword,
                        Math.max(1, Math.round(proj.damage * 1.4)), 3, proj.owner, 0, 0, 0, null);
                }
            }
        }

        // Cryo aura cuts & chills enemies near the wall every 12 ticks (without pushing them out of range!)
        if (proj.owner !== Main.myPlayer || age % EVERY !== 1) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const np = n.position, nw = n.width, nh = n.height;
            if (np.X > x0 + wPad + 18 || np.X + nw < x0 - 18 || np.Y > y0 + hPad + 10 || np.Y + nh < y0 - 10) continue;
            const side = n.Center.X >= proj.Center.X ? 1 : -1;
            try { strikeNPC(player, n, proj.damage, 1.5, side, true); } catch (_) { }
            buff(n, BuffID.Frostburn2, 180);
            if (addChill(n, 28)) this.freeze(proj, n);
        }
    }
    freeze(proj, n) {
        try {
            NewProjectileRaw(proj.GetProjectileSource_FromThis(), n.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('FrostMark'), 0, 0, proj.owner, n.whoAmI, 0, 0, null);
        } catch (_) { }
    }
    PreDraw(proj) {
        try {
            const age = new ProjAI(proj, true)[0], tex = fxTexture('IceWall');
            if (!tex) return false;
            const rise = Math.min(1, age / 7), fade = Math.min(1, (LIFE - age) / 20);
            const c = proj.Center, bottom = c.Y + H / 2;
            drawFX(tex, c.X, bottom, Color.Multiply(Color.new(230, 248, 255, 235), fade), 0, tex.Width / 2, tex.Height, W / tex.Width * 1.25, H / tex.Height * rise);
            drawFX(tex, c.X, bottom, glow(125, 205, 255, 0.34 * fade), 0, tex.Width / 2, tex.Height, W / tex.Width * 1.55, H / tex.Height * rise * 1.05);
        } catch (_) { }
        return false;
    }
}
