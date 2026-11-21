import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow, drawFrame } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
import { sound, dust } from './../../Sticks/StickKit.js';

const { Vector2, Color } = Modules;
const { Main } = Terraria;
const NEW = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const SOLID = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];

const COLORS = [
    [90, 180, 255],   // 0: Cool Ball
    [255, 125, 45],   // 1: Heat Ball
    [255, 235, 85],   // 2: Thunder Ball
];
const lanceOrigins = new Map();

function modeOf(p) {
    return Math.max(0, Math.min(4, Math.round(new ProjAI(p, false)[1])));
}

function spawnSub(p, name, x, y, damage, a0, a1, a2 = 0) {
    try {
        Terraria.Projectile[NEW](
            p.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName(name), damage, 2, Main.myPlayer,
            a0, a1, a2, null
        );
    } catch (e) { tl.log('[Nami] weather spawn: ' + e); }
}

function drawBall(x, y, kind, s) {
    const c = COLORS[kind] || COLORS[2], t = fxTexture('Bubble');
    drawGlow(x, y, 17 * s, glow(c[0], c[1], c[2], 0.58));
    drawGlow(x, y, 7 * s, glow(255, 255, 255, 0.65));
    if (t) {
        drawFX(t, x, y, glow(Math.min(255, c[0] + 80), Math.min(255, c[1] + 80), Math.min(255, c[2] + 80), 0.92), 0, t.Width / 2, t.Height / 2, 0.78 * s, 0.78 * s);
    }
}

function segmentHitsRect(x0, y0, x1, y1, r, pad = 16) {
    const xmin = r.X - pad, xmax = r.X + r.Width + pad, ymin = r.Y - pad, ymax = r.Y + r.Height + pad;
    const dx = x1 - x0, dy = y1 - y0;
    let lo = 0, hi = 1;
    for (const [d, q] of [[-dx, x0 - xmin], [dx, xmax - x0], [-dy, y0 - ymin], [dy, ymax - y0]]) {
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

// ai1 = 0 Cool Ball, 1 Heat Ball, 2 Thunder Ball, 3 Cyclone Tempo, 4 Thunderlance Node
// ai0 = optional angular curl (rad/tick) used by converging Cool+Heat arcs & pincer cyclones!
export class NamiWeatherBall extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 18; p.friendly = false; p.hostile = true;
        p.penetrate = 1; p.timeLeft = 160; p.aiStyle = 0;
        p.tileCollide = true; p.ignoreWater = true;
    }

    AI(p) {
        const ai = new ProjAI(p, false);
        const k = modeOf(p);
        const curl = ai[0];
        const age = 160 - p.timeLeft;

        // Mode 4: Hovering Thunderlance Node (stays stationary until the lance fires, then dissolves!)
        if (k === 4) {
            if (p.timeLeft > 48) { p.timeLeft = 48; p.tileCollide = false; p.penetrate = -1; }
            p.velocity = Vector2.new(0, 0);
            if (age % 4 === 0 && Main.netMode !== 2) {
                try { dust(p.Center.X + (Math.random() - 0.5) * 18, p.Center.Y + (Math.random() - 0.5) * 18, 226, 0, -0.5, 0.9, true); } catch (e) { }
            }
            return;
        }

        // Mode 3: Cyclone Tempo swirling vortex
        if (k === 3) {
            if (p.timeLeft >= 159) { p.timeLeft = 66; p.tileCollide = false; }
            if (p.width !== 46) { const c = p.Center; p.width = p.height = 46; p.Center = c; }
            if (Math.abs(curl) > 0.0001) {
                const a = Math.atan2(p.velocity.Y, p.velocity.X) + curl;
                const sp = Math.hypot(p.velocity.X, p.velocity.Y);
                p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
            }
            if (age % 2 === 0 && Main.netMode !== 2) {
                try { dust(p.Center.X + (Math.random() - 0.5) * 32, p.Center.Y + (Math.random() - 0.5) * 32, 16, -p.velocity.X * 0.2, -p.velocity.Y * 0.2, 1.15, true); } catch (e) { }
            }
            return;
        }

        // Cool (0) & Heat (1) curved synthesis arcs + Thunder (2)
        if (Math.abs(curl) > 0.0001 && age < 46) {
            const a = Math.atan2(p.velocity.Y, p.velocity.X) + curl;
            const sp = Math.hypot(p.velocity.X, p.velocity.Y) * 0.995;
            p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
        } else {
            p.velocity = Vector2.new(p.velocity.X * 0.986, p.velocity.Y * 0.986 + Math.sin(age * 0.12) * 0.03);
        }

        if (age % 4 === 0 && Main.netMode !== 2) {
            const dType = k === 0 ? 135 : k === 1 ? 6 : 226;
            try { dust(p.Center.X, p.Center.Y, dType, -p.velocity.X * 0.15, -p.velocity.Y * 0.15, 0.9, true); } catch (e) { }
        }

        // Cool + Heat midair collision -> explosive vapor flash synthesizing a live NamiThunderCloud!
        if (k === 1 && age > 24) {
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (!q || !q.active || q.whoAmI === p.whoAmI || q.type !== p.type || modeOf(q) !== 0) continue;
                const dx = q.Center.X - p.Center.X, dy = q.Center.Y - p.Center.Y;
                if (dx * dx + dy * dy > 36 * 36) continue;
                const mx = (p.Center.X + q.Center.X) / 2, my = (p.Center.Y + q.Center.Y) / 2;
                spawnSub(p, 'NamiThunderCloud', mx, my - 24, Math.round(p.damage * 0.95), 0, 1, 0);
                sound(Terraria.ID.SoundID.Item14, mx, my, 0.72, 0.35, 0);
                if (Main.netMode !== 2) {
                    for (let j = 0; j < 10; j++) {
                        const a = Math.random() * Math.PI * 2;
                        try { dust(mx, my, 16, Math.cos(a) * 3.5, Math.sin(a) * 3.5, 1.3, true); } catch (e) { break; }
                    }
                }
                q.Kill();
                p.Kill();
                return;
            }
        }
    }

    OnHitPlayer(p, player) {
        const k = modeOf(p);
        if (k === 0) player.AddBuff(Terraria.ID.BuffID.Frostburn, 120, false);
        else if (k === 1) player.AddBuff(Terraria.ID.BuffID.OnFire, 150, false);
        else if (k === 2 || k === 4) player.AddBuff(Terraria.ID.BuffID.Electrified, 150, false);
    }

    PreDraw(p) {
        try {
            const k = modeOf(p), x = p.Center.X, y = p.Center.Y, age = 160 - p.timeLeft;
            if (k === 4) {
                const pulse = 1 + Math.sin(age * 0.5) * 0.2;
                drawBall(x, y, 2, 1.15 * pulse);
                drawFlare(x, y, 0.85 * pulse, glow(255, 245, 150, 0.9), age * 0.14);
                const a = age * 0.9;
                drawBolt(x, y, x + Math.cos(a) * 20, y + Math.sin(a) * 20, glow(255, 245, 140, 0.85), 0.14, 3, 5, age);
                return false;
            }
            if (k === 3) {
                const sw = fxTexture('Swirl');
                if (sw) {
                    drawFX(sw, x, y, glow(200, 235, 255, 0.68), -age * 0.45, sw.Width / 2, sw.Height / 2, 1.0, 1.0);
                    drawFX(sw, x, y, glow(135, 210, 255, 0.45), age * 0.32, sw.Width / 2, sw.Height / 2, 0.65, 0.65);
                }
                const a = age * 0.5;
                drawBall(x + Math.cos(a) * 16, y + Math.sin(a) * 9, 1, 0.85);
                drawBall(x - Math.cos(a) * 16, y - Math.sin(a) * 9, 0, 0.85);
                return false;
            }
            drawBall(x, y, k, 1.05);
            if (k === 2) {
                const a = age * 0.8;
                drawBolt(x, y, x + Math.cos(a) * 16, y + Math.sin(a) * 16, glow(255, 245, 140, 0.85), 0.13, 3, 4, age);
            }
            return false;
        } catch (e) { return true; }
    }
}

