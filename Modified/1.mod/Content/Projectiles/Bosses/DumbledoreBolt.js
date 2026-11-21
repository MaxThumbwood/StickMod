import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
import { dust } from './../../Sticks/StickKit.js';

const { Vector2 } = Modules;
const { Main } = Terraria;

// mode 0 = Stupefy (crimson), 1 = Expelliarmus (scarlet-gold helix),
// mode 2 = Avada Kedavra (emerald forked curse), 3 = Phoenix Fireball (curving gold-orange),
// mode 4 = Protego Reflected Counter-Bolt (silver-blue)
const COLORS = [
    [255, 55, 45],
    [255, 130, 45],
    [60, 255, 95],
    [255, 165, 40],
    [155, 215, 255],
];
const DUST_IDS = [242, 6, 61, 6, 59];
const trails = new Map();

function modeOf(p) {
    return Math.max(0, Math.min(4, Math.round(new ProjAI(p, false)[1])));
}

export class DumbledoreBolt extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 16; p.hostile = true; p.friendly = false;
        p.penetrate = 1; p.timeLeft = 160; p.aiStyle = 0;
        p.tileCollide = true; p.ignoreWater = true;
    }

    OnSpawn(p) { trails.delete(p.whoAmI); }

    AI(p) {
        const ai = new ProjAI(p, false);
        const m = modeOf(p);
        const age = 160 - p.timeLeft;

        // Phoenix Fireball (mode 3): arcs smoothly inward along ai0 curl and passes through walls briefly
        if (m === 3) {
            if (p.tileCollide) p.tileCollide = false;
            const curl = ai[0];
            if (age > 8 && age < 68 && Math.abs(curl) > 0.0001) {
                const a = Math.atan2(p.velocity.Y, p.velocity.X) + curl;
                const sp = Math.min(11.5, Math.hypot(p.velocity.X, p.velocity.Y) * 1.008);
                p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
            }
            if (age % 2 === 0 && Main.netMode !== 2) {
                try { dust(p.Center.X, p.Center.Y, 6, -p.velocity.X * 0.2, -p.velocity.Y * 0.2, 1.25, true); } catch (e) { }
            }
        }

        // Avada Kedavra (mode 2): sizzling emerald sparks
        if (m === 2 && age % 2 === 0 && Main.netMode !== 2) {
            try { dust(p.Center.X, p.Center.Y, 61, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 1.2, true); } catch (e) { }
        }

        p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
        let t = trails.get(p.whoAmI);
        if (!t) { t = []; trails.set(p.whoAmI, t); }
        t.push({ X: p.Center.X, Y: p.Center.Y });
        const maxLen = m === 2 ? 15 : m === 3 ? 13 : 11;
        if (t.length > maxLen) t.shift();
    }

    OnHitPlayer(p, player) {
        const m = modeOf(p);
        if (m === 0) player.AddBuff(Terraria.ID.BuffID.Confused, 75, false);
        else if (m === 1) player.AddBuff(Terraria.ID.BuffID.Weak, 180, false);
        else if (m === 3) player.AddBuff(Terraria.ID.BuffID.OnFire, 180, false);
    }

    OnKill(p) {
        trails.delete(p.whoAmI);
        if (Main.netMode === 2) return;
        const m = modeOf(p);
        const did = DUST_IDS[m] || 6;
        for (let i = 0; i < (m === 2 ? 12 : 6); i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 2.2 + Math.random() * 3;
            try { dust(p.Center.X, p.Center.Y, did, Math.cos(a) * sp, Math.sin(a) * sp, 1.1, true); } catch (e) { break; }
        }
    }

    PreDraw(p) {
        try {
            const body = fxTexture('BeamBody');
            if (!body) return true;
            const m = modeOf(p);
            const t = trails.get(p.whoAmI) || [];
            const [r, g, b] = COLORS[m];
            const big = m === 2 ? 1.45 : m === 3 ? 1.25 : m === 1 ? 1.15 : 1.0;

            for (let i = 1; i < t.length; i++) {
                const A = t[i - 1], B = t[i], f = i / (t.length - 1);
                const len = Math.hypot(B.X - A.X, B.Y - A.Y);
                if (len < 0.5) continue;
                const angle = Math.atan2(B.Y - A.Y, B.X - A.X);
                drawFX(body, A.X, A.Y, glow(r, g, b, 0.68 * f), angle, 0, body.Height / 2, (len + 1) / body.Width, 0.82 * big * f);
                drawFX(body, A.X, A.Y, glow(255, 255, 255, 0.55 * f), angle, 0, body.Height / 2, (len + 1) / body.Width, 0.24 * big * f);
            }

            // Lightning fork for Stupefy/Expelliarmus/Avada/Protego counter
            if (t.length > 1 && m !== 3) {
                const a = t[0], z = t[t.length - 1];
                const seed = Math.floor(Number(Main.GameUpdateCount) / 2);
                drawBolt(a.X, a.Y, z.X, z.Y, glow(r, g, b, m === 2 ? 0.85 : 0.6), (m === 2 ? 0.22 : 0.15) * big, m === 2 ? 6 : 4, m === 2 ? 9 : 5, seed);
            }

            // Phoenix Fireball spinning golden ember ring
            if (m === 3) {
                const ring = fxTexture('Ring');
                if (ring) {
                    drawFX(ring, p.Center.X, p.Center.Y, glow(255, 195, 70, 0.7), p.timeLeft * 0.25, ring.Width / 2, ring.Height / 2, 0.26, 0.26);
                }
            }

            drawGlow(p.Center.X, p.Center.Y, 17 * big, glow(r, g, b, 0.82));
            drawFlare(p.Center.X, p.Center.Y, 0.65 * big, glow(255, 255, 255, 0.92), p.rotation);
            return false;
        } catch (e) { return true; }
    }
}
