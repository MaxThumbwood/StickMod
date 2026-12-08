import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { hostileNPCs, strikeNPC } from './../../../Sticks/StickProjectile.js';
import { sound, dust, light, buff } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow, sparkle, shakeAt } from './../../../Sticks/StickFX.js';
import {
    CHANT_CUES,
    setActiveExplosionProj,
    clearActiveExplosionProj,
    triggerExplosionExhaustion,
    playExplosionAudio,
    stopExplosionAudio,
    getExplosionElapsedSec,
    setExplosionHudChant,
    triggerExplosionHudShout,
    triggerExplosionHudImpactFrame,
    triggerExplosionHudBoom,
    triggerExplosionHudPulse,
    clearExplosionHudCast,
} from './../../../Explosion/ExplosionSystem.js';

const { Main } = Terraria;
const { Color, Vector2, Rectangle, Effects } = Modules;
const { SoundID } = Terraria.ID;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const SpriteSortMode = NC('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
const BlendState = NC('Microsoft.Xna.Framework.Graphics', 'BlendState');
const DepthStencilState = NC('Microsoft.Xna.Framework.Graphics', 'DepthStencilState');
const XMatrix = NC('Microsoft.Xna.Framework', 'Matrix');
const ArmStretchEnum = NC('Terraria', 'Player+CompositeArmStretchAmount');
const ARM_FULL = ArmStretchEnum?.Full ?? null;
const ARM_THREE = ArmStretchEnum?.ThreeQuarters ?? ARM_FULL;

const SB_BEGIN = 'void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)';
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';
const M_SCALE = 'Matrix CreateScale(float xScale, float yScale, float zScale)';
const M_TRANS = 'Matrix CreateTranslation(float xPosition, float yPosition, float zPosition)';
const M_MUL = 'Matrix Multiply(Matrix matrix1, Matrix matrix2)';

// Exact timestamps (seconds) measured directly from ExplosionVoice.mp3 (58.75s):
const S_SHOUT      = 35.85; // "Explosion!!" vocal shout onset ("E-ku-su-PU-ROO-JON!!" 35.85s..37.75s)
const S_GATHER     = 37.80; // Spell visibly gathers & descends through stacked circles
const S_PULSE_1    = 39.20; // First energy lock-on surge
const S_PULSE_2    = 41.60; // Plasma singularity plunges down targeting beam
const S_SILENCE    = 43.80; // Exact 240ms anime vacuum silence blackout!
const S_DETONATE   = 44.05; // EXACT DETONATION PEAK (1300-1500 AoE hit + mushroom cloud!)
const S_SURGE_1    = 45.60; // Secondary blast shockwave surge
const S_SURGE_2    = 50.80; // Deep bass shockwave surge in aftermath
const S_COLLAPSE   = 54.78; // Exact *THUD* peak -> faithful face-plant collapse + 1-min cooldown!
const S_END        = 58.78; // Clip ends smoothly

// Vocal cadence accent timestamps (for expressive character staff & eye-flare choreography!)
const CADENCE_BEATS = [2.85, 6.25, 9.15, 10.95, 13.35, 16.20, 17.20, 18.20, 19.15, 22.25, 24.65, 26.75, 28.75, 33.35];

// 5 Iconic KonoSuba Stacked 3D Horizontal Magic Circles — framed cleanly for mobile viewports!
// Each circle uses TRUE 3D matrix projection (S(1, tilt, 1) * T(pos) * Main.Transform) so runes & stars
// spin flat around the vertical Y-axis like real 3D rotating discs with ascending camera perspective!
const CIRCLES = [
    { at: 2.85,  yOff: 4,   r: 158, tilt: 0.25, spd:  0.018, innerSpd: -0.028, bandSpd:  0.011, primary: 'outer', hasBand: true  }, // Ground Seal
    { at: 9.15,  yOff: 72,  r: 112, tilt: 0.28, spd: -0.024, innerSpd:  0.036, bandSpd: -0.015, primary: 'inner', hasBand: false }, // Lower Tier
    { at: 13.35, yOff: 146, r: 144, tilt: 0.31, spd:  0.020, innerSpd: -0.034, bandSpd:  0.013, primary: 'outer', hasBand: true  }, // Mid Grand Ring
    { at: 19.15, yOff: 214, r: 96,  tilt: 0.34, spd: -0.030, innerSpd:  0.044, bandSpd: -0.019, primary: 'inner', hasBand: false }, // Upper Tier
    { at: 24.65, yOff: 274, r: 68,  tilt: 0.38, spd:  0.038, innerSpd: -0.056, bandSpd:  0.025, primary: 'outer', hasBand: true  }, // Zenith Crown
];
const ZENITH_YOFF = CIRCLES[CIRCLES.length - 1].yOff;

const BLAST_RADIUS = 460;
const PILLAR_HALF_W = 175;
const PILLAR_H = 760;

const castStates = new Map(); // proj.whoAmI -> state

// ---------------- True 3D Horizontal Disc Projection Helper ----------------
// In XNA row-vector math: p' = (p_local * Scale(u,u) * RotateZ(angle)) * Scale(1, tiltY, 1) * Translate(sx, sy) * Main.Transform
// Rotating BEFORE vertical squash keeps the ring locked horizontally in 3D perspective while spinning smoothly!
let discMatrixOk = true;
function withHorizontalDisc3D(worldX, worldY, tiltY, drawFn, additive = true) {
    const sb = Main.spriteBatch;
    if (!sb) return;
    const sp = Main.screenPosition;
    const sx = worldX - sp.X;
    const sy = worldY - sp.Y;

    if (discMatrixOk && XMatrix && SpriteSortMode && BlendState && DepthStencilState && Main.Transform) {
        try {
            const mScale = XMatrix[M_SCALE](1, tiltY, 1);
            const mTrans = XMatrix[M_TRANS](sx, sy, 0);
            const mLocal = XMatrix[M_MUL](mScale, mTrans);
            const mFinal = XMatrix[M_MUL](mLocal, Main.Transform);

            sb['void End()']();
            sb[SB_BEGIN](
                SpriteSortMode.Deferred,
                BlendState.AlphaBlend,
                Main.DefaultSamplerState ?? null,
                DepthStencilState.None,
                Main.Rasterizer ?? null,
                null,
                mFinal,
                true
            );
            try {
                drawFn(sb, true);
            } finally {
                sb['void End()']();
                sb[SB_BEGIN](
                    SpriteSortMode.Deferred,
                    BlendState.AlphaBlend,
                    Main.DefaultSamplerState ?? null,
                    DepthStencilState.None,
                    Main.Rasterizer ?? null,
                    null,
                    Main.Transform,
                    true
                );
            }
            return;
        } catch (_) {
            discMatrixOk = false;
            try {
                sb[SB_BEGIN](
                    SpriteSortMode.Deferred,
                    BlendState.AlphaBlend,
                    Main.DefaultSamplerState ?? null,
                    DepthStencilState.None,
                    Main.Rasterizer ?? null,
                    null,
                    Main.Transform,
                    true
                );
            } catch (__) { }
        }
    }
    // Safe fallback if Matrix API is unavailable (non-tilted upright flat draw without tumbling)
    drawFn(sb, false, sx, sy, tiltY);
}

function drawDiscTex(sb, is3D, tex, radius, angle, col, fallbackSx = 0, fallbackSy = 0, fallbackTilt = 0.3) {
    if (!tex || radius <= 0.5) return;
    const uScale = (radius * 2) / tex.Width;
    if (is3D) {
        sb[DRAW_V](
            tex,
            Vector2.Zero,
            null,
            col,
            angle,
            Vector2.new(tex.Width * 0.5, tex.Height * 0.5),
            Vector2.new(uScale, uScale),
            Effects.SpriteEffects.None,
            0
        );
    } else {
        sb[DRAW_V](
            tex,
            Vector2.new(fallbackSx, fallbackSy),
            null,
            col,
            0,
            Vector2.new(tex.Width * 0.5, tex.Height * 0.5),
            Vector2.new(uScale, uScale * fallbackTilt),
            Effects.SpriteEffects.None,
            0
        );
    }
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
    const segs = Math.max(3, Math.min(11, Math.round(dist / 30)));
    let px = x0, py = y0;
    const nx = -dy / dist, ny = dx / dist;
    for (let i = 1; i <= segs; i++) {
        const f = i / segs;
        const j = i === segs ? 0 : (Math.random() - 0.5) * jitterScale;
        const qx = x0 + dx * f + nx * j;
        const qy = y0 + dy * f + ny * j;
        const sdx = qx - px, sdy = qy - py;
        const sl = Math.hypot(sdx, sdy);
        const ang = Math.atan2(sdy, sdx);
        drawFX(tex, px, py, colGlow, ang, 0, tex.Height * 0.5, sl / tex.Width, (width * 2.8) / tex.Height);
        drawFX(tex, px, py, colCore, ang, 0, tex.Height * 0.5, sl / tex.Width, width / tex.Height);
        px = qx; py = qy;
    }
}

// ---------------- Custom Pooled AAA Particle Helpers ----------------
const MAX_EMBERS = 180;
function spawnEmber(st, x, y, vx, vy, life, size, kind, r = 255, g = 185, b = 72) {
    if (st.embers.length >= MAX_EMBERS) st.embers.shift();
    st.embers.push({ x, y, px: x, py: y, vx, vy, life, maxLife: life, size, kind, r, g, b });
}

function spawnRingBurst(st, x, y, r0, r1, tilt, durSec, r = 255, g = 148, b = 52) {
    if (st.ringBursts.length >= 16) st.ringBursts.shift();
    st.ringBursts.push({ x, y, r0, r1, tilt, bornSec: st.sec, durSec, r, g, b, rot: Math.random() * Math.PI * 2 });
}

function stepEmbers(st, sec) {
    const arr = st.embers;
    const imploding = sec >= S_PULSE_2 && sec < S_DETONATE;
    for (let i = arr.length - 1; i >= 0; i--) {
        const p = arr[i];
        p.px = p.x;
        p.py = p.y;
        p.life--;
        if (p.life <= 0) {
            arr.splice(i, 1);
            continue;
        }
        if (p.kind === 'rise') {
            // Swirling anti-gravity sparks & ground pebbles ascending through the 5 circles
            if (imploding) {
                // Violent singularity vacuum pull into ground zero!
                const dx = st.tx - p.x;
                const dy = (st.ty - 14) - p.y;
                const d = Math.max(12, Math.hypot(dx, dy));
                p.vx += (dx / d) * 1.45;
                p.vy += (dy / d) * 1.45;
                p.vx *= 0.92;
                p.vy *= 0.92;
            } else {
                const dx = p.x - st.tx;
                p.vx += -dx * 0.004 + (Math.random() - 0.5) * 0.18;
                p.vy -= 0.045;
                p.vx *= 0.96;
            }
        } else if (p.kind === 'meteor') {
            // Ballistic pyroclastic fireball debris arcing out of the mushroom cloud!
            p.vy += 0.24;
            p.vx *= 0.988;
        } else if (p.kind === 'caster') {
            // Helical mana motes rising gracefully around the caster's body
            p.vy -= 0.04;
            p.vx *= 0.94;
        } else if (p.kind === 'gale') {
            // High-speed shockwave wind streaks tearing past the player
            p.vx *= 0.97;
            p.vy *= 0.95;
        }
        p.x += p.vx;
        p.y += p.vy;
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
        return false; // Detonation applies exact 1300-1500 AoE damage at S_DETONATE (44.05s)
    }

    AI(proj) {
        const player = Main.player[proj.owner];
        if (!player || !player.active || player.dead) {
            proj.Kill();
            return;
        }

        let st = castStates.get(proj.whoAmI);
        if (!st) {
            const vx = Number(proj.velocity?.X) || 0;
            const vy = Number(proj.velocity?.Y) || 0;
            const initAngle = Math.hypot(vx, vy) > 0.05 ? Math.atan2(vy, vx) : (player.direction >= 0 ? 0 : Math.PI);
            const cur = resolveAimPoint(proj, player, 640, initAngle);
            const groundY = snapToGroundBelow(cur.X, cur.Y, 220);
            st = {
                ticks: 0,
                sec: 0,
                startWallMs: 0,
                aimAngle: initAngle,
                tx: cur.X,
                ty: groundY,
                circleSpawned: CIRCLES.map(() => false),
                circleAngles: CIRCLES.map((_, i) => i * 0.7),
                innerAngles: CIRCLES.map((_, i) => -i * 1.1),
                bandAngles: CIRCLES.map((_, i) => i * 0.4),
                casterSigilAngle: 0,
                nextCadenceIdx: 0,
                cadencePulse: 0,
                eyeFlarePulse: 0,
                bodyLean: 0,
                staffAngle: player.direction >= 0 ? -0.30 : (-Math.PI + 0.30),
                shouted: false,
                pulse1: false,
                pulse2: false,
                silenced: false,
                detonated: false,
                surge1: false,
                surge2: false,
                collapsed: false,
                audioOk: false,
                perimBursts: [],
                embers: [],
                ringBursts: [],
                bolts: [],
            };
            castStates.set(proj.whoAmI, st);
            // Mark active BEFORE audio starts so BossMusic / vanilla BGM mutes immediately!
            setActiveExplosionProj(proj.owner, proj.whoAmI);
            if (proj.owner === Main.myPlayer) {
                st.audioOk = playExplosionAudio();
                if (!st.audioOk) sound(SoundID.Item29, player.Center.X, player.Center.Y, 0.85, -0.3);
            }
            // Anchor fallback clock AFTER MediaPlayer.start() completes (zero prepare() latency drift!)
            st.startWallMs = Date.now();
        }

        st.ticks++;
        // Pure real-time monotonic elapsed clock locked to MediaPlayer.start() + pause-aware!
        if (proj.owner === Main.myPlayer) {
            const elapsed = getExplosionElapsedSec();
            if (elapsed >= 0) st.sec = Math.max(st.sec, elapsed);
            else st.sec = Math.max(st.sec, (Date.now() - st.startWallMs) / 1000);
        } else {
            st.sec = Math.max(st.sec, (Date.now() - st.startWallMs) / 1000);
        }

        const sec = st.sec;
        proj.timeLeft = Math.max(2, Math.ceil((S_END - sec) * 60) + 12);

        // Keep projectile anchored on player so Terraria NEVER culls PreDraw while watching the blast!
        const c = player.MountedCenter;
        proj.Center = c;
        proj.velocity = Vector2.Zero;

        // Player can steer target smoothly throughout the chant up until "Explosion!!" (35.85s)
        if (sec < S_SHOUT) {
            const cur = resolveAimPoint(proj, player, 660, st.aimAngle);
            const gy = snapToGroundBelow(cur.X, cur.Y, 180);
            st.tx += (cur.X - st.tx) * 0.12;
            st.ty += (gy - st.ty) * 0.12;
        }

        const dir = st.tx >= c.X ? 1 : -1;
        const buildFrac = Math.min(1, sec / S_DETONATE);

        // ---------------- 7-STAGE ANIME CHARACTER ANIMATION & CHOREOGRAPHY ----------------
        // Trigger rhythmic staff/eye cadence pulses right on Megumin's vocal emphasis beats!
        while (st.nextCadenceIdx < CADENCE_BEATS.length && sec >= CADENCE_BEATS[st.nextCadenceIdx]) {
            st.nextCadenceIdx++;
            st.cadencePulse = 1.0;
            st.eyeFlarePulse = Math.max(st.eyeFlarePulse, 0.92);
            if (Main.netMode !== 2) {
                spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 18, 68 + buildFrac * 45, 0.25, 0.55, 255, 118, 42);
            }
        }
        st.cadencePulse *= 0.88;
        st.eyeFlarePulse *= 0.93;

        if (sec < S_COLLAPSE) {
            player.ChangeDir(dir);
            player.itemTime = 2;
            player.itemAnimation = 2;
            player.heldProj = proj.whoAmI;
            if (sec < S_SHOUT) player.velocity.X *= 0.92;
            else if (sec < S_DETONATE) player.velocity.X *= 0.82;
        }

        // Compute expressive target staff angle, torso lean, head tilt & arms for each stage!
        let targetStaffLocal = -0.95; // angle relative to facing right (-PI/2 = straight up, 0 = pointing right)
        let targetLean = 0;
        let targetHead = 0;
        let frontArmRot = -2.2 * dir;
        let backArmRot = 0.65 * dir;

        if (sec < 2.85) {
            // Stage 1: Dramatic staff raise & chuunibyou stance!
            const u = Math.min(1, sec / 1.25);
            const ease = 1 - Math.pow(1 - u, 3);
            targetStaffLocal = -0.18 - ease * 0.94;
            targetLean = -0.07 * ease * dir;
            targetHead = -0.14 * ease * dir;
            frontArmRot = (-0.6 - ease * 1.95) * dir;
            backArmRot = (0.3 + ease * 1.45) * dir; // back hand lifts dramatically near face!
        } else if (sec < 24.65) {
            // Stage 2: Expressive chant cadence sway & flourishing staff pulses
            const sway = Math.sin(st.ticks * 0.055) * 0.07;
            const pulseLift = st.cadencePulse * 0.22;
            targetStaffLocal = -1.12 - pulseLift + sway;
            targetLean = (-0.08 - st.cadencePulse * 0.07 + sway * 0.35) * dir;
            targetHead = (-0.18 - st.cadencePulse * 0.08) * dir;
            frontArmRot = (-2.52 - pulseLift * 0.65) * dir;
            backArmRot = (1.65 + Math.sin(st.ticks * 0.09) * 0.24 - st.cadencePulse * 0.45) * dir;
        } else if (sec < S_SHOUT) {
            // Stage 3: Peak Arcane Overdrive & Heroic Mana Levitation!
            const pFrac = (sec - 24.65) / (S_SHOUT - 24.65);
            const tremble = Math.sin(st.ticks * 1.35) * (0.025 + pFrac * 0.045);
            targetStaffLocal = -1.24 - st.cadencePulse * 0.16 + tremble;
            targetLean = (-0.14 - pFrac * 0.08) * dir;
            targetHead = (-0.24 - pFrac * 0.06) * dir;
            frontArmRot = (-2.68 + tremble) * dir;
            backArmRot = (-2.25 - pFrac * 0.25) * dir; // Both arms bracing the roaring staff overhead!
            // Gentle heroic arcane hover/updraft cushion during final chant verses!
            try {
                if (player.velocity.Y > -0.35 && (!player.mount || !player.mount.Active)) {
                    const hoverBob = Math.sin(st.ticks * 0.11) * 0.18;
                    player.velocity = Vector2.new(player.velocity.X, Math.max(-2.2, Math.min(player.velocity.Y, -0.32 + hoverBob)));
                }
            } catch (_) { }
        } else if (sec < S_DETONATE) {
            // Stage 4 & 5: "Explosion!!" Dramatic Forward Lunge & Staff Thrust Straight At Target!
            const sFrac = Math.min(1, (sec - S_SHOUT) / 0.35);
            const snap = 1 - Math.pow(1 - sFrac, 3);
            const aimToTarget = Math.atan2((st.ty - 95) - c.Y, Math.abs(st.tx - c.X));
            const clampedAim = Math.max(-0.68, Math.min(0.28, aimToTarget));
            const tremble = Math.sin(st.ticks * 1.6) * 0.032;
            targetStaffLocal = -1.24 * (1 - snap) + (clampedAim + tremble) * snap;
            targetLean = (0.24 * snap - 0.14 * (1 - snap)) * dir; // Aggressive anime forward lunge!
            targetHead = (0.06 * snap) * dir;                    // Eyes locked fiercely on ground zero!
            frontArmRot = (-1.52 + clampedAim) * dir;            // Arm thrust straight toward blast!
            backArmRot = (1.15 * snap) * dir;                    // Back arm swept dramatically behind!
        } else if (sec < S_COLLAPSE) {
            // Stage 6: Colossal Detonation Shockwave Blowback & Exhausted Staff Lowering!
            const bSec = sec - S_DETONATE;
            const recoil = Math.exp(-bSec * 0.42);
            const exhaust = Math.min(1, Math.max(0, (bSec - 3.5) / 6.0));
            targetStaffLocal = -0.15 - recoil * 0.45 + exhaust * 0.62;
            targetLean = (-0.28 * recoil + 0.08 * exhaust) * dir; // Blown back hard by shockwave gale!
            targetHead = (-0.18 * recoil + 0.14 * exhaust) * dir;
            frontArmRot = (-1.65 - recoil * 0.55 + exhaust * 0.9) * dir;
            backArmRot = (0.95 + recoil * 0.75) * dir;
        }

        // Convert facing-relative staff angle to world rotation & smooth with snappy spring
        const targetWorldRot = dir > 0 ? targetStaffLocal : (Math.PI - targetStaffLocal);
        const lerpSpd = (sec >= S_SHOUT && sec < S_SHOUT + 0.45) ? 0.42 : 0.20;
        let diffRot = targetWorldRot - st.staffAngle;
        while (diffRot > Math.PI) diffRot -= Math.PI * 2;
        while (diffRot < -Math.PI) diffRot += Math.PI * 2;
        st.staffAngle += diffRot * lerpSpd;
        proj.rotation = st.staffAngle;

        if (sec < S_COLLAPSE) {
            st.bodyLean += (targetLean - st.bodyLean) * 0.22;
            try {
                if (!player.mount || !player.mount.Active) {
                    player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.82);
                    player.fullRotation = st.bodyLean * (player.gravDir || 1);
                    player.headRotation = targetHead;
                }
                // Drive vanilla itemRotation + native composite arms (safe try/catch for TL Pro mobile!)
                player.itemRotation = dir > 0 ? targetStaffLocal : (Math.PI - targetStaffLocal - Math.PI);
                if (ARM_FULL !== null) {
                    player.SetCompositeArmFront(true, ARM_FULL, frontArmRot);
                    player.SetCompositeArmBack(true, ARM_THREE, backArmRot);
                }
            } catch (_) { }
        }

        const tipDist = 56;
        const tipX = c.X + Math.cos(proj.rotation) * tipDist;
        const tipY = c.Y + Math.sin(proj.rotation) * tipDist;

        // Spin ALL 3 counter-rotating layers of each 3D circle smoothly faster toward climax!
        const spinMult = sec < S_GATHER
            ? (1.0 + (sec / S_GATHER) * 1.9 + st.cadencePulse * 1.4)
            : (2.9 + Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER)) * 8.2);
        for (let i = 0; i < CIRCLES.length; i++) {
            st.circleAngles[i] += CIRCLES[i].spd * spinMult;
            st.innerAngles[i] += CIRCLES[i].innerSpd * spinMult;
            st.bandAngles[i] += CIRCLES[i].bandSpd * spinMult;
        }
        st.casterSigilAngle += 0.024 * (1 + buildFrac * 2.2);

        // Step pooled custom VFX particles & clear expired lightning bolts
        if (Main.netMode !== 2) {
            stepEmbers(st, sec);
            for (let i = st.bolts.length - 1; i >= 0; i--) {
                if (--st.bolts[i].life <= 0) st.bolts.splice(i, 1);
            }
            for (let i = st.ringBursts.length - 1; i >= 0; i--) {
                if (sec - st.ringBursts[i].bornSec >= st.ringBursts[i].durSec) st.ringBursts.splice(i, 1);
            }
        }

        // ---------------- PHASE 1: FULL CHANT & STACKING 3D MAGIC CIRCLES (0.00s .. 44.04s) ----------------
        if (sec < S_DETONATE) {
            if (proj.owner === Main.myPlayer) {
                let lineText = '';
                for (let i = 0; i < CHANT_CUES.length; i++) {
                    const q = CHANT_CUES[i];
                    if (sec >= q.start && sec <= q.end) { lineText = q.text; break; }
                }
                const prog = Math.min(1, sec / S_DETONATE);
                const vig = sec < 24.65 ? (0.08 + prog * 0.28) : (0.36 + Math.min(1, (sec - 24.65) / (S_DETONATE - 24.65)) * 0.56);
                setExplosionHudChant(lineText, prog, vig);
            }

            // Spawn bursts when each of the 5 3D magic circles opens!
            for (let i = 0; i < CIRCLES.length; i++) {
                if (!st.circleSpawned[i] && sec >= CIRCLES[i].at) {
                    st.circleSpawned[i] = true;
                    const ci = CIRCLES[i];
                    const cy = st.ty - ci.yOff;
                    st.eyeFlarePulse = 1.0;
                    if (!st.audioOk) sound(SoundID.Item29, st.tx, cy, 0.72, -0.2 + i * 0.16);
                    if (Main.netMode !== 2) {
                        spawnRingBurst(st, st.tx, cy, ci.r * 0.35, ci.r * 1.95, ci.tilt, 0.75, 255, 165, 58);
                        for (let k = 0; k < 24; k++) {
                            const a = (k / 24) * Math.PI * 2;
                            const spd = 2.8 + Math.random() * 4.2;
                            spawnEmber(st,
                                st.tx + Math.cos(a) * ci.r * 0.88,
                                cy + Math.sin(a) * ci.r * ci.tilt,
                                Math.cos(a) * spd,
                                Math.sin(a) * spd * ci.tilt - 1.2 - Math.random() * 1.8,
                                36 + Math.floor(Math.random() * 24),
                                2.2 + Math.random() * 2.2,
                                'rise', 255, 198, 86
                            );
                        }
                        for (let k = 0; k < 14; k++) {
                            const a = (k / 14) * Math.PI * 2;
                            dust(st.tx + Math.cos(a) * ci.r, cy + Math.sin(a) * ci.r * ci.tilt,
                                228, Math.cos(a) * 2.6, Math.sin(a) * 0.8 - 1.4, 1.4, true);
                        }
                    }
                    if (proj.owner === Main.myPlayer) {
                        shakeAt(st.tx, cy, 3.2 + i * 1.1, 12, Math.PI * 0.5, 8, -1);
                    }
                }
            }

            // "Explosion!!" vocal shout cue at 35.85s -> Dramatic Forward Thrust + Triple Lightning Lance!
            if (!st.shouted && sec >= S_SHOUT) {
                st.shouted = true;
                st.eyeFlarePulse = 1.6;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudShout();
                    shakeAt(st.tx, st.ty, 9, 26, Math.PI * 0.5, 10, -1);
                    shakeAt(st.tx, st.ty, 6, 22, 0, 8.5, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, player.Center.X, player.position.Y + player.height - 2, 20, 140, 0.25, 0.70, 255, 88, 36);
                    spawnRingBurst(st, st.tx, st.ty - ZENITH_YOFF, 30, 210, 0.38, 0.80, 255, 224, 120);
                }
            }

            // Gathering pulse surges matching audio peaks at 39.20s and 41.60s
            if (!st.pulse1 && sec >= S_PULSE_1) {
                st.pulse1 = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudPulse(0.30, [255, 145, 48]);
                    shakeAt(st.tx, st.ty, 8, 20, Math.random() * Math.PI * 2, 10, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, st.tx, st.ty - 140, 220, 18, 0.30, 0.65, 255, 160, 52);
                }
            }
            if (!st.pulse2 && sec >= S_PULSE_2) {
                st.pulse2 = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudPulse(0.42, [255, 205, 88]);
                    shakeAt(st.tx, st.ty, 12, 26, Math.PI * 0.5, 11, -1);
                    shakeAt(st.tx, st.ty, 9, 22, 0, 10, -1);
                }
                if (Main.netMode !== 2) {
                    spawnRingBurst(st, st.tx, st.ty - 12, 260, 14, 0.26, 0.75, 255, 236, 150);
                }
            }

            // Rich AAA Ambient Particles: caster mana helix + swirling staff intake + rising ground debris!
            if (Main.netMode !== 2) {
                // Caster rising aura motes
                if (st.ticks % 2 === 0) {
                    const ang = st.ticks * 0.28 + Math.random() * 0.6;
                    const rad = 16 + Math.random() * 26;
                    spawnEmber(st,
                        player.Center.X + Math.cos(ang) * rad,
                        player.position.Y + player.height - Math.random() * 10,
                        -Math.sin(ang) * 1.4, -1.5 - Math.random() * (1.8 + buildFrac * 2.4),
                        26 + Math.floor(Math.random() * 18),
                        1.8 + Math.random() * 1.8,
                        'caster', 255, Math.random() < 0.5 ? 210 : 96, Math.random() < 0.5 ? 92 : 46
                    );
                }
                // Swirling mana drawn into staff crystal tip
                if (st.ticks % 2 === 0) {
                    const intensity = 1 + Math.floor(buildFrac * 3);
                    for (let k = 0; k < intensity; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const dist = 36 + Math.random() * 64;
                        dust(tipX + Math.cos(a) * dist, tipY + Math.sin(a) * dist,
                            Math.random() < 0.55 ? 60 : 228,
                            -Math.cos(a) * 3.8, -Math.sin(a) * 3.8, 1.0 + buildFrac * 0.55, true);
                    }
                }
                // Anti-gravity embers & scorched ground debris lifting off Circle 1!
                if (sec >= 2.85) {
                    const nRise = sec >= S_GATHER ? 4 : (1 + Math.floor(buildFrac * 2));
                    for (let k = 0; k < nRise; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 24 + Math.random() * 150;
                        spawnEmber(st,
                            st.tx + Math.cos(a) * r,
                            st.ty + Math.sin(a) * r * 0.25,
                            -Math.sin(a) * 1.5,
                            -1.8 - Math.random() * (3.2 + buildFrac * 3.4),
                            34 + Math.floor(Math.random() * 28),
                            2.0 + Math.random() * 2.4,
                            'rise', 255, Math.random() < 0.65 ? 180 : 72, Math.random() < 0.45 ? 96 : 28
                        );
                    }
                    if (st.ticks % 3 === 0) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 30 + Math.random() * 145;
                        dust(st.tx + Math.cos(a) * r, st.ty + Math.sin(a) * r * 0.25,
                            Math.random() < 0.55 ? 6 : 259,
                            -Math.cos(a) * 1.6, -2.5 - Math.random() * 4.2, 1.2 + Math.random() * 0.65, true);
                    }
                }
                if (st.ticks % 7 === 0) {
                    sparkle(tipX, tipY, Color.new(255, 92, 62, 0), 0.95 + buildFrac * 1.25, 0, -0.5, 16);
                }
                // Crackling crimson-gold lightning between staff tip and sky circles during peak overdrive!
                if (sec >= 24.65 && st.ticks % (sec >= S_SHOUT ? 3 : 9) === 0) {
                    const targetTier = CIRCLES[Math.floor(Math.random() * CIRCLES.length)];
                    const a = Math.random() * Math.PI * 2;
                    st.bolts.push({
                        x0: tipX, y0: tipY,
                        x1: st.tx + Math.cos(a) * targetTier.r * 0.65,
                        y1: st.ty - targetTier.yOff + Math.sin(a) * targetTier.r * targetTier.tilt * 0.65,
                        life: 5, width: sec >= S_SHOUT ? 4.2 : 2.6
                    });
                }
            }

            const lBoost = 0.55 + buildFrac * 2.1;
            light(tipX, tipY, 1.2 * lBoost, 0.30 * lBoost, 0.16 * lBoost);
            light(st.tx, st.ty - 110, 1.4 * lBoost, 0.48 * lBoost, 0.14 * lBoost);

            // Escalating rumble during gathering (37.8s..43.75s)
            if (sec >= S_GATHER && sec < S_SILENCE && st.ticks % 10 === 0) {
                const gFrac = (sec - S_GATHER) / (S_SILENCE - S_GATHER);
                shakeAt(st.tx, st.ty, 3.8 + gFrac * 8.2, 12, Math.random() * Math.PI * 2, 10, -1);
            }

            // Exact 240ms anime vacuum silence blackout right before BOOM (43.80s..44.04s)!
            if (!st.silenced && sec >= S_SILENCE) {
                st.silenced = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudImpactFrame(14);
                }
            }
        }

        // ---------------- PHASE 2: DETONATION AT 44.05s (EXPLOSION!!) ----------------
        if (!st.detonated && sec >= S_DETONATE) {
            st.detonated = true;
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

            // Seed multi-wave perimeter secondary explosion blasts spanning 44.05s..51.5s!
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

            // Launch 65 ballistic pyroclastic ember meteors out of ground zero!
            if (Main.netMode !== 2) {
                for (let k = 0; k < 65; k++) {
                    const ang = -Math.PI * (0.12 + Math.random() * 0.76);
                    const spd = 7 + Math.random() * 16;
                    spawnEmber(st,
                        st.tx + (Math.random() - 0.5) * 70,
                        st.ty - 20 - Math.random() * 90,
                        Math.cos(ang) * spd,
                        Math.sin(ang) * spd - 3,
                        55 + Math.floor(Math.random() * 65),
                        3.2 + Math.random() * 3.6,
                        'meteor', 255, Math.random() < 0.5 ? 220 : 108, Math.random() < 0.4 ? 110 : 32
                    );
                }
                for (let k = 0; k < 64; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = 5 + Math.random() * 18;
                    dust(st.tx + (Math.random() - 0.5) * 48, st.ty + (Math.random() - 0.5) * 24,
                        k % 3 === 0 ? 259 : (k % 3 === 1 ? 6 : 31),
                        Math.cos(a) * spd, Math.sin(a) * spd * 0.5 - 4 - Math.random() * 9,
                        2.1 + Math.random() * 1.4, k % 3 !== 2);
                }
            }

            // MASSIVE EXPLOSION HIT: Exact 1300 - 1500 damage to every enemy in blast dome & fire pillar!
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
                    const targetHit = 1340 + Math.floor(Math.random() * 121); // 1300-1500 actual damage band!
                    const hitDir = dx >= 0 ? 1 : -1;
                    try {
                        strikeNPC(player, npc, targetHit + defComp, 14, hitDir, false);
                        buff(npc, 323, 600); // BuffID.OnFire3 (Hellfire, 10s)
                        buff(npc, 189, 240); // BuffID.Daybreak (4s)
                    } catch (_) { }

                    if (Main.netMode !== 2) {
                        for (let p = 0; p < 12; p++) {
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
            const bSec = sec - S_DETONATE; // 0 .. 14.7s after detonation

            // Secondary blast bass surges synced to audio peaks (45.60s & 50.80s)
            if (!st.surge1 && sec >= S_SURGE_1) {
                st.surge1 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 18, 38, Math.PI * 0.5, 10, -1);
                    shakeAt(st.tx, st.ty, 14, 34, 0, 8.5, -1);
                    triggerExplosionHudPulse(0.34, [255, 130, 42]);
                }
                if (Main.netMode !== 2) {
                    for (let k = 0; k < 28; k++) {
                        const ang = -Math.PI * (0.15 + Math.random() * 0.70);
                        const spd = 6 + Math.random() * 13;
                        spawnEmber(st, st.tx + (Math.random() - 0.5) * 90, st.ty - 120 - Math.random() * 160,
                            Math.cos(ang) * spd, Math.sin(ang) * spd, 48 + Math.floor(Math.random() * 48),
                            3.0 + Math.random() * 2.8, 'meteor', 255, 175, 58);
                    }
                }
            }
            if (!st.surge2 && sec >= S_SURGE_2) {
                st.surge2 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 14, 30, Math.PI * 0.5, 9, -1);
                    shakeAt(st.tx, st.ty, 10, 26, 0, 8, -1);
                    triggerExplosionHudPulse(0.26, [255, 96, 36]);
                }
            }

            const fade = Math.max(0, 1 - bSec / (S_END - S_DETONATE));
            light(st.tx, st.ty - 40, 3.6 * fade, 1.60 * fade, 0.48 * fade);
            light(st.tx, st.ty - 240, 3.0 * fade, 1.18 * fade, 0.34 * fade);
            light(st.tx, st.ty - 420, 2.4 * fade, 0.84 * fade, 0.24 * fade);

            if (Main.netMode !== 2) {
                // High-speed shockwave gale wind streaks tearing past the caster away from the blast!
                if (bSec < 4.8 && st.ticks % 2 === 0) {
                    const awayDir = c.X >= st.tx ? 1 : -1;
                    for (let k = 0; k < 2; k++) {
                        spawnEmber(st,
                            c.X - awayDir * (140 + Math.random() * 140),
                            c.Y + (Math.random() - 0.5) * 180,
                            awayDir * (16 + Math.random() * 14),
                            (Math.random() - 0.5) * 2.2,
                            18 + Math.floor(Math.random() * 12),
                            2.4 + Math.random() * 2.0,
                            'gale', 255, Math.random() < 0.5 ? 210 : 120, 65
                        );
                    }
                }
                // Volcanic heat-lightning crackling inside the mushroom cloud crown!
                if (bSec > 0.35 && bSec < 9.5 && st.ticks % 8 === 0 && Math.random() < 0.65) {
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
                // Ongoing firestorm embers & billowing fallout smoke
                if (bSec < 12.5 && st.ticks % 2 === 0) {
                    const count = bSec < 6.0 ? 5 : 2;
                    for (let k = 0; k < count; k++) {
                        const rx = st.tx + (Math.random() - 0.5) * (180 + bSec * 28);
                        const ry = st.ty - Math.random() * Math.min(480, 160 + bSec * 55);
                        dust(rx, ry, bSec > 8.5 && Math.random() < 0.45 ? 31 : (Math.random() < 0.7 ? 6 : 259),
                            (Math.random() - 0.5) * 3.5, -2.5 - Math.random() * 5.0,
                            1.4 + Math.random() * 1.2, bSec <= 8.5);
                    }
                }
            }

            // Exact *THUD* peak at 54.78s -> faithful Megumin face-plant collapse + 1-minute cooldown!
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

        const sec = st.sec;
        const c = player.MountedCenter;
        const dir = st.tx >= c.X ? 1 : -1;

        const texOuter = fxTexture('ExplosionCircleOuter');
        const texInner = fxTexture('ExplosionCircleInner');
        const texBand  = fxTexture('ExplosionCircleRuneBand');
        const texPillar = fxTexture('ExplosionPillar');
        const texEye   = fxTexture('ExplosionEyeFlare');
        const texRays  = fxTexture('ExplosionGodRays');
        const texGlow  = fxTexture('Glow');
        const texSmear = fxTexture('SmearBar');

        // 0. Personal 3D Horizontal Caster Sigil Rotating Under the Player's Boots (0.00s..46.0s)!
        if (sec < S_DETONATE + 2.2 && texBand) {
            const sigPop = Math.min(1, sec / 0.55);
            const sigFade = sec >= S_DETONATE ? Math.max(0, 1 - (sec - S_DETONATE) / 2.2) : sigPop;
            const footY = player.position.Y + player.height - 1;
            const sigR = (34 + Math.min(1, sec / S_SHOUT) * 20 + st.cadencePulse * 7) * (0.4 + 0.6 * sigPop);
            withHorizontalDisc3D(player.Center.X, footY, 0.25, (sb, is3D, fx, fy, ft) => {
                if (texGlow) drawDiscTex(sb, is3D, texGlow, sigR * 1.35, 0, addRGB(255, 62, 24, 0.42 * sigFade), fx, fy, ft);
                drawDiscTex(sb, is3D, texBand, sigR, st.casterSigilAngle, addRGB(255, 196, 88, 0.92 * sigFade), fx, fy, ft);
                if (texInner) drawDiscTex(sb, is3D, texInner, sigR * 0.72, -st.casterSigilAngle * 1.45, addRGB(255, 110, 42, 0.72 * sigFade), fx, fy, ft);
            }, true);
        }

        // 1. Held Crimson Archmage's Staff + Glowing Crimson Demon Eye Flare on Character!
        if (sec < S_COLLAPSE) {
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

            // Glowing crimson crystal orb at staff tip + pulsing cadence shock halo
            const tipX = c.X + Math.cos(proj.rotation) * 56;
            const tipY = c.Y + Math.sin(proj.rotation) * 56;
            const charge = Math.min(1, sec / S_DETONATE);
            const pulse = 0.88 + Math.sin(st.ticks * 0.34) * 0.12 + st.cadencePulse * 0.35;
            if (sec < S_DETONATE) {
                drawGlow(tipX, tipY, (24 + charge * 50) * pulse, glow(255, 42, 48, 0.80 * (0.32 + charge * 0.68)));
                drawGlow(tipX, tipY, (12 + charge * 26) * pulse, glow(255, 224, 130, 0.92 * (0.30 + charge * 0.70)));
                drawFlare(tipX, tipY, (0.60 + charge * 1.35) * pulse, glow(255, 210, 110, 0.92), st.ticks * 0.09);
                if (texEye && (sec >= 24.65 || st.cadencePulse > 0.25)) {
                    const es = (0.32 + charge * 0.52 + st.cadencePulse * 0.45);
                    drawFX(texEye, tipX, tipY, addRGB(255, 165, 68, 0.85), 0, texEye.Width * 0.5, texEye.Height * 0.5, es * 1.4, es * 0.72);
                }
            }

            // Iconic Anime Crimson Demon Glowing Eye Glint on the Player's Face!
            if (texEye && sec >= 2.2 && sec < S_DETONATE + 1.5) {
                const baseEye = sec < S_DETONATE ? (0.32 + charge * 0.58) : Math.max(0, 1 - (sec - S_DETONATE) / 1.5);
                const eyeBoost = Math.min(1.6, baseEye + st.eyeFlarePulse * 0.85);
                if (eyeBoost > 0.12) {
                    const eyeX = player.Center.X + dir * 5.5 + st.bodyLean * 12;
                    const eyeY = player.position.Y + 12.5;
                    const sc = (0.14 + eyeBoost * 0.16) * (0.92 + Math.sin(st.ticks * 0.45) * 0.08);
                    drawFX(texEye, eyeX, eyeY, addRGB(255, 48, 42, Math.min(1, eyeBoost)), 0, texEye.Width * 0.5, texEye.Height * 0.5, sc * 1.65, sc * 0.85);
                    drawFX(texEye, eyeX, eyeY, addRGB(255, 240, 185, Math.min(1, eyeBoost * 0.92)), 0, texEye.Width * 0.5, texEye.Height * 0.5, sc * 0.85, sc * 0.55);
                }
            }

            // During "Explosion!!" shout (35.85s..38.10s): triple crimson-gold lightning lances staff tip -> zenith circle!
            if (sec >= S_SHOUT && sec < S_GATHER + 0.45) {
                const zy = st.ty - ZENITH_YOFF;
                drawLightningSegment(tipX, tipY, st.tx, zy, glow(255, 248, 195, 0.96), glow(255, 58, 28, 0.72), 4.6, 30);
                if (st.ticks % 2 === 0) {
                    drawLightningSegment(tipX, tipY, st.tx + (Math.random() - 0.5) * 60, zy + (Math.random() - 0.5) * 20,
                        glow(255, 224, 128, 0.82), glow(255, 42, 32, 0.55), 2.6, 42);
                }
            }
        }

        // 2. THE 5 STACKED TRUE-3D HORIZONTAL ROTATING KONOSUBA MAGIC CIRCLES (Chant -> Plunge -> Implosion!)
        if (sec < S_DETONATE + 0.35) {
            const conv = sec >= S_PULSE_2 ? Math.min(1, (sec - S_PULSE_2) / (S_DETONATE - S_PULSE_2)) : 0;
            const convEase = conv * conv * conv;
            const postFade = sec >= S_DETONATE ? Math.max(0, 1 - (sec - S_DETONATE) / 0.35) : 1;

            // Vertical luminous targeting beam & 3D helical energy ribbons linking all 5 circles!
            if (sec >= 9.15 && sec < S_DETONATE && texPillar) {
                const beamProg = Math.min(1, (sec - 9.15) / 18.0);
                const gBoost = sec >= S_GATHER ? 1.55 : (sec >= 24.65 ? 1.25 : 0.75);
                const topH = (sec >= 24.65 ? (ZENITH_YOFF + 85) : (sec >= 13.35 ? 210 : 120)) * (1 - convEase * 0.78);
                const beamW = (24 + beamProg * 52) * gBoost * (1 - convEase * 0.55) * (0.92 + Math.sin(st.ticks * 0.5) * 0.08);
                drawFX(texPillar, st.tx, st.ty - topH * 0.5, glow(255, 86, 28, 0.55 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 1.45) / texPillar.Width, topH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - topH * 0.5, glow(255, 240, 170, 0.48 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 0.48) / texPillar.Width, topH / texPillar.Height);

                // 3 Interwoven 3D Helical Mana Ribbons spiraling smoothly up the targeting spire!
                if (texSmear) {
                    const helixTop = Math.min(topH, ZENITH_YOFF * (1 - convEase * 0.85));
                    const rBase = (58 + beamProg * 36) * (1 - convEase * 0.75);
                    for (let h = 0; h < 3; h++) {
                        let px = 0, py = 0;
                        const phase = st.ticks * 0.12 + h * ((Math.PI * 2) / 3);
                        const steps = 16;
                        for (let s = 0; s <= steps; s++) {
                            const f = s / steps;
                            const ang = phase + f * Math.PI * 3.2;
                            const rad = rBase * (1 - f * 0.42);
                            const qx = st.tx + Math.cos(ang) * rad;
                            const qy = st.ty - f * helixTop + Math.sin(ang) * rad * 0.24;
                            if (s > 0) {
                                const depth = 0.55 + 0.45 * Math.sin(ang); // Front half glows brighter than back!
                                const env = Math.sin(f * Math.PI);
                                const sdx = qx - px, sdy = qy - py;
                                const sl = Math.hypot(sdx, sdy);
                                if (sl > 1) {
                                    const rot = Math.atan2(sdy, sdx);
                                    const al = 0.70 * beamProg * env * depth;
                                    drawFX(texSmear, px, py, glow(255, 118, 38, al), rot, 0, texSmear.Height * 0.5, sl / texSmear.Width, 6.5 / texSmear.Height);
                                    drawFX(texSmear, px, py, glow(255, 242, 180, al * 0.85), rot, 0, texSmear.Height * 0.5, sl / texSmear.Width, 2.4 / texSmear.Height);
                                }
                            }
                            px = qx; py = qy;
                        }
                    }
                }
            }

            // Render ALL 5 Stacked Magic Circles as TRUE 3D HORIZONTAL SPINNING DISCS!
            for (let i = 0; i < CIRCLES.length; i++) {
                const ci = CIRCLES[i];
                if (sec < ci.at) continue;
                const localSec = sec - ci.at;
                const pop = Math.min(1, localSec / 0.40);
                const spring = pop < 1 ? (1 - Math.pow(1 - pop, 3)) * 1.14 : 1.0;

                const cy = st.ty - ci.yOff * (1 - convEase * 0.94);
                const expandAfter = sec >= S_DETONATE ? 1 + (sec - S_DETONATE) * 10.5 : 1;
                const radius = ci.r * spring * (1 - convEase * 0.72) * expandAfter;
                const bright = Math.min(1, pop * 1.25) * postFade * (0.88 + Math.sin(st.ticks * 0.24 + i) * 0.12 + st.cadencePulse * 0.16);

                const primTex = ci.primary === 'outer' ? texOuter : texInner;
                const secTex  = ci.primary === 'outer' ? texInner : texOuter;

                withHorizontalDisc3D(st.tx, cy, ci.tilt, (sb, is3D, fx, fy, ft) => {
                    // Subtle warm crimson planar bloom halo on the exact 3D disc plane
                    if (texGlow) {
                        drawDiscTex(sb, is3D, texGlow, radius * 1.25, 0, addRGB(255, 58, 18, 0.34 * bright), fx, fy, ft);
                    }
                    // Layer A: Outer Floating Runic Halo Band (on Grand Rings 1, 3, 5)
                    if (ci.hasBand && texBand) {
                        drawDiscTex(sb, is3D, texBand, radius * 1.13, st.bandAngles[i], addRGB(255, 128, 42, 0.74 * bright), fx, fy, ft);
                    }
                    // Layer B: Primary Ornate Arcane Seal spinning smoothly around Y-axis
                    if (primTex) {
                        drawDiscTex(sb, is3D, primTex, radius * 1.03, st.circleAngles[i], addRGB(255, 76, 26, 0.72 * bright), fx, fy, ft);
                        drawDiscTex(sb, is3D, primTex, radius, st.circleAngles[i], addRGB(255, 232, 148, 0.96 * bright), fx, fy, ft);
                    }
                    // Layer C: Counter-Rotating Inner Geometric Mandala (clockwork anime feel!)
                    if (secTex) {
                        drawDiscTex(sb, is3D, secTex, radius * 0.74, st.innerAngles[i], addRGB(255, 196, 84, 0.78 * bright), fx, fy, ft);
                    }
                }, true);

                // Arcing crimson-gold lightning linking adjacent spinning tiers!
                if (i > 0 && sec < S_DETONATE && (st.ticks + i * 3) % (sec >= S_GATHER ? 4 : 9) === 0) {
                    const prevY = st.ty - CIRCLES[i - 1].yOff * (1 - convEase * 0.94);
                    const ang = Math.random() * Math.PI * 2;
                    const x0 = st.tx + Math.cos(ang) * radius * 0.74;
                    const x1 = st.tx + Math.cos(ang + 0.5) * CIRCLES[i - 1].r * (1 - convEase * 0.7) * 0.74;
                    drawLightningSegment(x0, cy, x1, prevY, glow(255, 242, 178, 0.92), glow(255, 58, 28, 0.65), 3.0);
                }
            }

            // Descending plasma singularity orb diving down from Zenith Crown -> Ground Zero (37.8s..44.05s)!
            if (sec >= S_GATHER && sec < S_DETONATE) {
                const dive = Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER));
                const diveEase = dive * dive;
                const orbY = st.ty - ZENITH_YOFF * (1 - diveEase);
                const orbR = 30 + dive * 74;
                if (texRays) {
                    const rs = (orbR * 3.8) / texRays.Width;
                    drawFX(texRays, st.tx, orbY, glow(255, 145, 48, 0.55 * dive), st.ticks * 0.03, texRays.Width * 0.5, texRays.Height * 0.5, rs, rs);
                }
                drawGlow(st.tx, orbY, orbR * 1.5, glow(255, 68, 22, 0.86));
                drawGlow(st.tx, orbY, orbR * 0.88, glow(255, 226, 120, 0.96));
                drawGlow(st.tx, orbY, orbR * 0.44, glow(255, 255, 238, 1));
                drawFlare(st.tx, orbY, 1.5 + dive * 2.8, glow(255, 242, 180, 0.95), st.ticks * 0.14);
            }

            // Blinding Singularity Implosion Anamorphic Star right during vacuum silence (43.40s..44.04s)!
            if (sec >= 43.40 && sec < S_DETONATE) {
                const u = (sec - 43.40) / (S_DETONATE - 43.40);
                if (texRays) {
                    const rs = (120 + u * 340) / texRays.Width;
                    drawFX(texRays, st.tx, st.ty - 14, glow(255, 212, 118, 0.88 * u), -st.ticks * 0.05, texRays.Width * 0.5, texRays.Height * 0.5, rs, rs);
                }
                drawGlow(st.tx, st.ty - 14, 70 + u * 160, glow(255, 110, 32, 0.92 * u));
                drawGlow(st.tx, st.ty - 14, 30 + u * 78, glow(255, 252, 224, u));
                if (texEye) {
                    const es = 0.8 + u * 2.6;
                    drawFX(texEye, st.tx, st.ty - 14, addRGB(255, 240, 175, u), 0, texEye.Width * 0.5, texEye.Height * 0.5, es * 2.6, es * 1.1);
                }
            }
        }

        // 3. Expanding 3D Horizontal Pulse Rings (spawned on circle openings, cadence beats & pulses!)
        const texShock = fxTexture('ExplosionShockRing');
        if (texShock && st.ringBursts.length > 0) {
            for (let i = 0; i < st.ringBursts.length; i++) {
                const rb = st.ringBursts[i];
                const u = (sec - rb.bornSec) / rb.durSec;
                if (u < 0 || u >= 1) continue;
                const ease = 1 - Math.pow(1 - u, 3);
                const rad = rb.r0 + (rb.r1 - rb.r0) * ease;
                const fade = Math.max(0, 1 - u);
                withHorizontalDisc3D(rb.x, rb.y, rb.tilt, (sb, is3D, fx, fy, ft) => {
                    drawDiscTex(sb, is3D, texShock, rad, rb.rot + u * 0.6, addRGB(rb.r, rb.g, rb.b, 0.88 * fade), fx, fy, ft);
                }, true);
            }
        }

        // 4. THE FULL 14.7s TRIPLE-AAA KONOSUBA EXPLOSION SPECTACLE (44.05s .. 58.78s)!!
        if (sec >= S_DETONATE) {
            const bSec = sec - S_DETONATE;
            const bTotal = S_END - S_DETONATE;
            const lifeFrac = Math.min(1, bSec / bTotal);

            const texCap   = fxTexture('ExplosionMushroomCap');
            const texSmoke = fxTexture('ExplosionSmokeRing');
            const texExp   = fxTexture('VfxExplosionSheet');

            // 4A. Colossal Sky-Wide Crimson-Gold Atmospheric Bloom
            const bloomFade = Math.max(0, 1 - lifeFrac * 1.02);
            const bloomR = 320 + Math.min(1, bSec / 0.55) * 360 + bSec * 15;
            drawGlow(st.tx, st.ty - 175, bloomR, glow(255, 58, 16, 0.70 * bloomFade));
            drawGlow(st.tx, st.ty - 65, bloomR * 0.76, glow(255, 180, 60, 0.64 * bloomFade));

            // 4B. Dual Counter-Rotating Volumetric God Rays Bursting from Ground Zero (0..5.2s)!
            if (texRays && bSec < 5.2) {
                const rf = bSec < 0.35 ? (bSec / 0.35) : Math.max(0, 1 - (bSec - 0.35) / 4.85);
                const rScale = (440 + Math.min(1, bSec / 0.8) * 420) / texRays.Width;
                drawFX(texRays, st.tx, st.ty - 95, glow(255, 138, 42, 0.72 * rf), st.ticks * 0.008, texRays.Width * 0.5, texRays.Height * 0.5, rScale * 1.15, rScale * 1.15);
                drawFX(texRays, st.tx, st.ty - 95, glow(255, 244, 185, 0.65 * rf), -st.ticks * 0.012 + 0.5, texRays.Width * 0.5, texRays.Height * 0.5, rScale * 0.88, rScale * 0.88);
            }

            // 4C. Sky-Piercing Dual-Layer Incandescent Plasma Fire Pillar (Stem: 0..11.2s)
            if (texPillar && bSec < 11.4) {
                const grow = Math.min(1, bSec / 0.40);
                const easeGrow = 1 - Math.pow(1 - grow, 3);
                const pFade = bSec < 6.8 ? 1.0 : Math.max(0, 1 - (bSec - 6.8) / 4.6);
                const pH = 150 + easeGrow * 520 + Math.min(90, bSec * 10);
                const pW = (210 * easeGrow + 54) * (1 - Math.max(0, (bSec - 5.0) / 10.0) * 0.42) * (0.94 + Math.sin(st.ticks * 0.55) * 0.06);

                // Outer turbulent crimson flame wall
                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 88, 22, 0.94 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 1.48) / texPillar.Width, pH / texPillar.Height);
                // Counter-flipped fiery gold layer for living roaring turbulence
                drawFX(texPillar, st.tx, st.ty - pH * 0.48, glow(255, 192, 68, 0.88 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.96) / texPillar.Width, (pH * 0.98) / texPillar.Height, false, true);
                // Blinding white-hot central plasma beam
                drawFX(texPillar, st.tx, st.ty - pH * 0.45, glow(255, 250, 205, 0.96 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.48) / texPillar.Width, (pH * 0.92) / texPillar.Height);

                // 3 Rising 3D Fiery Plasma Collar Rings surging upward along the stem!
                if (texShock && bSec < 8.5) {
                    for (let cIdx = 0; cIdx < 3; cIdx++) {
                        const phase = ((bSec * 0.72 + cIdx / 3) % 1);
                        const cy = st.ty - 36 - phase * (pH * 0.72);
                        const cFade = Math.sin(phase * Math.PI) * pFade * 0.72;
                        const cRad = pW * (0.58 + phase * 0.34);
                        withHorizontalDisc3D(st.tx, cy, 0.28 + phase * 0.08, (sb, is3D, fx, fy, ft) => {
                            drawDiscTex(sb, is3D, texShock, cRad, st.ticks * 0.04 * (cIdx % 2 === 0 ? 1 : -1), addRGB(255, 168, 56, cFade), fx, fy, ft);
                        }, true);
                    }
                }
            }

            // 4D. Blazing Ground-Zero Fireball Dome Core (0..7.8s)
            if (bSec < 7.8) {
                const domeGrow = Math.min(1, bSec / 0.45);
                const domeEase = 1 - Math.pow(1 - domeGrow, 3);
                const domeFade = bSec < 2.8 ? 1.0 : Math.max(0, 1 - (bSec - 2.8) / 5.0);
                const domeR = 110 + domeEase * 285;
                drawGlow(st.tx, st.ty - 36, domeR * 1.30, glow(255, 76, 20, 0.88 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.90, glow(255, 212, 88, 0.96 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.54, glow(255, 255, 236, domeFade));
            }

            // 4E. True-3D Horizontal Mid-Stem Wilson Condensation Ring + Ground Dust Curtain!
            if (texSmoke && bSec >= 0.22 && bSec < 12.2) {
                const u = (bSec - 0.22) / 12.0;
                const ease = 1 - Math.pow(1 - Math.min(1, u * 3.0), 3);
                const rFade = u < 0.08 ? (u / 0.08) : Math.max(0, 1 - (u - 0.08) / 0.92);
                const ringY = st.ty - 195 - ease * 115;
                const ringR = 125 + ease * 190 + u * 65;
                withHorizontalDisc3D(st.tx, ringY, 0.30, (sb, is3D, fx, fy, ft) => {
                    drawDiscTex(sb, is3D, texSmoke, ringR, st.ticks * 0.006, Color.new(255, 236, 208, Math.round(230 * rFade)), fx, fy, ft);
                    drawDiscTex(sb, is3D, texSmoke, ringR * 1.05, -st.ticks * 0.009, addRGB(255, 162, 68, 0.55 * rFade), fx, fy, ft);
                }, false);

                // Expanding ground dust skirt sweeping across the terrain!
                if (bSec < 6.5) {
                    const du = bSec / 6.5;
                    const dEase = 1 - Math.pow(1 - du, 2.5);
                    const dFade = Math.max(0, 1 - du) * 0.85;
                    withHorizontalDisc3D(st.tx, st.ty + 2, 0.24, (sb, is3D, fx, fy, ft) => {
                        drawDiscTex(sb, is3D, texSmoke, 90 + dEase * 410, -st.ticks * 0.012, Color.new(255, 210, 165, Math.round(215 * dFade)), fx, fy, ft);
                    }, false);
                }
            }

            // 4F. Towering Volumetric Pyroclastic Mushroom Cloud Crown atop the Pillar (0.14s..14.7s!)
            if (texCap && bSec >= 0.14 && bSec < bTotal) {
                const u = (bSec - 0.14) / (bTotal - 0.14);
                const bloom = 1 - Math.pow(1 - Math.min(1, u * 3.6), 3);
                const capFade = u < 0.05 ? (u / 0.05) : (u < 0.68 ? 1.0 : Math.max(0, 1 - (u - 0.68) / 0.32));
                const capY = st.ty - 210 - bloom * 235 - u * 48;
                const capW = 240 + bloom * 420 + u * 90;
                const capH = capW * 0.74;

                const cool = Math.max(0, Math.min(1, (u - 0.44) / 0.56));
                const cr = Math.round(255 - cool * 92);
                const cg = Math.round(244 - cool * 145);
                const cb = Math.round(226 - cool * 155);
                drawFX(texCap, st.tx, capY, Color.new(cr, cg, cb, Math.round(252 * capFade)), 0,
                    texCap.Width * 0.5, texCap.Height * 0.5, capW / texCap.Width, capH / texCap.Height);
                // Glowing molten magma-vein additive subsurface pass pulsing inside the billows!
                if (u < 0.68) {
                    const addK = (1 - u / 0.68) * (0.78 + Math.sin(st.ticks * 0.35) * 0.14) * capFade;
                    drawFX(texCap, st.tx, capY + 6, glow(255, 152, 42, addK), 0,
                        texCap.Width * 0.5, texCap.Height * 0.5, (capW * 1.03) / texCap.Width, (capH * 1.03) / texCap.Height);
                }
            }

            // 4G. Triple Supersonic True-3D Ground Shockwave Discs Synced to Audio Surges (44.05s, 45.60s, 50.80s!)
            if (texShock) {
                const waveStarts = [0.0, S_SURGE_1 - S_DETONATE, S_SURGE_2 - S_DETONATE];
                for (let w = 0; w < waveStarts.length; w++) {
                    const wdt = bSec - waveStarts[w];
                    if (wdt < 0 || wdt > 1.45) continue;
                    const wu = wdt / 1.45;
                    const ease = 1 - Math.pow(1 - wu, 3);
                    const wFade = Math.max(0, 1 - wu);
                    const rad = 85 + ease * (w === 0 ? 440 : w === 1 ? 370 : 320);
                    withHorizontalDisc3D(st.tx, st.ty + 2, w === 0 ? 0.28 : 0.25, (sb, is3D, fx, fy, ft) => {
                        drawDiscTex(sb, is3D, texShock, rad, w * 1.7 + wu * 0.8,
                            addRGB(255, w === 0 ? 228 : 155, w === 0 ? 120 : 52, 0.98 * wFade), fx, fy, ft);
                    }, true);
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

            // 4I. Blinding Screen-Spanning Anamorphic Lens Flare at Detonation Peak!
            if (bSec < 1.35) {
                const flFade = Math.max(0, 1 - bSec / 1.35);
                if (texEye) {
                    const es = 2.4 + (1 - flFade) * 3.8;
                    drawFX(texEye, st.tx, st.ty - 48, addRGB(255, 240, 175, flFade), 0,
                        texEye.Width * 0.5, texEye.Height * 0.5, es * 3.4, es * 1.15);
                }
                drawFlare(st.tx, st.ty - 48, 5.2 * flFade + 1.5, glow(255, 248, 200, flFade), 0);
            }
        }

        // 5. Render Active Arcing & Volcanic Lightning Bolts
        for (let i = 0; i < st.bolts.length; i++) {
            const bt = st.bolts[i];
            const al = Math.min(1, bt.life / 4);
            drawLightningSegment(bt.x0, bt.y0, bt.x1, bt.y1, glow(255, 246, 192, 0.95 * al), glow(255, 68, 28, 0.70 * al), bt.width, 32);
        }

        // 6. Render Custom Pooled AAA Embers, Meteors & Shockwave Wind Streaks (with velocity motion trails!)
        if (st.embers.length > 0) {
            for (let i = 0; i < st.embers.length; i++) {
                const p = st.embers[i];
                const u = p.life / p.maxLife;
                const fade = u < 0.25 ? (u / 0.25) : Math.min(1, (1 - u) * 5 + 0.4);
                const dx = p.x - p.px, dy = p.y - p.py;
                const spd = Math.hypot(dx, dy);
                if (texSmear && spd > 1.2) {
                    const trailLen = Math.min(p.kind === 'gale' ? 76 : 36, spd * (p.kind === 'gale' ? 3.8 : 2.6) + p.size * 2);
                    const ang = Math.atan2(dy, dx);
                    drawFX(texSmear, p.x, p.y, glow(p.r, p.g, p.b, 0.85 * fade), ang,
                        texSmear.Width * 0.85, texSmear.Height * 0.5, trailLen / texSmear.Width, (p.size * 1.25) / texSmear.Height);
                }
                if (texGlow && p.kind !== 'gale') {
                    drawGlow(p.x, p.y, p.size * 3.4, glow(p.r, p.g, p.b, 0.82 * fade));
                    drawGlow(p.x, p.y, p.size * 1.4, glow(255, 250, 224, 0.92 * fade));
                }
            }
        }

        return false;
    }

    OnKill(proj) {
        const st = castStates.get(proj.whoAmI);
        castStates.delete(proj.whoAmI);
        clearActiveExplosionProj(proj.owner, proj.whoAmI);
        // Cleanly reset character pose if cast ended/cancelled before collapse!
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
