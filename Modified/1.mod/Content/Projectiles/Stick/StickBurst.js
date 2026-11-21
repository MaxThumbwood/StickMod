import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

const state = new Map(); // proj -> particle state
const LIFE = { 0: 44, 1: 46, 2: 40, 3: 42, 4: 54, 5: 34 };

// alpha-blended colour (premultiplied) at opacity f
const solid = (f, r = 255, g = 255, b = 255) => {
    f = Math.max(0, Math.min(1, f));
    return Color.new(Math.round(r * f), Math.round(g * f), Math.round(b * f), Math.round(255 * f));
};

// Harmless, unique impact visuals. ai0 = size (px), ai1 = kind:
//   0 = Eye of Cthulhu "Gaze": a giant eye snaps open, blood veins crack outward, small eyes are flung away
//   1 = Hive burst: a honey splat with honeycomb shards and drips
//   2 = Gear burst: two interlocking gears spin out from the stick (Mechanical Stick modes)
//   3 = Sunburst (Palladium): a white-gold sun disc flares while long and short rays wheel around it
//   4 = Full Bloom (Orichalcum): a giant flower opens petal by petal, then sheds them
//   5 = Crystal shatter (Mythril): the resonance rune bursts outward while crystal cracks race away
export class StickBurst extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { state.delete(proj.whoAmI); }
    OnKill(proj) { state.delete(proj.whoAmI); }

    init(proj, kind, size) {
        const s = { age: 0, life: LIFE[kind] ?? 40, rot: Rand.NextFloat(0, Math.PI * 2), parts: [], veins: [] };
        const c = proj.Center;
        if (kind === 0) {
            for (let i = 0; i < 12; i++) s.veins.push({ a: i / 12 * Math.PI * 2 + Rand.NextFloat(-0.2, 0.2), len: Rand.NextFloat(0.55, 1) * size * 0.55, w: Rand.NextFloat(0.5, 0.9) });
            for (let i = 0; i < 4; i++) {
                const a = -Math.PI / 2 + Rand.NextFloat(-1.3, 1.3), sp = Rand.NextFloat(4, 7);
                s.parts.push({ x: c.X, y: c.Y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Rand.NextFloat(0, 6), vr: Rand.NextFloat(-0.3, 0.3), s: Rand.NextFloat(0.22, 0.32) });
            }
            for (let i = 0; i < 24; i++) {
                const a = Rand.NextFloat(-Math.PI, 0), sp = Rand.NextFloat(2, 7);
                const d = Terraria.Dust.NewDustPerfect(c, 5, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1.2, 1.8));
                d.noGravity = false;
            }
        } else if (kind === 1) {
            for (let i = 0; i < 16; i++) {
                const a = Rand.NextFloat(0, Math.PI * 2), sp = Rand.NextFloat(2.5, 7) * size / 120;
                s.parts.push({ x: c.X, y: c.Y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, r: Rand.NextFloat(0, 6), vr: Rand.NextFloat(-0.35, 0.35), s: Rand.NextFloat(0.7, 1.3) });
            }
            for (let i = 0; i < 18; i++) {
                const d = Terraria.Dust.NewDustPerfect(c, i % 2 ? 147 : 152, Vector2.new(Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 0)), 0, Color.White, Rand.NextFloat(1.1, 1.6));
                d.noGravity = false;
            }
        } else if (kind === 3) {
            for (let i = 0; i < 12; i++) s.veins.push({ a: i / 12 * Math.PI * 2, len: (i % 2 ? 0.55 : 1) * size * 0.6, w: i % 2 ? 0.7 : 1.1 });
            for (let i = 0; i < 18; i++) {
                const a = Rand.NextFloat(0, Math.PI * 2), sp = Rand.NextFloat(2, 6);
                const d = Terraria.Dust.NewDustPerfect(c, i % 2 ? 64 : 169, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1.1, 1.6));
                d.noGravity = true;
            }
        } else if (kind === 4) {
            for (let i = 0; i < 8; i++) s.parts.push({ a: s.rot + i / 8 * Math.PI * 2, delay: i * 1.5, layer: i % 2 });
            for (let i = 0; i < 16; i++) {
                const d = Terraria.Dust.NewDustPerfect(c, i % 2 ? 242 : 69, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-5, 2)), 0, Color.White, Rand.NextFloat(1.1, 1.5));
                d.noGravity = true;
            }
        } else if (kind === 5) {
            for (let i = 0; i < 7; i++) s.veins.push({ a: s.rot + i / 7 * Math.PI * 2 + Rand.NextFloat(-0.2, 0.2), len: Rand.NextFloat(0.7, 1) * size * 0.6, w: Rand.NextFloat(0.4, 0.7), kink: Rand.NextFloat(-0.5, 0.5) });
            for (let i = 0; i < 14; i++) {
                const a = Rand.NextFloat(0, Math.PI * 2), sp = Rand.NextFloat(2, 5);
                const d = Terraria.Dust.NewDustPerfect(c, i % 2 ? 61 : 89, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1, 1.5));
                d.noGravity = true;
            }
        } else {
            for (let i = 0; i < 20; i++) {
                const a = Rand.NextFloat(0, Math.PI * 2), sp = Rand.NextFloat(2, 6);
                const d = Terraria.Dust.NewDustPerfect(c, i % 3 === 0 ? 303 : 6, Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1.1, 1.6));
                d.noGravity = i % 3 === 0;
            }
        }
        state.set(proj.whoAmI, s);
        return s;
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        const kind = Math.round(ai[1]), size = ai[0] || 100;
        proj.velocity = Vector2.new(0, 0);
        let s = state.get(proj.whoAmI) ?? this.init(proj, kind, size);
        s.age++;
        if (s.age >= s.life) { proj.Kill(); return; }
        if (kind <= 2) for (const p of s.parts) {
            p.x += p.vx; p.y += p.vy; p.vy += kind === 0 ? 0.3 : 0.25; p.vx *= 0.98; p.r += p.vr;
        }
        const k = 1 - s.age / s.life;
        if (kind === 0) AddLight(proj.Center, 0.9 * k, 0.1 * k, 0.1 * k);
        else if (kind === 1) AddLight(proj.Center, 0.8 * k, 0.55 * k, 0.1 * k);
        else if (kind === 3) AddLight(proj.Center, 1.1 * k, 0.75 * k, 0.3 * k);
        else if (kind === 4) AddLight(proj.Center, 0.9 * k, 0.35 * k, 0.75 * k);
        else if (kind === 5) AddLight(proj.Center, 0.3 * k, 0.9 * k, 0.6 * k);
        else AddLight(proj.Center, 0.9 * k, 0.45 * k, 0.1 * k);
    }

    PreDraw(proj) {
        try {
            const ai = new ProjAI(proj);
            const kind = Math.round(ai[1]), size = ai[0] || 100;
            const s = state.get(proj.whoAmI);
            if (!s) return false;
            const t = s.age / s.life, x = proj.Center.X, y = proj.Center.Y;
            if (kind === 0) this.drawEye(s, t, x, y, size);
            else if (kind === 1) this.drawHive(s, t, x, y, size);
            else if (kind === 3) this.drawSun(s, t, x, y, size);
            else if (kind === 4) this.drawBloom(s, t, x, y, size);
            else if (kind === 5) this.drawShatter(s, t, x, y, size);
            else this.drawGears(s, t, x, y, size);
        } catch (e) { }
        return false;
    }

    drawEye(s, t, x, y, size) {
        const eye = fxTexture('Eye'), bar = fxTexture('SmearBar');
        // crimson glow + veins cracking outward
        drawGlow(x, y, size * 0.45 * (0.6 + 0.4 * Math.min(1, t * 4)), glow(200, 10, 20, 0.8 * (1 - t)));
        if (bar) {
            const grow = 1 - Math.pow(1 - Math.min(1, t * 2.5), 3), fade = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
            for (const v of s.veins) {
                drawFX(bar, x, y, glow(220, 20, 25, 0.9 * fade), v.a, 0, bar.Height / 2, v.len * grow / bar.Width, v.w);
                drawFX(bar, x, y, glow(255, 140, 120, 0.5 * fade), v.a, 0, bar.Height / 2, v.len * grow * 0.9 / bar.Width, v.w * 0.35);
            }
        }
        if (!eye) return;
        // the eye snaps open, stares, then blinks shut
        let open;
        if (t < 0.18) open = 1 - Math.pow(1 - t / 0.18, 3);
        else if (t < 0.62) open = 1;
        else open = Math.max(0, 1 - (t - 0.62) / 0.16);
        const w = size * 0.6 / eye.Width;
        const throb = 1 + 0.05 * Math.sin(s.age * 0.9);
        if (open > 0.02) drawFX(eye, x, y, solid(t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2), 0, eye.Width / 2, eye.Height / 2, w * throb, w * open * throb);
        // little eyes flung out of the impact
        for (const p of s.parts) drawFX(eye, p.x, p.y, solid(1 - t), p.r, eye.Width / 2, eye.Height / 2, p.s * size / 160, p.s * size / 160);
    }

    drawHive(s, t, x, y, size) {
        const splat = fxTexture('Splat'), hex = fxTexture('Hex');
        drawGlow(x, y, size * 0.45, glow(255, 170, 30, 0.6 * (1 - t)));
        if (splat) {
            const grow = t < 0.15 ? 1 - Math.pow(1 - t / 0.15, 2) : 1 + 0.15 * (t - 0.15);
            const f = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
            const sc = size / splat.Width * grow;
            drawFX(splat, x, y, solid(f * 0.95), s.rot, splat.Width / 2, splat.Height / 2, sc, sc * 0.8);
            drawFX(splat, x, y, solid(f * 0.6), s.rot + 2.1, splat.Width / 2, splat.Height / 2, sc * 0.6, sc * 0.55);
        }
        if (hex) for (const p of s.parts) drawFX(hex, p.x, p.y, solid(t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4), p.r, hex.Width / 2, hex.Height / 2, p.s * size / 110, p.s * size / 110);
    }

    drawGears(s, t, x, y, size) {
        const gear = fxTexture('Gear');
        if (!gear) return;
        const grow = 1 - Math.pow(1 - Math.min(1, t * 2), 3);
        const f = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
        const big = size / gear.Width * (0.5 + 0.5 * grow), small = big * 0.55;
        const spin = s.age * 0.18;
        drawGlow(x, y, size * 0.55 * grow, glow(230, 40, 30, 0.5 * f));
        drawFX(gear, x, y, solid(f), s.rot + spin, gear.Width / 2, gear.Height / 2, big, big);
        // small gear meshing on the side
        const off = (gear.Width / 2) * (big + small) * 0.82, a = s.rot + 0.8;
        drawFX(gear, x + Math.cos(a) * off, y + Math.sin(a) * off, solid(f), -spin * 1.8 + 0.3, gear.Width / 2, gear.Height / 2, small, small);
        drawGlow(x, y, size * 0.12, glow(255, 160, 140, f));
    }
    drawSun(s, t, x, y, size) {
        const ray = fxTexture('Ray');
        const pop = 1 - Math.pow(1 - Math.min(1, t * 3), 3), f = t < 0.4 ? 1 : 1 - (t - 0.4) / 0.6;
        drawGlow(x, y, size * 0.6 * pop, glow(255, 120, 30, 0.55 * f));
        if (ray) {
            const spin = s.age * 0.035;
            for (let i = 0; i < s.veins.length; i++) {
                const v = s.veins[i], a = v.a + (i % 2 ? -spin : spin);
                const len = v.len * (0.5 + 0.5 * pop) * (1 + 0.08 * Math.sin(s.age * 0.5 + i));
                drawFX(ray, x, y, glow(255, 150, 40, 0.85 * f), a, 0, ray.Height / 2, len / ray.Width, v.w);
                drawFX(ray, x, y, glow(255, 240, 180, 0.7 * f), a, 0, ray.Height / 2, len * 0.7 / ray.Width, v.w * 0.4);
            }
        }
        // the sun disc: white core, gold rim, shrinking as it fades
        const disc = size * 0.2 * (t < 0.15 ? pop * 1.3 : 1.3 - 0.5 * t);
        drawGlow(x, y, disc * 1.6, glow(255, 170, 60, 0.9 * f));
        drawGlow(x, y, disc, glow(255, 250, 220, f));
    }

    drawBloom(s, t, x, y, size) {
        const petal = fxTexture('BloomPetal');
        const f = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
        drawGlow(x, y, size * 0.5, glow(255, 80, 200, 0.45 * f));
        if (petal) {
            const ph = petal.Height / 2;
            for (const layer of [0, 1]) {
                for (const p of s.parts) {
                    if (p.layer !== layer) continue;
                    const lt = Math.max(0, s.age - p.delay) / s.life;
                    const open = 1 - Math.pow(1 - Math.min(1, lt * 3.2), 3);           // unfurl
                    const shed = Math.max(0, (t - 0.55) / 0.45);                        // petals drift off
                    const a = p.a + 0.25 * open + shed * 0.6;
                    const dist = size * 0.05 + shed * size * 0.35;
                    const sc = size / 2.4 / petal.Width * (layer ? 0.75 : 1) * (0.3 + 0.7 * open);
                    drawFX(petal, x + Math.cos(a) * dist, y + Math.sin(a) * dist + shed * shed * 30, solid(f), a, 0, ph, sc, sc * (0.55 + 0.45 * open));
                }
            }
        }
        // golden pollen heart
        drawGlow(x, y, size * 0.13, glow(255, 220, 90, f));
        drawGlow(x, y, size * 0.06, glow(255, 255, 220, f));
    }

    drawShatter(s, t, x, y, size) {
        const rune = fxTexture('Rune'), ray = fxTexture('Ray');
        const grow = 1 - Math.pow(1 - t, 2.5), f = 1 - t;
        drawGlow(x, y, size * 0.4 * (1 - t * 0.5), glow(60, 230, 160, 0.6 * f));
        if (rune) {
            const sc = size * (0.35 + 0.75 * grow) / rune.Width;
            drawFX(rune, x, y, glow(110, 255, 190, f), s.rot + t * 0.8, rune.Width / 2, rune.Height / 2, sc, sc);
            drawFX(rune, x, y, glow(220, 255, 240, f * 0.6), s.rot - t * 1.2 + 0.5, rune.Width / 2, rune.Height / 2, sc * 0.6, sc * 0.6);
        }
        if (ray) {
            // crystal cracks: two kinked segments each
            const g = Math.min(1, t * 3);
            for (const v of s.veins) {
                const l1 = v.len * 0.55 * g, a2 = v.a + v.kink;
                const ex = x + Math.cos(v.a) * l1, ey = y + Math.sin(v.a) * l1;
                drawFX(ray, x, y, glow(150, 255, 210, 0.9 * f), v.a, 0, ray.Height / 2, l1 / ray.Width * 1.3, v.w);
                drawFX(ray, ex, ey, glow(150, 255, 210, 0.8 * f), a2, 0, ray.Height / 2, v.len * 0.45 * g / ray.Width * 1.3, v.w * 0.8);
            }
        }
    }
}
