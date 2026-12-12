import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { hostileNPCs, strikeNPC } from './../../../Sticks/StickProjectile.js';
import { sound, dust, light, buff } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, drawGlow, drawFlare, drawSmear, glow, sparkle, shakeAt } from './../../../Sticks/StickFX.js';
import { explosionFlashesAt } from './../../../Explosion/ExplosionFlash.js';
import { explosionEyePosition } from './../../../Explosion/ExplosionEyePosition.js';
import { createExplosionCamera } from './../../../Explosion/ExplosionCamera.js';
import { registerPlayerDrawLayer } from './../../../Systems/HookHub.js';
import {
    CHANT_CUES,
    EXPLOSION_WIDE_MANA,
    EXPLOSION_HEAVY_MANA,
    setActiveExplosionProj,
    beginExplosionCastLock,
    releaseExplosionCastLock,
    clearActiveExplosionProj,
    isExplosionInterrupted,
    registerExplosionCleanup,
    triggerExplosionExhaustion,
    playExplosionAudio,
    stopExplosionAudio,
    getExplosionElapsedSec,
    setExplosionHudChant,
    triggerExplosionHudShout,
    triggerExplosionHudBoom,
    triggerExplosionHudToast,
    clearExplosionHudCast,
} from './../../../Explosion/ExplosionSystem.js';

const { Main } = Terraria;
const { Color, Vector2, Rectangle, Effects } = Modules;
const { SoundID, BuffID } = Terraria.ID;

const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';

// Exact measured ruby orb center in CrimsonArchmageStaffProjectile.png (96x32, ruby at x=81.5, origin x=16, scale=1.10 -> 72px)
const TIP_DIST = 72;
const HEAVY_HOLD_TICKS = 36; // Matches StickProjectile.SpinTicks (~0.60s hold -> Heavy Twirl; shorter release -> Wide!)

// Symmetry periods for pre-baked TRUE-3D perspective rotating sprite sheets (ZERO Matrix, ZERO (0,0) teleport!)
const PERIOD_60  = Math.PI / 3; // ExplosionCircleOuter3D (6-fold symmetric, 24 frames -> 144 steps / 360 deg!)
const PERIOD_45  = Math.PI / 4; // ExplosionCircleInner3D & RuneBand3D (8-fold symmetric, 24 frames -> 192 steps / 360 deg!)
const PERIOD_360 = Math.PI * 2; // ExplosionShockRing3D & SmokeRing3D (8 frames / 360 deg)

// Exact timestamps (seconds) measured directly from ExplosionVoice.mp3 (58.75s):
const S_SHOUT      = 35.85; // "Explosion!!" vocal shout onset ("E-ku-su-PU-ROO-JON!!" 35.85s..37.75s)
const S_GATHER     = 37.80; // Crimson-black singularity orb & crimson-rimmed beam slam through all 5 stacked 3D rings
const S_PULSE_1    = 39.20; // First energy lock-on surge
const S_PULSE_2    = 41.60; // Violent singularity implosion vacuum pull + S1 Ep2 mint-cyan contraction ring
const S_SILENCE    = 43.80; // Exact 240ms anime vacuum silence -> Heavy-only 3-frame expanding centered Laser Flash!
const S_DETONATE   = 44.05; // EXACT DETONATION PEAK (5000 base AoE hit [100% Crit on Heavy!] + Spiky Burst + Dome + Pillar + Cap!)
const S_SURGE_1    = 45.60; // Secondary blast shockwave surge
const S_SURGE_2    = 50.80; // Deep bass shockwave surge in aftermath
const S_COLLAPSE   = 54.78; // Exact *THUD* peak -> faithful face-plant collapse + 1-min cooldown!
const S_END        = 58.78; // Clip ends smoothly
const SETTLE_DUR   = 2.80;  // Smooth reverse-spin & disperse duration when cast is interrupted by an attack!

// Vocal cadence accent timestamps (for expressive character staff & eye-flare choreography!)
const CADENCE_BEATS = [2.85, 6.25, 9.15, 10.95, 13.35, 16.20, 17.15, 18.05, 19.15, 22.25, 24.65, 26.75, 28.75, 33.35];

// "Dance, dance, dance!" (16.20s..18.85s): 3 crisp 360-degree heroic staff twirl beats!
const DANCE_TWIRLS = [
    { start: 16.22, dur: 0.78 },
    { start: 17.12, dur: 0.78 },
    { start: 18.02, dur: 0.78 },
];

// Kazunori Ozawa (KonoSuba S1/Movie) cosmic prismatic sparkle palette
const PRISM_PALETTE = [
    [95, 245, 255],  // Electric Cyan
    [255, 92, 232],  // Vivid Magenta
    [118, 255, 168], // Emerald Mint
    [255, 236, 118], // Solar Gold
    [255, 252, 245], // Star White
];

// 5 Iconic KonoSuba Stacked TRUE-3D Horizontal Rotating Magic Circles
const CIRCLES = [
    { at: 2.85,  yOff: 4,   r: 158, spd:  0.020, innerSpd: -0.030, bandSpd:  0.012, primary: 'outer', hasBand: true  }, // Ground Seal
    { at: 9.15,  yOff: 72,  r: 112, spd: -0.026, innerSpd:  0.038, bandSpd: -0.016, primary: 'inner', hasBand: false }, // Lower Tier
    { at: 13.35, yOff: 146, r: 144, spd:  0.022, innerSpd: -0.036, bandSpd:  0.014, primary: 'outer', hasBand: true  }, // Mid Grand Ring
    { at: 19.15, yOff: 214, r: 96,  spd: -0.032, innerSpd:  0.046, bandSpd: -0.020, primary: 'inner', hasBand: false }, // Upper Tier
    { at: 24.65, yOff: 274, r: 68,  spd:  0.040, innerSpd: -0.058, bandSpd:  0.026, primary: 'outer', hasBand: true  }, // Zenith Crown
];
// Slightly enlarge the visual spectacle without changing targeting or damage.
const EXPLOSION_VISUAL_SCALE = 1.2;
for (const circle of CIRCLES) circle.r *= EXPLOSION_VISUAL_SCALE;
const ZENITH_YOFF = CIRCLES[CIRCLES.length - 1].yOff;

const BLAST_RADIUS = 460;
const PILLAR_HALF_W = 175;
const PILLAR_H = 760;

const castStates = new Map(); // proj.whoAmI -> state
// Match Archimatic's mobile camera path; GameZoomTarget changes a matrix but
// does not reliably zoom the actual Unity world camera on Terraria Mobile.
function explosionWorldCamera() {
    try { const w = new NativeClass('', 'LocalUser').Active.WorldCameraSettings; if (w) return w; } catch (_) { }
    try { return new NativeClass('', 'UserManagement').PrimaryPlayer.WorldCameraSettings; } catch (_) { return null; }
}
function explosionReadZoom() {
    const w = explosionWorldCamera();
    if (!w) return 0;
    try { const z = Number(w.ZoomScale); if (z > 0) return z; } catch (_) { }
    try { return Number(w.get_ZoomScale()) || 0; } catch (_) { return 0; }
}
function explosionWriteZoom(value) {
    const w = explosionWorldCamera();
    if (!w) return false;
    try { w.ZoomScale = value; return true; } catch (_) { }
    try { w.set_ZoomScale(value); return true; } catch (_) { return false; }
}
const explosionCamera = createExplosionCamera(explosionReadZoom, explosionWriteZoom);
let explosionCameraHooked = false;
function initExplosionCameraHook() {
    if (explosionCameraHooked) return;
    try {
        Main['void DoDraw_UpdateCameraPosition()'].hook((original, ...args) => {
            const result = original(...args);
            explosionCamera.enforce();
            return result;
        });
        explosionCameraHooked = true;
    } catch (_) { } // AI updates still apply the zoom if the optional draw hook is unavailable.
}
registerExplosionCleanup(() => { explosionCamera.stop(); castStates.clear(); });

// The projectile pass can be behind the player. Draw the eye only after player layers,
// using the actual facing and whole-body rotation, so it stays on the face.
let eyeOverlayInstalled = false;
export function initExplosionEyeOverlay() {
    if (eyeOverlayInstalled) return;
    eyeOverlayInstalled = true;
    initExplosionCameraHook();
    registerPlayerDrawLayer((info) => {
        try {
            const player = info.drawPlayer;
            if (!player || !player.active || player.dead || Number(info.shadow) > 0.01) return;
            const pos = info.Position;
            if (!pos || Math.hypot(Number(pos.X) - player.position.X, Number(pos.Y) - player.position.Y) > 120) return;
            let st = null;
            for (const [id, state] of castStates) {
                const proj = Main.projectile[id];
                if (proj && proj.active && proj.owner === player.whoAmI) { st = state; break; }
            }
            if (!st || st.phase !== 'cast' || st.settling || st.sec < 2.2 || st.sec >= S_DETONATE + 1.5) return;
            const tex = fxTexture('ExplosionEyeFlare');
            if (!tex) return;
            const charge = Math.min(1, st.sec / S_DETONATE);
            const base = st.sec < S_DETONATE ? 0.34 + charge * 0.62 : Math.max(0, 1 - (st.sec - S_DETONATE) / 1.5);
            const boost = Math.min(1.6, base + st.eyeFlarePulse * 0.85);
            if (boost <= 0.12) return;
            const rotation = Number(player.fullRotation) || 0;
            const eye = explosionEyePosition(Number(pos.X), Number(pos.Y), Number(player.width), Number(player.height),
                Number(player.direction), Number(player.gravDir), rotation);
            const scale = (0.14 + boost * 0.16) * (0.92 + Math.sin(st.ticks * 0.45) * 0.08);
            drawFX(tex, eye.x, eye.y, addRGB(255, 48, 42, Math.min(1, boost)), rotation,
                tex.Width * 0.5, tex.Height * 0.5, scale * 1.65, scale * 0.85);
            drawFX(tex, eye.x, eye.y, addRGB(255, 240, 185, Math.min(1, boost * 0.92)), rotation,
                tex.Width * 0.5, tex.Height * 0.5, scale * 0.85, scale * 0.55);
        } catch (_) { }
    });
}

// ---------------- Bulletproof Zero-Matrix TRUE-3D Horizontal Disc Sheet Renderer ----------------
function drawSheet3D(tex, cols, rows, angleRad, periodRad, worldX, worldY, radius, col) {
    if (!tex || radius <= 0.5) return;
    const sp = Main.screenPosition;
    const n = cols * rows;
    const wrapped = ((angleRad % periodRad) + periodRad) % periodRad;
    const idx = Math.floor((wrapped / periodRad) * n) % n;
    const fw = Math.floor(tex.Width / cols);
    const fh = Math.floor(tex.Height / rows);
    if (fw <= 0 || fh <= 0) return;
    const colIdx = idx % cols;
    const rowIdx = Math.floor(idx / cols);
    const scale = (radius * 2) / fw;
    try {
        Main[ENTITY_DRAW](
            tex,
            Vector2.new(worldX - sp.X, worldY - sp.Y),
            Rectangle.new(colIdx * fw, rowIdx * fh, fw, fh),
            col,
            0,
            Vector2.new(fw * 0.5, fh * 0.5),
            scale,
            Effects.SpriteEffects.None,
            0
        );
    } catch (_) { }
}

// Planar horizontal ellipse soft glow (rotation = 0, never tumbles!)
function drawPlanarGlow(texGlow, worldX, worldY, radius, col, aspect = 0.34) {
    if (!texGlow || radius <= 0.5) return;
    drawFX(
        texGlow, worldX, worldY, col, 0,
        texGlow.Width * 0.5, texGlow.Height * 0.5,
        (radius * 2) / texGlow.Width,
        (radius * 2 * aspect) / texGlow.Height
    );
}

// Premultiplied alpha tint for opaque/translucent premultiplied PNGs (RibbonSeg, Dome, SpikyBurst, Singularity)
function pmTint(r, g, b, alpha = 1) {
    const a = Math.max(0, Math.min(1, alpha));
    return Color.new(
        Math.round(r * a),
        Math.round(g * a),
        Math.round(b * a),
        Math.round(255 * a)
    );
}

function addRGB(r, g, b, intensity = 1) {
    return Color.new(
        Math.max(0, Math.min(255, Math.round(r * intensity))),
        Math.max(0, Math.min(255, Math.round(g * intensity))),
        Math.max(0, Math.min(255, Math.round(b * intensity))),
        0
    );
}

function resolveAimPoint(proj, player, range = 660, fallbackAngle = 0) {
    const c = player.MountedCenter;
    if (proj.owner === Main.myPlayer) {
        try {
            const m = Main.MouseWorld;
            const dx = m.X - c.X, dy = m.Y - c.Y, d = Math.hypot(dx, dy);
            if (Number.isFinite(d) && d > 16) {
                if (d <= range) return { X: m.X, Y: m.Y };
                return { X: c.X + (dx / d) * range, Y: c.Y + (dy / d) * range };
            }
        } catch (_) { }
    }
    return { X: c.X + Math.cos(fallbackAngle) * 280, Y: c.Y + Math.sin(fallbackAngle) * 280 };
}

function snapToGroundBelow(x, y, maxDown = 260) {
    try {
        for (let dy = 0; dy <= maxDown; dy += 16) {
            const tx = Math.floor(x / 16);
            const ty = Math.floor((y + dy) / 16);
            if (tx < 2 || ty < 2 || tx >= Main.maxTilesX - 2 || ty >= Main.maxTilesY - 2) break;
            if (Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'](Vector2.new(x - 8, y + dy), 16, 16)) {
                return y + dy;
            }
        }
    } catch (_) { }
    return y;
}

function drawLightningSegment(x0, y0, x1, y1, colCore, colGlow, width = 3, jitterScale = 26) {
    const tex = fxTexture('SmearBar');
    if (!tex) return;
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    // Perf: max 6 jagged segments (was 11) + outer glow only on thick bolts -> ~3x fewer draws per bolt
    const segs = Math.max(3, Math.min(6, Math.round(dist / 45)));
    const withGlow = width >= 3;
    let px = x0, py = y0;
    const nx = -dy / dist, ny = dx / dist;
    const th = tex.Height;
    for (let i = 1; i <= segs; i++) {
        const f = i / segs;
        const j = i === segs ? 0 : (Math.random() - 0.5) * jitterScale;
        const qx = x0 + dx * f + nx * j;
        const qy = y0 + dy * f + ny * j;
        const sdx = qx - px, sdy = qy - py;
        const sl = Math.hypot(sdx, sdy);
        const ang = Math.atan2(sdy, sdx);
        if (withGlow) drawFX(tex, px, py, colGlow, ang, 0, th * 0.5, sl / tex.Width, (width * 2.8) / th);
        drawFX(tex, px, py, colCore, ang, 0, th * 0.5, sl / tex.Width, (withGlow ? width : width * 1.5) / th);
        px = qx; py = qy;
    }
}

