import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, Meter, sound, dust, light, buff, alive, npcsNear, strikeLine, strikeCircle, now } from './../../../Sticks/StickKit.js';
import { solidAt, movable } from './../../../Sticks/StickPhysics.js';
import { drawFX, fxTexture, glow, drawGlow, drawFrame, sparkle, shake } from './../../../Sticks/StickFX.js';
import { seg, smooth, easeOut, lerp, off, drawBolt } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const V = { Cool: 0, Heat: 1, Thunder: 2 };
const Ball = { Cool: 0, Heat: 1, Thunder: 2, Cyclone: 3 };
const BALL_COL = [[90, 175, 255], [255, 118, 42], [255, 236, 82]];
const BALL_DUST = [59, 6, 64];
const RAISE = 0.36;

const staticMeter = new Meter(100, 260, 18); // Builds while spinning -> Overcharges Wide & Heavy!

function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}
function lerpAngle(a, b, t) {
    return wrapAngle(a + wrapAngle(b - a) * t);
}

// Finds safe indoor/outdoor cloud altitude below any solid ceiling!
function safeCloudY(x, targetY, desiredRise = 165) {
    let ceilingY = targetY - desiredRise;
    for (let d = 16; d <= desiredRise; d += 12) {
        if (solidAt(x - 10, targetY - d, 20, 12)) {
            ceilingY = targetY - d + 28;
            break;
        }
    }
    return Math.min(targetY - 48, ceilingY);
}

function shootRaw(proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0) {
    if (proj.owner !== Main.myPlayer) return -1;
    try {
        const type = ModProjectile.getTypeByName(name);
        if (!type) return -1;
        return NewProjectileRaw(
            proj.GetProjectileSource_FromThis(),
            Vector2.new(x, y),
            Vector2.new(vx, vy),
            type,
            Math.max(1, Math.round(dmg)),
            kb,
            proj.owner,
            a0, a1, a2, null
        );
    } catch (_) { return -1; }
}

