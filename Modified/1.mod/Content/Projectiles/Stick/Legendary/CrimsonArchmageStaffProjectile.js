import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { hostileNPCs, strikeNPC } from './../../../Sticks/StickProjectile.js';
import { sound, dust, light, buff } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow, sparkle, shake } from './../../../Sticks/StickFX.js';
import {
    CHANT_LINES,
    setActiveExplosionProj,
    clearActiveExplosionProj,
    triggerExplosionExhaustion,
    playExplosionAudio,
    stopExplosionAudio,
    setExplosionHudChant,
    triggerExplosionHudImpactFrame,
    triggerExplosionHudBoom,
    clearExplosionHudCast,
} from './../../../Explosion/ExplosionSystem.js';

const { Main } = Terraria;
const { Color, Vector2, Rectangle, Effects } = Modules;
const { SoundID } = Terraria.ID;

const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';

// Timeline constants (60 FPS, synced to Audio/Weapons/ExplosionSpell.mp3 where BOOM = 4.25s = tick 255!)
const T_LOCK_AIM   = 210; // 3.50s: target locks in place, all 5 circles complete
const T_CONVERGE   = 225; // 3.75s: all 5 stacked circles accelerate & plunge into ground zero
const T_IMPACT_FRM = 250; // 4.17s: high-contrast anime blackout silence right before BOOM
const T_DETONATE   = 255; // 4.25s: EXPLOSION!!
const T_COLLAPSE   = 295; // 4.92s: Megumin collapses face-first + 1-minute cooldown begins
const T_END        = 415; // 6.92s: mushroom cloud & embers dissipate

// 5 KonoSuba stacked magic circles above ground zero
// { spawnTick, yOff, baseRadius, speed, outer, dir }
const CIRCLES = [
    { at: 15,  yOff: 6,   r: 148, spd: 0.022, outer: true,  dir: 1  }, // Ground seal
    { at: 65,  yOff: 138, r: 108, spd: 0.032, outer: false, dir: -1 }, // Lower sky array
    { at: 115, yOff: 268, r: 138, spd: 0.026, outer: true,  dir: 1  }, // Mid sky array
    { at: 165, yOff: 392, r: 96,  spd: 0.038, outer: false, dir: -1 }, // Upper sky array
    { at: 205, yOff: 505, r: 72,  spd: 0.048, outer: true,  dir: 1  }, // Zenith crown seal
];