// Focused straight blazing crimson-gold launch beam (staff ruby -> Zenith Crown at "Explosion!!"!)
function drawLaunchBeam(x0, y0, x1, y1, alpha = 1, pulse = 1) {
    const tex = fxTexture('SmearBar');
    if (!tex || alpha <= 0.01) return;
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) return;
    const ang = Math.atan2(dy, dx);
    const sx = dist / tex.Width;
    drawFX(tex, x0, y0, glow(255, 42, 22, 0.72 * alpha), ang, 0, tex.Height * 0.5, sx, (54 * pulse) / tex.Height);
    drawFX(tex, x0, y0, glow(255, 162, 52, 0.90 * alpha), ang, 0, tex.Height * 0.5, sx, (24 * pulse) / tex.Height);
    drawFX(tex, x0, y0, glow(255, 250, 212, 0.98 * alpha), ang, 0, tex.Height * 0.5, sx, (10 * pulse) / tex.Height);
}

// ---------------- Custom Pooled AAA Particles: Embers, Heavy Black-Hole Abyssal Ribbons & Prismatic Sparkles ----------------
// Perf budget (mobile): every sprite crosses the JS <-> C# bridge several times, so pools are kept small and
// every particle is drawn with ONE sprite (aura/rim/core layers are pre-baked into the PNGs instead of stacked passes).
const MAX_EMBERS = 64;   // was 190
const MAX_RIBBONS = 6;   // was 14
const MAX_SPARKLES = 28; // was 72
const RIBBON_SEGS = 11;  // was 28 segments x 3 passes per ribbon

// ---- Per-frame fast draw path: screenPosition / spriteBatch / SpriteEffects read ONCE per PreDraw ----
const FD = { ready: false, broken: false, sb: null, spX: 0, spY: 0, none: 0 };
const originCache = new Map();
const whiteTintCache = [];
const WHITE_TINT_STEPS = 48;

function beginFastDraw() {
    FD.ready = false;
    if (FD.broken) return;
    try {
        const sp = Main.screenPosition;
        FD.spX = sp.X;
        FD.spY = sp.Y;
        FD.sb = Main.spriteBatch;
        FD.none = Effects.SpriteEffects.None;
        FD.ready = !!FD.sb;
    } catch (_) { FD.ready = false; }
}

// Cached origin vector per texture/anchor (avoids a Vector2 allocation per sprite)
function originFor(key, ox, oy) {
    let v = originCache.get(key);
    if (!v) {
        v = { X: ox, Y: oy, vec: Vector2.new(ox, oy) };
        originCache.set(key, v);
    }
    return v;
}

function fastDraw(tex, x, y, col, rot, org, sx, sy) {
    if (FD.ready) {
        try {
            FD.sb[DRAW_V](tex, Vector2.new(x - FD.spX, y - FD.spY), null, col, rot, org.vec, Vector2.new(sx, sy), FD.none, 0);
            return;
        } catch (_) {
            FD.ready = false;
            FD.broken = true;
        }
    }
    drawFX(tex, x, y, col, rot, org.X, org.Y, sx, sy);
}

// Quantized cached premultiplied white tint (ribbon alpha) -> no Color allocation per ribbon segment
function whiteTint(alpha) {
    const q = Math.max(0, Math.min(WHITE_TINT_STEPS, Math.round(alpha * WHITE_TINT_STEPS)));
    let c = whiteTintCache[q];
    if (!c) {
        const v = Math.round((255 * q) / WHITE_TINT_STEPS);
        c = Color.new(v, v, v, v);
        whiteTintCache[q] = c;
    }
    return c;
}

function spawnEmber(st, x, y, vx, vy, life, size, kind, r = 255, g = 185, b = 72) {
    if (st.embers.length >= MAX_EMBERS) st.embers.shift();
    st.embers.push({ x, y, px: x, py: y, vx, vy, life, maxLife: life, size, kind, r, g, b });
}

// Where a ribbon converges RIGHT NOW (spell core for target ribbons, caster's chest for caster ribbons)
function ribbonGoal(st, toTarget, sec, playerCenter, settling) {
    if (toTarget) return { X: st.tx, Y: getSpellCoreY(st, sec) };
    if (settling) return { X: st.settleFootX, Y: st.settleFootY - 24 };
    return { X: playerCenter.X, Y: playerCenter.Y - 8 };
}

// Heavy-only continuous black-hole suction ribbon: spawns from nothing in the outer area (fade-in),
// curves & stretches taut inward all the way into the black hole, thinning progressively toward center!
function spawnAbyssRibbon(st, toTarget, buildFrac, sec, playerCenter) {
    // Never pop a live ribbon to make room (that would make it vanish mid-flight) -> just skip this spawn
    if (st.abyssRibbons.length >= MAX_RIBBONS) return;
    const goal = ribbonGoal(st, toTarget, sec, playerCenter, false);
    const baseAngle = Math.random() * Math.PI * 2;
    const swirlDir = Math.random() < 0.5 ? 1 : -1;
    const rOuter = toTarget ? (310 + Math.random() * 175) : (190 + Math.random() * 115);
    const ySquash = toTarget ? (0.62 + Math.random() * 0.18) : (0.66 + Math.random() * 0.16);
    const curveTwist = (0.75 + Math.random() * 0.72) * (0.92 + buildFrac * 0.28);
    const baseW = (toTarget ? (24 + Math.random() * 11) : (14 + Math.random() * 6)) * (0.88 + buildFrac * 0.24);
    const dur = (toTarget ? (1.25 + Math.random() * 0.65) : (1.00 + Math.random() * 0.48)) * (1.0 - buildFrac * 0.22);
    st.abyssRibbons.push({
        baseAngle,
        swirlDir,
        rOuter,
        rInner: 4,
        ySquash,
        curveTwist,
        baseW,
        dur,
        age: 0,
        toTarget,
        // Each ribbon owns its convergence anchor and glides it smoothly -> never teleports when a new ring
        // opens or when the Singularity (black hole) appears at S_GATHER.
        gx: goal.X,
        gy: goal.Y,
        wavePhase: Math.random() * Math.PI * 2,
        waveAmp: 12 + Math.random() * 12,
    });
}

function smoothstep01(u) {
    const t = Math.max(0, Math.min(1, u));
    return t * t * (3 - 2 * t);
}

// Spell core height above the locked target. 100% CONTINUOUS (no step jumps when circles 2-5 open):
//  0.00s..2.85s   : -20 -> -36 (ground seal forming)
//  2.85s..24.65s  : glides up -36 -> -150 through the lower tiers
//  24.65s..37.80s : rises into the Zenith Crown (-150 -> -274), exactly where the Singularity is born
//  37.80s..44.05s : Singularity dives from the Zenith Crown to ground zero (same curve as the orb)
function getSpellCoreY(st, sec) {
    if (sec >= S_GATHER) {
        const dive = Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER));
        return st.ty - ZENITH_YOFF * (1 - dive * dive);
    }
    if (sec < 2.85) return st.ty - 20 - Math.max(0, sec / 2.85) * 16;
    if (sec < 24.65) return st.ty - (36 + smoothstep01((sec - 2.85) / (24.65 - 2.85)) * 114);
    return st.ty - (150 + smoothstep01((sec - 24.65) / (S_GATHER - 24.65)) * (ZENITH_YOFF - 150));
}

// Smoothly eased level that ramps (0.5s) to the next value each time a new tier opens (no instant pops)
function easedLevel(sec, levels, rampSec = 0.5) {
    let v = levels[0][1];
    for (let i = 1; i < levels.length; i++) {
        const [at, next] = levels[i];
        if (sec <= at) break;
        v = v + (next - v) * smoothstep01((sec - at) / rampSec);
    }
    return v;
}

// 1-pass seamless black-hole suction ribbon renderer. ExplosionRibbonSeg.png (128x64) has the cobalt-indigo
// aura, electric cyan rim AND the solid pitch-black core pre-baked (premultiplied) -> 1 draw per segment
// instead of 3, with identical blended output.
function drawAbyssalRibbons(st, settling, settleFade, texRibbon) {
    if (!texRibbon || !st.abyssRibbons || st.abyssRibbons.length === 0) return;
    const SEGS = RIBBON_SEGS;
    const tw = texRibbon.Width;
    const th = texRibbon.Height;
    // 10% linear end-join feathers -> 0.05/0.90 overlap yields zero stripes at any alpha!
    const org = originFor('ribbonSeg', tw * 0.05, th * 0.5);
    const segSpan = tw * 0.90;
    const bandK = 2.10 / th; // texture height covers the full aura band (2.1x the ribbon core width)
    const settleK = settling ? Math.max(0.10, settleFade) : 1;

    for (let i = 0; i < st.abyssRibbons.length; i++) {
        const r = st.abyssRibbons[i];
        const p = Math.max(0, Math.min(1, r.age / r.dur));
        // Long black-hole spaghettification: leading tip shoots straight into the core while tail fades in from outer air!
        const headF = Math.min(1, Math.pow(p / 0.46, 0.78));
        const tailF = p > 0.30 ? Math.pow((p - 0.30) / 0.70, 1.35) : 0;
        if (headF - tailF < 0.025) continue;

        const lifeEnv = Math.min(1, p / 0.14) * Math.min(1, (1 - p) / 0.14) * settleK;
        if (lifeEnv < 0.02) continue;

        const gx = r.gx, gy = r.gy;
        let ax = 0, ay = 0, aAl = 0, aW = 0;
        for (let k = 0; k <= SEGS; k++) {
            const u = k / SEGS;
            const f = tailF + (headF - tailF) * u; // 0 = outer gathering area, 1 = dead center of attack
            const rad = r.rInner + (r.rOuter - r.rInner) * Math.pow(1 - f, 1.25);
            const ang = r.baseAngle + r.swirlDir * r.curveTwist * Math.pow(f, 1.25);
            const flutter = Math.sin(f * 5.2 + r.wavePhase) * r.waveAmp * Math.pow(1 - f, 1.50) * Math.sin(u * Math.PI);
            const cosA = Math.cos(ang), sinA = Math.sin(ang);
            const x = gx + cosA * rad - sinA * flutter;
            const y = gy + sinA * rad * r.ySquash + cosA * flutter * 0.55;

            // Fade in smoothly from NOTHING in the outer gathering area (f = 0 -> 0.34), staying bold into the core!
            const outerFadeIn = Math.pow(Math.min(1, f / 0.34), 1.35);
            const tailSoft = Math.min(1, u / 0.18);
            const tipSoft = headF < 0.96 ? Math.min(1, (1 - u) / 0.10) : 1;
            const alpha = outerFadeIn * tailSoft * tipSoft * lifeEnv;

            // Broad flowing ribbon in outer air -> stretches razor-thin straight into the center of the attack!
            const thinToCenter = Math.pow(Math.max(0.04, 1 - f * 0.94), 1.28);
            const width = Math.max(1.1, r.baseW * thinToCenter * (0.45 + 0.55 * Math.min(1, u / 0.22)));

            if (k > 0) {
                const dx = x - ax, dy = y - ay;
                const sl = Math.hypot(dx, dy);
                const al = (aAl + alpha) * 0.5;
                if (sl >= 0.5 && al >= 0.012) {
                    const w = (aW + width) * 0.5;
                    fastDraw(texRibbon, ax, ay, whiteTint(al), Math.atan2(dy, dx), org, sl / segSpan, w * bandK);
                }
            }
            ax = x; ay = y; aAl = alpha; aW = width;
        }
    }
}

function spawnPrismSparkle(st, x, y, vx, vy, size, life, rgb = null) {
    if (st.sparkles.length >= MAX_SPARKLES) st.sparkles.shift();
    const col = rgb || PRISM_PALETTE[Math.floor(Math.random() * PRISM_PALETTE.length)];
    st.sparkles.push({
        x, y, vx, vy, size, life, maxLife: life,
        r: col[0], g: col[1], b: col[2],
        rot: (Math.random() - 0.5) * 0.35,
        phase: Math.random() * Math.PI * 2,
    });
}

function spawnRingBurst(st, x, y, r0, r1, durSec, r = 255, g = 148, b = 52) {
    if (st.ringBursts.length >= 20) st.ringBursts.shift();
    st.ringBursts.push({ x, y, r0, r1, bornSec: st.sec, durSec, r, g, b, rot: Math.random() * Math.PI * 2 });
}

function stepAllParticles(st, sec, playerCenter, settling) {
    const imploding = !settling && sec >= S_PULSE_2 && sec < S_DETONATE;
    const coreY = getSpellCoreY(st, sec);

    // 1. Step embers, meteors, rising sparks, inward air streaks & shockwave gale
    const arr = st.embers;
    for (let i = arr.length - 1; i >= 0; i--) {
        const p = arr[i];
        p.px = p.x;
        p.py = p.y;
        p.life--;
        if (p.life <= 0) { arr.splice(i, 1); continue; }
        if (settling) {
            // Smoothly release suction & gently drift upward/outward to rest!
            p.vx *= 0.93;
            p.vy = p.vy * 0.93 - 0.035;
        } else if (p.kind === 'rise') {
            if (imploding) {
                const dx = st.tx - p.x, dy = (st.ty - 14) - p.y;
                const d = Math.max(12, Math.hypot(dx, dy));
                p.vx = (p.vx + (dx / d) * 1.55) * 0.92;
                p.vy = (p.vy + (dy / d) * 1.55) * 0.92;
            } else {
                p.vx = (p.vx - (p.x - st.tx) * 0.004 + (Math.random() - 0.5) * 0.18) * 0.96;
                p.vy -= 0.048;
            }
        } else if (p.kind === 'air') {
            // Sweeping inward wind/air streams rushing toward spell or caster!
            const gx = p.b > 200 ? st.tx : playerCenter.X;
            const gy = p.b > 200 ? coreY : playerCenter.Y;
            const dx = gx - p.x, dy = gy - p.y;
            const d = Math.max(18, Math.hypot(dx, dy));
            p.vx = (p.vx + (dx / d) * 1.15) * 0.95;
            p.vy = (p.vy + (dy / d) * 1.15) * 0.95;
            if (d < 22) { arr.splice(i, 1); continue; }
        } else if (p.kind === 'meteor') {
            p.vy += 0.24;
            p.vx *= 0.988;
        } else if (p.kind === 'caster') {
            p.vy -= 0.042;
            p.vx *= 0.94;
        } else if (p.kind === 'gale') {
            p.vx *= 0.97;
            p.vy *= 0.95;
        }
        p.x += p.vx;
        p.y += p.vy;
    }

    // 2. Step Heavy-Only Black-Hole Suction Abyssal Ribbons (accelerating inward suction -> gentle reverse unwind on interrupt!)
    const ribs = st.abyssRibbons;
    const dt = 1 / 60;
    if (ribs.length > 0) {
        const tGoal = ribbonGoal(st, true, sec, playerCenter, settling);
        const cGoal = ribbonGoal(st, false, sec, playerCenter, settling);
        for (let i = ribs.length - 1; i >= 0; i--) {
            const r = ribs[i];
            // Glide the ribbon's own anchor toward its goal (critically smooth, never a jump/teleport)
            const goal = r.toTarget ? tGoal : cGoal;
            r.gx += (goal.X - r.gx) * 0.16;
            r.gy += (goal.Y - r.gy) * 0.16;
            if (settling) {
                // Reverse unwind gently outward back into nothing!
                r.age -= dt * 0.52;
                if (r.age <= 0) ribs.splice(i, 1);
            } else {
                const pullMult = imploding ? 1.85 : (sec >= S_GATHER ? 1.35 : 1.0);
                r.age += dt * pullMult;
                if (r.age >= r.dur) ribs.splice(i, 1);
            }
        }
    }

    // 3. Step Kazunori Ozawa Prismatic 4-Point Cross-Star Sparkles
    const spks = st.sparkles;
    for (let i = spks.length - 1; i >= 0; i--) {
        const s = spks[i];
        s.life--;
        if (s.life <= 0) { spks.splice(i, 1); continue; }
        if (settling) {
            s.vx *= 0.93;
            s.vy = s.vy * 0.94 - 0.03;
        } else if (imploding) {
            const dx = st.tx - s.x, dy = (st.ty - 24) - s.y;
            const d = Math.max(16, Math.hypot(dx, dy));
            s.vx = (s.vx + (dx / d) * 0.95) * 0.92;
            s.vy = (s.vy + (dy / d) * 0.95) * 0.92;
        } else {
            s.vx *= 0.97;
            s.vy = s.vy * 0.97 - 0.02;
        }
        s.x += s.vx;
        s.y += s.vy;
    }
}

