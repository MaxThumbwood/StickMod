import { Terraria, Modules } from './../../TL/ModImports.js';
import { drawFX, fxTexture, glow, wrapAngle } from './StickFX.js';

const { Main } = Terraria;

/**
 * Stick class - motion helpers for hand-made attack animations (attackPose / spinPose).
 * Angles: `aim` = towards the cursor, `dir` = facing (+1 right, -1 left).
 *   off(aim, dir, k)  - k radians from the aim, positive = lower (towards the feet), negative = higher.
 *   rel(dir, r)       - facing frame: r = 0 straight ahead, -PI/2 straight up, +PI/2 straight down, PI behind.
 */
export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp01((t - a) / (b - a));
export const easeOut = (t, p = 3) => 1 - Math.pow(1 - clamp01(t), p);
export const easeIn = (t, p = 2) => Math.pow(clamp01(t), p);
export const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export function backOut(t, s = 1.7) { t = clamp01(t) - 1; return 1 + t * t * ((s + 1) * t + s); }
// damped spring settle: overshoots then wobbles to 1
export function springOut(t, wobble = 3, damp = 5) { t = clamp01(t); return 1 - Math.exp(-damp * t) * Math.cos(wobble * Math.PI * t); }
// keyframes: [[t, value], ...] (sorted), eased between keys with `ease`
export function keys(t, ks, ease = smooth) {
    if (t <= ks[0][0]) return ks[0][1];
    for (let i = 1; i < ks.length; i++) {
        if (t <= ks[i][0]) {
            const k = (t - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0] || 1);
            return lerp(ks[i - 1][1], ks[i][1], ease(k));
        }
    }
    return ks[ks.length - 1][1];
}
export const off = (aim, dir, k) => aim + dir * k;
export const rel = (dir, r) => (dir >= 0 ? r : Math.PI - r);
export const jitter = (t, freq, amp) => Math.sin(t * freq) * amp;
export { wrapAngle };

// A ribbon trail (sword-slash crescent): hist = [{ a: {X,Y} inner, b: {X,Y} outer }] oldest -> newest.
// layers = [{ color: [r,g,b], k, w }]. Drawn as SmearBar strips across the band.
export function drawRibbon(hist, layers, density = 3) {
    const tex = fxTexture('SmearBar');
    if (!tex || hist.length < 2) return;
    const n = hist.length, H = tex.Height;
    for (const L of layers) {
        for (let i = 1; i < n; i++) {
            const A = hist[i - 1], B = hist[i];
            const gap = Math.hypot(B.b.X - A.b.X, B.b.Y - A.b.Y);
            const steps = Math.max(1, Math.min(10, Math.ceil(gap / density)));
            for (let s = 0; s < steps; s++) {
                const f = s / steps, age = 1 - (i - 1 + f) / (n - 1); // 0 newest
                const fade = Math.pow(1 - age, 1.6);
                if (fade < 0.04) continue;
                const ax = A.a.X + (B.a.X - A.a.X) * f, ay = A.a.Y + (B.a.Y - A.a.Y) * f;
                const bx = A.b.X + (B.b.X - A.b.X) * f, by = A.b.Y + (B.b.Y - A.b.Y) * f;
                const len = Math.hypot(bx - ax, by - ay);
                if (len < 2) continue;
                drawFX(tex, ax, ay, glow(L.color[0], L.color[1], L.color[2], L.k * fade), Math.atan2(by - ay, bx - ax),
                    0, H / 2, len / tex.Width, Math.max(0.25, (L.w ?? 1) * (gap / steps) * 1.6 / H + 0.15));
            }
        }
    }
}

// A straight glowing line from (x0,y0) to (x1,y1) (threads, bolts, scars). width in texture-heights.
export function drawLine(x0, y0, x1, y1, color, width = 0.5, name = 'Ray') {
    const tex = fxTexture(name);
    if (!tex) return;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1) return;
    drawFX(tex, x0, y0, color, Math.atan2(y1 - y0, x1 - x0), 0, tex.Height / 2, len / tex.Width, width);
}

// A jagged lightning line (seeded so it flickers only every few ticks).
export function drawBolt(x0, y0, x1, y1, color, width = 0.35, kinks = 6, amp = 14, seed = 0) {
    let px = x0, py = y0;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    for (let i = 1; i <= kinks; i++) {
        const f = i / kinks;
        const r = i === kinks ? 0 : Math.sin((seed + i) * 12.9898) * 43758.5453 % 1;
        const x = x0 + dx * f + nx * r * amp, y = y0 + dy * f + ny * r * amp;
        drawLine(px, py, x, y, color, width, 'SmearBar');
        px = x; py = y;
    }
}

export function screenTick() { return Number(Main.GameUpdateCount); }