export class NamiThunderCloud extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 20; p.friendly = false; p.hostile = false;
        p.penetrate = -1; p.timeLeft = 100; p.aiStyle = 0;
        p.tileCollide = false; p.ignoreWater = true;
    }

    AI(p) {
        const ai = new ProjAI(p, false);
        const small = modeOf(p) === 1;
        if (small && p.timeLeft >= 99) p.timeLeft = 74;
        const age = (small ? 74 : 100) - p.timeLeft;
        p.velocity = Vector2.new(0, 0);

        const id = Math.round(ai[0]) - 1;
        const player = id >= 0 && id < Main.maxPlayers ? Main.player[id] : null;
        if (!small && player && player.active && !player.dead) {
            const c = p.Center;
            p.Center = Vector2.new(c.X + (player.Center.X - c.X) * 0.065, c.Y + (player.Center.Y - 180 - c.Y) * 0.045);
        }

        // Static electric sparks raining out of the storm cloud
        if (age % 5 === 0 && Main.netMode !== 2) {
            try { dust(p.Center.X + (Math.random() - 0.5) * (small ? 26 : 44), p.Center.Y + 6, 226, 0, 1.5, 0.8, true); } catch (e) { }
        }

        const strikeTimes = small ? [24, 48] : [34, 52, 70];
        if (strikeTimes.includes(age)) {
            const x = p.Center.X, y = p.Center.Y + (small ? 8 : 14);
            let len = 0;
            for (let d = 8; d <= 520; d += 8) {
                try { if (SOLID(Vector2.new(x - 2, y + d), 4, 4)) break; len = d; }
                catch (e) { break; }
            }
            if (len >= 8) spawnSub(p, 'NamiLightning', x, y + 4, p.damage, len, 0, 0);
            sound(Terraria.ID.SoundID.Item122, x, y, 0.85, 0.1, 0.18);
        }
    }

    PreDraw(p) {
        try {
            const tex = fxTexture('ThunderCloud');
            if (!tex) return false;
            const small = modeOf(p) === 1;
            const age = (small ? 74 : 100) - p.timeLeft;
            const fadeOut = Math.min(1, p.timeLeft / 12);
            const k = (small ? 1.3 : 2.3) * Math.min(1, Math.max(0.15, age / 16)) * fadeOut;
            const times = small ? [24, 48] : [34, 52, 70];
            const next = times.find(t => t > age);
            const wait = next === undefined ? 99 : next - age;

            if (wait <= 15) {
                const x = p.Center.X, y = p.Center.Y + (small ? 8 : 14);
                const body = fxTexture('BeamBody');
                let len = 0;
                for (let d = 8; d <= 520; d += 8) {
                    try { if (SOLID(Vector2.new(x - 2, y + d), 4, 4)) break; len = d; }
                    catch (e) { break; }
                }
                if (body && len > 0) {
                    const wf = (15 - wait) / 15;
                    drawFX(body, x, y, glow(255, 230, 105, 0.2 + 0.35 * wf), Math.PI / 2, 0, body.Height / 2, len / body.Width, 0.12 + wf * 0.08);
                }
                drawGlow(x, y, 22 * (1 - wait / 15), glow(255, 240, 140, 0.65));
            }
            const tintVal = wait <= 10 ? 185 : 135;
            drawFrame(tex, 3, Math.floor(age / 7), p.Center.X, p.Center.Y, Color.new(tintVal, tintVal, Math.min(255, tintVal + 20), Math.round(255 * fadeOut)), 0, k);
            return false;
        } catch (e) { return true; }
    }
}