// Aether Weather Staff — Atmospheric Weather-Reaction Alchemy & Supercell Storms!
//  Tap combo: Cool Ball (chilling mist) -> Heat Ball (thermal flare) -> Thunder Ball (arcing charge).
//        Cool & Heat balls magnetically pull together within 170px to fuse into Supercell Clouds!
//  Wide swing: Twin-Helix Cyclone that sucks in nearby WeatherBalls and detonates them into elemental storms!
//  Twirl: Static Charge — rapidly builds 0-100% Static Charge, zapping close foes & overcharging Wide/Heavy!
//  Heavy: Supercell Tempest — calls ceiling-safe storm clouds; when Static >= 60%, unleashes Twin Overcharged Supercells!
export class ClimaTactStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 135;
    WideDPSMult = 1.4;
    HeavyDPSMult = 2.05;
    SpinDPSMult = 1.15;
    BaseKnockback = 5;
    SizeScale = 1.18;
    Bend = 0.25;
    StabTime = 13; SwingTime = 16; WideTime = 24; HeavyTime = 42;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 12;
    SmearK = 0.45;
    Colors = [[110, 195, 245], [205, 238, 255], [255, 240, 130]];
    Moves = [{ s: StickState.Stab, v: V.Cool }, { s: StickState.Swing, v: V.Heat }, { s: StickState.Stab, v: V.Thunder }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;

    // Fixed shortest-arc angle lerp so aiming left never whips backward!
    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) return null;
        const u = easeOut(seg(t, 0, RAISE), 2.4);
        const up = -Math.PI / 2 + player.direction * 0.14;
        if (t < 0.78) return { a: lerpAngle(off(aim, dir, 0.45), up, u), d: lerp(-4, 8, u), s: 1.04 };
        const v = smooth(seg(t, 0.78, 1));
        return { a: lerpAngle(up, off(aim, dir, 0.55), v), d: lerp(8, -2, v), s: 1 };
    }
    armPose(proj, player) {
        const st = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (st === StickState.HeavySwing && t > RAISE * 0.6 && t < 0.78) return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.9 };
        return null;
    }
    staffHits(proj, state) { return state !== StickState.HeavySwing || this.progress(proj) < 0.3; }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    OnMoveStart(proj, player, state, v) {
        const c = player.Center;
        if (state === StickState.WideSwing) sound(SoundID.Item45, c.X, c.Y, 0.65, 0.2, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item66, c.X, c.Y, 0.75, -0.2, 0);
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.tipPos(proj, 0.5), aim = this.aimOf(proj), v = this.variant();

        // Tap combo: Cool -> Heat -> Thunder weather orbs (faster + magnetically reactive!)
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.40) && this.once(proj, 'ball')) {
            const kind = v === V.Heat ? Ball.Heat : v === V.Thunder ? Ball.Thunder : Ball.Cool;
            const sp = kind === Ball.Thunder ? 7.8 : 5.4;
            this.shoot(proj, 'WeatherBall', p.X, p.Y, Math.cos(aim) * sp, Math.sin(aim) * sp, this.shareDamage(proj, state, 0.52), 2.5, 0, kind, 0);
            staticMeter.add(player, kind === Ball.Thunder ? 16 : 8);
            sound(SoundID.Item85, p.X, p.Y, 0.5, 0.3, 0);
        }

        // Wide Swing: Twin-Helix Cyclone (consumes active WeatherBalls for massive reactions!)
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.42) && this.once(proj, 'cyclone')) {
            const overcharged = staticMeter.get(player) >= 60;
            if (overcharged) staticMeter.set(player, staticMeter.get(player) - 60);
            shootRaw(proj, 'WeatherBall', p.X, p.Y, Math.cos(aim) * 10.5, Math.sin(aim) * 10.5,
                this.shareDamage(proj, state, overcharged ? 1.15 : 0.88), 10, aim, Ball.Cyclone, overcharged ? 1 : 0);
            sound(SoundID.Item34, p.X, p.Y, 0.85, overcharged ? 0.35 : 0.2, 0);
        }

        // Heavy Swing: Supercell Tempest! Spends >= 60 Static for Twin Overcharged Supercells!
        if (state === StickState.HeavySwing && this.crossed(prevT, t, RAISE) && this.once(proj, 'tempo')) {
            const tg = this.targetOf(proj, player, 740);
            const overcharged = staticMeter.get(player) >= 60;
            if (overcharged) staticMeter.set(player, 0);
            const cy = safeCloudY(tg.X, tg.Y, 165);
            const targetSlot = tg.npc ? tg.npc.whoAmI + 1 : 0;
            if (overcharged) {
                // Twin Mirage Supercells flanking the target for devastating chain-storm strikes!
                shootRaw(proj, 'ThunderCloud', tg.X - 68, safeCloudY(tg.X - 68, tg.Y, 165), 0, 0,
                    this.shareDamage(proj, state, 0.62), 6, targetSlot, 0, 1);
                shootRaw(proj, 'ThunderCloud', tg.X + 68, safeCloudY(tg.X + 68, tg.Y, 165), 0, 0,
                    this.shareDamage(proj, state, 0.62), 6, targetSlot, 0, 1);
                shake(proj, 6.5, 14, aim);
                sound(SoundID.Item122, tg.X, cy, 0.9, 0.15, 0);
            } else {
                shootRaw(proj, 'ThunderCloud', tg.X, cy, 0, 0,
                    this.shareDamage(proj, state, 0.66), 5.5, targetSlot, 0, 0);
                sound(SoundID.Item8, p.X, p.Y, 0.75, -0.35, 0);
            }
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const p = this.tipPos(proj, 0.5);
        if (state === StickState.HeavySwing && t > 0.2 && t < 0.78) {
            light(p.X, p.Y, 0.65, 0.65, 0.95);
            if (Rand.Next(0, 2) === 0) dust(p.X + Rand.NextFloat(-6, 6), p.Y + Rand.NextFloat(-6, 6), 226, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.75);
        }
    }

    // Real Static Charge accumulation while spinning + close static discharge!
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (proj.owner === Main.myPlayer) {
            staticMeter.add(player, 4);
            if (ticks > 0 && ticks % 14 === 0) {
                const c = player.Center;
                strikeCircle(proj, c.X, c.Y, 120, this.shareDamage(proj, StickState.Spin, 0.42), 4, null,
                    (npc) => buff(npc, BuffID.Electrified, 180), 0, true);
                sound(SoundID.Item93, c.X, c.Y, 0.42, 0.25, 0.12);
            }
        }
        if (Rand.Next(0, 2) === 0) dust(a.X, a.Y, 226, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 0.8);
        if (Rand.Next(0, 3) === 0) dust(b.X, b.Y, 16, 0, -0.6, 1.0);
        light(a.X, a.Y, 0.5, 0.65, 0.95);
    }

    drawFront(proj, player, state) {
        const stFrac = staticMeter.frac(player);
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        const seed = Math.floor(Number(Main.GameUpdateCount) / 3);
        if (state === StickState.Spin || stFrac >= 0.6) {
            if (seed % 2 === 0) {
                drawBolt(b.X, b.Y, a.X, a.Y, glow(255, 240, 110, 0.5 + stFrac * 0.4), 0.16, 5, 7, seed);
            }
        }
        if (stFrac >= 0.6) {
            // Crackling Mirage Overcharge halo when Static >= 60%!
            drawGlow(a.X, a.Y, 14 + stFrac * 10, glow(120, 220, 255, 0.55));
        }
    }
}

