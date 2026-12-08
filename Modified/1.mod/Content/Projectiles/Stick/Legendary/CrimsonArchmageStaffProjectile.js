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
    getExplosionAudioPosSec,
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

const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';

// Exact timestamps (seconds) measured directly from ExplosionVoice.mp3 (58.75s):
const S_SHOUT      = 35.40; // "EXPLOSION!!" vocal callout begins (peak 36.4-37.2s)
const S_GATHER     = 37.80; // Spell visibly gathers & descends through stacked circles
const S_PULSE_1    = 39.20; // First energy lock-on surge
const S_PULSE_2    = 41.60; // Plasma singularity plunges down targeting beam
const S_SILENCE    = 43.80; // Exact 240ms anime vacuum silence blackout!
const S_DETONATE   = 44.05; // EXACT DETONATION PEAK (1300-1500 AoE hit + mushroom cloud!)
const S_SURGE_1    = 45.60; // Secondary blast shockwave surge
const S_SURGE_2    = 50.80; // Deep bass shockwave surge in aftermath
const S_COLLAPSE   = 54.78; // Exact *THUD* peak -> faithful face-plant collapse + 1-min cooldown!
const S_END        = 58.75; // Clip ends smoothly

// 5 Iconic KonoSuba stacked magic circles spawned at exact chant milestone cues (seconds)
const CIRCLES = [
    { at: 2.55,  yOff: 6,   r: 156, spd: 0.020, outer: true,  dir: 1  }, // Circle 1: Ground Seal ("Darkness blacker than black...")
    { at: 9.01,  yOff: 145, r: 114, spd: 0.028, outer: false, dir: -1 }, // Circle 2: Lower Sky Array ("The time of awakening cometh.")
    { at: 13.21, yOff: 280, r: 144, spd: 0.024, outer: true,  dir: 1  }, // Circle 3: Mid Sky Array ("Appear now as an intangible distortion!")
    { at: 19.00, yOff: 408, r: 102, spd: 0.034, outer: false, dir: -1 }, // Circle 4: Upper Sky Array ("I desire for my torrent of power...")
    { at: 24.49, yOff: 525, r: 78,  spd: 0.044, outer: true,  dir: 1  }, // Circle 5: Zenith Crown Seal ("Return all creation to cinders...")
];

const BLAST_RADIUS = 460;
const PILLAR_HALF_W = 175;
const PILLAR_H = 760;

const castStates = new Map(); // proj.whoAmI -> state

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