// ai1 = 0: vertical cloud lightning bolt (ai0 = length)
// ai1 = 1: Thunderlance Tempo arbitrary-angle electric lance (ai0 = angle, ai2 = length)
export class NamiLightning extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = 20; p.height = 8; p.friendly = false; p.hostile = true;
        p.penetrate = -1; p.timeLeft = 10; p.aiStyle = 0;
        p.tileCollide = false; p.ignoreWater = true;
    }

    OnSpawn(p) { lanceOrigins.delete(p.whoAmI); }

    AI(p) {
        const ai = new ProjAI(p, false);
        const isLance = Math.round(ai[1]) === 1;
        if (isLance) {
            if (!lanceOrigins.has(p.whoAmI)) {
                const x0 = p.Center.X, y0 = p.Center.Y;
                const ang = ai[0], len = Math.max(24, Math.min(820, ai[2]));
                const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
                lanceOrigins.set(p.whoAmI, { x0, y0, x1, y1, ang, len });
                p.width = 920; p.height = 920;
                p.Center = Vector2.new((x0 + x1) / 2, (y0 + y1) / 2);
                p.timeLeft = 14;
            }
            p.velocity = Vector2.new(0, 0);
            return;
        }

        const len = Math.max(8, Math.min(520, Math.round(ai[0])));
        if (p.height !== len) { const pos = p.position; p.height = len; p.position = pos; }
        p.velocity = Vector2.new(0, 0);
    }

    Colliding(p, myRect, targetRect) {
        if (Math.round(new ProjAI(p, false)[1]) === 1) {
            const g = lanceOrigins.get(p.whoAmI);
            return !!g && segmentHitsRect(g.x0, g.y0, g.x1, g.y1, targetRect, 18);
        }
        return null;
    }

    OnHitPlayer(p, player) {
        player.AddBuff(Terraria.ID.BuffID.Electrified, 180, false);
    }

    OnKill(p) { lanceOrigins.delete(p.whoAmI); }

    PreDraw(p) {
        try {
            const seed = Math.floor(Number(Main.GameUpdateCount) / 2);
            if (Math.round(new ProjAI(p, false)[1]) === 1) {
                const g = lanceOrigins.get(p.whoAmI);
                if (!g) return false;
                const fade = Math.min(1, p.timeLeft / 8);
                drawBolt(g.x0, g.y0, g.x1, g.y1, glow(110, 215, 255, 0.75 * fade), 0.72 * fade, 10, 18, seed);
                drawBolt(g.x0, g.y0, g.x1, g.y1, glow(255, 235, 95, 0.9 * fade), 0.45 * fade, 10, 14, seed + 3);
                drawBolt(g.x0, g.y0, g.x1, g.y1, glow(255, 255, 250, 1.0 * fade), 0.20 * fade, 10, 8, seed + 5);
                drawFlare(g.x0, g.y0, 1.1 * fade, glow(255, 245, 160, 0.9 * fade), seed * 0.2);
                drawFlare(g.x1, g.y1, 1.1 * fade, glow(255, 245, 160, 0.9 * fade), -seed * 0.2);
                return false;
            }
            const x = p.Center.X, y = p.position.Y, len = p.height;
            const fade = Math.min(1, p.timeLeft / 6);
            drawBolt(x, y, x, y + len, glow(255, 230, 90, 0.85 * fade), 0.58 * fade, 9, 18, seed);
            drawBolt(x, y, x, y + len, glow(255, 255, 240, 1.0 * fade), 0.24 * fade, 9, 14, seed + 2);
            drawGlow(x, y + len, 32 * fade, glow(255, 240, 150, 0.85 * fade));
            return false;
        } catch (e) { return false; }
    }
}