// Weather balls: ai1 = 0 Cool, 1 Heat, 2 Thunder, 3 Cyclone (ai2 = 1 overcharged).
const balls = new Map(); // proj -> kind
export class WeatherBall extends KitProj {
    Size = 18; Pierce = 3; Life = 180; Cooldown = 16;
    Init(proj, mode) {
        balls.set(proj.whoAmI, mode);
        if (mode === Ball.Cyclone) {
            const over = Math.round(proj.ai.get_Item(2)) === 1;
            proj.timeLeft = over ? 70 : 58;
            proj.penetrate = -1;
            this.resize(proj, over ? 58 : 46);
        }
    }
    Tick(proj, age, mode) {
        const x = proj.Center.X, y = proj.Center.Y;
        if (mode === Ball.Cyclone) {
            const over = Math.round(proj.ai.get_Item(2)) === 1;
            light(x, y, 0.55, 0.72, 0.95);
            if (age % 2 === 0) dust(x + Rand.NextFloat(-24, 24), y + Rand.NextFloat(-24, 24), over ? 226 : 16, proj.velocity.X * 0.4, proj.velocity.Y * 0.4, 1.15);
            for (const n of npcsNear(x, y, over ? 62 : 48)) {
                if (!movable(n)) continue;
                n.velocity = Vector2.new(lerp(n.velocity.X, proj.velocity.X * 1.15, 0.32), lerp(n.velocity.Y, proj.velocity.Y * 1.15 - 1.2, 0.32));
                n.netUpdate = true;
            }
            // Vortex sucks in & DETONATES active WeatherBalls within 180px!
            if (proj.owner === Main.myPlayer) {
                for (let i = 0; i < Main.maxProjectiles; i++) {
                    const q = Main.projectile[i];
                    if (!q || !q.active || q.whoAmI === proj.whoAmI || q.type !== proj.type || q.owner !== proj.owner) continue;
                    const qMode = balls.get(i);
                    if (qMode === undefined || qMode === Ball.Cyclone) continue;
                    const dx = x - q.Center.X, dy = y - q.Center.Y, d = Math.hypot(dx, dy);
                    if (d > 180) continue;
                    if (d > 34) {
                        q.velocity = Vector2.new(q.velocity.X * 0.8 + (dx / d) * 3.8, q.velocity.Y * 0.8 + (dy / d) * 3.8);
                    } else {
                        // Elemental Detonation Reaction!
                        const dmg = Math.round((proj.damage + q.damage) * 0.95);
                        strikeCircle(proj, x, y, 128, dmg, 6, null, (npc) => {
                            if (qMode === Ball.Heat) buff(npc, BuffID.OnFire3, 240);
                            else if (qMode === Ball.Cool) buff(npc, BuffID.Frostburn2, 240);
                            else buff(npc, BuffID.Electrified, 240);
                        }, 0, true);
                        for (let k = 0; k < 14; k++) {
                            const ka = (k / 14) * Math.PI * 2;
                            dust(x, y, BALL_DUST[qMode] ?? 226, Math.cos(ka) * 5.8, Math.sin(ka) * 5.8, 1.35, true);
                        }
                        sound(SoundID.Item14, x, y, 0.72, 0.2);
                        sparkle(x, y, Color.new(BALL_COL[qMode][0], BALL_COL[qMode][1], BALL_COL[qMode][2], 0), 1.45, 0, 0, 16);
                        q.Kill();
                    }
                }
            }
            if (age > (over ? 58 : 46)) proj.alpha = Math.min(255, proj.alpha + 25);
            return;
        }

        // Cool/Heat/Thunder drift with gentle drag
        proj.velocity = Vector2.new(proj.velocity.X * 0.982, proj.velocity.Y * 0.982 + Math.sin(age * 0.14) * 0.04);
        const c = BALL_COL[mode] ?? BALL_COL[0];
        light(x, y, c[0] / 360, c[1] / 360, c[2] / 360);
        if (age % 5 === 0) dust(x, y, BALL_DUST[mode] ?? 59, 0, 0, 0.75);
        if (age > 165) proj.alpha = Math.min(255, proj.alpha + 18);
        if (solidAt(proj.position.X, proj.position.Y, proj.width, proj.height)) { proj.Kill(); return; }

        // Magnetic Cool + Heat Fusion! Within 170px they pull together and fuse into a Supercell Cloud!
        if (proj.owner === Main.myPlayer && (mode === Ball.Heat || mode === Ball.Cool) && age > 4) {
            const want = mode === Ball.Heat ? Ball.Cool : Ball.Heat;
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (!q || !q.active || q.whoAmI === proj.whoAmI || q.type !== proj.type || q.owner !== proj.owner || balls.get(i) !== want) continue;
                const dx = q.Center.X - x, dy = q.Center.Y - y, d = Math.hypot(dx, dy);
                if (d > 175) continue;
                if (d > 34) {
                    const pull = 1.65;
                    proj.velocity = Vector2.new(proj.velocity.X + (dx / d) * pull, proj.velocity.Y + (dy / d) * pull);
                } else if (mode === Ball.Heat) {
                    const mx = (x + q.Center.X) * 0.5;
                    const my = safeCloudY(mx, (y + q.Center.Y) * 0.5, 95);
                    shootRaw(proj, 'ThunderCloud', mx, my, 0, 0, Math.round((proj.damage + q.damage) * 0.95), 4, 0, 1, 0);
                    sound(SoundID.Item34, mx, my, 0.72, 0.35, 0);
                    sparkle(mx, my, Color.new(255, 240, 110, 0), 1.3, 0, 0, 16);
                    q.Kill(); proj.Kill();
                    return;
                }
            }
        }
    }
    OnHitNPC(proj, npc) {
        const mode = this.mode(proj);
        if (mode === Ball.Heat) buff(npc, BuffID.OnFire3, 210);
        if (mode === Ball.Thunder) buff(npc, BuffID.Electrified, 210);
        if (mode === Ball.Cool) buff(npc, BuffID.Frostburn2, 180);
    }
    OnKill(proj) {
        const mode = this.mode(proj);
        balls.delete(proj.whoAmI);
        if (mode !== Ball.Cyclone) for (let i = 0; i < 6; i++) dust(proj.Center.X, proj.Center.Y, BALL_DUST[mode] ?? 59, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 0.95);
    }
    drawBall(x, y, kind, f, scale = 1) {
        const bub = fxTexture('Bubble'), c = BALL_COL[kind];
        drawGlow(x, y, 17 * scale, glow(c[0], c[1], c[2], 0.58 * f));
        drawGlow(x, y, 6 * scale, glow(255, 255, 255, 0.65 * f));
        if (bub) drawFX(bub, x, y, glow(Math.min(255, c[0] + 80), Math.min(255, c[1] + 80), Math.min(255, c[2] + 80), 0.9 * f), 0, bub.Width / 2, bub.Height / 2, 0.78 * scale, 0.78 * scale);
        if (kind === Ball.Thunder) {
            const s = Math.floor(Number(Main.GameUpdateCount) / 3);
            for (let i = 0; i < 2; i++) { const a = (s * 2.1 + i * 3.1) % 6.283; drawBolt(x, y, x + Math.cos(a) * 15 * scale, y + Math.sin(a) * 15 * scale, glow(255, 245, 140, 0.85 * f), 0.13, 3, 4, s + i); }
        }
        if (kind === Ball.Heat) drawGlow(x, y - 3, 10 * scale, glow(255, 60, 20, 0.32 * f * (1 + Math.sin(Number(Main.GameUpdateCount) * 0.4) * 0.3)));
    }
    PreDraw(proj) {
        try {
            const mode = this.mode(proj), x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), age = this.age(proj);
            if (mode === Ball.Cyclone) {
                const over = Math.round(proj.ai.get_Item(2)) === 1;
                const sw = fxTexture('Swirl'), sc = over ? 1.18 : 0.95;
                if (sw) {
                    drawFX(sw, x, y, glow(over ? 255 : 200, over ? 240 : 230, over ? 120 : 255, 0.62 * f), -age * 0.48, sw.Width / 2, sw.Height / 2, sc, sc);
                    drawFX(sw, x, y, glow(255, 255, 255, 0.4 * f), -age * 0.65 + 1, sw.Width / 2, sw.Height / 2, sc * 0.66, sc * 0.66);
                }
                const r = over ? 20 : 15, ph = age * 0.52;
                this.drawBall(x + Math.cos(ph) * r, y + Math.sin(ph) * r * 0.6, Ball.Heat, f, 0.85);
                this.drawBall(x - Math.cos(ph) * r, y - Math.sin(ph) * r * 0.6, Ball.Cool, f, 0.85);
                if (over) this.drawBall(x, y - r * 0.5, Ball.Thunder, f, 0.85);
                return false;
            }
            this.drawBall(x, y, mode, f, 1 + Math.sin(age * 0.2) * 0.06);
        } catch (_) { }
        return false;
    }
}