const BLAST_RADIUS = 440;
const PILLAR_HALF_W = 165;
const PILLAR_H = 720;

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
        const j = i === segs ? 0 : (Math.random() - 0.5) * 26;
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
        this.Projectile.timeLeft = T_END + 10;
        this.Projectile.aiStyle = -1;
    }

    CanDamage() {
        return false; // Detonation applies exact 1300-1500 AoE damage at T_DETONATE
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
                age: 0,
                aimAngle: initAngle,
                tx: cur.X,
                ty: groundY,
                detonated: false,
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

        const age = st.age++;
        proj.timeLeft = Math.max(2, T_END - age + 2);

        // Keep projectile anchored at player so Terraria NEVER culls PreDraw while watching the blast!
        const c = player.MountedCenter;
        proj.Center = c;
        proj.velocity = Vector2.Zero;

        // While chanting (before T_LOCK_AIM), player can smoothly steer ground zero with touch/cursor
        if (age < T_LOCK_AIM) {
            const cur = resolveAimPoint(proj, player, 660, st.aimAngle);
            const gy = snapToGroundBelow(cur.X, cur.Y, 180);
            st.tx += (cur.X - st.tx) * 0.14;
            st.ty += (gy - st.ty) * 0.14;
        }

        // Face toward target & keep player held in dramatic casting stance until collapse
        const dir = st.tx >= c.X ? 1 : -1;
        if (age < T_COLLAPSE) {
            player.ChangeDir(dir);
            player.itemTime = 2;
            player.itemAnimation = 2;
            player.heldProj = proj.whoAmI;
            // Gentle slow during focused chanting
            if (age < T_DETONATE) {
                player.velocity.X *= 0.88;
            }
        }

        // Staff angle: raised skyward/forward toward the stacking circles!
        const baseRaise = dir > 0 ? -0.92 : (-Math.PI + 0.92);
        const tremble = age >= 160 && age < T_DETONATE ? Math.sin(age * 1.4) * 0.045 * ((age - 160) / 95) : Math.sin(age * 0.08) * 0.03;
        proj.rotation = baseRaise + tremble;

        const tipDist = 54;
        const tipX = c.X + Math.cos(proj.rotation) * tipDist;
        const tipY = c.Y + Math.sin(proj.rotation) * tipDist;

        // Advance magic circle spins (rapidly accelerating during convergence!)
        const spinMult = age < T_CONVERGE ? (1 + age / 140) : (2.6 + ((age - T_CONVERGE) / 30) * 7.0);
        for (let i = 0; i < CIRCLES.length; i++) {
            st.circleAngles[i] += CIRCLES[i].spd * CIRCLES[i].dir * spinMult;
        }

        // ---------------- PHASE 1: CHANT & CIRCLE SUMMONING (0..254) ----------------
        if (age < T_DETONATE) {
            // Update dramatic chant HUD for local player
            if (proj.owner === Main.myPlayer) {
                let lineText = CHANT_LINES[0].text;
                for (let i = CHANT_LINES.length - 1; i >= 0; i--) {
                    if (age >= CHANT_LINES[i].at) { lineText = CHANT_LINES[i].text; break; }
                }
                const prog = age / T_DETONATE;
                const vig = age < 140 ? prog * 0.25 : 0.25 + ((age - 140) / 115) * 0.65;
                setExplosionHudChant(lineText, prog, vig, 28);
            }

            // Circle lock-in SFX accents + burst sparkles at exact spawn ticks
            for (let i = 0; i < CIRCLES.length; i++) {
                if (age === CIRCLES[i].at) {
                    const cy = st.ty - CIRCLES[i].yOff;
                    if (!st.audioOk) sound(SoundID.Item29, st.tx, cy, 0.75, -0.2 + i * 0.18);
                    else sound(SoundID.Item29, st.tx, cy, 0.25, 0.1 + i * 0.15);
                    if (Main.netMode !== 2) {
                        for (let k = 0; k < 12; k++) {
                            const a = (k / 12) * Math.PI * 2;
                            dust(st.tx + Math.cos(a) * CIRCLES[i].r, cy + Math.sin(a) * CIRCLES[i].r * 0.34,
                                228, Math.cos(a) * 2.4, Math.sin(a) * 0.8 - 1.2, 1.35, true);
                        }
                    }
                }
            }

            // Swirling crimson-gold mana sucked into staff tip & ground zero
            if (Main.netMode !== 2) {
                const intensity = 1 + Math.floor((age / T_DETONATE) * 4);
                for (let k = 0; k < intensity; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const dist = 42 + Math.random() * 58;
                    const sx = tipX + Math.cos(a) * dist;
                    const sy = tipY + Math.sin(a) * dist;
                    dust(sx, sy, Math.random() < 0.6 ? 60 : 228, -Math.cos(a) * 3.8, -Math.sin(a) * 3.8, 1.05 + (age / T_DETONATE) * 0.5, true);
                }
                // Ground-zero swirling crimson updraft embers
                if (age >= 15) {
                    const gCount = 1 + Math.floor((age / T_DETONATE) * 3);
                    for (let k = 0; k < gCount; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 40 + Math.random() * 140;
                        dust(st.tx + Math.cos(a) * r, st.ty + Math.sin(a) * r * 0.28,
                            Math.random() < 0.55 ? 6 : 259, -Math.cos(a) * 1.6, -2.5 - Math.random() * 4.5, 1.2 + Math.random() * 0.6, true);
                    }
                }
                if (age % 6 === 0) {
                    sparkle(tipX, tipY, Color.new(255, 85, 65, 0), 0.9 + (age / T_DETONATE) * 1.1, 0, -0.5, 16);
                }
            }

            // Dynamic warm illumination around staff tip & target
            const lBoost = 0.5 + (age / T_DETONATE) * 1.6;
            light(tipX, tipY, 1.1 * lBoost, 0.28 * lBoost, 0.16 * lBoost);
            light(st.tx, st.ty - 120, 1.2 * lBoost, 0.42 * lBoost, 0.12 * lBoost);

            // Escalating rumble before silence beat
            if (age >= 195 && age < T_IMPACT_FRM && age % 8 === 0) {
                shake(proj, 2.5 + ((age - 195) / 55) * 5.0, 8, Math.random() * Math.PI * 2);
            }

            // High-contrast anime blackout silence right before BOOM
            if (age === T_IMPACT_FRM && proj.owner === Main.myPlayer) {
                triggerExplosionHudImpactFrame(5);
            }
        }

        // ---------------- PHASE 2: DETONATION AT TICK 255 (EXPLOSION!!) ----------------
        if (age === T_DETONATE && !st.detonated) {
            st.detonated = true;
            if (proj.owner === Main.myPlayer) {
                triggerExplosionHudBoom();
                shake(proj, 24, 34, Math.PI * 0.5);
                // Layered Terraria impact boom accents (especially if MediaPlayer is unavailable)
                const vol = st.audioOk ? 0.45 : 1.0;
                sound(SoundID.Item14, st.tx, st.ty, vol, -0.45);
                sound(SoundID.Item62, st.tx, st.ty, vol, -0.35);
                sound(SoundID.Item119, st.tx, st.ty, vol * 0.85, -0.5);
            }

            // Seed perimeter fireball burst locations around ground zero
            for (let k = 0; k < 14; k++) {
                const a = (k / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
                const dist = 70 + Math.random() * 240;
                st.perimBursts.push({
                    x: st.tx + Math.cos(a) * dist,
                    y: st.ty + Math.sin(a) * dist * 0.34 - Math.random() * 45,
                    delay: Math.floor(Math.random() * 14),
                    scale: 0.75 + Math.random() * 0.95,
                });
            }

            // MASSIVE EXPLOSION HIT: Exact 1300 - 1500 damage to every enemy in blast dome & sky pillar!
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

                    // Target 1300..1500 actual hit damage (compensating defense cleanly, no random crit spikes)
                    const defComp = Math.round(Math.max(0, Number(npc.defense) || 0) * defMult);
                    const targetHit = 1340 + Math.floor(Math.random() * 121); // 1340..1460 center band -> 1300..1500 actual!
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
                for (let k = 0; k < 56; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = 5 + Math.random() * 16;
                    dust(st.tx + (Math.random() - 0.5) * 40, st.ty + (Math.random() - 0.5) * 24,
                        k % 3 === 0 ? 259 : (k % 3 === 1 ? 6 : 31),
                        Math.cos(a) * spd, Math.sin(a) * spd * 0.5 - 4 - Math.random() * 8,
                        2.0 + Math.random() * 1.4, k % 3 !== 2);
                }
            }
        }

        // ---------------- PHASE 3: AFTERMATH, SECONDARY SHOCKWAVES & COLLAPSE (256..415) ----------------
        if (age > T_DETONATE) {
            const dt = age - T_DETONATE;
            if (dt === 13 || dt === 28) {
                shake(proj, dt === 13 ? 14 : 7, 16, Math.random() * Math.PI * 2);
            }

            // Bright radiant inferno lighting across the blast zone & rising pillar
            const fade = Math.max(0, 1 - dt / (T_END - T_DETONATE));
            light(st.tx, st.ty - 40, 3.2 * fade, 1.45 * fade, 0.42 * fade);
            light(st.tx, st.ty - 320, 2.6 * fade, 1.05 * fade, 0.30 * fade);
            light(st.tx, st.ty - 520, 2.0 * fade, 0.72 * fade, 0.22 * fade);

            // Ongoing rising fire embers & billowing ash fallout
            if (Main.netMode !== 2 && dt < 130) {
                const count = dt < 45 ? 5 : 2;
                for (let k = 0; k < count; k++) {
                    const rx = st.tx + (Math.random() - 0.5) * (160 + dt * 2.2);
                    const ry = st.ty - Math.random() * Math.min(540, 160 + dt * 6);
                    dust(rx, ry, Math.random() < 0.7 ? 6 : 259,
                        (Math.random() - 0.5) * 3.5, -2.5 - Math.random() * 5.0,
                        1.4 + Math.random() * 1.1, true);
                }
            }

            // Faithful Megumin face-plant collapse + 1-minute cooldown trigger!
            if (age === T_COLLAPSE && !st.collapsed) {
                st.collapsed = true;
                triggerExplosionExhaustion(player);
                if (proj.owner === Main.myPlayer) {
                    sound(SoundID.Dig, player.Center.X, player.Center.Y, 0.85, -0.35);
                }
            }
        }

        if (age >= T_END) {
            proj.Kill();
        }
    }

    PreDraw(proj, lightColor) {
        const st = castStates.get(proj.whoAmI);
        if (!st) return false;
        const player = Main.player[proj.owner];
        if (!player || !player.active) return false;

        const age = st.age;
        const c = player.MountedCenter;
        const dir = st.tx >= c.X ? 1 : -1;

        // 1. Draw the Held Crimson Archmage's Staff (hidden once player collapses!)
        if (age < T_COLLAPSE) {
            try {
                const tex = Terraria.GameContent.TextureAssets.Projectile[proj.type].Value;
                if (tex) {
                    const sp = Main.screenPosition;
                    const se = dir < 0 ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None;
                    const ox = 16; // grip point near lower handle
                    const oy = tex.Height * 0.5;
                    Main.spriteBatch[DRAW_V](
                        tex,
                        Vector2.new(c.X - sp.X, c.Y - sp.Y),
                        null,
                        lightColor,
                        proj.rotation,
                        Vector2.new(ox, oy),
                        Vector2.new(1.08, 1.08),
                        se,
                        0
                    );
                }
            } catch (_) { }

            // Glowing crimson mana orb flare at the tip of the staff!
            const tipX = c.X + Math.cos(proj.rotation) * 54;
            const tipY = c.Y + Math.sin(proj.rotation) * 54;
            const charge = Math.min(1, age / T_DETONATE);
            const pulse = 0.85 + Math.sin(age * 0.35) * 0.15;
            if (age < T_DETONATE) {
                drawGlow(tipX, tipY, (24 + charge * 42) * pulse, glow(255, 42, 48, 0.72 * (0.35 + charge * 0.65)));
                drawGlow(tipX, tipY, (12 + charge * 22) * pulse, glow(255, 224, 130, 0.85 * (0.3 + charge * 0.7)));
                drawFlare(tipX, tipY, (0.55 + charge * 1.15) * pulse, glow(255, 196, 95, 0.85), age * 0.08);
            }
        }

        // 2. Draw the 5 Iconic KonoSuba Stacked Magic Circles (Chant -> Convergence!)
        const texOuter = fxTexture('ExplosionCircleOuter');
        const texInner = fxTexture('ExplosionCircleInner');
        const texPillar = fxTexture('ExplosionPillar');

        if (age < T_DETONATE + 14) {
            const conv = age >= T_CONVERGE ? Math.min(1, (age - T_CONVERGE) / (T_DETONATE - T_CONVERGE)) : 0;
            const convEase = conv * conv * conv; // violent accelerating plunge into ground zero!
            const postFade = age >= T_DETONATE ? Math.max(0, 1 - (age - T_DETONATE) / 14) : 1;

            // Central golden-crimson vertical targeting beam linking stacked circles once 2+ circles appear
            if (age >= 65 && age < T_DETONATE && texPillar) {
                const beamProg = Math.min(1, (age - 65) / 145);
                const beamH = 140 + beamProg * 420 * (1 - convEase * 0.85);
                const beamW = (18 + beamProg * 36) * (1 - convEase * 0.65) * (0.9 + Math.sin(age * 0.5) * 0.1);
                drawFX(texPillar, st.tx, st.ty - beamH * 0.5, glow(255, 110, 42, 0.45 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, beamW / texPillar.Width, beamH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - beamH * 0.5, glow(255, 238, 165, 0.35 * beamProg), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (beamW * 0.35) / texPillar.Width, beamH / texPillar.Height);
            }

            // Draw each spawned perspective-foreshortened magic circle from bottom to top
            for (let i = 0; i < CIRCLES.length; i++) {
                const ci = CIRCLES[i];
                if (age < ci.at) continue;
                const localAge = age - ci.at;
                const pop = Math.min(1, localAge / 14);
                const spring = pop < 1 ? (1 - Math.pow(1 - pop, 3)) * 1.12 : 1.0;

                // Plunge downward & compress inward during convergence, then blast outward after T_DETONATE!
                const cy = st.ty - ci.yOff * (1 - convEase * 0.94);
                const expandAfter = age >= T_DETONATE ? 1 + (age - T_DETONATE) * 0.24 : 1;
                const radius = ci.r * spring * (1 - convEase * 0.72) * expandAfter;
                const tex = ci.outer ? texOuter : texInner;
                if (!tex) continue;

                const sx = (radius * 2) / tex.Width;
                const sy = sx * 0.34; // 3D ground-plane ellipse foreshortening!
                const bright = Math.min(1, pop * 1.2) * postFade * (0.85 + Math.sin(age * 0.25 + i) * 0.15);

                // Additive crimson outer halo + crisp blazing gold-scarlet circle
                drawFX(tex, st.tx, cy, glow(255, 72, 24, 0.72 * bright), st.circleAngles[i], tex.Width * 0.5, tex.Height * 0.5, sx * 1.06, sy * 1.06);
                drawFX(tex, st.tx, cy, glow(255, 226, 138, 0.95 * bright), st.circleAngles[i], tex.Width * 0.5, tex.Height * 0.5, sx, sy);

                // Crackling crimson lightning arcs jumping down between stacked circles!
                if (i > 0 && age < T_DETONATE && (age + i * 3) % 7 === 0) {
                    const prevY = st.ty - CIRCLES[i - 1].yOff * (1 - convEase * 0.94);
                    const ang = Math.random() * Math.PI * 2;
                    const x0 = st.tx + Math.cos(ang) * radius * 0.7;
                    const x1 = st.tx + Math.cos(ang + 0.5) * CIRCLES[i - 1].r * (1 - convEase * 0.7) * 0.7;
                    drawLightningSegment(x0, cy, x1, prevY, glow(255, 240, 175, 0.9), glow(255, 58, 28, 0.65), 3);
                }
            }

            // Singularity pinpoint flash right before detonation (t = 240..254)!
            if (age >= 238 && age < T_DETONATE) {
                const u = (age - 238) / (T_DETONATE - 238);
                drawGlow(st.tx, st.ty - 12, 55 + u * 125, glow(255, 110, 32, 0.85 * u));
                drawGlow(st.tx, st.ty - 12, 24 + u * 62, glow(255, 250, 215, u));
                drawFlare(st.tx, st.ty - 12, 1.4 + u * 3.8, glow(255, 240, 175, u), 0);
            }
        }

        // 3. THE KONOSUBA EXPLOSION SPECTACLE (t = 255..415)!!
        if (age >= T_DETONATE) {
            const dt = age - T_DETONATE;
            const total = T_END - T_DETONATE; // 160 ticks
            const lifeFrac = Math.min(1, dt / total);

            const texCap   = fxTexture('ExplosionMushroomCap');
            const texShock = fxTexture('ExplosionShockRing');
            const texSmoke = fxTexture('ExplosionSmokeRing');
            const texExp   = fxTexture('VfxExplosionSheet');

            // 3A. Giant Background Crimson Heat Bloom Illuminating the Sky
            const bloomFade = Math.max(0, 1 - lifeFrac * 1.12);
            const bloomR = 260 + Math.min(1, dt / 16) * 280 + dt * 0.9;
            drawGlow(st.tx, st.ty - 160, bloomR, glow(255, 62, 18, 0.62 * bloomFade));
            drawGlow(st.tx, st.ty - 60, bloomR * 0.72, glow(255, 175, 58, 0.58 * bloomFade));

            // 3B. Sky-Piercing Incandescent Fire Pillar (Stem of the Mushroom Cloud!)
            if (texPillar && dt < 138) {
                const grow = Math.min(1, dt / 12);
                const easeGrow = 1 - Math.pow(1 - grow, 3);
                const pFade = dt < 75 ? 1.0 : Math.max(0, 1 - (dt - 75) / 63);
                const pH = 120 + easeGrow * 580 + Math.min(80, dt * 0.65);
                const pW = (185 * easeGrow + 45) * (1 - Math.max(0, (dt - 55) / 140) * 0.45) * (0.94 + Math.sin(dt * 0.6) * 0.06);

                // Crimson outer plasma stem + white-gold blazing inner core
                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 108, 32, 0.92 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 1.28) / texPillar.Width, pH / texPillar.Height);
                drawFX(texPillar, st.tx, st.ty - pH * 0.46, glow(255, 242, 172, 0.95 * pFade), 0,
                    texPillar.Width * 0.5, texPillar.Height * 0.5, (pW * 0.68) / texPillar.Width, (pH * 0.95) / texPillar.Height);
            }

            // 3C. Blazing Ground-Zero Fireball Dome Core (t = 0..78 after BOOM)
            if (dt < 82) {
                const domeGrow = Math.min(1, dt / 14);
                const domeEase = 1 - Math.pow(1 - domeGrow, 3);
                const domeFade = dt < 28 ? 1.0 : Math.max(0, 1 - (dt - 28) / 54);
                const domeR = 90 + domeEase * 245;
                drawGlow(st.tx, st.ty - 32, domeR * 1.25, glow(255, 84, 24, 0.85 * domeFade));
                drawGlow(st.tx, st.ty - 32, domeR * 0.88, glow(255, 210, 88, 0.95 * domeFade));
                drawGlow(st.tx, st.ty - 32, domeR * 0.52, glow(255, 255, 232, domeFade));
            }

            // 3D. Iconic Mid-Stem Condensation Mach Vapor Ring (KonoSuba Signature!)
            if (texSmoke && dt >= 10 && dt < 142) {
                const u = (dt - 10) / 132;
                const ease = 1 - Math.pow(1 - Math.min(1, u * 2.2), 3);
                const rFade = u < 0.15 ? (u / 0.15) : Math.max(0, 1 - (u - 0.15) / 0.85);
                const ringY = st.ty - 210 - ease * 115;
                const ringW = 190 + ease * 270 + u * 85;
                const ringH = ringW * 0.34;
                drawFX(texSmoke, st.tx, ringY, Color.new(255, 235, 200, Math.round(215 * rFade)), 0,
                    texSmoke.Width * 0.5, texSmoke.Height * 0.5, ringW / texSmoke.Width, ringH / texSmoke.Height);
                drawFX(texSmoke, st.tx, ringY, glow(255, 165, 72, 0.65 * rFade), 0,
                    texSmoke.Width * 0.5, texSmoke.Height * 0.5, (ringW * 1.04) / texSmoke.Width, (ringH * 1.04) / texSmoke.Height);
            }

            // 3E. Giant Billowing Mushroom Cloud Crown atop the Pillar!
            if (texCap && dt >= 6 && dt < 156) {
                const u = (dt - 6) / 150;
                const bloom = 1 - Math.pow(1 - Math.min(1, u * 2.8), 3);
                const capFade = u < 0.08 ? (u / 0.08) : (u < 0.62 ? 1.0 : Math.max(0, 1 - (u - 0.62) / 0.38));
                const capY = st.ty - 260 - bloom * 300 - u * 45;
                const capW = 190 + bloom * 355 + u * 65;
                const capH = capW * 0.72;

                // Alpha-blended solid fiery mushroom cloud dome + glowing additive underside flare
                const cool = Math.max(0, Math.min(1, (u - 0.35) / 0.65));
                const cr = Math.round(255 - cool * 65);
                const cg = Math.round(240 - cool * 115);
                const cb = Math.round(220 - cool * 135);
                drawFX(texCap, st.tx, capY, Color.new(cr, cg, cb, Math.round(248 * capFade)), 0,
                    texCap.Width * 0.5, texCap.Height * 0.5, capW / texCap.Width, capH / texCap.Height);
                if (u < 0.65) {
                    const addK = (1 - u / 0.65) * 0.82 * capFade;
                    drawFX(texCap, st.tx, capY + 8, glow(255, 165, 52, addK), 0,
                        texCap.Width * 0.5, texCap.Height * 0.5, (capW * 1.04) / texCap.Width, (capH * 1.04) / texCap.Height);
                }
            }

            // 3F. Dual Supersonic Ground Shockwave Rings Blasting Outward!
            if (texShock) {
                for (let w = 0; w < 2; w++) {
                    const start = w * 13;
                    if (dt < start || dt > start + 52) continue;
                    const wu = (dt - start) / 52;
                    const ease = 1 - Math.pow(1 - wu, 3);
                    const wFade = Math.max(0, 1 - wu);
                    const sw = 120 + ease * (w === 0 ? 640 : 500);
                    const sh = sw * (w === 0 ? 0.30 : 0.25);
                    drawFX(texShock, st.tx, st.ty + 4, glow(255, w === 0 ? 220 : 140, w === 0 ? 110 : 48, 0.95 * wFade), 0,
                        texShock.Width * 0.5, texShock.Height * 0.5, sw / texShock.Width, sh / texShock.Height);
                }
            }

            // 3G. Perimeter Secondary Explosion Fireballs (4x4 VfxExplosionSheet)
            if (texExp && dt < 48) {
                const sp = Main.screenPosition;
                const fw = Math.floor(texExp.Width / 4);
                const fh = Math.floor(texExp.Height / 4);
                for (let i = 0; i < st.perimBursts.length; i++) {
                    const b = st.perimBursts[i];
                    const bt = dt - b.delay;
                    if (bt < 0 || bt >= 32) continue;
                    const frame = Math.min(15, Math.floor(bt / 2));
                    const fx = (frame % 4) * fw;
                    const fy = Math.floor(frame / 4) * fh;
                    const bf = Math.max(0, 1 - bt / 32);
                    try {
                        Main[ENTITY_DRAW](
                            texExp,
                            Vector2.new(b.x - sp.X, b.y - sp.Y),
                            Rectangle.new(fx, fy, fw, fh),
                            glow(255, 195, 95, 0.88 * bf),
                            0,
                            Vector2.new(fw * 0.5, fh * 0.5),
                            b.scale * 1.4,
                            Effects.SpriteEffects.None,
                            0
                        );
                    } catch (_) { }
                }
            }

            // 3H. Blinding Horizontal Anamorphic Star Lens Flare at Detonation Peak!
            if (dt < 26) {
                const flFade = Math.max(0, 1 - dt / 26);
                drawFlare(st.tx, st.ty - 36, 4.5 * flFade + 1.2, glow(255, 245, 195, flFade), 0);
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
            // If cancelled early (e.g. player died mid-chant), stop the chant audio immediately
            if (st && !st.detonated) {
                stopExplosionAudio();
            }
        }
    }
}
