import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { gokuKamePose } from './../../NPCs/Bosses/KidGokuBoss.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { dust } from './../../Sticks/StickKit.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const DUST_BLUE = 59;
const trails = new Map();

function kamePose(proj) {
    const ai = new ProjAI(proj, false);
    if (Math.round(ai[1]) !== 1) return null;
    return gokuKamePose(Math.round(ai[0]), Math.round(ai[2]));
}

function segmentHitsRect(p, r, pad = 26) {
    const xmin = r.X - pad, xmax = r.X + r.Width + pad;
    const ymin = r.Y - pad, ymax = r.Y + r.Height + pad;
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

// ai1 = 0: upgraded glowing Ki Blast (ai0 = 0 small, 1 big)
// ai1 = 1: Kid Goku's Phase-2 Kamehameha beam (ai0 = npc.whoAmI, ai2 = serial)
export class GokuKiBlast extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = 18; p.height = 18; p.friendly = false; p.hostile = true;
        p.penetrate = 1; p.timeLeft = 120; p.aiStyle = 0;
        p.tileCollide = true; p.ignoreWater = true;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj, false);
        const isKame = Math.round(ai[1]) === 1;
        if (isKame) {
            if (proj.width !== 1400) {
                proj.width = 1400; proj.height = 1400;
                proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 100;
            }
            const kp = gokuKamePose(Math.round(ai[0]), Math.round(ai[2]));
            if (!kp) { proj.Kill(); return; }
            proj.Center = Vector2.new(kp.x0, kp.y0);
            proj.velocity = Vector2.new(0, 0);
            if (kp.active && kp.clock % 2 === 0 && Main.netMode !== 2) {
                try { dust(kp.x1, kp.y1, DUST_BLUE, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 1.4, true); } catch (e) { }
            }
            return;
        }

        const big = ai[0] > 0;
        if (big && proj.scale < 1.25) proj.scale = 1.35;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        let t = trails.get(proj.whoAmI);
        if (!t) { t = []; trails.set(proj.whoAmI, t); }
        t.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (t.length > (big ? 11 : 8)) t.shift();
        if (proj.timeLeft % 3 === 0 && Main.netMode !== 2) {
            try { dust(proj.Center.X, proj.Center.Y, DUST_BLUE, -proj.velocity.X * 0.15, -proj.velocity.Y * 0.15, big ? 1.1 : 0.85, true); } catch (e) { }
        }
    }

    CanDamage(proj) {
        const kp = kamePose(proj);
        if (kp) return kp.active && kp.length > 0;
        return Math.round(new ProjAI(proj, false)[1]) !== 1;
    }

    Colliding(proj, myRect, targetRect) {
        const kp = kamePose(proj);
        if (kp) return kp.active && kp.length > 0 && segmentHitsRect(kp, targetRect, 26);
        return null;
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Math.round(new ProjAI(proj, false)[1]) !== 1 && Main.netMode !== 2) {
            for (let i = 0; i < 6; i++) {
                const a = Math.random() * Math.PI * 2;
                try { dust(proj.Center.X, proj.Center.Y, DUST_BLUE, Math.cos(a) * 3, Math.sin(a) * 3, 1.0, true); } catch (e) { break; }
            }
        }
    }

    PreDraw(proj) {
        const ai = new ProjAI(proj, false);
        if (Math.round(ai[1]) === 1) {
            const kp = gokuKamePose(Math.round(ai[0]), Math.round(ai[2]));
            const body = fxTexture('BeamBody');
            if (!kp || !body) return false;
            const a = kp.angle, L = kp.length;
            if (!kp.active) {
                const cf = kp.chargeFrac;
                const locked = kp.clock >= 34;
                // Growing Kamehameha palm sphere + warning sightline
                drawGlow(kp.x0, kp.y0, 12 + cf * 24, glow(70, 195, 255, 0.55 + cf * 0.35));
                drawFlare(kp.x0, kp.y0, 0.5 + cf * 1.1, glow(210, 245, 255, 0.9), kp.clock * 0.12);
                if (L > 0) {
                    const lineA = locked ? (0.45 + Math.sin(kp.clock * 0.8) * 0.25) : 0.22 * cf;
                    drawFX(body, kp.x0, kp.y0, glow(100, 220, 255, lineA), a, 0, body.Height / 2, L / body.Width, locked ? 0.22 : 0.12);
                }
            } else if (L > 0) {
                const age = kp.clock - 46;
                const pulse = (1 + Math.sin(age * 0.65) * 0.12) * kp.fade;
                drawFX(body, kp.x0, kp.y0, glow(45, 165, 255, 0.6 * kp.fade), a, 0, body.Height / 2, L / body.Width, 2.35 * pulse);
                drawFX(body, kp.x0, kp.y0, glow(145, 235, 255, 0.72 * kp.fade), a, 0, body.Height / 2, L / body.Width, 1.3 * pulse);
                drawFX(body, kp.x0, kp.y0, glow(255, 255, 255, 0.92 * kp.fade), a, 0, body.Height / 2, L / body.Width, 0.45 * pulse);
                const ring = fxTexture('Ring'), ux = Math.cos(a), uy = Math.sin(a);
                if (ring) {
                    for (let i = 0; i < 6; i++) {
                        const d = (age * 14 + i * L / 6) % L;
                        const sc = 0.25 + 0.32 * (d / L);
                        drawFX(ring, kp.x0 + ux * d, kp.y0 + uy * d, glow(130, 225, 255, 0.6 * kp.fade), a, ring.Width / 2, ring.Height / 2, sc * 0.28, sc * 1.15 * pulse);
                    }
                }
                drawGlow(kp.x0, kp.y0, 42 * pulse, glow(110, 220, 255, 0.85 * kp.fade));
                drawFlare(kp.x0, kp.y0, 1.7 * pulse, glow(255, 255, 255, 0.95 * kp.fade), age * 0.1);
                drawGlow(kp.x1, kp.y1, 30 * pulse, glow(110, 220, 255, 0.75 * kp.fade));
            }
            return false;
        }

        // Standard Ki Blast: comet ribbon + hot glowing core
        try {
            const body = fxTexture('BeamBody');
            const t = trails.get(proj.whoAmI) || [];
            const big = ai[0] > 0;
            const sc = big ? 1.35 : 0.95;
            if (body && t.length > 1) {
                for (let i = 1; i < t.length; i++) {
                    const A = t[i - 1], B = t[i], f = i / (t.length - 1);
                    const len = Math.hypot(B.X - A.X, B.Y - A.Y);
                    if (len < 0.5) continue;
                    const ang = Math.atan2(B.Y - A.Y, B.X - A.X);
                    drawFX(body, A.X, A.Y, glow(65, 195, 255, 0.55 * f), ang, 0, body.Height / 2, (len + 1) / body.Width, 0.68 * sc * f);
                    drawFX(body, A.X, A.Y, glow(225, 250, 255, 0.5 * f), ang, 0, body.Height / 2, (len + 1) / body.Width, 0.24 * sc * f);
                }
            }
            drawGlow(proj.Center.X, proj.Center.Y, 17 * sc, glow(75, 195, 255, 0.78));
            drawFlare(proj.Center.X, proj.Center.Y, 0.65 * sc, glow(255, 255, 255, 0.92), proj.rotation);
            return false;
        } catch (e) { return true; }
    }
}