// Ceiling-safe Supercell Thundercloud! ai1 = 0 Big (4 strikes), 1 Fusion (3 strikes); ai2 = 1 Overcharged chain storm!
const STRIKE_AT = [[20, 36, 52, 68], [16, 34, 52]];
const strikes = new Map();
export class ThunderCloud extends KitProj {
    Size = 20; Life = 92; Friendly = false;
    big(proj) { return this.mode(proj) === 0; }
    Init(proj, mode) { if (mode === 1) proj.timeLeft = 72; }
    Tick(proj, age, mode) {
        const k = this.big(proj) ? 1 : 0.68, x = proj.Center.X, y = proj.Center.Y;
        proj.velocity = Vector2.new(0, 0);
        const ti = Math.round(proj.ai.get_Item(0)) - 1;
        const tn = ti >= 0 ? Main.npc[ti] : null;
        if (tn && alive(tn)) {
            const desiredY = safeCloudY(tn.Center.X, tn.Center.Y, 155);
            this.moveTo(proj, lerp(x, tn.Center.X, 0.09), lerp(y, desiredY, 0.08));
        }
        light(x, y + 10, 0.25, 0.28, 0.42);
        if (age % 4 === 0) dust(x + Rand.NextFloat(-40, 40) * k, y + Rand.NextFloat(-8, 14) * k, 16, 0, 0.2, 1.2 * k);
        if (age % 3 === 0 && age > 8) dust(x + Rand.NextFloat(-30, 30) * k, y + 14 * k, 33, 0, 4.2, 0.85, false);
        const times = STRIKE_AT[mode] ?? STRIKE_AT[0];
        if (times.includes(Math.round(age))) this.strike(proj, k);
        if (proj.timeLeft < 12) proj.alpha = Math.min(255, proj.alpha + 22);
    }
    strike(proj, k) {
        const x = proj.Center.X + Rand.NextFloat(-16, 16) * k, y0 = proj.Center.Y + 14 * k;
        const over = Math.round(proj.ai.get_Item(2)) === 1;
        // Strike down through enemies (ignore ceilings right at cloud origin, stop on floor below target!)
        let y1 = y0 + 520;
        for (let d = 56; d <= 520; d += 16) {
            if (solidAt(x - 2, y0 + d, 4, 4)) { y1 = y0 + d; break; }
        }
        strikes.set(proj.whoAmI, { at: this.age(proj), x, y0, y1, seed: Rand.Next(0, 1000), over });
        sound(SoundID.Item122, x, y1, 0.8 * k + 0.2, over ? 0.22 : 0.1, 0.18);
        for (let i = 0; i < 12; i++) dust(x, y1, 226, Rand.NextFloat(-4.5, 4.5), Rand.NextFloat(-5, 0), 1.25);
        light(x, y1, 1, 1, 0.85);
        if (k >= 1) shake(proj, over ? 4.5 : 3, 8);
        if (proj.owner !== Main.myPlayer) return;
        const hitSet = new Set();
        strikeLine(proj, [{ X: x, Y: y0 }, { X: x, Y: y1 }], 28 * Math.max(0.75, k), proj.damage, proj.knockBack, hitSet, (npc) => {
            buff(npc, BuffID.Electrified, 210);
            if (over) {
                // Overcharged Supercell chains an electric ground splash on each hit!
                strikeCircle(proj, npc.Center.X, npc.Center.Y, 96, Math.round(proj.damage * 0.55), 3, hitSet, null, 0, true);
            }
        }, 0, true);
    }
    OnKill(proj) { strikes.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const tex = fxTexture('ThunderCloud'); if (!tex) return false;
            const x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), age = this.age(proj);
            const k = (this.big(proj) ? 2.25 : 1.45) * easeOut(Math.min(1, age / 14), 2);
            const st = strikes.get(proj.whoAmI), since = st ? age - st.at : 99;
            const flash = since < 7 ? 1 - since / 7 : 0;
            const lc = Math.min(255, Number(lightColor.R) * 0.6 + 75);
            const col = Color.new(Math.round(lc * f), Math.round(lc * f), Math.round(Math.min(255, lc + 20) * f), Math.round(255 * f));
            if (flash > 0) drawGlow(x, y + 6 * k, 44 * k, glow(255, 245, 170, 0.85 * flash));
            drawFrame(tex, 3, Math.floor(age / 8), x, y, col, 0, k);
            if (flash > 0 && st) {
                const seed = st.seed + Math.floor(age / 2);
                drawBolt(st.x, st.y0, st.x, st.y1, glow(st.over ? 110 : 255, st.over ? 225 : 230, st.over ? 255 : 90, 0.85 * flash), 0.58, 9, 20, seed);
                drawBolt(st.x, st.y0, st.x, st.y1, glow(255, 255, 240, flash), 0.24, 9, 18, seed);
                drawGlow(st.x, st.y1, 38, glow(255, 240, 150, 0.85 * flash));
            }
        } catch (_) { }
        return false;
    }
}
