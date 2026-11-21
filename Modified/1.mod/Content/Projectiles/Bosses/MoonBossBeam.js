import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { moonBeamPose, moonBossBeamHit } from './../../NPCs/Bosses/SailorMoonBoss.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare } from './../../Sticks/StickFX.js';
import { dust } from './../../Sticks/StickKit.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const DUST_PINK = 242;

function pose(p) {
    const a = new ProjAI(p, false);
    return moonBeamPose(Math.round(a[0]), Math.round(a[1]));
}

function intersects(p, r) {
    const pad = 22, xmin = r.X - pad, xmax = r.X + r.Width + pad, ymin = r.Y - pad, ymax = r.Y + r.Height + pad;
    const dx = p.x1 - p.x0, dy = p.y1 - p.y0;
    let lo = 0, hi = 1;
    for (const [d, q] of [[-dx, p.x0 - xmin], [dx, xmax - p.x0], [-dy, p.y0 - ymin], [dy, ymax - p.y0]]) {
        if (Math.abs(d) < 0.00001) { if (q < 0) return false; }
        else {
            const a = q / d;
            if (d < 0) lo = Math.max(lo, a);
            else hi = Math.min(hi, a);
            if (lo > hi) return false;
        }
    }
    return true;
}

export class MoonBossBeam extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 1300; p.hostile = true; p.friendly = false; p.penetrate = -1;
        p.timeLeft = 105; p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }

    AI(proj) {
        const p = pose(proj);
        if (!p) { proj.Kill(); return; }
        proj.Center = Vector2.new(p.x0, p.y0);
        proj.velocity = Vector2.new(0, 0);
        if (p.active && p.clock % 2 === 0 && Main.netMode !== 2) {
            try { dust(p.x1, p.y1, DUST_PINK, (Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4.5, 1.2, true); } catch (e) { }
        }
    }

    CanDamage(proj) { const p = pose(proj); return !!p && p.active && p.length > 0 && !!fxTexture('BeamBody'); }
    Colliding(proj, myRect, targetRect) { const p = pose(proj); return !!p && p.active && p.length > 0 && intersects(p, targetRect); }

    OnHitPlayer(proj, player) {
        const p = pose(proj);
        if (!p || !p.active || !p.length) return;
        player.AddBuff(Terraria.ID.BuffID.Confused, 75, false);
        const a = new ProjAI(proj, false);
        moonBossBeamHit(Math.round(a[0]), Math.round(a[1]));
    }

    PreDraw(proj, lightColor) {
        const p = pose(proj), body = fxTexture('BeamBody');
        if (!p || !body || !p.length) return false;
        const a = p.angle, L = p.length;
        if (!p.active) {
            const locked = p.locked;
            const pulse = locked ? (0.45 + Math.sin(p.clock * 0.9) * 0.25) : Math.min(0.4, p.clock / 75);
            drawFX(body, p.x0, p.y0, glow(255, 120, 195, pulse), a, 0, body.Height / 2, L / body.Width, locked ? 0.24 : 0.14);
            if (locked) {
                drawFX(body, p.x0, p.y0, glow(255, 255, 255, pulse * 0.7), a, 0, body.Height / 2, L / body.Width, 0.08);
            }
            drawGlow(p.x0, p.y0, 14 + (p.clock / 44) * 18, glow(255, 175, 225, 0.65));
        } else {
            const age = p.clock - 44;
            const fade = p.clock <= 70 ? 1 : Math.max(0, (82 - p.clock) / 12);
            const breath = (1 + Math.sin(age * 0.6) * 0.1) * fade;
            drawFX(body, p.x0, p.y0, glow(255, 120, 190, 0.58 * fade), a, 0, body.Height / 2, L / body.Width, 2.0 * breath);
            drawFX(body, p.x0, p.y0, glow(255, 200, 230, 0.65 * fade), a, 0, body.Height / 2, L / body.Width, 1.05 * breath);
            drawFX(body, p.x0, p.y0, glow(255, 255, 255, 0.88 * fade), a, 0, body.Height / 2, L / body.Width, 0.36 * breath);
            const ring = fxTexture('Ring'), cres = fxTexture('Crescent'), ux = Math.cos(a), uy = Math.sin(a);
            if (ring) {
                for (let i = 0; i < 6; i++) {
                    const d = (age * 10 + i * L / 6) % L, sc = 0.18 + 0.25 * d / L;
                    drawFX(ring, p.x0 + ux * d, p.y0 + uy * d, glow(255, 170, 215, 0.55 * fade * (1 - d / L * 0.5)), a, ring.Width / 2, ring.Height / 2, sc * 0.25, sc * breath);
                }
            }
            if (cres) {
                for (let i = 0; i < 4; i++) {
                    const d = (age * 7 + i * L / 4) % L, sw = Math.sin(age * 0.25 + i * 1.6) * 18;
                    drawFX(cres, p.x0 + ux * d - uy * sw, p.y0 + uy * d + ux * sw, glow(255, 220, 110, 0.78 * fade), a + age * 0.1 + i, cres.Width / 2, cres.Height / 2, 0.35, 0.35);
                }
            }
            drawGlow(p.x0, p.y0, 36 * breath, glow(255, 200, 230, 0.75 * fade));
            drawFlare(p.x0, p.y0, 1.45 * fade, glow(255, 255, 255, 0.85 * fade), age * 0.08);
            drawGlow(p.x1, p.y1, 26 * breath, glow(255, 160, 220, 0.7 * fade));
        }
        return false;
    }
}