function drawLightningSegment(x0, y0, x1, y1, colCore, colGlow, width = 3) {
    const tex = fxTexture('SmearBar');
    if (!tex) return;
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    const segs = Math.max(3, Math.min(9, Math.round(dist / 36)));
    let px = x0, py = y0;
    const nx = -dy / dist, ny = dx / dist;
    for (let i = 1; i <= segs; i++) {
        const f = i / segs;
        const j = i === segs ? 0 : (Math.random() - 0.5) * 28;
        const qx = x0 + dx * f + nx * j;
        const qy = y0 + dy * f + ny * j;
        const sdx = qx - px, sdy = qy - py;
        const sl = Math.hypot(sdx, sdy);
        const ang = Math.atan2(sdy, sdx);
        drawFX(tex, px, py, colGlow, ang, 0, tex.Height * 0.5, sl / tex.Width, (width * 2.4) / tex.Height);
        drawFX(tex, px, py, colCore, ang, 0, tex.Height * 0.5, sl / tex.Width, width / tex.Height);
        px = qx; py = qy;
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
                wallSec: 0,
                lastWallMs: Date.now(),
                aimAngle: initAngle,
                tx: cur.X,
                ty: groundY,
                circleSpawned: CIRCLES.map(() => false),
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
                circleAngles: CIRCLES.map((_, i) => i * 0.7),
            };
            castStates.set(proj.whoAmI, st);
            setActiveExplosionProj(proj.owner, proj.whoAmI);
            if (proj.owner === Main.myPlayer) {
                st.audioOk = playExplosionAudio();
                if (!st.audioOk) sound(SoundID.Item29, player.Center.X, player.Center.Y, 0.85, -0.3);
            }
        }

        st.ticks++;
        // Advance monotonic clock locked to MediaPlayer hardware audio position (drift-free across 58.75s!)
        const nowMs = Date.now();
        const wallDt = Math.max(0, Math.min(0.1, (nowMs - st.lastWallMs) / 1000));
        st.lastWallMs = nowMs;
        // Advance wallSec by at least 1/60s per AI tick so headless/fast simulations also advance deterministically
        st.wallSec += Math.max(wallDt, 1 / 60);
        const hwSec = (proj.owner === Main.myPlayer && st.audioOk) ? getExplosionAudioPosSec() : -1;
        if (hwSec >= 0) {
            // Smoothly follow hardware audio clock while never jumping backward if audio finishes cleanly at end
            if (hwSec > st.sec || Math.abs(hwSec - st.sec) < 0.25) {
                st.sec = hwSec;
                st.wallSec = hwSec;
            } else {
                st.sec = st.wallSec;
            }
        } else {
            st.sec = st.wallSec;
        }

        const sec = st.sec;
        proj.timeLeft = Math.max(2, Math.ceil((S_END - sec) * 60) + 12);

        // Keep projectile anchored on player so Terraria NEVER culls PreDraw while watching the blast!
        const c = player.MountedCenter;
        proj.Center = c;
        proj.velocity = Vector2.Zero;

        // Player can steer target smoothly throughout the chant up until "EXPLOSION!!" (35.40s)
        if (sec < S_SHOUT) {
            const cur = resolveAimPoint(proj, player, 660, st.aimAngle);
            const gy = snapToGroundBelow(cur.X, cur.Y, 180);
            st.tx += (cur.X - st.tx) * 0.12;
            st.ty += (gy - st.ty) * 0.12;
        }

        const dir = st.tx >= c.X ? 1 : -1;
        if (sec < S_COLLAPSE) {
            player.ChangeDir(dir);
            player.itemTime = 2;
            player.itemAnimation = 2;
            player.heldProj = proj.whoAmI;
            // Keep player mobile enough to dodge during the 35s chant, braced slightly more during final gather!
            if (sec < S_SHOUT) player.velocity.X *= 0.94;
            else if (sec < S_DETONATE) player.velocity.X *= 0.86;
        }

        // Staff held aloft toward the sky circles, trembling as Explosion builds!
        const baseRaise = dir > 0 ? -0.92 : (-Math.PI + 0.92);
        const buildFrac = Math.min(1, sec / S_DETONATE);
        const tremble = sec >= 24.5 && sec < S_DETONATE
            ? Math.sin(st.ticks * 1.35) * 0.048 * Math.min(1, (sec - 24.5) / 19.0)
            : Math.sin(st.ticks * 0.06) * 0.03;
        proj.rotation = baseRaise + tremble;

        const tipDist = 54;
        const tipX = c.X + Math.cos(proj.rotation) * tipDist;
        const tipY = c.Y + Math.sin(proj.rotation) * tipDist;

        // Spin stacked circles faster as chant builds -> wild spin during gathering & convergence!
        const spinMult = sec < S_GATHER
            ? (1 + (sec / S_GATHER) * 1.8)
            : (2.8 + Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER)) * 8.5);
        for (let i = 0; i < CIRCLES.length; i++) {
            st.circleAngles[i] += CIRCLES[i].spd * CIRCLES[i].dir * spinMult;
        }

        // ---------------- PHASE 1: FULL CHANT & STACKING MAGIC CIRCLES (0.00s .. 44.04s) ----------------
        if (sec < S_DETONATE) {
            if (proj.owner === Main.myPlayer) {
                let lineText = '';
                for (let i = 0; i < CHANT_CUES.length; i++) {
                    const q = CHANT_CUES[i];
                    if (sec >= q.start && sec <= q.end) { lineText = q.text; break; }
                }
                if (!lineText && sec < 2.55) lineText = '...Channeling Crimson Magic...';
                const prog = Math.min(1, sec / S_DETONATE);
                const vig = sec < 24.5 ? prog * 0.25 : 0.25 + Math.min(1, (sec - 24.5) / (S_DETONATE - 24.5)) * 0.68;
                setExplosionHudChant(lineText, prog, vig, sec >= 2.0 ? 28 : 14);
            }

            // Spawn bursts when each of the 5 magic circles opens
            for (let i = 0; i < CIRCLES.length; i++) {
                if (!st.circleSpawned[i] && sec >= CIRCLES[i].at) {
                    st.circleSpawned[i] = true;
                    const cy = st.ty - CIRCLES[i].yOff;
                    if (!st.audioOk) sound(SoundID.Item29, st.tx, cy, 0.72, -0.2 + i * 0.16);
                    if (Main.netMode !== 2) {
                        for (let k = 0; k < 14; k++) {
                            const a = (k / 14) * Math.PI * 2;
                            dust(st.tx + Math.cos(a) * CIRCLES[i].r, cy + Math.sin(a) * CIRCLES[i].r * 0.34,
                                228, Math.cos(a) * 2.6, Math.sin(a) * 0.8 - 1.4, 1.4, true);
                        }
                    }
                    if (proj.owner === Main.myPlayer) {
                        shakeAt(st.tx, cy, 3.0 + i * 1.0, 12, Math.PI * 0.5, 8, -1);
                    }
                }
            }

            // "EXPLOSION!!" vocal shout cue at 35.40s
            if (!st.shouted && sec >= S_SHOUT) {
                st.shouted = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudShout();
                    shakeAt(st.tx, st.ty, 8, 24, Math.PI * 0.5, 9, -1);
                    shakeAt(st.tx, st.ty, 5, 20, 0, 8, -1);
                }
            }

            // Gathering pulse surges matching audio peaks at 39.20s and 41.60s
            if (!st.pulse1 && sec >= S_PULSE_1) {
                st.pulse1 = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudPulse(0.28, [255, 145, 48]);
                    shakeAt(st.tx, st.ty, 7, 18, Math.random() * Math.PI * 2, 10, -1);
                }
            }
            if (!st.pulse2 && sec >= S_PULSE_2) {
                st.pulse2 = true;
                if (proj.owner === Main.myPlayer) {
                    triggerExplosionHudPulse(0.38, [255, 196, 72]);
                    shakeAt(st.tx, st.ty, 11, 24, Math.PI * 0.5, 11, -1);
                    shakeAt(st.tx, st.ty, 8, 22, 0, 10, -1);
                }
            }

            // Swirling crimson-gold mana drawn into staff tip & ground zero
            if (Main.netMode !== 2 && st.ticks % 2 === 0) {
                const intensity = 1 + Math.floor(buildFrac * 3);
                for (let k = 0; k < intensity; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const dist = 42 + Math.random() * 62;
                    dust(tipX + Math.cos(a) * dist, tipY + Math.sin(a) * dist,
                        Math.random() < 0.6 ? 60 : 228,
                        -Math.cos(a) * 3.8, -Math.sin(a) * 3.8, 1.0 + buildFrac * 0.55, true);
                }
                if (sec >= 2.55) {
                    const gCount = sec >= S_GATHER ? 4 : (1 + Math.floor(buildFrac * 2));
                    for (let k = 0; k < gCount; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 40 + Math.random() * 150;
                        dust(st.tx + Math.cos(a) * r, st.ty + Math.sin(a) * r * 0.28,
                            Math.random() < 0.55 ? 6 : 259,
                            -Math.cos(a) * 1.8, -2.6 - Math.random() * 4.8, 1.2 + Math.random() * 0.65, true);
                    }
                }
                if (st.ticks % 8 === 0) {
                    sparkle(tipX, tipY, Color.new(255, 85, 65, 0), 0.9 + buildFrac * 1.2, 0, -0.5, 16);
                }
            }

            const lBoost = 0.5 + buildFrac * 1.9;
            light(tipX, tipY, 1.1 * lBoost, 0.28 * lBoost, 0.16 * lBoost);
            light(st.tx, st.ty - 140, 1.3 * lBoost, 0.44 * lBoost, 0.14 * lBoost);

            // Escalating rumble during gathering (37.8s..43.75s)
            if (sec >= S_GATHER && sec < S_SILENCE && st.ticks % 10 === 0) {
                const gFrac = (sec - S_GATHER) / (S_SILENCE - S_GATHER);
                shakeAt(st.tx, st.ty, 3.5 + gFrac * 7.5, 12, Math.random() * Math.PI * 2, 10, -1);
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
                // Dual-axis native Terraria PunchCameraModifier earthquake!
                shakeAt(st.tx, st.ty, 24, 60, Math.PI * 0.5, 11, -1);
                shakeAt(st.tx, st.ty, 20, 52, 0, 9.5, -1);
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
                    y: st.ty + Math.sin(a) * dist * 0.34 - Math.random() * 65,
                    delaySec: (k < 14 ? Math.random() * 1.4 : 1.5 + Math.random() * 5.2),
                    scale: 0.8 + Math.random() * 1.1,
                });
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
                        for (let p = 0; p < 10; p++) {
                            const pa = Math.random() * Math.PI * 2;
                            const spd = 4 + Math.random() * 7;
                            dust(nc.X, nc.Y, p % 2 === 0 ? 6 : 259, Math.cos(pa) * spd, Math.sin(pa) * spd, 1.8, true);
                        }
                    }
                }
            }

            // Enormous ground-zero fiery dust eruption!
            if (Main.netMode !== 2) {
                for (let k = 0; k < 60; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = 5 + Math.random() * 17;
                    dust(st.tx + (Math.random() - 0.5) * 44, st.ty + (Math.random() - 0.5) * 24,
                        k % 3 === 0 ? 259 : (k % 3 === 1 ? 6 : 31),
                        Math.cos(a) * spd, Math.sin(a) * spd * 0.5 - 4 - Math.random() * 9,
                        2.1 + Math.random() * 1.4, k % 3 !== 2);
                }
            }
        }

        // ---------------- PHASE 3: 10.7s INFERNO AFTERMATH & COLLAPSE AT 54.78s ----------------
        if (sec > S_DETONATE) {
            const bSec = sec - S_DETONATE; // 0 .. 14.7s after detonation

            // Secondary blast bass surges synced to audio.m4a peaks (45.60s & 50.80s)
            if (!st.surge1 && sec >= S_SURGE_1) {
                st.surge1 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 16, 36, Math.PI * 0.5, 10, -1);
                    shakeAt(st.tx, st.ty, 12, 32, 0, 8.5, -1);
                    triggerExplosionHudPulse(0.32, [255, 130, 42]);
                }
            }
            if (!st.surge2 && sec >= S_SURGE_2) {
                st.surge2 = true;
                if (proj.owner === Main.myPlayer) {
                    shakeAt(st.tx, st.ty, 13, 28, Math.PI * 0.5, 9, -1);
                    shakeAt(st.tx, st.ty, 10, 24, 0, 8, -1);
                    triggerExplosionHudPulse(0.24, [255, 96, 36]);
                }
            }

            const fade = Math.max(0, 1 - bSec / (S_END - S_DETONATE));
            light(st.tx, st.ty - 40, 3.4 * fade, 1.50 * fade, 0.44 * fade);
            light(st.tx, st.ty - 320, 2.8 * fade, 1.10 * fade, 0.32 * fade);
            light(st.tx, st.ty - 540, 2.2 * fade, 0.78 * fade, 0.24 * fade);

            // Ongoing firestorm embers & billowing fallout smoke
            if (Main.netMode !== 2 && bSec < 12.5 && st.ticks % 2 === 0) {
                const count = bSec < 6.0 ? 5 : 2;
                for (let k = 0; k < count; k++) {
                    const rx = st.tx + (Math.random() - 0.5) * (180 + bSec * 28);
                    const ry = st.ty - Math.random() * Math.min(580, 180 + bSec * 65);
                    dust(rx, ry, bSec > 8.5 && Math.random() < 0.45 ? 31 : (Math.random() < 0.7 ? 6 : 259),
                        (Math.random() - 0.5) * 3.5, -2.5 - Math.random() * 5.0,
                        1.4 + Math.random() * 1.2, bSec <= 8.5);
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

        // 1. Held Crimson Archmage's Staff (lowered/hidden once player collapses at 54.78s!)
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
                        Vector2.new(1.08, 1.08),
                        se,
                        0
                    );
                }
            } catch (_) { }

            // Glowing crimson orb flare at the tip of the staff!
            const tipX = c.X + Math.cos(proj.rotation) * 54;
            const tipY = c.Y + Math.sin(proj.rotation) * 54;
            const charge = Math.min(1, sec / S_DETONATE);
            const pulse = 0.85 + Math.sin(st.ticks * 0.32) * 0.15;
            if (sec < S_DETONATE) {
                drawGlow(tipX, tipY, (22 + charge * 46) * pulse, glow(255, 42, 48, 0.75 * (0.30 + charge * 0.70)));
                drawGlow(tipX, tipY, (11 + charge * 24) * pulse, glow(255, 224, 130, 0.88 * (0.28 + charge * 0.72)));
                drawFlare(tipX, tipY, (0.55 + charge * 1.25) * pulse, glow(255, 196, 95, 0.88), st.ticks * 0.08);
            }
            // During "EXPLOSION!!" shout (35.4s..37.8s): crimson energy arc connects staff tip -> zenith circle!
            if (sec >= S_SHOUT && sec < S_GATHER + 0.5 && st.ticks % 2 === 0) {
                drawLightningSegment(tipX, tipY, st.tx, st.ty - 525, glow(255, 244, 180, 0.92), glow(255, 58, 28, 0.65), 4);
            }
        }

        // 2. The 5 Iconic KonoSuba Stacked Magic Circles (Chant -> Gathering -> Singularity Convergence!)
        const texOuter = fxTexture('ExplosionCircleOuter');
        const texInner = fxTexture('ExplosionCircleInner');
        const texPillar = fxTexture('ExplosionPillar');

        if (sec < S_DETONATE + 0.35) {
            // Smooth convergence during final plunge (41.60s .. 44.05s)
            const conv = sec >= S_PULSE_2 ? Math.min(1, (sec - S_PULSE_2) / (S_DETONATE - S_PULSE_2)) : 0;
            const convEase = conv * conv * conv;
            const postFade = sec >= S_DETONATE ? Math.max(0, 1 - (sec - S_DETONATE) / 0.35) : 1;

            // Vertical luminous targeting beam linking all 5 circles once Circle 5 opens (24.49s..44.05s)
            if (sec >= 24.49 && sec < S_DETONATE && texPillar) {
                const beamProg = Math.min(1, (sec - 24.49) / 13.5);
                const gBoost = sec >= S_GATHER ? 1.55 : 1.0;
                const beamH = (260 + beamProg * 360) * (1 - convEase * 0.82);
                const beamW = (22 + beamProg * 44) * gBoost * (1 - convEase * 0.55) * (0.9 + Math.sin(st.ticks * 0.5) * 0.1);
                drawFX(texPillar, st.tx, st.ty - beamH * 0.5, glow(255, 110, 42, 0.50 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, beamW / texPillar.Width, beamH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - beamH * 0.5, glow(255, 238, 165, 0.40 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 0.36) / texPillar.Width, beamH / texPillar.Height);
            }

            // Descending plasma orb diving down from zenith circle -> ground zero during gathering (37.8s..44.05s)!
            if (sec >= S_GATHER && sec < S_DETONATE) {
                const dive = Math.min(1, (sec - S_GATHER) / (S_DETONATE - S_GATHER));
                const diveEase = dive * dive;
                const orbY = st.ty - 525 * (1 - diveEase);
                const orbR = 32 + dive * 68;
                drawGlow(st.tx, orbY, orbR * 1.4, glow(255, 72, 24, 0.82));
                drawGlow(st.tx, orbY, orbR * 0.85, glow(255, 224, 118, 0.95));
                drawGlow(st.tx, orbY, orbR * 0.42, glow(255, 255, 235, 1));
                drawFlare(st.tx, orbY, 1.4 + dive * 2.6, glow(255, 240, 175, 0.95), st.ticks * 0.12);
            }

            for (let i = 0; i < CIRCLES.length; i++) {
                const ci = CIRCLES[i];
                if (sec < ci.at) continue;
                const localSec = sec - ci.at;
                const pop = Math.min(1, localSec / 0.35);
                const spring = pop < 1 ? (1 - Math.pow(1 - pop, 3)) * 1.12 : 1.0;

                const cy = st.ty - ci.yOff * (1 - convEase * 0.94);
                const expandAfter = sec >= S_DETONATE ? 1 + (sec - S_DETONATE) * 10.0 : 1;
                const radius = ci.r * spring * (1 - convEase * 0.72) * expandAfter;
                const tex = ci.outer ? texOuter : texInner;
                if (!tex) continue;

                const sx = (radius * 2) / tex.Width;
                const sy = sx * 0.34;
                const bright = Math.min(1, pop * 1.2) * postFade * (0.85 + Math.sin(st.ticks * 0.22 + i) * 0.15);

                drawFX(tex, st.tx, cy, glow(255, 72, 24, 0.75 * bright), st.circleAngles[i], tex.Width * 0.5, tex.Height * 0.5, sx * 1.06, sy * 1.06);
                drawFX(tex, st.tx, cy, glow(255, 228, 140, 0.95 * bright), st.circleAngles[i], tex.Width * 0.5, tex.Height * 0.5, sx, sy);

                if (i > 0 && sec < S_DETONATE && (st.ticks + i * 3) % (sec >= S_GATHER ? 4 : 9) === 0) {
                    const prevY = st.ty - CIRCLES[i - 1].yOff * (1 - convEase * 0.94);
                    const ang = Math.random() * Math.PI * 2;
                    const x0 = st.tx + Math.cos(ang) * radius * 0.72;
                    const x1 = st.tx + Math.cos(ang + 0.5) * CIRCLES[i - 1].r * (1 - convEase * 0.7) * 0.72;
                    drawLightningSegment(x0, cy, x1, prevY, glow(255, 240, 175, 0.9), glow(255, 58, 28, 0.65), 3);
                }
            }

            // Singularity pinpoint star flash right during vacuum silence (43.50s..44.04s)!
            if (sec >= 43.45 && sec < S_DETONATE) {
                const u = (sec - 43.45) / (S_DETONATE - 43.45);
                drawGlow(st.tx, st.ty - 12, 65 + u * 145, glow(255, 110, 32, 0.88 * u));
                drawGlow(st.tx, st.ty - 12, 28 + u * 72, glow(255, 250, 215, u));
                drawFlare(st.tx, st.ty - 12, 1.6 + u * 4.5, glow(255, 240, 175, u), 0);
            }
        }

        // 3. THE FULL 14.7s KONOSUBA EXPLOSION SPECTACLE (44.05s .. 58.75s)!!
        if (sec >= S_DETONATE) {
            const bSec = sec - S_DETONATE; // 0 .. 14.70s
            const bTotal = S_END - S_DETONATE;
            const lifeFrac = Math.min(1, bSec / bTotal);

            const texCap   = fxTexture('ExplosionMushroomCap');
            const texShock = fxTexture('ExplosionShockRing');
            const texSmoke = fxTexture('ExplosionSmokeRing');
            const texExp   = fxTexture('VfxExplosionSheet');

            // 3A. Giant Background Crimson-Orange Sky Bloom
            const bloomFade = Math.max(0, 1 - lifeFrac * 1.05);
            const bloomR = 280 + Math.min(1, bSec / 0.6) * 320 + bSec * 14;
            drawGlow(st.tx, st.ty - 175, bloomR, glow(255, 62, 18, 0.65 * bloomFade));
            drawGlow(st.tx, st.ty - 65, bloomR * 0.74, glow(255, 175, 58, 0.60 * bloomFade));

            // 3B. Sky-Piercing Incandescent Fire Pillar (Stem of the Mushroom Cloud: 0..10.5s after BOOM)
            if (texPillar && bSec < 11.2) {
                const grow = Math.min(1, bSec / 0.45);
                const easeGrow = 1 - Math.pow(1 - grow, 3);
                const pFade = bSec < 6.8 ? 1.0 : Math.max(0, 1 - (bSec - 6.8) / 4.4);
                const pH = 140 + easeGrow * 600 + Math.min(100, bSec * 12);
                const pW = (200 * easeGrow + 50) * (1 - Math.max(0, (bSec - 5.0) / 10.0) * 0.45) * (0.94 + Math.sin(st.ticks * 0.55) * 0.06);

                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 108, 32, 0.92 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 1.32) / texPillar.Width, pH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 242, 172, 0.96 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.70) / texPillar.Width, (pH * 0.95) / texPillar.Height);
            }

            // 3C. Blazing Ground-Zero Fireball Dome Core (0..7.5s after BOOM)
            if (bSec < 7.8) {
                const domeGrow = Math.min(1, bSec / 0.5);
                const domeEase = 1 - Math.pow(1 - domeGrow, 3);
                const domeFade = bSec < 2.8 ? 1.0 : Math.max(0, 1 - (bSec - 2.8) / 5.0);
                const domeR = 100 + domeEase * 270;
                drawGlow(st.tx, st.ty - 36, domeR * 1.25, glow(255, 84, 24, 0.86 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.88, glow(255, 210, 88, 0.96 * domeFade));
                drawGlow(st.tx, st.ty - 36, domeR * 0.52, glow(255, 255, 232, domeFade));
            }

            // 3D. Iconic Mid-Stem Condensation Mach Vapor Ring (0.3s..11.5s after BOOM)
            if (texSmoke && bSec >= 0.30 && bSec < 11.8) {
                const u = (bSec - 0.30) / 11.5;
                const ease = 1 - Math.pow(1 - Math.min(1, u * 3.0), 3);
                const rFade = u < 0.08 ? (u / 0.08) : Math.max(0, 1 - (u - 0.08) / 0.92);
                const ringY = st.ty - 220 - ease * 130;
                const ringW = 200 + ease * 300 + u * 110;
                const ringH = ringW * 0.34;
                drawFX(texSmoke, st.tx, ringY, Color.new(255, 235, 200, Math.round(220 * rFade)), 0,
                    texSmoke.Width * 0.5, texSmoke.Height * 0.5, ringW / texSmoke.Width, ringH / texSmoke.Height);
                drawFX(texSmoke, st.tx, ringY, glow(255, 165, 72, 0.65 * rFade), 0,
                    texSmoke.Width * 0.5, texSmoke.Height * 0.5, (ringW * 1.04) / texSmoke.Width, (ringH * 1.04) / texSmoke.Height);
            }

            // 3E. Giant Billowing Mushroom Cloud Crown atop the Pillar (0.15s..14.6s after BOOM!)
            if (texCap && bSec >= 0.15 && bSec < bTotal) {
                const u = (bSec - 0.15) / (bTotal - 0.15);
                const bloom = 1 - Math.pow(1 - Math.min(1, u * 3.5), 3);
                const capFade = u < 0.05 ? (u / 0.05) : (u < 0.68 ? 1.0 : Math.max(0, 1 - (u - 0.68) / 0.32));
                const capY = st.ty - 270 - bloom * 315 - u * 60;
                const capW = 210 + bloom * 390 + u * 85;
                const capH = capW * 0.72;

                // Slowly cools from blazing molten fire dome into dramatic smoldering ember cloud!
                const cool = Math.max(0, Math.min(1, (u - 0.42) / 0.58));
                const cr = Math.round(255 - cool * 95);
                const cg = Math.round(240 - cool * 145);
                const cb = Math.round(220 - cool * 155);
                drawFX(texCap, st.tx, capY, Color.new(cr, cg, cb, Math.round(250 * capFade)), 0,
                    texCap.Width * 0.5, texCap.Height * 0.5, capW / texCap.Width, capH / texCap.Height);
                if (u < 0.62) {
                    const addK = (1 - u / 0.62) * 0.85 * capFade;
                    drawFX(texCap, st.tx, capY + 8, glow(255, 165, 52, addK), 0,
                        texCap.Width * 0.5, texCap.Height * 0.5, (capW * 1.04) / texCap.Width, (capH * 1.04) / texCap.Height);
                }
            }

            // 3F. Triple Supersonic Ground Shockwave Rings Synced to Audio Surges (44.05s, 45.60s, 50.80s!)
            if (texShock) {
                const waveStarts = [0.0, S_SURGE_1 - S_DETONATE, S_SURGE_2 - S_DETONATE];
                for (let w = 0; w < waveStarts.length; w++) {
                    const wdt = bSec - waveStarts[w];
                    if (wdt < 0 || wdt > 1.35) continue;
                    const wu = wdt / 1.35;
                    const ease = 1 - Math.pow(1 - wu, 3);
                    const wFade = Math.max(0, 1 - wu);
                    const sw = 130 + ease * (w === 0 ? 700 : w === 1 ? 580 : 500);
                    const sh = sw * (w === 0 ? 0.30 : 0.25);
                    drawFX(texShock, st.tx, st.ty + 4, glow(255, w === 0 ? 220 : 145, w === 0 ? 110 : 52, 0.95 * wFade), 0,
                        texShock.Width * 0.5, texShock.Height * 0.5, sw / texShock.Width, sh / texShock.Height);
                }
            }

            // 3G. Rolling Perimeter Secondary Explosion Fireballs (4x4 VfxExplosionSheet)
            if (texExp && bSec < 8.0) {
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
                            glow(255, 195, 95, 0.90 * bf),
                            0,
                            Vector2.new(fw * 0.5, fh * 0.5),
                            b.scale * 1.45,
                            Effects.SpriteEffects.None,
                            0
                        );
                    } catch (_) { }
                }
            }

            // 3H. Blinding Horizontal Star Lens Flare at Detonation Peak!
            if (bSec < 1.1) {
                const flFade = Math.max(0, 1 - bSec / 1.1);
                drawFlare(st.tx, st.ty - 38, 4.8 * flFade + 1.4, glow(255, 245, 195, flFade), 0);
            }
        }

        return false;
    }

    OnKill(proj) {
        const st = castStates.get(proj.whoAmI);
        castStates.delete(proj.whoAmI);
        clearActiveExplosionProj(proj.owner, proj.whoAmI);
        if (proj.owner === Main.myPlayer) {
            clearExplosionHudCast();
            if (st && !st.detonated) {
                stopExplosionAudio();
            }
        }
    }
}