export class CrimsonArchmageStaffProjectile extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/CrimsonArchmageStaffProjectile';
    }

    SetDefaults() {
        this.Projectile.width = 32;
        this.Projectile.height = 32;
        this.Projectile.friendly = true;
        this.Projectile.hostile = false;
        this.Projectile.magic = true;
        this.Projectile.penetrate = -1;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.timeLeft = 4000;
        this.Projectile.aiStyle = -1;
    }

    CanDamage() {
        return false; // Detonation applies 5000 base AoE damage at S_DETONATE (44.05s)
    }

    OnSpawn(proj) {
        if (proj) { explosionCamera.stop(proj.whoAmI); castStates.delete(proj.whoAmI); }
    }

    commitCast(proj, player, st, requestedMode) {
        const curMana = Number(player.statMana) || 0;
        if (curMana < EXPLOSION_WIDE_MANA) {
            if (proj.owner === Main.myPlayer) {
                triggerExplosionHudToast(`Not enough mana! Need ${EXPLOSION_WIDE_MANA} MP (${EXPLOSION_HEAVY_MANA} for Heavy)`, 75);
            }
            proj.Kill();
            return false;
        }

        let finalMode = requestedMode === 'heavy' ? 'heavy' : 'wide';
        let downgraded = false;
        if (finalMode === 'heavy' && curMana < EXPLOSION_HEAVY_MANA) {
            finalMode = 'wide';
            downgraded = true;
        }

        const cost = finalMode === 'heavy' ? EXPLOSION_HEAVY_MANA : EXPLOSION_WIDE_MANA;
        try {
            player.statMana = Math.max(0, curMana - cost);
            player.manaRegenDelay = Math.max(Number(player.manaRegenDelay) || 0, 300);
        } catch (_) { }

        // Lock exact target area right at the moment the cast commits — never moves afterward!
        const cur = resolveAimPoint(proj, player, 640, st.aimAngle);
        st.tx = cur.X;
        st.ty = snapToGroundBelow(cur.X, cur.Y, 220);
        st.mode = finalMode;
        st.isHeavy = finalMode === 'heavy';
        st.phase = 'cast';
        st.sec = 0;
        st.twirlHist.length = 0;

        // Lock movement + hotbar immediately on cast start & mute BGM!
        beginExplosionCastLock(player, proj.whoAmI);
        if (proj.owner === Main.myPlayer) {
            explosionCamera.start(proj.whoAmI);
            st.audioOk = playExplosionAudio();
            if (!st.audioOk) sound(SoundID.Item29, player.Center.X, player.Center.Y, 0.85, -0.3);
            if (downgraded) {
                triggerExplosionHudToast(`Need ${EXPLOSION_HEAVY_MANA} mana for Heavy! Casting Wide (${EXPLOSION_WIDE_MANA} MP)`, 80);
            } else {
                triggerExplosionHudToast(
                    st.isHeavy
                        ? `HEAVY EXPLOSION! (${EXPLOSION_HEAVY_MANA} MP - 100% Crit)`
                        : `Wide Explosion (${EXPLOSION_WIDE_MANA} MP)`,
                    65
                );
            }
        }
        if (Main.netMode !== 2) {
            spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 16, st.isHeavy ? 115 : 85, 0.55,
                255, st.isHeavy ? 56 : 148, st.isHeavy ? 42 : 52);
        }
        st.startWallMs = Date.now();
        return true;
    }

    AI(proj) {
        const player = Main.player[proj.owner];
        if (!player || !player.active || player.dead) {
            proj.Kill();
            return;
        }

        const nowGameTick = Number(Main.GameUpdateCount) || 0;
        let st = castStates.get(proj.whoAmI);
        // Guard against stale projectile slot reuse across leave/rejoin without closing the game!
        if (st && (
            Number(proj.timeLeft) >= 3998 ||
            nowGameTick < st.lastGameTick ||
            (nowGameTick - st.lastGameTick) > 120
        )) {
            explosionCamera.stop(proj.whoAmI);
            castStates.delete(proj.whoAmI);
            st = null;
        }
        if (!st) {
            // Secondary strict mana guard (blocks shooting even if anything bypasses CanUseItem!)
            if ((Number(player.statMana) || 0) < EXPLOSION_WIDE_MANA) {
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudToast(`Not enough mana! Need ${EXPLOSION_WIDE_MANA} MP (${EXPLOSION_HEAVY_MANA} for Heavy)`, 75);
                }
                proj.Kill();
                return;
            }
            const vx = Number(proj.velocity?.X) || 0;
            const vy = Number(proj.velocity?.Y) || 0;
            const initAngle = Math.hypot(vx, vy) > 0.05 ? Math.atan2(vy, vx) : (player.direction >= 0 ? 0 : Math.PI);
            const cur = resolveAimPoint(proj, player, 640, initAngle);
            const groundY = snapToGroundBelow(cur.X, cur.Y, 220);
            st = {
                phase: 'charge', // 'charge' (< 36 ticks -> Wide 150 MP) -> 'twirl' (hold >= 36 ticks -> Heavy 200 MP) -> 'cast'
                mode: 'wide',
                isHeavy: false,
                holdTicks: 0,
                twirlTicks: 0,
                ticks: 0,
                sec: 0,
                startWallMs: 0,
                lastGameTick: nowGameTick,
                aimAngle: initAngle,
                tx: cur.X,
                ty: groundY,
                circleSpawned: CIRCLES.map(() => false),
                tierPierced: CIRCLES.map(() => false),
                tierFlash: CIRCLES.map(() => 0),
                circleAngles: CIRCLES.map((_, i) => i * 0.7),
                innerAngles: CIRCLES.map((_, i) => -i * 1.1),
                bandAngles: CIRCLES.map((_, i) => i * 0.4),
                casterSigilAngle: 0,
                tipRingAngle: 0,
                nextCadenceIdx: 0,
                danceTriggered: [false, false, false],
                twirlHist: [],
                cadencePulse: 0,
                eyeFlarePulse: 0,
                bodyLean: 0,
                staffAngle: player.direction >= 0 ? -0.35 : (Math.PI + 0.35),
                shouted: false,
                pulse1: false,
                pulse2: false,
                silenced: false,
                detonated: false,
                surge1: false,
                surge2: false,
                collapsed: false,
                settling: false,
                settleSec: 0,
                settleFootX: player.Center.X,
                settleFootY: player.position.Y + player.height - 1,
                audioOk: false,
                perimBursts: [],
                embers: [],
                abyssRibbons: [],
                sparkles: [],
                ringBursts: [],
                bolts: [],
            };
            castStates.set(proj.whoAmI, st);
            proj.timeLeft = 3990;
            setActiveExplosionProj(proj.owner, proj.whoAmI);
        }

        st.lastGameTick = nowGameTick;
        st.ticks++;
        const c = player.MountedCenter;
        proj.Center = c;
        proj.velocity = Vector2.Zero;

        // ---------------- PRE-CAST CHARGE / TWIRL SELECTOR (Wide 150 MP vs Heavy 200 MP) ----------------
        if (st.phase === 'charge' || st.phase === 'twirl') {
            proj.timeLeft = 3990;
            const aim = resolveAimPoint(proj, player, 640, st.aimAngle);
            st.tx = aim.X;
            st.ty = snapToGroundBelow(aim.X, aim.Y, 220);
            st.aimAngle = Math.atan2(aim.Y - c.Y, aim.X - c.X);
            const dir = aim.X >= c.X ? 1 : -1;
            player.ChangeDir(dir);
            player.itemTime = Math.max(Number(player.itemTime) || 0, 4);
            player.itemAnimation = Math.max(Number(player.itemAnimation) || 0, 4);
            player.heldProj = proj.whoAmI;

            if (st.phase === 'charge') {
                if (player.channel) {
                    st.holdTicks++;
                    const pull = Math.min(1, st.holdTicks / HEAVY_HOLD_TICKS);
                    const localRot = -0.32 - pull * 0.96;
                    st.staffAngle = dir > 0 ? localRot : (Math.PI - localRot);
                    proj.rotation = st.staffAngle;
                    st.bodyLean = -0.14 * pull * dir;
                    try {
                        if (!player.mount || !player.mount.Active) {
                            player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.5);
                            player.fullRotation = st.bodyLean * (player.gravDir || 1);
                            player.headRotation = 0;
                        }
                        player.itemRotation = Math.atan2(Math.sin(proj.rotation) * dir, Math.cos(proj.rotation) * dir);
                    } catch (_) { }

                    const tipX = c.X + Math.cos(proj.rotation) * TIP_DIST;
                    const tipY = c.Y + Math.sin(proj.rotation) * TIP_DIST;
                    light(tipX, tipY, 0.7 + pull * 0.8, 0.22 + pull * 0.25, 0.14);
                    if (Main.netMode !== 2 && st.holdTicks % 3 === 0) {
                        const a = Math.random() * Math.PI * 2;
                        dust(tipX + Math.cos(a) * 24, tipY + Math.sin(a) * 24,
                            pull > 0.65 ? 228 : 60, -Math.cos(a) * 2.2, -Math.sin(a) * 2.2, 0.9 + pull * 0.45, true);
                    }

                    if (st.holdTicks >= HEAVY_HOLD_TICKS) {
                        if ((Number(player.statMana) || 0) >= EXPLOSION_HEAVY_MANA) {
                            st.phase = 'twirl';
                            st.twirlTicks = 0;
                            st.twirlHist.length = 0;
                            if (proj.owner === Main.myPlayer) {
                                sound(SoundID.Item29, c.X, c.Y, 0.85, 0.25);
                                triggerExplosionHudToast(`HEAVY READY — Release to cast! (${EXPLOSION_HEAVY_MANA} MP)`, 55);
                            }
                            if (Main.netMode !== 2) {
                                for (let k = 0; k < 10; k++) {
                                    const a = (k / 10) * Math.PI * 2;
                                    dust(tipX, tipY, k % 2 === 0 ? 60 : 228, Math.cos(a) * 4.2, Math.sin(a) * 4.2, 1.35, true);
                                }
                            }
                        } else {
                            this.commitCast(proj, player, st, 'heavy'); // cleanly downgrades to Wide + shows 200 MP toast
                        }
                    }
                } else {
                    this.commitCast(proj, player, st, 'wide');
                }
                return;
            }

            // st.phase === 'twirl': heroic circular twirl signaling Heavy Explosion (200 MP) ready on release!
            if (player.channel) {
                st.twirlTicks++;
                st.staffAngle += dir * 0.34;
                proj.rotation = st.staffAngle;
                st.casterSigilAngle += 0.055;
                st.tipRingAngle -= 0.09;
                st.bodyLean = Math.sin(st.twirlTicks * 0.22) * 0.10 * dir;
                try {
                    if (!player.mount || !player.mount.Active) {
                        player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.5);
                        player.fullRotation = st.bodyLean * (player.gravDir || 1);
                        player.headRotation = 0;
                    }
                    player.itemRotation = Math.atan2(Math.sin(proj.rotation) * dir, Math.cos(proj.rotation) * dir);
                } catch (_) { }

                if (Main.netMode !== 2) {
                    st.twirlHist.push({ ends: [{ a: proj.rotation, d: TIP_DIST }] });
                    if (st.twirlHist.length > 10) st.twirlHist.shift();
                    const tipX = c.X + Math.cos(proj.rotation) * TIP_DIST;
                    const tipY = c.Y + Math.sin(proj.rotation) * TIP_DIST;
                    light(tipX, tipY, 1.5, 0.36, 0.52);
                    if (st.twirlTicks % 2 === 0) {
                        dust(tipX, tipY, st.twirlTicks % 4 === 0 ? 60 : 27, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4, 1.25, true);
                    }
                }
            } else {
                this.commitCast(proj, player, st, 'heavy');
            }
            return;
        }

        // ---------------- INTERRUPT CHECK -> SMOOTH REVERSE-SPIN & SETTLE SEQUENCE ----------------
        if (!st.settling && !st.detonated && isExplosionInterrupted(proj.owner)) {
            explosionCamera.stop(proj.whoAmI);
            st.settling = true;
            st.settleSec = 0;
            st.settleFootX = player.Center.X;
            st.settleFootY = player.position.Y + player.height - 1;
            // Immediately release character pose & staff hold so player can move & fight freely!
            try {
                player.fullRotation = 0;
                player.headRotation = 0;
                player.itemRotation = 0;
                if (player.heldProj === proj.whoAmI) player.heldProj = -1;
            } catch (_) { }
            if (Main.netMode !== 2) {
                for (let k = 0; k < 14; k++) {
                    const a = (k / 14) * Math.PI * 2;
                    spawnPrismSparkle(st, st.tx + Math.cos(a) * 90, st.ty - 60 + Math.sin(a) * 45,
                        Math.cos(a) * 1.8, -0.8 - Math.random() * 1.2, 0.45 + Math.random() * 0.45, 48);
                }
            }
        }

        if (st.settling) {
            st.settleSec += 1 / 60;
            const u = Math.min(1, st.settleSec / SETTLE_DUR);
            proj.timeLeft = Math.max(2, Math.ceil((SETTLE_DUR - st.settleSec) * 60) + 6);

            // Smoothly decelerate forward rotation -> brief hang -> SLOW REVERSE ROTATION!
            const revMult = 0.48 - 1.12 * Math.min(1, u * 2.1);
            const damp = Math.max(0.18, 1 - u * 0.72);
            for (let i = 0; i < CIRCLES.length; i++) {
                st.circleAngles[i] += CIRCLES[i].spd * revMult * damp;
                st.innerAngles[i] += CIRCLES[i].innerSpd * revMult * damp;
                st.bandAngles[i] += CIRCLES[i].bandSpd * revMult * damp;
            }
            st.casterSigilAngle += 0.022 * revMult * damp;
            st.tipRingAngle -= 0.036 * revMult * damp;
            st.cadencePulse *= 0.85;
            st.eyeFlarePulse *= 0.85;
            for (let i = 0; i < st.tierFlash.length; i++) st.tierFlash[i] *= 0.85;

            if (Main.netMode !== 2) {
                stepAllParticles(st, st.sec, c, true);
                for (let i = st.bolts.length - 1; i >= 0; i--) {
                    if (--st.bolts[i].life <= 0) st.bolts.splice(i, 1);
                }
                for (let i = st.ringBursts.length - 1; i >= 0; i--) {
                    st.ringBursts[i].bornSec -= 0.01;
                    if (st.sec - st.ringBursts[i].bornSec >= st.ringBursts[i].durSec) st.ringBursts.splice(i, 1);
                }
                if (u < 0.72 && st.ticks % 4 === 0) {
                    const ci = CIRCLES[Math.floor(Math.random() * CIRCLES.length)];
                    if (st.sec >= ci.at) {
                        const a = Math.random() * Math.PI * 2;
                        spawnPrismSparkle(st,
                            st.tx + Math.cos(a) * ci.r * 0.85,
                            st.ty - ci.yOff + Math.sin(a) * ci.r * 0.28,
                            Math.cos(a) * 0.8, -0.6 - Math.random() * 0.9,
                            0.28 + Math.random() * 0.34, 34 + Math.floor(Math.random() * 20)
                        );
                    }
                }
            }
            const dim = Math.max(0, 1 - u);
            light(st.tx, st.ty - 90, 0.9 * dim, 0.32 * dim, 0.25 * dim);

            if (st.settleSec >= SETTLE_DUR) {
                proj.Kill();
            }
            return;
        }

        // ---------------- NORMAL ACTIVE CAST TIMELINE (0.00s .. 58.78s) ----------------
        if (proj.owner === Main.myPlayer) {
            const elapsed = getExplosionElapsedSec();
            if (elapsed >= 0) st.sec = Math.max(st.sec, elapsed);
            else st.sec = Math.max(st.sec, (Date.now() - st.startWallMs) / 1000);
        } else {
            st.sec = Math.max(st.sec, (Date.now() - st.startWallMs) / 1000);
        }

        const sec = st.sec;
        if (proj.owner === Main.myPlayer) explosionCamera.update(proj.whoAmI, sec);
        proj.timeLeft = Math.max(2, Math.ceil((S_END - sec) * 60) + 12);

        // Target area (st.tx, st.ty) stays strictly locked at the exact location shot on cast start!
        const dir = st.tx >= c.X ? 1 : -1;
        const buildFrac = Math.min(1, sec / S_DETONATE);

        // ---------------- EXPRESSIVE ANIME CHARACTER ANIMATION & "DANCE, DANCE, DANCE!" TWIRLS ----------------
        while (st.nextCadenceIdx < CADENCE_BEATS.length && sec >= CADENCE_BEATS[st.nextCadenceIdx]) {
            st.nextCadenceIdx++;
            st.cadencePulse = 1.0;
            st.eyeFlarePulse = Math.max(st.eyeFlarePulse, 0.95);
            if (Main.netMode !== 2) {
                spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 18, 68 + buildFrac * 45, 0.55, 255, 118, 42);
                for (let k = 0; k < 5; k++) {
                    const a = Math.random() * Math.PI * 2;
                    spawnPrismSparkle(st, player.Center.X + Math.cos(a) * 32, player.Center.Y + Math.sin(a) * 28,
                        Math.cos(a) * 1.6, -1.2 - Math.random() * 1.4, 0.42 + Math.random() * 0.38, 28);
                }
            }
        }
        st.cadencePulse *= 0.88;
        st.eyeFlarePulse *= 0.93;
        for (let i = 0; i < st.tierFlash.length; i++) st.tierFlash[i] *= 0.86;

        if (sec < S_COLLAPSE) {
            player.ChangeDir(dir);
            player.itemTime = Math.max(Number(player.itemTime) || 0, 4);
            player.itemAnimation = Math.max(Number(player.itemAnimation) || 0, 4);
            player.heldProj = proj.whoAmI;
            // Zero horizontal drift while chanting (movement is strictly locked until detonation or hit!)
            if (sec < S_DETONATE) {
                player.velocity = Vector2.new(0, player.velocity.Y);
            }
        }

        // Check "Dance, dance, dance!" (16.22s..18.80s) for 3 full 360-degree heroic staff twirls!
        let activeTwirlSpin = 0;
        let inDanceTwirl = false;
        for (let t = 0; t < DANCE_TWIRLS.length; t++) {
            const tw = DANCE_TWIRLS[t];
            if (sec >= tw.start && !st.danceTriggered[t]) {
                st.danceTriggered[t] = true;
                st.eyeFlarePulse = 1.25;
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 16, 90, 0.50, 255, 205, 86);
                    for (let k = 0; k < 10; k++) {
                        const a = (k / 10) * Math.PI * 2;
                        spawnPrismSparkle(st, c.X + Math.cos(a) * 36, c.Y + Math.sin(a) * 36,
                            Math.cos(a) * 2.4, Math.sin(a) * 2.4 - 0.8, 0.48 + Math.random() * 0.35, 26);
                    }
                }
            }
            if (sec >= tw.start && sec < tw.start + tw.dur) {
                const u = (sec - tw.start) / tw.dur;
                const ease = u < 0.5 ? (2 * u * u) : (1 - Math.pow(-2 * u + 2, 2) * 0.5);
                activeTwirlSpin = ease * Math.PI * 2;
                inDanceTwirl = true;
                break;
            }
        }

        // Compute clean stage-by-stage staff angle & whole-body lean (NO detached headRotation!)
        let targetStaffLocal = -1.05;
        let targetLean = 0;

        if (sec < 2.85) {
            const u = Math.min(1, sec / 1.25);
            const ease = 1 - Math.pow(1 - u, 3);
            targetStaffLocal = -0.18 - ease * 0.96;
            targetLean = -0.08 * ease * dir;
        } else if (sec < 24.65) {
            const sway = Math.sin(st.ticks * 0.055) * 0.07;
            const pulseLift = st.cadencePulse * 0.22;
            targetStaffLocal = -1.14 - pulseLift + sway;
            targetLean = (-0.08 - st.cadencePulse * 0.06 + sway * 0.30) * dir;
            if (inDanceTwirl) targetLean = Math.sin(activeTwirlSpin) * 0.14 * dir;
        } else if (sec < S_SHOUT) {
            const pFrac = (sec - 24.65) / (S_SHOUT - 24.65);
            const tremble = Math.sin(st.ticks * 1.35) * (0.025 + pFrac * 0.042);
            targetStaffLocal = -1.24 - st.cadencePulse * 0.14 + tremble;
            targetLean = (-0.12 - pFrac * 0.06) * dir;
        } else if (sec < S_DETONATE) {
            const sFrac = Math.min(1, (sec - S_SHOUT) / 0.32);
            const snap = 1 - Math.pow(1 - sFrac, 3);
            const aimToTarget = Math.atan2((st.ty - ZENITH_YOFF * 0.65) - c.Y, Math.abs(st.tx - c.X));
            const clampedAim = Math.max(-0.72, Math.min(0.24, aimToTarget));
            const tremble = Math.sin(st.ticks * 1.6) * 0.030;
            targetStaffLocal = -1.24 * (1 - snap) + (clampedAim + tremble) * snap;
            targetLean = (0.24 * snap - 0.12 * (1 - snap)) * dir;
        } else if (sec < S_COLLAPSE) {
            const bSec = sec - S_DETONATE;
            const recoil = Math.exp(-bSec * 0.42);
            const exhaust = Math.min(1, Math.max(0, (bSec - 3.5) / 6.0));
            targetStaffLocal = -0.15 - recoil * 0.45 + exhaust * 0.62;
            targetLean = (-0.25 * recoil + 0.08 * exhaust) * dir;
        }

        const baseWorldRot = dir > 0 ? targetStaffLocal : (Math.PI - targetStaffLocal);
        if (inDanceTwirl) {
            st.staffAngle = baseWorldRot + activeTwirlSpin * dir;
        } else {
            const lerpSpd = (sec >= S_SHOUT && sec < S_SHOUT + 0.45) ? 0.44 : 0.22;
            let diffRot = baseWorldRot - st.staffAngle;
            while (diffRot > Math.PI) diffRot -= Math.PI * 2;
            while (diffRot < -Math.PI) diffRot += Math.PI * 2;
            st.staffAngle += diffRot * lerpSpd;
        }
        proj.rotation = st.staffAngle;

        if (Main.netMode !== 2) {
            if (inDanceTwirl || (sec >= S_SHOUT && sec < S_SHOUT + 0.40)) {
                st.twirlHist.push({ ends: [{ a: proj.rotation, d: TIP_DIST }] });
                if (st.twirlHist.length > 9) st.twirlHist.shift();
            } else if (st.twirlHist.length > 0) {
                st.twirlHist.shift();
            }
        }

        if (sec < S_COLLAPSE) {
            st.bodyLean += (targetLean - st.bodyLean) * 0.22;
            try {
                if (!player.mount || !player.mount.Active) {
                    player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.5);
                    player.fullRotation = st.bodyLean * (player.gravDir || 1);
                    player.headRotation = 0;
                }
                player.itemRotation = Math.atan2(Math.sin(proj.rotation) * dir, Math.cos(proj.rotation) * dir);
            } catch (_) { }
        }

        const tipX = c.X + Math.cos(proj.rotation) * TIP_DIST;
        const tipY = c.Y + Math.sin(proj.rotation) * TIP_DIST;

        // Spin ALL 3 counter-rotating layers of each TRUE-3D circle smoothly faster toward climax!
        const spinMult = sec < S_GATHER
            ? (1.0 + (sec / S_GATHER) * 2.0 + st.cadencePulse * 1.4)
            : (3.0 + Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER)) * 8.5);
        for (let i = 0; i < CIRCLES.length; i++) {
            st.circleAngles[i] += CIRCLES[i].spd * spinMult;
            st.innerAngles[i] += CIRCLES[i].innerSpd * spinMult;
            st.bandAngles[i] += CIRCLES[i].bandSpd * spinMult;
        }
        st.casterSigilAngle += 0.026 * (1 + buildFrac * 2.4);
        st.tipRingAngle -= 0.048 * (1 + buildFrac * 3.0);

        // Step all pooled custom VFX particles (embers, S1 black abyssal wisps & Ozawa prismatic sparkles)
        if (Main.netMode !== 2) {
            stepAllParticles(st, sec, c, false);
            for (let i = st.bolts.length - 1; i >= 0; i--) {
                if (--st.bolts[i].life <= 0) st.bolts.splice(i, 1);
            }
            for (let i = st.ringBursts.length - 1; i >= 0; i--) {
                if (sec - st.ringBursts[i].bornSec >= st.ringBursts[i].durSec) st.ringBursts.splice(i, 1);
            }
        }

        // ---------------- PHASE 1: FULL CHANT, S1 BLACK ENERGY GATHERING, PRISMATIC SPARKLES & 5 STACKED 3D CIRCLES ----------------
        if (sec < S_DETONATE) {
            if (proj.owner === Main.myPlayer) {
                let lineText = '';
                for (let i = 0; i < CHANT_CUES.length; i++) {
                    const q = CHANT_CUES[i];
                    if (sec >= q.start && sec <= q.end) { lineText = q.text; break; }
                }
                const prog = Math.min(1, sec / S_DETONATE);
                const vig = sec < 24.65 ? (0.08 + prog * 0.28) : (0.36 + Math.min(1, (sec - 24.65) / (S_DETONATE - 24.65)) * 0.56);
                const skyDark = sec < 2.85 ? (sec / 2.85) * 0.08 : (0.08 + prog * 0.36);
                setExplosionHudChant(lineText, prog, vig, skyDark, st.isHeavy);
            }

            // Spawn bursts when each of the 5 3D magic circles unfolds!
            for (let i = 0; i < CIRCLES.length; i++) {
                if (!st.circleSpawned[i] && sec >= CIRCLES[i].at) {
                    st.circleSpawned[i] = true;
                    st.tierFlash[i] = 0.85;
                    const ci = CIRCLES[i];
                    const cy = st.ty - ci.yOff;
                    st.eyeFlarePulse = 1.05;
                    if (!st.audioOk) sound(SoundID.Item29, st.tx, cy, 0.72, -0.2 + i * 0.16);
                    if (Main.netMode !== 2) {
                        spawnRingBurst(st, st.tx, cy, ci.r * 0.35, ci.r * 1.95, 0.75, 255, 165, 58);
                        for (let k = 0; k < 22; k++) {
                            const a = (k / 22) * Math.PI * 2;
                            const spd = 2.8 + Math.random() * 4.2;
                            spawnEmber(st,
                                st.tx + Math.cos(a) * ci.r * 0.88,
                                cy + Math.sin(a) * ci.r * 0.34,
                                Math.cos(a) * spd,
                                Math.sin(a) * spd * 0.34 - 1.2 - Math.random() * 1.8,
                                36 + Math.floor(Math.random() * 24),
                                2.2 + Math.random() * 2.2,
                                'rise', 255, 198, 86
                            );
                        }
                        for (let k = 0; k < 10; k++) {
                            const a = (k / 10) * Math.PI * 2;
                            spawnPrismSparkle(st, st.tx + Math.cos(a) * ci.r * 0.9, cy + Math.sin(a) * ci.r * 0.3,
                                Math.cos(a) * 2.0, -1.0 - Math.random() * 1.5, 0.48 + Math.random() * 0.45, 36);
                        }
                    }
                    if (proj.owner === Main.myPlayer) {
                        shakeAt(st.tx, cy, 3.2 + i * 1.1, 12, Math.PI * 0.5, 8, -1);
                    }
                }
            }

            // "Explosion!!" vocal shout cue at 35.85s -> Forward Lunge + Focused Crimson Launch Beam!
            if (!st.shouted && sec >= S_SHOUT) {
                st.shouted = true;
                st.eyeFlarePulse = 1.6;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudShout();
                    shakeAt(st.tx, st.ty, 9, 26, Math.PI * 0.5, 10, -1);
                    shakeAt(st.tx, st.ty, 6, 22, 0, 8.5, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 20, 140, 0.70, 255, 88, 36);
                    spawnRingBurst(st, st.tx, st.ty - ZENITH_YOFF, 30, 215, 0.80, 255, 224, 120);
                }
            }

            // Tier-by-tier shatter flash as the Singularity Orb + Crimson Beam slam through Circles 5 -> 1!
            if (sec >= S_GATHER && sec < S_SILENCE) {
                const dive = Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER));
                const orbYOff = ZENITH_YOFF * (1 - dive * dive);
                const conv = sec >= S_PULSE_2 ? Math.min(1, (sec - S_PULSE_2) / (S_DETONATE - S_PULSE_2)) : 0;
                const convEase = conv * conv * conv;
                for (let i = CIRCLES.length - 1; i >= 0; i--) {
                    const tierYOff = CIRCLES[i].yOff * (1 - convEase * 0.94);
                    if (!st.tierPierced[i] && orbYOff <= tierYOff + 8) {
                        st.tierPierced[i] = true;
                        st.tierFlash[i] = 1.35;
                        const cy = st.ty - tierYOff;
                        if (Main.netMode !== 2) {
                            spawnRingBurst(st, st.tx, cy, CIRCLES[i].r * 0.45, CIRCLES[i].r * 2.25, 0.65, 255, 232, 130);
                            for (let k = 0; k < 14; k++) {
                                const a = (k / 14) * Math.PI * 2;
                                spawnEmber(st, st.tx + Math.cos(a) * CIRCLES[i].r * 0.65, cy + Math.sin(a) * CIRCLES[i].r * 0.22,
                                    Math.cos(a) * 5.2, Math.sin(a) * 1.8 - 1.5, 26, 2.5, 'rise', 255, 240, 155);
                            }
                        }
                        if (proj.owner === Main.myPlayer) {
                            shakeAt(st.tx, cy, 5.5 + (4 - i) * 1.2, 12, Math.PI * 0.5, 9, -1);
                        }
                    }
                }
            }

            // Gathering pulse surges matching audio peaks at 39.20s and 41.60s (+ S1 Ep2 mint-cyan implosion ring!)
            if (!st.pulse1 && sec >= S_PULSE_1) {
                st.pulse1 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 8, 20, Math.random() * Math.PI * 2, 10, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, st.tx, st.ty - 140, 220, 18, 0.65, 255, 160, 52);
                }
            }
            if (!st.pulse2 && sec >= S_PULSE_2) {
                st.pulse2 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 12, 26, Math.PI * 0.5, 11, -1);
                    shakeAt(st.tx, st.ty, 9, 22, 0, 10, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, st.tx, st.ty - 12, 270, 14, 0.85, 110, 255, 205); // S1 Ep2 mint-cyan implosion ring!
                    spawnRingBurst(st, st.tx, st.ty - 12, 240, 16, 0.72, 255, 236, 150);
                }
            }

            // ---------------- KAZUNORI OZAWA SEASON 1 + MOVIE GATHERING PARTICLES ----------------
            if (Main.netMode !== 2) {
                // 1. Heavy-Only Continuous Black-Hole Suction Abyssal Ribbons (reduced count, smooth anchor, zero teleport!)
                if (st.isHeavy && sec >= 0.40) {
                    const ribEvery = sec >= 24.65 ? 14 : (sec >= 9.15 ? 18 : 22);
                    if (st.ticks % ribEvery === 0) {
                        if (sec >= 2.85) {
                            spawnAbyssRibbon(st, true, buildFrac, sec, c);
                            if (Math.random() < 0.22) spawnAbyssRibbon(st, false, buildFrac, sec, c);
                        } else {
                            spawnAbyssRibbon(st, false, buildFrac, sec, c);
                        }
                    }
                }

                // 2. Inward Air / Wind Convergence Speed-Streaks rushing from across the area!
                if (sec >= 1.2 && st.ticks % (sec >= 24.65 ? 5 : 8) === 0) {
                    const toTarget = sec >= 2.85 && Math.random() < 0.58;
                    const gx = toTarget ? st.tx : c.X;
                    const gy = toTarget ? getSpellCoreY(st, sec) : c.Y;
                    const ang = Math.random() * Math.PI * 2;
                    const dist = 175 + Math.random() * 185;
                    spawnEmber(st,
                        gx + Math.cos(ang) * dist,
                        gy + Math.sin(ang) * dist * 0.60,
                        -Math.cos(ang) * (7.5 + buildFrac * 6.0),
                        -Math.sin(ang) * (4.8 + buildFrac * 3.8),
                        22 + Math.floor(Math.random() * 12),
                        1.9 + Math.random() * 1.4,
                        'air',
                        toTarget ? 120 : 145,
                        toTarget ? 228 : 195,
                        toTarget ? 255 : 190
                    );
                }

                // 3. Kazunori Ozawa Cosmic Prismatic 4-Point Cross-Star Sparkles glittering across the area!
                if (sec >= 0.35 && st.ticks % (sec >= 19.15 ? 5 : 7) === 0) {
                    const nearTarget = sec >= 2.85 && Math.random() < 0.62;
                    const bx = nearTarget ? st.tx : c.X;
                    const by = nearTarget ? (st.ty - 135) : (c.Y - 12);
                    const rx = (Math.random() - 0.5) * (nearTarget ? 360 : 210);
                    const ry = (Math.random() - 0.5) * (nearTarget ? 300 : 150);
                    spawnPrismSparkle(st, bx + rx, by + ry,
                        -rx * 0.008 + (Math.random() - 0.5) * 0.8,
                        -0.45 - Math.random() * 1.1,
                        0.28 + Math.random() * (0.48 + buildFrac * 0.32),
                        28 + Math.floor(Math.random() * 24)
                    );
                }

                // 4. Caster rising golden-crimson mana helix + ruby crystal intake
                if (st.ticks % 5 === 0) {
                    const ang = st.ticks * 0.28 + Math.random() * 0.6;
                    const rad = 16 + Math.random() * 26;
                    spawnEmber(st,
                        player.Center.X + Math.cos(ang) * rad,
                        player.position.Y + player.height - Math.random() * 10,
                        -Math.sin(ang) * 1.4, -1.5 - Math.random() * (1.8 + buildFrac * 2.4),
                        26 + Math.floor(Math.random() * 16),
                        2.0 + Math.random() * 1.8,
                        'caster', 255, Math.random() < 0.5 ? 210 : 96, Math.random() < 0.5 ? 92 : 46
                    );
                }
                if (st.ticks % 5 === 0) {
                    const intensity = 1 + Math.floor(buildFrac * 2);
                    for (let k = 0; k < intensity; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const dist = 36 + Math.random() * 64;
                        dust(tipX + Math.cos(a) * dist, tipY + Math.sin(a) * dist,
                            Math.random() < 0.55 ? 60 : 228,
                            -Math.cos(a) * 3.8, -Math.sin(a) * 3.8, 1.0 + buildFrac * 0.55, true);
                    }
                }
                if (sec >= 2.85) {
                    if (st.ticks % (sec >= S_GATHER ? 2 : 3) === 0) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 24 + Math.random() * 150;
                        spawnEmber(st,
                            st.tx + Math.cos(a) * r,
                            st.ty + Math.sin(a) * r * 0.30,
                            -Math.sin(a) * 1.5,
                            -1.8 - Math.random() * (3.2 + buildFrac * 3.4),
                            32 + Math.floor(Math.random() * 24),
                            2.2 + Math.random() * 2.4,
                            'rise', 255, Math.random() < 0.65 ? 180 : 72, Math.random() < 0.45 ? 96 : 28
                        );
                    }
                    if (st.ticks % 6 === 0) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 30 + Math.random() * 145;
                        dust(st.tx + Math.cos(a) * r, st.ty + Math.sin(a) * r * 0.30,
                            Math.random() < 0.55 ? 6 : 259,
                            -Math.cos(a) * 1.6, -2.5 - Math.random() * 4.2, 1.2 + Math.random() * 0.65, true);
                    }
                }
                if (st.ticks % 10 === 0) {
                    sparkle(tipX, tipY, Color.new(255, 92, 62, 0), 0.95 + buildFrac * 1.25, 0, -0.5, 16);
                }
                // Crackling crimson-gold lightning between staff ruby & sky array during overdrive!
                if (sec >= 24.65 && st.ticks % (sec >= S_SHOUT ? 5 : 14) === 0) {
                    const targetTier = CIRCLES[Math.floor(Math.random() * CIRCLES.length)];
                    const a = Math.random() * Math.PI * 2;
                    st.bolts.push({
                        x0: tipX, y0: tipY,
                        x1: st.tx + Math.cos(a) * targetTier.r * 0.65,
                        y1: st.ty - targetTier.yOff + Math.sin(a) * targetTier.r * 0.24,
                        life: 5, width: sec >= S_SHOUT ? 4.2 : 2.6
                    });
                }
            }

            const lBoost = 0.55 + buildFrac * 2.1;
            light(tipX, tipY, 1.2 * lBoost, 0.30 * lBoost, 0.16 * lBoost);
            light(st.tx, st.ty - 110, 1.4 * lBoost, 0.48 * lBoost, 0.14 * lBoost);

            if (sec >= S_GATHER && sec < S_SILENCE && st.ticks % 10 === 0) {
                const gFrac = (sec - S_GATHER) / (S_SILENCE - S_GATHER);
                shakeAt(st.tx, st.ty, 3.8 + gFrac * 8.2, 12, Math.random() * Math.PI * 2, 10, -1);
            }

            // Heavy's pre-detonation flash is drawn in world space at the blast below.
            if (!st.silenced && sec >= S_SILENCE) st.silenced = true;
        }

        // ---------------- PHASE 2: DETONATION AT 44.05s (EXPLOSION!!) ----------------
        if (!st.detonated && sec >= S_DETONATE) {
            st.detonated = true;
            // Release movement & hotbar cast lock once the Explosion has fired!
            releaseExplosionCastLock(proj.owner);

            if (proj.owner === Main.myPlayer) {
                triggerExplosionHudBoom();
                shakeAt(st.tx, st.ty, 26, 64, Math.PI * 0.5, 11, -1);
                shakeAt(st.tx, st.ty, 22, 56, 0, 9.5, -1);
                if (!st.audioOk) {
                    sound(SoundID.Item14, st.tx, st.ty, 1.0, -0.45);
                    sound(SoundID.Item62, st.tx, st.ty, 1.0, -0.35);
                    sound(SoundID.Item119, st.tx, st.ty, 0.9, -0.5);
                }
            }

            for (let k = 0; k < 28; k++) {
                const a = (k / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
                const dist = 65 + Math.random() * 280;
                st.perimBursts.push({
                    x: st.tx + Math.cos(a) * dist,
                    y: st.ty + Math.sin(a) * dist * 0.30 - Math.random() * 65,
                    delaySec: (k < 14 ? Math.random() * 1.4 : 1.5 + Math.random() * 5.2),
                    scale: 0.85 + Math.random() * 1.15,
                });
            }

            if (Main.netMode !== 2) {
                for (let k = 0; k < 34; k++) {
                    const ang = -Math.PI * (0.12 + Math.random() * 0.76);
                    const spd = 7 + Math.random() * 16;
                    spawnEmber(st,
                        st.tx + (Math.random() - 0.5) * 70,
                        st.ty - 20 - Math.random() * 90,
                        Math.cos(ang) * spd,
                        Math.sin(ang) * spd - 3,
                        55 + Math.floor(Math.random() * 65),
                        3.4 + Math.random() * 3.6,
                        'meteor', 255, Math.random() < 0.5 ? 220 : 108, Math.random() < 0.4 ? 110 : 32
                    );
                }
                for (let k = 0; k < 28; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = 5 + Math.random() * 18;
                    dust(st.tx + (Math.random() - 0.5) * 48, st.ty + (Math.random() - 0.5) * 24,
                        k % 3 === 0 ? 259 : (k % 3 === 1 ? 6 : 31),
                        Math.cos(a) * spd, Math.sin(a) * spd * 0.5 - 4 - Math.random() * 9,
                        2.1 + Math.random() * 1.4, k % 3 !== 2);
                }
            }

            // MASSIVE EXPLOSION HIT: 5000 base AoE damage (guaranteed 100% CRITICAL STRIKE on Heavy mode!)
            if (proj.owner === Main.myPlayer) {
                const defMult = Main.masterMode ? 1.0 : (Main.expertMode ? 0.75 : 0.5);
                for (const idx of hostileNPCs()) {
                    const npc = Main.npc[idx];
                    if (!npc || !npc.active || npc.life <= 0 || npc.friendly || npc.dontTakeDamage) continue;
                    const nc = npc.Center;
                    const dx = nc.X - st.tx;
                    const dy = nc.Y - st.ty;
                    const inDome = (dx * dx + dy * dy) <= (BLAST_RADIUS * BLAST_RADIUS);
                    const inPillar = Math.abs(dx) <= PILLAR_HALF_W && nc.Y <= st.ty + 120 && nc.Y >= st.ty - PILLAR_H;
                    if (!inDome && !inPillar) continue;

                    const defComp = Math.round(Math.max(0, Number(npc.defense) || 0) * defMult);
                    const targetHit = 5000;
                    const hitDir = dx >= 0 ? 1 : -1;
                    try {
                        strikeNPC(player, npc, targetHit + defComp, 14, hitDir, st.isHeavy, st.isHeavy);
                        // Hellfire for 10 seconds; do not stack Daybreak on the blast.
                        buff(npc, BuffID.OnFire3, 600);
                    } catch (_) { }

                    if (Main.netMode !== 2) {
                        for (let p = 0; p < 6; p++) {
                            const pa = Math.random() * Math.PI * 2;
                            const spd = 4 + Math.random() * 8;
                            dust(nc.X, nc.Y, p % 2 === 0 ? 6 : 259, Math.cos(pa) * spd, Math.sin(pa) * spd, 1.8, true);
                        }
                    }
                }
            }
        }

        // ---------------- PHASE 3: 10.7s INFERNO AFTERMATH & COLLAPSE AT 54.78s ----------------
        if (sec > S_DETONATE) {
            const bSec = sec - S_DETONATE;

            if (!st.surge1 && sec >= S_SURGE_1) {
                st.surge1 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 18, 38, Math.PI * 0.5, 10, -1);
                    shakeAt(st.tx, st.ty, 14, 34, 0, 8.5, -1);
                }
                if (Main.netMode !== 2) {
                    for (let k = 0; k < 16; k++) {
                        const ang = -Math.PI * (0.15 + Math.random() * 0.70);
                        const spd = 6 + Math.random() * 13;
                        spawnEmber(st, st.tx + (Math.random() - 0.5) * 90, st.ty - 120 - Math.random() * 160,
                            Math.cos(ang) * spd, Math.sin(ang) * spd, 48 + Math.floor(Math.random() * 48),
                            3.2 + Math.random() * 2.8, 'meteor', 255, 175, 58);
                    }
                }
            }
            if (!st.surge2 && sec >= S_SURGE_2) {
                st.surge2 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 14, 30, Math.PI * 0.5, 9, -1);
                    shakeAt(st.tx, st.ty, 10, 26, 0, 8, -1);
                }
            }

            const fade = Math.max(0, 1 - bSec / (S_END - S_DETONATE));
            light(st.tx, st.ty - 40, 3.6 * fade, 1.60 * fade, 0.48 * fade);
            light(st.tx, st.ty - 240, 3.0 * fade, 1.18 * fade, 0.34 * fade);
            light(st.tx, st.ty - 420, 2.4 * fade, 0.84 * fade, 0.24 * fade);

            if (Main.netMode !== 2) {
                if (bSec < 4.8 && st.ticks % 4 === 0) {
                    const awayDir = c.X >= st.tx ? 1 : -1;
                    spawnEmber(st,
                        c.X - awayDir * (140 + Math.random() * 140),
                        c.Y + (Math.random() - 0.5) * 180,
                        awayDir * (16 + Math.random() * 14),
                        (Math.random() - 0.5) * 2.2,
                        18 + Math.floor(Math.random() * 12),
                        2.6 + Math.random() * 2.0,
                        'gale', 255, Math.random() < 0.5 ? 210 : 120, 65
                    );
                }
                if (bSec > 0.35 && bSec < 9.5 && st.ticks % 12 === 0 && Math.random() < 0.65) {
                    const capCy = st.ty - 220 - Math.min(1, bSec / 3.5) * 170;
                    const x0 = st.tx + (Math.random() - 0.5) * 240;
                    const y0 = capCy + (Math.random() - 0.5) * 80;
                    st.bolts.push({
                        x0, y0,
                        x1: x0 + (Math.random() - 0.5) * 130,
                        y1: y0 + 30 + Math.random() * 90,
                        life: 5, width: 3.2
                    });
                }
                if (bSec < 12.5 && st.ticks % 4 === 0) {
                    const count = bSec < 6.0 ? 2 : 1;
                    for (let k = 0; k < count; k++) {
                        const rx = st.tx + (Math.random() - 0.5) * (180 + bSec * 28);
                        const ry = st.ty - Math.random() * Math.min(480, 160 + bSec * 55);
                        dust(rx, ry, bSec > 8.5 && Math.random() < 0.45 ? 31 : (Math.random() < 0.7 ? 6 : 259),
                            (Math.random() - 0.5) * 3.5, -2.5 - Math.random() * 5.0,
                            1.4 + Math.random() * 1.2, bSec <= 8.5);
                    }
                }
            }

            if (!st.collapsed && sec >= S_COLLAPSE) {
                st.collapsed = true;
                triggerExplosionExhaustion(player);
                if (proj.owner === Main.myPlayer) {
                    shakeAt(player.Center.X, player.Center.Y, 6, 10, Math.PI * 0.5, 8, -1);
                    if (!st.audioOk) sound(SoundID.Dig, player.Center.X, player.Center.Y, 0.85, -0.35);
                }
            }
        }

        if (sec >= S_END) {
            proj.Kill();
        }
    }

    PreDraw(proj, lightColor) {
        const st = castStates.get(proj.whoAmI);
        if (!st) return false;
        const player = Main.player[proj.owner];
        if (!player || !player.active) return false;

        const c = player.MountedCenter;
        const dir = st.tx >= c.X ? 1 : -1;
        beginFastDraw();

        const texOuter3D = fxTexture('ExplosionCircleOuter3D');
        const texInner3D = fxTexture('ExplosionCircleInner3D');
        const texBand3D  = fxTexture('ExplosionCircleRuneBand3D');
        const texShock3D = fxTexture('ExplosionShockRing3D');
        const texSmoke3D = fxTexture('ExplosionSmokeRing3D');
        const texDome    = fxTexture('ExplosionDome');
        const texSpiky   = fxTexture('ExplosionSpikyBurst');
        const texSing    = fxTexture('ExplosionSingularity');
        const texRibbon  = fxTexture('ExplosionRibbonSeg');
        const texStar    = fxTexture('ExplosionPrismaticStar');
        const texPillar  = fxTexture('ExplosionPillar');
        const texEye     = fxTexture('ExplosionEyeFlare');
        const texRays    = fxTexture('ExplosionGodRays');
        const texGlow    = fxTexture('Glow');
        const texSmear   = fxTexture('SmearBar');

        // Pre-cast Stick Charge / Heavy Twirl preview (before releasing to lock target & start the Explosion chant!)
        if (st.phase === 'charge' || st.phase === 'twirl') {
            const isTwirl = st.phase === 'twirl';
            const pull = isTwirl ? 1.0 : Math.min(1, st.holdTicks / HEAVY_HOLD_TICKS);
            if (isTwirl && texBand3D) {
                const fx = player.Center.X;
                const fy = player.position.Y + player.height - 1;
                drawPlanarGlow(texGlow, fx, fy, 46, addRGB(90, 48, 255, 0.42), 0.34);
                drawSheet3D(texBand3D, 4, 6, st.casterSigilAngle, PERIOD_45, fx, fy, 34, addRGB(255, 118, 62, 0.88));
            }
            if (isTwirl && st.twirlHist.length >= 2) {
                drawSmear(c.X, c.Y, st.twirlHist, [
                    { color: [68, 52, 235], width: 2.5, k: 0.60 },
                    { color: [255, 58, 32], width: 1.5, k: 0.58 },
                    { color: [255, 226, 130], width: 0.65, k: 0.52 },
                ], 0.06, 48);
            }
            try {
                const tex = Terraria.GameContent.TextureAssets.Projectile[proj.type].Value;
                if (tex) {
                    const sp = Main.screenPosition;
                    const se = dir < 0 ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None;
                    Main.spriteBatch[DRAW_V](
                        tex,
                        Vector2.new(c.X - sp.X, c.Y - sp.Y),
                        null,
                        lightColor,
                        proj.rotation,
                        Vector2.new(16, tex.Height * 0.5),
                        Vector2.new(1.10, 1.10),
                        se,
                        0
                    );
                }
            } catch (_) { }

            const tipX = c.X + Math.cos(proj.rotation) * TIP_DIST;
            const tipY = c.Y + Math.sin(proj.rotation) * TIP_DIST;
            if (isTwirl) {
                if (texBand3D) drawSheet3D(texBand3D, 4, 6, st.tipRingAngle, PERIOD_45, tipX, tipY, 22, addRGB(145, 110, 255, 0.88));
                drawGlow(tipX, tipY, 36, glow(255, 42, 62, 0.88));
                drawGlow(tipX, tipY, 18, glow(255, 238, 165, 0.96));
                drawFlare(tipX, tipY, 1.15, glow(255, 198, 110, 0.95), st.ticks * 0.14);
            } else {
                drawGlow(tipX, tipY, 14 + pull * 18, glow(255, 68, 34, 0.45 + pull * 0.40));
                drawFlare(tipX, tipY, 0.35 + pull * 0.55, glow(255, 215, 110, 0.65 + pull * 0.30), st.ticks * 0.08);
            }
            return false;
        }

        const sec = st.sec;
        const settling = st.settling;
        const settleU = settling ? Math.min(1, st.settleSec / SETTLE_DUR) : 0;
        const settleFade = settling ? Math.pow(Math.max(0, 1 - settleU), 1.65) : 1;

        // 0. Personal TRUE-3D Horizontal Caster Sigil (rotates smoothly in reverse & fades on interrupt!)
        if ((sec < S_DETONATE + 2.2 || settling) && texBand3D) {
            const sigPop = Math.min(1, sec / 0.55);
            const sigFade = (sec >= S_DETONATE ? Math.max(0, 1 - (sec - S_DETONATE) / 2.2) : sigPop) * settleFade;
            if (sigFade > 0.01) {
                const fx = settling ? st.settleFootX : player.Center.X;
                const fy = settling ? st.settleFootY : (player.position.Y + player.height - 1);
                const sigR = (36 + Math.min(1, sec / S_SHOUT) * 22 + st.cadencePulse * 8) * (0.4 + 0.6 * sigPop) * (1 + settleU * 0.16);
                drawPlanarGlow(texGlow, fx, fy, sigR * 1.35, addRGB(255, 62, 24, 0.44 * sigFade), 0.34);
                drawSheet3D(texBand3D, 4, 6, st.casterSigilAngle, PERIOD_45, fx, fy, sigR, addRGB(255, 196, 88, 0.94 * sigFade));
                if (texInner3D) {
                    drawSheet3D(texInner3D, 4, 6, -st.casterSigilAngle * 1.45, PERIOD_45, fx, fy, sigR * 0.74, addRGB(255, 110, 42, 0.78 * sigFade));
                }
            }
        }

        // 1. Held Staff, Twirl Smears, Staff-Tip Mini 3D Halo, Crimson Starburst & Glowing Red Eye Glint (hidden once interrupted!)
        if (!settling && sec < S_COLLAPSE) {
            if (st.twirlHist.length >= 2) {
                drawSmear(c.X, c.Y, st.twirlHist, [
                    { color: [255, 48, 22], width: 2.1, k: 0.62 },
                    { color: [255, 168, 56], width: 1.15, k: 0.55 },
                    { color: [255, 246, 185], width: 0.55, k: 0.50 },
                ], 0.06, 48);
            }

            try {
                const tex = Terraria.GameContent.TextureAssets.Projectile[proj.type].Value;
                if (tex) {
                    const sp = Main.screenPosition;
                    const se = dir < 0 ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None;
                    Main.spriteBatch[DRAW_V](
                        tex,
                        Vector2.new(c.X - sp.X, c.Y - sp.Y),
                        null,
                        lightColor,
                        proj.rotation,
                        Vector2.new(16, tex.Height * 0.5),
                        Vector2.new(1.10, 1.10),
                        se,
                        0
                    );
                }
            } catch (_) { }

            const tipX = c.X + Math.cos(proj.rotation) * TIP_DIST;
            const tipY = c.Y + Math.sin(proj.rotation) * TIP_DIST;
            const charge = Math.min(1, sec / S_DETONATE);
            const pulse = 0.88 + Math.sin(st.ticks * 0.34) * 0.12 + st.cadencePulse * 0.35;
            if (sec < S_DETONATE) {
                if (texBand3D && sec >= 0.4) {
                    const miniPop = Math.min(1, (sec - 0.4) / 0.5);
                    const miniR = (18 + charge * 18 + st.cadencePulse * 6) * miniPop;
                    drawSheet3D(texBand3D, 4, 6, st.tipRingAngle, PERIOD_45, tipX, tipY, miniR, addRGB(255, 198, 92, 0.88 * miniPop));
                }
                drawGlow(tipX, tipY, (22 + charge * 46) * pulse, glow(255, 42, 48, 0.82 * (0.34 + charge * 0.66)));
                drawGlow(tipX, tipY, (11 + charge * 24) * pulse, glow(255, 224, 130, 0.94 * (0.32 + charge * 0.68)));
                drawFlare(tipX, tipY, (0.58 + charge * 1.30) * pulse, glow(255, 210, 110, 0.92), st.ticks * 0.09);

                // Iconic Movie/S1 Crimson-Rimmed 4-Point Prismatic Cross-Star on the Ruby Orb!
                if (texStar && (sec >= 16.0 || st.cadencePulse > 0.25)) {
                    const ss = (0.55 + charge * 0.95 + st.cadencePulse * 0.72) * pulse;
                    const rot = st.ticks * 0.02 + 0.35;
                    drawFX(texStar, tipX, tipY, addRGB(255, 48, 72, 0.92), rot, texStar.Width * 0.5, texStar.Height * 0.5, ss * 1.35, ss * 1.35);
                    drawFX(texStar, tipX, tipY, addRGB(255, 250, 232, 0.96), rot, texStar.Width * 0.5, texStar.Height * 0.5, ss * 0.88, ss * 0.88);
                }
            }

            // During "Explosion!!" shout (35.85s..38.10s): FOCUSED CRIMSON LAUNCH BEAM + lightning lances staff ruby -> Zenith Crown!
            if (sec >= S_SHOUT && sec < S_GATHER + 0.55) {
                const zy = st.ty - ZENITH_YOFF;
                const beamFade = sec < S_GATHER ? Math.min(1, (sec - S_SHOUT) / 0.14) : Math.max(0, 1 - (sec - S_GATHER) / 0.55);
                const beamPulse = 0.88 + Math.sin(st.ticks * 0.9) * 0.18;
                drawLaunchBeam(tipX, tipY, st.tx, zy, beamFade, beamPulse);
                drawLightningSegment(tipX, tipY, st.tx, zy, glow(255, 248, 195, 0.96 * beamFade), glow(255, 58, 28, 0.72 * beamFade), 4.4, 28);
                if (st.ticks % 2 === 0) {
                    drawLightningSegment(tipX, tipY, st.tx + (Math.random() - 0.5) * 60, zy + (Math.random() - 0.5) * 20,
                        glow(255, 224, 128, 0.82 * beamFade), glow(255, 42, 32, 0.55 * beamFade), 2.5, 40);
                }
            }
        }

        // 2. THE 5 STACKED TRUE-3D HORIZONTAL ROTATING KONOSUBA MAGIC CIRCLES (Chant -> Beam Slam -> Implosion / Smooth Reverse Settle!)
        if (sec < S_DETONATE + 0.35 || settling) {
            const conv = (!settling && sec >= S_PULSE_2) ? Math.min(1, (sec - S_PULSE_2) / (S_DETONATE - S_PULSE_2)) : 0;
            const convEase = conv * conv * conv;
            const postFade = (sec >= S_DETONATE ? Math.max(0, 1 - (sec - S_DETONATE) / 0.35) : 1) * settleFade;

            // Vertical luminous targeting spire & S1 Ep10 Crimson-Rimmed Vertical Beam Slam!
            if (sec >= 9.15 && sec < S_DETONATE && texPillar && postFade > 0.01) {
                const beamProg = Math.min(1, (sec - 9.15) / 18.0) * postFade;
                const inBeamSlam = !settling && sec >= S_GATHER;
                const needleFade = (!settling && sec >= 43.15) ? Math.max(0.18, 1 - (sec - 43.15) / 0.65) : 1;
                const gBoost = inBeamSlam ? (1.85 * needleFade) : (sec >= 24.65 ? 1.25 : 0.75);
                const topH = (sec >= 24.65 ? (ZENITH_YOFF + 140) : (sec >= 13.35 ? 210 : 120)) * (1 - convEase * 0.55);
                const beamW = (24 + beamProg * 52) * gBoost * (0.92 + Math.sin(st.ticks * 0.55) * 0.08);
                // S1 Ep10 crimson outer beam + blazing yellow-white inner laser column!
                drawFX(texPillar, st.tx, st.ty - topH * 0.5, glow(255, 38, 18, (inBeamSlam ? 0.90 : 0.55) * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 1.65) / texPillar.Width, topH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - topH * 0.5, glow(255, 246, 175, (inBeamSlam ? 0.94 : 0.50) * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 0.62) / texPillar.Width, topH / texPillar.Height);

                // 2 Interwoven 3D Helical Mana Ribbons spiraling up the targeting spire (20 fastDraws vs 96 before!)
                if (texSmear) {
                    const helixOrg = originFor('smearLeft', 0, texSmear.Height * 0.5);
                    const helixTop = Math.min(topH, ZENITH_YOFF * (1 - convEase * 0.85));
                    const rBase = (58 + beamProg * 36) * (1 - convEase * 0.75) * (1 + settleU * 0.30);
                    const steps = 10;
                    for (let h = 0; h < 2; h++) {
                        let px = 0, py = 0;
                        const phase = st.ticks * (settling ? -0.05 : 0.12) + h * Math.PI;
                        for (let s = 0; s <= steps; s++) {
                            const f = s / steps;
                            const ang = phase + f * Math.PI * 3.2;
                            const rad = rBase * (1 - f * 0.42);
                            const qx = st.tx + Math.cos(ang) * rad;
                            const qy = st.ty - f * helixTop + Math.sin(ang) * rad * 0.28;
                            if (s > 0) {
                                const depth = 0.55 + 0.45 * Math.sin(ang);
                                const env = Math.sin(f * Math.PI);
                                const sdx = qx - px, sdy = qy - py;
                                const sl = Math.hypot(sdx, sdy);
                                if (sl > 1) {
                                    const al = 0.78 * beamProg * env * depth;
                                    fastDraw(texSmear, px, py, glow(255, 168, 68, al), Math.atan2(sdy, sdx), helixOrg, sl / texSmear.Width, 5.2 / texSmear.Height);
                                }
                            }
                            px = qx; py = qy;
                        }
                    }
                }
            }

            // Render ALL 5 Stacked Magic Circles via pre-baked TRUE-3D pinhole-perspective rotating sheets!
            for (let i = 0; i < CIRCLES.length; i++) {
                const ci = CIRCLES[i];
                if (sec < ci.at) continue;
                const localSec = sec - ci.at;
                const pop = Math.min(1, localSec / 0.40);
                const spring = pop < 1 ? (1 - Math.pow(1 - pop, 3)) * 1.14 : 1.0;

                const cy = st.ty - ci.yOff * (1 - convEase * 0.94) - (settling ? settleU * 14 : 0);
                const expandAfter = (!settling && sec >= S_DETONATE) ? (1 + (sec - S_DETONATE) * 10.5) : (1 + settleU * 0.14);
                const radius = ci.r * spring * (1 - convEase * 0.72) * expandAfter;
                const flashBoost = st.tierFlash[i] || 0;
                const bright = Math.min(1.45, Math.min(1, pop * 1.25) * postFade * (0.88 + Math.sin(st.ticks * 0.24 + i) * 0.12 + st.cadencePulse * 0.16 + flashBoost * 0.75));
                if (bright <= 0.01) continue;

                const primTex = ci.primary === 'outer' ? texOuter3D : texInner3D;
                const primPer = ci.primary === 'outer' ? PERIOD_60 : PERIOD_45;
                const secTex  = ci.primary === 'outer' ? texInner3D : texOuter3D;
                const secPer  = ci.primary === 'outer' ? PERIOD_45 : PERIOD_60;

                if (i === 0) {
                    drawPlanarGlow(texGlow, st.tx, cy, radius * 1.32, addRGB(255, 62, 18, 0.42 * Math.min(1, bright)), 0.34);
                }

                if (ci.hasBand && texBand3D) {
                    drawSheet3D(texBand3D, 4, 6, st.bandAngles[i], PERIOD_45, st.tx, cy, radius * 1.13, addRGB(255, 128, 42, 0.80 * Math.min(1, bright)));
                }
                if (primTex) {
                    drawSheet3D(primTex, 4, 6, st.circleAngles[i], primPer, st.tx, cy, radius, addRGB(255, 224, 132, Math.min(1, 0.98 * bright)));
                }
                if (secTex) {
                    drawSheet3D(secTex, 4, 6, st.innerAngles[i], secPer, st.tx, cy, radius * 0.74, addRGB(255, 196, 84, 0.82 * Math.min(1, bright)));
                }
                if (flashBoost > 0.08 && primTex) {
                    drawSheet3D(primTex, 4, 6, st.circleAngles[i], primPer, st.tx, cy, radius * (1 + flashBoost * 0.14), addRGB(255, 252, 224, Math.min(1, flashBoost)));
                }

                if (!settling && i > 0 && sec < S_DETONATE && (st.ticks + i * 3) % (sec >= S_GATHER ? 6 : 14) === 0) {
                    const prevY = st.ty - CIRCLES[i - 1].yOff * (1 - convEase * 0.94);
                    const ang = Math.random() * Math.PI * 2;
                    const x0 = st.tx + Math.cos(ang) * radius * 0.74;
                    const x1 = st.tx + Math.cos(ang + 0.5) * CIRCLES[i - 1].r * (1 - convEase * 0.7) * 0.74;
                    drawLightningSegment(x0, cy, x1, prevY, glow(255, 242, 178, 0.92), glow(255, 58, 28, 0.65), 2.8);
                }
            }

            // Heavy-Only Continuous Black-Hole Suction Abyssal Ribbons (1-pass baked sprite; zero teleport!)
            if (st.isHeavy && texRibbon && st.abyssRibbons.length > 0 && sec < S_DETONATE) {
                drawAbyssalRibbons(st, settling, settleFade, texRibbon);
                if (sec >= 2.85 && sec < S_GATHER && postFade > 0.01) {
                    const coreY = getSpellCoreY(st, sec);
                    const coreR = (26 + Math.min(1, sec / S_GATHER) * 28) * postFade;
                    drawGlow(st.tx, coreY, coreR * 1.45, glow(42, 78, 255, 0.55 * postFade));
                    drawGlow(st.tx, coreY, coreR * 0.65, glow(180, 232, 255, 0.72 * postFade));
                }
            }

            // Iconic KonoSuba Crimson-Black Singularity Orb plunging down from Zenith Crown -> Ground Zero (37.80s..44.04s)!
            if (sec >= S_GATHER && sec < S_DETONATE && postFade > 0.01) {
                const dive = Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER));
                const diveEase = dive * dive;
                const orbY = st.ty - ZENITH_YOFF * (1 - diveEase);
                const orbR = (32 + dive * 78) * (settling ? (1 - settleU * 0.5) : 1);
                if (texRays) {
                    const rs = (orbR * 3.8) / texRays.Width;
                    drawFX(texRays, st.tx, orbY, glow(255, 138, 42, 0.60 * dive * postFade), st.ticks * (settling ? -0.02 : 0.032), texRays.Width * 0.5, texRays.Height * 0.5, rs, rs);
                }
                drawGlow(st.tx, orbY, orbR * 1.55, glow(255, 52, 18, 0.85 * postFade));
                if (texSing) {
                    const ss = (orbR * 2.15) / texSing.Width;
                    drawFX(texSing, st.tx, orbY, pmTint(255, 255, 255, 0.98 * postFade), st.ticks * (settling ? -0.04 : 0.08), texSing.Width * 0.5, texSing.Height * 0.5, ss, ss);
                    drawFX(texSing, st.tx, orbY, addRGB(255, 118, 42, 0.72 * postFade), -st.ticks * 0.12, texSing.Width * 0.5, texSing.Height * 0.5, ss * 1.16, ss * 1.16);
                }
                drawFlare(st.tx, orbY, (1.4 + dive * 2.6) * postFade, glow(255, 242, 180, 0.92 * postFade), st.ticks * 0.14);
            }

            // Blinding Singularity Implosion Anamorphic `+` Cross-Star & S1 Ep2 Mint-Cyan Contraction right before detonation!
            if (!settling && sec >= 43.15 && sec < S_DETONATE) {
                const u = (sec - 43.15) / (S_DETONATE - 43.15);
                // S1 Ep2 mint-cyan implosion ring snapping inward!
                if (texShock3D) {
                    const mintR = 195 * (1 - u * 0.86) + 12;
                    drawSheet3D(texShock3D, 4, 2, -st.ticks * 0.16, PERIOD_360, st.tx, st.ty - 14, mintR, addRGB(115, 255, 210, 0.92 * (1 - u * 0.35)));
                }
                if (texRays) {
                    const rs = (120 + u * 360) / texRays.Width;
                    drawFX(texRays, st.tx, st.ty - 14, glow(255, 212, 118, 0.90 * u), -st.ticks * 0.05, texRays.Width * 0.5, texRays.Height * 0.5, rs, rs);
                }
                drawGlow(st.tx, st.ty - 14, 70 + u * 165, glow(255, 110, 32, 0.92 * u));
                drawGlow(st.tx, st.ty - 14, 30 + u * 78, glow(255, 252, 224, u));
                if (texEye) {
                    const es = 0.8 + u * 2.8;
                    drawFX(texEye, st.tx, st.ty - 14, addRGB(255, 240, 175, u), 0, texEye.Width * 0.5, texEye.Height * 0.5, es * 2.8, es * 1.05);
                    drawFX(texEye, st.tx, st.ty - 14, addRGB(255, 224, 145, u * 0.9), Math.PI * 0.5, texEye.Width * 0.5, texEye.Height * 0.5, es * 2.2, es * 0.90);
                }
            }
        }

        // 3. Expanding TRUE-3D Horizontal Pulse Rings
        if (texShock3D && st.ringBursts.length > 0) {
            for (let i = 0; i < st.ringBursts.length; i++) {
                const rb = st.ringBursts[i];
                const u = (sec - rb.bornSec) / rb.durSec;
                if (u < 0 || u >= 1) continue;
                const ease = 1 - Math.pow(1 - u, 3);
                const rad = rb.r0 + (rb.r1 - rb.r0) * ease;
                const fade = Math.max(0, 1 - u) * settleFade;
                drawSheet3D(texShock3D, 4, 2, rb.rot + (settling ? -u * 0.8 : u * 1.4), PERIOD_360, rb.x, rb.y, rad, addRGB(rb.r, rb.g, rb.b, 0.90 * fade));
            }
        }

        // 4. THE FULL 14.7s TRIPLE-AAA KONOSUBA EXPLOSION SPECTACLE (44.05s .. 58.78s)!!
        if (!settling && sec >= S_DETONATE) {
            const bSec = sec - S_DETONATE;
            const bTotal = S_END - S_DETONATE;
            const lifeFrac = Math.min(1, bSec / bTotal);

            const texCap = fxTexture('ExplosionMushroomCap');
            const texExp = fxTexture('VfxExplosionSheet');

            // 4A. Colossal Sky-Wide Crimson-Gold Atmospheric Bloom + Lingering Molten Ground Crater
            const bloomFade = Math.max(0, 1 - lifeFrac * 1.02);
            const bloomR = 320 + Math.min(1, bSec / 0.55) * 360 + bSec * 15;
            drawGlow(st.tx, st.ty - 175, bloomR, glow(255, 58, 16, 0.72 * bloomFade));
            drawGlow(st.tx, st.ty - 65, bloomR * 0.76, glow(255, 180, 60, 0.65 * bloomFade));
            const craterPulse = 0.85 + Math.sin(st.ticks * 0.22) * 0.15;
            drawPlanarGlow(texGlow, st.tx, st.ty + 4, (220 + Math.min(1, bSec / 0.8) * 140), addRGB(255, 72, 18, 0.85 * bloomFade * craterPulse), 0.28);
            drawPlanarGlow(texGlow, st.tx, st.ty + 4, (130 + Math.min(1, bSec / 0.8) * 75), addRGB(255, 224, 118, 0.92 * bloomFade * craterPulse), 0.26);

            // 4B. Dual Counter-Rotating Volumetric God Rays (0..5.2s)
            if (texRays && bSec < 5.2) {
                const rf = bSec < 0.35 ? (bSec / 0.35) : Math.max(0, 1 - (bSec - 0.35) / 4.85);
                const rScale = (440 + Math.min(1, bSec / 0.8) * 420) / texRays.Width;
                drawFX(texRays, st.tx, st.ty - 95, glow(255, 138, 42, 0.72 * rf), st.ticks * 0.008, texRays.Width * 0.5, texRays.Height * 0.5, rScale * 1.15, rScale * 1.15);
                drawFX(texRays, st.tx, st.ty - 95, glow(255, 244, 185, 0.65 * rf), -st.ticks * 0.012 + 0.5, texRays.Width * 0.5, texRays.Height * 0.5, rScale * 0.88, rScale * 0.88);
            }

            // 4C. Sky-Piercing 3-Layer Incandescent Plasma Fire Pillar (Stem: 0.12s..11.6s)
            if (texPillar && bSec >= 0.12 && bSec < 11.6) {
                const pSec = bSec - 0.12;
                const grow = Math.min(1, pSec / 0.40);
                const easeGrow = 1 - Math.pow(1 - grow, 3);
                const pFade = pSec < 6.8 ? 1.0 : Math.max(0, 1 - (pSec - 6.8) / 4.7);
                const pH = (150 + easeGrow * 530 + Math.min(90, pSec * 10)) * EXPLOSION_VISUAL_SCALE;
                const pW = (210 * easeGrow + 54) * (1 - Math.max(0, (pSec - 5.0) / 10.0) * 0.42) * (0.94 + Math.sin(st.ticks * 0.55) * 0.06) * EXPLOSION_VISUAL_SCALE;

                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 88, 22, 0.94 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 1.48) / texPillar.Width, pH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - pH * 0.48, glow(255, 192, 68, 0.88 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.96) / texPillar.Width, (pH * 0.98) / texPillar.Height, false, true);
                drawFX(texPillar, st.tx, st.ty - pH * 0.45, glow(255, 250, 205, 0.96 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.48) / texPillar.Width, (pH * 0.92) / texPillar.Height);

                if (texShock3D && pSec < 8.5) {
                    for (let cIdx = 0; cIdx < 3; cIdx++) {
                        const phase = ((pSec * 0.72 + cIdx / 3) % 1);
                        const cy = st.ty - 36 - phase * (pH * 0.72);
                        const cFade = Math.sin(phase * Math.PI) * pFade * 0.76;
                        const cRad = pW * (0.58 + phase * 0.36);
                        drawSheet3D(texShock3D, 4, 2, st.ticks * 0.08 * (cIdx % 2 === 0 ? 1 : -1), PERIOD_360, st.tx, cy, cRad, addRGB(255, 168, 56, cFade));
                    }
                }
            }

            // 4D. S1 Ep2 SPIKY GROUND FLAME SHARDS (0.00s..1.45s) + S1 Ep6 GLOSSY DARK-CRIMSON SHELL DOME (0.00s..2.60s)!
            if (texSpiky && bSec < 1.45) {
                const su = bSec / 1.45;
                const sGrow = 1 - Math.pow(1 - Math.min(1, bSec / 0.22), 3);
                const sFade = bSec < 0.35 ? 1.0 : Math.max(0, 1 - (bSec - 0.35) / 1.10);
                const sw = (260 + sGrow * 460 + su * 80) * EXPLOSION_VISUAL_SCALE / texSpiky.Width;
                const sh = (220 + sGrow * 360 + su * 60) * EXPLOSION_VISUAL_SCALE / texSpiky.Height;
                drawFX(texSpiky, st.tx, st.ty + 18, pmTint(255, 255, 255, sFade), 0,
                    texSpiky.Width * 0.5, texSpiky.Height * 0.88, sw, sh);
                drawFX(texSpiky, st.tx, st.ty + 18, addRGB(255, 224, 120, 0.55 * sFade), 0,
                    texSpiky.Width * 0.5, texSpiky.Height * 0.88, sw * 0.92, sh * 0.96, false, true);
            }
            if (texDome && bSec < 2.65) {
                const du = bSec / 2.65;
                const dGrow = 1 - Math.pow(1 - Math.min(1, bSec / 0.36), 3);
                const dFade = bSec < 0.80 ? 1.0 : Math.max(0, 1 - (bSec - 0.80) / 1.85);
                const domeDiam = (170 + dGrow * 530 + du * 95) * EXPLOSION_VISUAL_SCALE;
                const ds = domeDiam / texDome.Width;
                drawFX(texDome, st.tx, st.ty - domeDiam * 0.24, pmTint(255, 255, 255, 0.96 * dFade), 0,
                    texDome.Width * 0.5, texDome.Height * 0.5, ds, ds * 0.94);
                drawFX(texDome, st.tx, st.ty - domeDiam * 0.24, addRGB(255, 198, 92, 0.45 * dFade), 0,
                    texDome.Width * 0.5, texDome.Height * 0.5, ds * 1.04, ds * 0.98);
            }
            if (bSec < 7.8) {
                const domeGrow = Math.min(1, bSec / 0.45);
                const domeEase = 1 - Math.pow(1 - domeGrow, 3);
                const domeFade = bSec < 2.8 ? 1.0 : Math.max(0, 1 - (bSec - 2.8) / 5.0);
                const domeR = (110 + domeEase * 265) * EXPLOSION_VISUAL_SCALE;
                drawGlow(st.tx, st.ty - 36, domeR * 1.25, glow(255, 76, 20, 0.84 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.86, glow(255, 212, 88, 0.94 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.52, glow(255, 255, 236, domeFade));
            }

            // 4E. DOUBLE Concentric TRUE-3D Wilson Condensation Cloud Rings + Sweeping Ground Dust Skirt!
            if (texSmoke3D && bSec >= 0.22 && bSec < 12.4) {
                const u = (bSec - 0.22) / 12.2;
                const ease = 1 - Math.pow(1 - Math.min(1, u * 3.0), 3);
                const rFade = u < 0.08 ? (u / 0.08) : Math.max(0, 1 - (u - 0.08) / 0.92);

                const lowY = st.ty - 175 - ease * 105;
                const lowR = (135 + ease * 205 + u * 70) * EXPLOSION_VISUAL_SCALE;
                drawSheet3D(texSmoke3D, 4, 2, st.ticks * 0.012, PERIOD_360, st.tx, lowY, lowR, pmTint(255, 236, 208, 0.92 * rFade));
                drawSheet3D(texSmoke3D, 4, 2, -st.ticks * 0.016, PERIOD_360, st.tx, lowY, lowR * 1.05, addRGB(255, 162, 68, 0.55 * rFade));

                if (bSec >= 0.42) {
                    const u2 = Math.min(1, (bSec - 0.42) / 11.8);
                    const e2 = 1 - Math.pow(1 - Math.min(1, u2 * 2.8), 3);
                    const f2 = u2 < 0.08 ? (u2 / 0.08) : Math.max(0, 1 - (u2 - 0.08) / 0.92);
                    const hiY = st.ty - 265 - e2 * 135;
                    const hiR = (98 + e2 * 155 + u2 * 52) * EXPLOSION_VISUAL_SCALE;
                    drawSheet3D(texSmoke3D, 4, 2, -st.ticks * 0.015 + 1.2, PERIOD_360, st.tx, hiY, hiR, pmTint(255, 240, 218, 0.88 * f2));
                    drawSheet3D(texSmoke3D, 4, 2, st.ticks * 0.020 + 2.4, PERIOD_360, st.tx, hiY, hiR * 1.04, addRGB(255, 178, 78, 0.48 * f2));
                }

                if (bSec < 6.5) {
                    const du = bSec / 6.5;
                    const dEase = 1 - Math.pow(1 - du, 2.5);
                    const dFade = Math.max(0, 1 - du) * 0.86;
                    drawSheet3D(texSmoke3D, 4, 2, -st.ticks * 0.022, PERIOD_360, st.tx, st.ty + 2, 95 + dEase * 415, pmTint(255, 210, 165, 0.86 * dFade));
                }
            }

            // 4F. Towering Volumetric Pyroclastic Mushroom Cloud Anvil atop the Pillar (0.14s..14.7s!)
            if (texCap && bSec >= 0.14 && bSec < bTotal) {
                const u = (bSec - 0.14) / (bTotal - 0.14);
                const bloom = 1 - Math.pow(1 - Math.min(1, u * 3.6), 3);
                const capFade = u < 0.05 ? (u / 0.05) : (u < 0.68 ? 1.0 : Math.max(0, 1 - (u - 0.68) / 0.32));
                const capY = st.ty - 210 - bloom * 235 - u * 48;
                const capW = (240 + bloom * 425 + u * 90) * EXPLOSION_VISUAL_SCALE;
                const capH = capW * 0.74;

                const cool = Math.max(0, Math.min(1, (u - 0.44) / 0.56));
                const cr = Math.round(255 - cool * 92);
                const cg = Math.round(244 - cool * 145);
                const cb = Math.round(226 - cool * 155);
                drawFX(texCap, st.tx, capY, pmTint(cr, cg, cb, 0.98 * capFade), 0,
                    texCap.Width * 0.5, texCap.Height * 0.5, capW / texCap.Width, capH / texCap.Height);
                if (u < 0.68) {
                    const addK = (1 - u / 0.68) * (0.78 + Math.sin(st.ticks * 0.35) * 0.14) * capFade;
                    drawFX(texCap, st.tx, capY + 6, glow(255, 152, 42, addK), 0,
                        texCap.Width * 0.5, texCap.Height * 0.5, (capW * 1.03) / texCap.Width, (capH * 1.03) / texCap.Height);
                }
            }

            // 4G. Triple Supersonic TRUE-3D Ground Shockwave Discs Synced to Audio Surges
            if (texShock3D) {
                const waveStarts = [0.0, S_SURGE_1 - S_DETONATE, S_SURGE_2 - S_DETONATE];
                for (let w = 0; w < waveStarts.length; w++) {
                    const wdt = bSec - waveStarts[w];
                    if (wdt < 0 || wdt > 1.45) continue;
                    const wu = wdt / 1.45;
                    const ease = 1 - Math.pow(1 - wu, 3);
                    const wFade = Math.max(0, 1 - wu);
                    const rad = (85 + ease * (w === 0 ? 450 : w === 1 ? 375 : 325)) * EXPLOSION_VISUAL_SCALE;
                    drawSheet3D(texShock3D, 4, 2, w * 1.7 + wu * 1.8, PERIOD_360, st.tx, st.ty + 2, rad,
                        addRGB(255, w === 0 ? 228 : 155, w === 0 ? 120 : 52, 0.98 * wFade));
                }
            }

            // 4H. Rolling Perimeter Secondary Explosion Fireballs (4x4 VfxExplosionSheet)
            if (texExp && bSec < 8.2) {
                const sp = Main.screenPosition;
                const fw = Math.floor(texExp.Width / 4);
                const fh = Math.floor(texExp.Height / 4);
                for (let i = 0; i < st.perimBursts.length; i++) {
                    const b = st.perimBursts[i];
                    const bt = bSec - b.delaySec;
                    if (bt < 0 || bt >= 0.65) continue;
                    const frame = Math.min(15, Math.floor((bt / 0.65) * 16));
                    const fx = (frame % 4) * fw;
                    const fy = Math.floor(frame / 4) * fh;
                    const bf = Math.max(0, 1 - bt / 0.65);
                    try {
                        Main[ENTITY_DRAW](
                            texExp,
                            Vector2.new(b.x - sp.X, b.y - sp.Y),
                            Rectangle.new(fx, fy, fw, fh),
                            glow(255, 198, 98, 0.92 * bf),
                            0,
                            Vector2.new(fw * 0.5, fh * 0.5),
                            b.scale * 1.48,
                            Effects.SpriteEffects.None,
                            0
                        );
                    } catch (_) { }
                }
            }

            // 4I. Blinding Screen-Spanning `+` Anamorphic Cross-Flash at Detonation Peak!
            if (bSec < 1.35) {
                const flFade = Math.max(0, 1 - bSec / 1.35);
                if (texEye) {
                    const es = 2.4 + (1 - flFade) * 3.8;
                    drawFX(texEye, st.tx, st.ty - 52, addRGB(255, 240, 175, flFade), 0,
                        texEye.Width * 0.5, texEye.Height * 0.5, es * 3.6, es * 1.15);
                    drawFX(texEye, st.tx, st.ty - 52, addRGB(255, 210, 128, flFade * 0.88), Math.PI * 0.5,
                        texEye.Width * 0.5, texEye.Height * 0.5, es * 2.8, es * 0.95);
                }
                drawFlare(st.tx, st.ty - 52, 5.2 * flFade + 1.5, glow(255, 248, 200, flFade), 0);
            }
        }

        // Flashes belong to the locked blast position, never the screen/player center.
        if (!settling) {
            const cues = explosionFlashesAt(sec, st.isHeavy, {
                shout: S_SHOUT, pulse1: S_PULSE_1, pulse2: S_PULSE_2,
                silence: S_SILENCE, detonate: S_DETONATE, surge1: S_SURGE_1, surge2: S_SURGE_2,
            });
            for (const f of cues) {
                const x = st.tx, y = st.ty - 52;
                drawGlow(x, y, f.radius, glow(255, f.green, f.blue, f.alpha * 0.65));
                drawFlare(x, y, f.size, glow(255, f.green, f.blue, f.alpha), 0);
                if (f.laser && texGlow) {
                    drawFX(texGlow, x, y, addRGB(255, 120, 44, f.alpha), 0,
                        texGlow.Width * 0.5, texGlow.Height * 0.5,
                        f.radius * 4 / texGlow.Width, f.radius * 0.22 / texGlow.Height);
                    drawFX(texGlow, x, y, addRGB(255, 247, 205, f.alpha), 0,
                        texGlow.Width * 0.5, texGlow.Height * 0.5,
                        f.radius * 3.4 / texGlow.Width, f.radius * 0.07 / texGlow.Height);
                }
            }
            // Each secondary fireball gets its own brief flash at its own position.
            if (sec >= S_DETONATE) {
                const bSec = sec - S_DETONATE;
                for (const b of st.perimBursts) {
                    const age = bSec - b.delaySec;
                    if (age < 0 || age >= 0.25) continue;
                    const fade = 1 - age / 0.25;
                    drawGlow(b.x, b.y, 80 * b.scale, glow(255, 188, 92, fade * 0.75));
                    drawFlare(b.x, b.y, b.scale * 0.7, glow(255, 235, 170, fade), 0);
                }
            }
        }

        // 5. Active Arcing & Volcanic Lightning Bolts
        for (let i = 0; i < st.bolts.length; i++) {
            const bt = st.bolts[i];
            const al = Math.min(1, bt.life / 4) * settleFade;
            drawLightningSegment(bt.x0, bt.y0, bt.x1, bt.y1, glow(255, 246, 192, 0.95 * al), glow(255, 68, 28, 0.70 * al), bt.width, 32);
        }

        // 6. Custom Pooled AAA Embers, Air Convergence Streaks, Meteors & Shockwave Wind Streaks (1-pass fastDraw!)
        if (st.embers.length > 0) {
            const smearOrg = texSmear ? originFor('smearEmber', texSmear.Width * 0.85, texSmear.Height * 0.5) : null;
            const glowOrg = texGlow ? originFor('glowCenter', texGlow.Width * 0.5, texGlow.Height * 0.5) : null;
            const glowInvW = texGlow ? (2 / texGlow.Width) : 0;
            const glowInvH = texGlow ? (2 / texGlow.Height) : 0;
            const settleK = settling ? Math.max(0.2, settleFade) : 1;
            for (let i = 0; i < st.embers.length; i++) {
                const p = st.embers[i];
                const u = p.life / p.maxLife;
                const fade = (u < 0.25 ? (u / 0.25) : Math.min(1, (1 - u) * 5 + 0.4)) * settleK;
                const isStreak = p.kind === 'gale' || p.kind === 'air';
                if (isStreak) {
                    if (texSmear) {
                        const dx = p.x - p.px, dy = p.y - p.py;
                        const spd = Math.hypot(dx, dy);
                        if (spd > 1.1) {
                            const trailLen = Math.min(82, spd * 4.2 + p.size * 2);
                            fastDraw(texSmear, p.x, p.y, glow(p.r, p.g, p.b, (p.kind === 'air' ? 0.65 : 0.88) * fade),
                                Math.atan2(dy, dx), smearOrg, trailLen / texSmear.Width, (p.size * 1.35) / texSmear.Height);
                        }
                    }
                    continue;
                }
                if (texSmear && p.kind === 'meteor') {
                    const dx = p.x - p.px, dy = p.y - p.py;
                    const spd = Math.hypot(dx, dy);
                    if (spd > 5.0) {
                        const trailLen = Math.min(36, spd * 2.5 + p.size * 2);
                        fastDraw(texSmear, p.x, p.y, glow(p.r, p.g, p.b, 0.82 * fade),
                            Math.atan2(dy, dx), smearOrg, trailLen / texSmear.Width, (p.size * 1.2) / texSmear.Height);
                    }
                }
                if (texGlow) {
                    const r = p.size * 3.6;
                    fastDraw(texGlow, p.x, p.y, glow(p.r, p.g, p.b, 0.90 * fade), 0, glowOrg, r * glowInvW, r * glowInvH);
                }
            }
        }

        // 7. Kazunori Ozawa Cosmic Prismatic 4-Point Cross-Star Sparkles (1-pass fastDraw; white core is baked in PNG!)
        if (texStar && st.sparkles.length > 0) {
            const starOrg = originFor('prismStar', texStar.Width * 0.5, texStar.Height * 0.5);
            const settleK = settling ? Math.max(0.25, settleFade) : 1;
            for (let i = 0; i < st.sparkles.length; i++) {
                const s = st.sparkles[i];
                const u = s.life / s.maxLife;
                const twinkle = 0.62 + 0.38 * Math.sin(st.ticks * 0.38 + s.phase);
                const fade = Math.sin(u * Math.PI) * twinkle * settleK;
                if (fade < 0.03) continue;
                const sc = s.size * (0.74 + 0.48 * Math.sin(u * Math.PI));
                fastDraw(texStar, s.x, s.y, addRGB(s.r, s.g, s.b, 0.98 * fade), s.rot, starOrg, sc, sc);
            }
        }

        return false;
    }

    OnKill(proj) {
        explosionCamera.stop(proj.whoAmI);
        const st = castStates.get(proj.whoAmI);
        castStates.delete(proj.whoAmI);
        clearActiveExplosionProj(proj.owner, proj.whoAmI);
        try {
            const p = Main.player[proj.owner];
            if (p && p.active && (!st || !st.collapsed)) {
                p.fullRotation = 0;
                p.headRotation = 0;
            }
        } catch (_) { }
        if (proj.owner === Main.myPlayer) {
            clearExplosionHudCast();
            stopExplosionAudio();
        }
    }
}
