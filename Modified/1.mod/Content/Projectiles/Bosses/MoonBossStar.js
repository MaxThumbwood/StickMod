import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Vector2 } = Modules;
const { Main } = Terraria;

// ai0 = 0: Charged Moon Crescent
// ai0 = 1: Small Moon Crescent
// ai0 = 2: Moon Tiara Action (curving boomerang golden disc; ai1 = boss npc index, ai2 = curve sign)
// ai0 = 3: Silver Crystal Star Orb (expanding glowing starlight rosette petal)
export class MoonBossStar extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 26; p.friendly = false; p.hostile = true;
        p.penetrate = 3; p.timeLeft = 140; p.aiStyle = 0; p.tileCollide = true; p.ignoreWater = true;
    }

    AI(p) {
        const ai = new ProjAI(p, false);
        const mode = Math.round(ai[0]);

        // Moon Tiara Action: curves gracefully inward, slows at apex, then boomerangs back to Sailor Moon!
        if (mode === 2) {
            if (p.tileCollide) { p.tileCollide = false; p.penetrate = -1; p.timeLeft = 115; }
            const age = 115 - p.timeLeft;
            const curveSign = ai[2] >= 0 ? 1 : -1;
            const bossId = Math.round(ai[1]);
            const boss = bossId >= 0 && bossId < Main.maxNPCs ? Main.npc[bossId] : null;
            if (age < 42) {
                // Smooth lateral curve bending inward toward the player's corridor
                const a = Math.atan2(p.velocity.Y, p.velocity.X) + curveSign * 0.032;
                const sp = Math.max(6.5, Math.hypot(p.velocity.X, p.velocity.Y) * 0.99);
                p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
            } else if (boss && boss.active) {
                const dx = boss.Center.X - p.Center.X, dy = boss.Center.Y - p.Center.Y;
                const d = Math.hypot(dx, dy);
                if (d < 28 && age > 55) { p.Kill(); return; }
                const sp = Math.min(13.5, 5 + (age - 42) * 0.22);
                const tx = (dx / Math.max(1, d)) * sp, ty = (dy / Math.max(1, d)) * sp;
                p.velocity = Vector2.new(p.velocity.X * 0.88 + tx * 0.12, p.velocity.Y * 0.88 + ty * 0.12);
            }
            p.rotation += 0.38 * curveSign;
            if (age % 2 === 0) sparkle(p.Center.X, p.Center.Y, Color.new(255, 225, 105, 0), 0.85, -p.velocity.X * 0.12, -p.velocity.Y * 0.12, 20);
            return;
        }

        // Silver Crystal Star Orb: gentle outward expansion with subtle spiral drift
        if (mode === 3) {
            if (p.tileCollide) { p.tileCollide = false; p.penetrate = 1; p.timeLeft = 110; p.width = p.height = 18; }
            const age = 110 - p.timeLeft;
            const a = Math.atan2(p.velocity.Y, p.velocity.X) + (ai[1] ? 0.012 : -0.012);
            const sp = Math.hypot(p.velocity.X, p.velocity.Y) * (age < 25 ? 1.012 : 0.996);
            p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
            p.rotation += 0.14;
            if (age % 4 === 0) sparkle(p.Center.X, p.Center.Y, Color.new(255, 175, 235, 0), 0.65, 0, 0, 16);
            return;
        }

        // Standard small (1) & charged (0) Moon Crescents
        const small = mode === 1;
        const size = small ? 16 : 26;
        if (p.timeLeft > 75) p.timeLeft = small ? 68 : 75;
        if (p.width !== size || p.height !== size) {
            const c = p.Center; p.width = p.height = size; p.Center = c;
        }
        if (small) p.penetrate = 1;
        p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
        if (p.timeLeft % 2 === 0) {
            sparkle(p.Center.X - p.velocity.X, p.Center.Y - p.velocity.Y, Color.new(255, 150, 210, 0), 0.7, 0, 0, 20);
        }
    }

    PreDraw(p) {
        try {
            const ai = new ProjAI(p, false);
            const mode = Math.round(ai[0]);
            const x = p.Center.X, y = p.Center.Y;

            // Moon Tiara Action: blazing spinning golden ring + star flare
            if (mode === 2) {
                const ring = fxTexture('Ring'), cres = fxTexture('Crescent');
                const f = Math.min(1, p.timeLeft / 14);
                drawGlow(x, y, 28, glow(255, 215, 85, 0.55 * f));
                for (let i = 3; i >= 1; i--) {
                    const tx = x - p.velocity.X * i * 0.85, ty = y - p.velocity.Y * i * 0.85;
                    drawGlow(tx, ty, 16 - i * 3, glow(255, 195, 70, 0.22 * f * (4 - i)));
                }
                if (ring) {
                    drawFX(ring, x, y, glow(255, 225, 100, 0.95 * f), p.rotation, ring.Width / 2, ring.Height / 2, 0.36, 0.22);
                    drawFX(ring, x, y, glow(255, 255, 210, 0.85 * f), -p.rotation * 1.4, ring.Width / 2, ring.Height / 2, 0.24, 0.24);
                }
                if (cres) drawFX(cres, x, y, glow(255, 240, 140, 0.9 * f), p.rotation, cres.Width / 2, cres.Height / 2, 0.55, 0.55);
                drawFlare(x, y, 0.85 * f, glow(255, 250, 200, 0.9), p.rotation * 0.5);
                return false;
            }

            // Silver Crystal Star Orb: luminous pink-white star petal
            if (mode === 3) {
                const f = Math.min(1, p.timeLeft / 16);
                const pulse = 1 + Math.sin(p.timeLeft * 0.35) * 0.14;
                const alt = ai[1] > 0.5;
                drawGlow(x, y, 22 * pulse, glow(alt ? 255 : 220, alt ? 150 : 195, 255, 0.55 * f));
                drawFlare(x, y, 0.82 * pulse * f, glow(alt ? 255 : 255, alt ? 190 : 230, alt ? 230 : 150, 0.95 * f), p.rotation);
                drawFlare(x, y, 0.52 * pulse * f, glow(255, 255, 255, 0.95 * f), p.rotation + Math.PI / 4);
                return false;
            }

            // Moon Crescents
            const t = fxTexture('Crescent');
            if (!t) return true;
            const small = mode === 1;
            const f = Math.min(1, p.timeLeft / 10);
            const pulse = (small ? 0.65 : 1.05) * (1 + Math.sin((75 - p.timeLeft) * 0.45) * 0.08);
            for (let i = 3; i >= 1; i--) {
                drawFX(t, x - p.velocity.X * i * 0.7, y - p.velocity.Y * i * 0.7, glow(255, 140, 200, 0.18 * f * (4 - i)), p.rotation, t.Width / 2, t.Height / 2, 0.75 * pulse, 0.75 * pulse);
            }
            drawGlow(x, y, small ? 16 : 28, glow(255, 140, 200, 0.42 * f));
            drawFX(t, x, y, glow(255, 220, 110, f), p.rotation, t.Width / 2, t.Height / 2, 0.72 * pulse, 0.72 * pulse);
            drawFX(t, x, y, glow(255, 250, 230, 0.65 * f), p.rotation, t.Width / 2, t.Height / 2, 0.5 * pulse, 0.5 * pulse);
            return false;
        } catch (e) { return true; }
    }
}
