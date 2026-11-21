import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const trails = new Map();

// Lost soul torn out by the Ghost Stick: drifts for ai0 ticks, then hunts the nearest enemy (through walls).
export class SoulWisp extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 14;
        this.Projectile.friendly = false;   // hits are done manually (always lands)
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
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (lai[0] < ai[0]) { vx *= 0.93; vy *= 0.93; }
        else {
            // home in
            let best = null, bd = 520 * 520;
            for (const idx of hostileNPCs()) {
                const n = Main.npc[idx];
                if (!n || !n.active || n.dontTakeDamage || n.lifeMax <= 5 || n.life <= 0) continue;
                const dx = n.Center.X - proj.Center.X, dy = n.Center.Y - proj.Center.Y, d = dx * dx + dy * dy;
                if (d < bd) { bd = d; best = n; }
            }
            const speed = 10;
            if (best) {
                const dx = best.Center.X - proj.Center.X, dy = best.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                vx += (dx / d * speed - vx) * 0.12; vy += (dy / d * speed - vy) * 0.12;
            } else { vx *= 0.97; vy = vy * 0.97 - 0.03; }
        }
        proj.velocity = Vector2.new(vx, vy);
        if (proj.owner === Main.myPlayer && lai[0] >= 4) {
            const c = proj.Center, pts = [{ X: c.X, Y: c.Y }, { X: c.X + vx, Y: c.Y + vy }];
            for (const idx of hostileNPCs()) {
                const n = Main.npc[idx];
                if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || (n.lifeMax <= 5 && n.damage <= 0)) continue;
                if (!polylineHitsRect(pts, 9, n.position.X, n.position.Y, n.width, n.height)) continue;
                try { strikeNPC(Main.player[proj.owner], n, proj.damage, proj.knockBack, vx >= 0 ? 1 : -1); } catch (e) { tl.log('[Stick] soul hit failed: ' + e); }
                proj.Kill();
                return;
            }
        }
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 8) tr.shift();
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.1, 0.35, 0.6);
        if (Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 180, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        for (let i = 0; i < 8; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 180, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.2);
            d.noGravity = true;
        }
    }

    PreDraw(proj) {
        try {
            const fade = (255 - proj.alpha) / 255;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length; i++) {
                const k = (i + 1) / tr.length;
                drawGlow(tr[i].X, tr[i].Y, 4 + 7 * k, glow(50, 140, 255, 0.5 * k * fade));
            }
            drawGlow(proj.Center.X, proj.Center.Y, 13, glow(70, 170, 255, 0.8 * fade));
            drawGlow(proj.Center.X, proj.Center.Y, 5, glow(235, 250, 255, fade));
        } catch (e) { }
        return false;
    }
}
