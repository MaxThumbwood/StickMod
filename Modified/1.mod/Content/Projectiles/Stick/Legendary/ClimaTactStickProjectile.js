import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, alive, npcsNear, strikeLine } from './../../../Sticks/StickKit.js';
import { solidAt, movable } from './../../../Sticks/StickPhysics.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare, drawFrame, shake } from './../../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut, lerp, off, drawBolt } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const V = { Cool: 0, Heat: 1, Thunder: 2 };
const Ball = { Cool: 0, Heat: 1, Thunder: 2, Cyclone: 3 };
const BALL_COL = [[90, 170, 255], [255, 120, 40], [255, 235, 80]];
const BALL_DUST = [59, 6, 64];
const RAISE = 0.38;

// Clima-Tact (One Piece - Nami's weather staff). A light-blue three-section staff with white ball ends.
//  Tap combo: each move lets a little weather ball float out of the tip - "Cool Ball" (blue), "Heat Ball"
//        (orange, sets enemies on fire), "Thunder Ball" (yellow, Electrified). When a Heat Ball and a Cool Ball
//        drift into each other they make a small thundercloud that zaps enemies under it - just like in the show.
//  Wide swing "Cyclone Tempo": a heat and a cool ball shot out spinning around each other - a gust that
//        blows enemies away.
//  Twirl "Thunder Charge": the staff crackles and clouds gather.
//  Heavy "Thunderbolt Tempo!": the staff is thrust at the sky, a dark thundercloud forms over the target and
//        lightning strikes down from it three times.
export class ClimaTactStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 78;
    WideDPSMult = 1.3;
    HeavyDPSMult = 1.9;
    BaseKnockback = 4.5;
    SizeScale = 1.15;
    Bend = 0.25;
    StabTime = 14; SwingTime = 17; WideTime = 26; HeavyTime = 46;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 14;
    SmearK = 0.4;
    Colors = [[110, 190, 240], [200, 235, 255], [255, 255, 255]];
    Moves = [{ s: StickState.Stab, v: V.Cool }, { s: StickState.Swing, v: V.Heat }, { s: StickState.Stab, v: V.Thunder }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;

    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) return null;
        // thrust to the sky and hold it there while the cloud forms
        const u = easeOut(seg(t, 0, RAISE), 2.5);
        const up = -Math.PI / 2 + player.direction * 0.15;
        if (t < 0.8) return { a: lerp(off(aim, dir, 0.5), up, u), d: lerp(-4, 8, u), s: 1 };
        const v = smooth(seg(t, 0.8, 1));
        return { a: lerp(up, off(aim, dir, 0.6), v), d: lerp(8, -2, v), s: 1 };
    }
    armPose(proj, player) {
        const st = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (st === StickState.HeavySwing && t > RAISE * 0.6 && t < 0.8) return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.9 };
        return null;
    }
    staffHits(proj, state) { return state !== StickState.HeavySwing || this.progress(proj) < 0.3; }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    OnMoveStart(proj, player, state, v) {
        const c = player.Center;
        if (state === StickState.WideSwing) sound(SoundID.Item45, c.X, c.Y, 0.6, 0.2, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item66, c.X, c.Y, 0.7, -0.2, 0);
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.tipPos(proj, 0.5), aim = this.aimOf(proj), v = this.variant();
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.45) && this.once(proj, 'ball')) {
            const kind = v === V.Heat ? Ball.Heat : v === V.Thunder ? Ball.Thunder : Ball.Cool;
            const sp = kind === Ball.Thunder ? 5 : 3.2;
            this.shoot(proj, 'WeatherBall', p.X, p.Y, Math.cos(aim) * sp, Math.sin(aim) * sp, this.shareDamage(proj, state, 0.45), 2, 0, kind, 0);
            sound(SoundID.Item85, p.X, p.Y, 0.5, 0.3, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.45) && this.once(proj, 'cyclone')) {
            this.shoot(proj, 'WeatherBall', p.X, p.Y, Math.cos(aim) * 9, Math.sin(aim) * 9, this.shareDamage(proj, state, 0.9), 12, aim, Ball.Cyclone, 0);
            sound(SoundID.Item34, p.X, p.Y, 0.8, 0.2, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, RAISE) && this.once(proj, 'tempo')) {
            const tg = this.targetOf(proj, player, 700);
            this.shoot(proj, 'ThunderCloud', tg.X, tg.Y - 170, 0, 0, this.shareDamage(proj, state, 0.5), 5, tg.npc ? tg.npc.whoAmI + 1 : 0, 0, 0);
            sound(SoundID.Item8, p.X, p.Y, 0.7, -0.4, 0);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const p = this.tipPos(proj, 0.5);
        if (state === StickState.HeavySwing && t > 0.2 && t < 0.8) {
            light(p.X, p.Y, 0.6, 0.6, 0.9);
            if (Rand.Next(0, 2) === 0) dust(p.X + Rand.NextFloat(-6, 6), p.Y + Rand.NextFloat(-6, 6), 226, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.7);
        }
    }
    // Thunder Charge
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (Rand.Next(0, 3) === 0) dust(a.X, a.Y, 226, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.7);
        if (Rand.Next(0, 3) === 0) dust(b.X, b.Y, 16, 0, -0.5, 1.0);
        light(a.X, a.Y, 0.4, 0.5, 0.8);
    }
    drawFront(proj, player, state, lightColor) {
        if (state !== StickState.Spin) return;
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), seed = Math.floor(Number(Main.GameUpdateCount) / 3);
        if (seed % 3 === 0) drawBolt(b.X, b.Y, a.X, a.Y, glow(255, 240, 120, 0.7), 0.15, 5, 6, seed);
    }
}

// Weather balls. ai1 = 0 Cool, 1 Heat, 2 Thunder, 3 Cyclone (a heat + cool pair spiralling forward; ai0 = angle).
const balls = new Map(); // proj -> kind (for merging)
export class WeatherBall extends KitProj {
    Size = 16; Pierce = 2; Life = 160; Cooldown = 20;
    Init(proj, mode) {
        balls.set(proj.whoAmI, mode);
        if (mode === Ball.Cyclone) { proj.timeLeft = 54; proj.penetrate = -1; this.resize(proj, 44); }
    }
    Tick(proj, age, mode) {
        const x = proj.Center.X, y = proj.Center.Y;
        if (mode === Ball.Cyclone) {
            light(x, y, 0.5, 0.6, 0.8);
            if (age % 2 === 0) dust(x + Rand.NextFloat(-20, 20), y + Rand.NextFloat(-20, 20), 16, proj.velocity.X * 0.5, proj.velocity.Y * 0.5, 1.1);
            // the gust drags enemies along
            for (const n of npcsNear(x, y, 40)) {
                if (!movable(n)) continue;
                n.velocity = Vector2.new(lerp(n.velocity.X, proj.velocity.X * 1.2, 0.3), lerp(n.velocity.Y, proj.velocity.Y * 1.2 - 1, 0.3));
                n.netUpdate = true;
            }
            if (age > 44) proj.alpha = Math.min(255, proj.alpha + 25);
            return;
        }
        // drifting slowly, bobbing like a soap bubble
        proj.velocity = Vector2.new(proj.velocity.X * 0.985, proj.velocity.Y * 0.985 + Math.sin(age * 0.12) * 0.03);
        const c = BALL_COL[mode] ?? BALL_COL[0];
        light(x, y, c[0] / 400, c[1] / 400, c[2] / 400);
        if (age % 5 === 0) dust(x, y, BALL_DUST[mode] ?? 59, 0, 0, 0.7);
        if (age > 145) proj.alpha = Math.min(255, proj.alpha + 18);
        if (solidAt(proj.position.X, proj.position.Y, proj.width, proj.height)) { proj.Kill(); return; }
        // Heat Ball + Cool Ball = a little thundercloud
        if (proj.owner === Main.myPlayer && mode === Ball.Heat && age > 6) {
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (!q || !q.active || q.whoAmI === proj.whoAmI || q.type !== proj.type || q.owner !== proj.owner || balls.get(i) !== Ball.Cool) continue;
                const dx = q.Center.X - x, dy = q.Center.Y - y;
                if (dx * dx + dy * dy > 34 * 34) continue;
                this.spawn(proj, 'ThunderCloud', (x + q.Center.X) / 2, (y + q.Center.Y) / 2, 0, 0, Math.round((proj.damage + q.damage) * 0.75), 3, 0, 1, 0);
                sound(SoundID.Item34, x, y, 0.6, 0.4, 0);
                q.Kill(); proj.Kill();
                return;
            }
        }
    }
    OnHitNPC(proj, npc) {
        const mode = this.mode(proj);
        if (mode === Ball.Heat) buff(npc, BuffID.OnFire, 180);
        if (mode === Ball.Thunder) buff(npc, BuffID.Electrified, 180);
        if (mode === Ball.Cool) buff(npc, BuffID.Frostburn, 120);
    }
    OnKill(proj) {
        const mode = this.mode(proj);
        balls.delete(proj.whoAmI);
        if (mode !== Ball.Cyclone) for (let i = 0; i < 6; i++) dust(proj.Center.X, proj.Center.Y, BALL_DUST[mode] ?? 59, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.9);
    }
    drawBall(x, y, kind, f, scale = 1) {
        const bub = fxTexture('Bubble'), c = BALL_COL[kind];
        drawGlow(x, y, 16 * scale, glow(c[0], c[1], c[2], 0.55 * f));
        drawGlow(x, y, 6 * scale, glow(255, 255, 255, 0.6 * f));
        if (bub) drawFX(bub, x, y, glow(Math.min(255, c[0] + 80), Math.min(255, c[1] + 80), Math.min(255, c[2] + 80), 0.9 * f), 0, bub.Width / 2, bub.Height / 2, 0.75 * scale, 0.75 * scale);
        if (kind === Ball.Thunder) {
            const s = Math.floor(Number(Main.GameUpdateCount) / 3);
            for (let i = 0; i < 2; i++) { const a = (s * 2.1 + i * 3.1) % 6.283; drawBolt(x, y, x + Math.cos(a) * 14 * scale, y + Math.sin(a) * 14 * scale, glow(255, 245, 140, 0.8 * f), 0.12, 3, 4, s + i); }
        }
        if (kind === Ball.Heat) drawGlow(x, y - 3, 9 * scale, glow(255, 60, 20, 0.3 * f * (1 + Math.sin(Number(Main.GameUpdateCount) * 0.4) * 0.3)));
    }
    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), age = this.age(proj);
            if (mode === Ball.Cyclone) {
                // two balls whirling around each other inside a gust
                const sw = fxTexture('Swirl'), a = proj.ai.get_Item(0);
                if (sw) {
                    drawFX(sw, x, y, glow(200, 230, 255, 0.55 * f), -age * 0.45, sw.Width / 2, sw.Height / 2, 0.9, 0.9);
                    drawFX(sw, x, y, glow(255, 255, 255, 0.35 * f), -age * 0.6 + 1, sw.Width / 2, sw.Height / 2, 0.6, 0.6);
                }
                const r = 14, ph = age * 0.5;
                this.drawBall(x + Math.cos(ph) * r, y + Math.sin(ph) * r * 0.6, Ball.Heat, f, 0.8);
                this.drawBall(x - Math.cos(ph) * r, y - Math.sin(ph) * r * 0.6, Ball.Cool, f, 0.8);
                return false;
            }
            this.drawBall(x, y, mode, f, 1 + Math.sin(age * 0.2) * 0.05);
        } catch (e) { }
        return false;
    }
}

// Thundercloud. ai1 = 0 Thunderbolt Tempo (big, 3 strikes, follows the target ai0 - 1), 1 small (2 strikes).
const STRIKE_AT = [[34, 50, 66], [22, 44]];
const strikes = new Map(); // proj -> { at, x0, y0, y1, seed }
export class ThunderCloud extends KitProj {
    Size = 20; Life = 96; Friendly = false;
    big(proj) { return this.mode(proj) === 0; }
    Init(proj, mode) { if (mode === 1) proj.timeLeft = 70; }
    Tick(proj, age, mode) {
        const k = this.big(proj) ? 1 : 0.55, x = proj.Center.X, y = proj.Center.Y;
        proj.velocity = Vector2.new(0, 0);
        // the cloud slides over its target
        const ti = Math.round(proj.ai.get_Item(0)) - 1;
        const tn = ti >= 0 ? Main.npc[ti] : null;
        if (tn && alive(tn)) this.moveTo(proj, lerp(x, tn.Center.X, 0.06), lerp(y, tn.Center.Y - 170, 0.04));
        light(x, y + 10, 0.2, 0.2, 0.3);
        if (age % 4 === 0) dust(x + Rand.NextFloat(-40, 40) * k, y + Rand.NextFloat(-8, 14) * k, 16, 0, 0.2, 1.2 * k);
        if (age % 3 === 0 && age > 10) dust(x + Rand.NextFloat(-30, 30) * k, y + 14 * k, 33, 0, 4, 0.8, false); // rain
        const times = STRIKE_AT[mode] ?? STRIKE_AT[0];
        if (times.includes(Math.round(age))) this.strike(proj, k);
        if (proj.timeLeft < 12) proj.alpha = Math.min(255, proj.alpha + 22);
    }
    strike(proj, k) {
        const x = proj.Center.X + Rand.NextFloat(-14, 14) * k, y0 = proj.Center.Y + 14 * k;
        let y1 = y0 + 500;
        for (let d = 16; d <= 500; d += 16) if (solidAt(x - 2, y0 + d, 4, 4)) { y1 = y0 + d; break; }
        strikes.set(proj.whoAmI, { at: this.age(proj), x, y0, y1, seed: Rand.Next(0, 1000) });
        sound(SoundID.Item122, x, y1, 0.8 * k + 0.2, 0.1, 0.2);
        for (let i = 0; i < 10; i++) dust(x, y1, 226, Rand.NextFloat(-4, 4), Rand.NextFloat(-5, 0), 1.2);
        light(x, y1, 1, 1, 0.8);
        if (k >= 1) shake(proj, 3, 8);
        if (proj.owner !== Main.myPlayer) return;
        strikeLine(proj, [{ X: x, Y: y0 }, { X: x, Y: y1 }], 22 * Math.max(0.7, k), proj.damage, proj.knockBack, new Set(), (npc) => buff(npc, BuffID.Electrified, 180));
    }
    OnKill(proj) { strikes.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const tex = fxTexture('ThunderCloud'); if (!tex) return false;
            const x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), age = this.age(proj);
            const k = (this.big(proj) ? 2.2 : 1.2) * easeOut(Math.min(1, age / 18), 2);
            const st = strikes.get(proj.whoAmI), since = st ? age - st.at : 99;
            const flash = since < 6 ? 1 - since / 6 : 0;
            // lit cloud (dark grey, flashes yellow-white inside when it strikes)
            const lc = Math.min(255, Number(lightColor.R) * 0.6 + 70);
            const col = Color.new(Math.round(lc * f), Math.round(lc * f), Math.round(Math.min(255, lc + 15) * f), Math.round(255 * f));
            if (flash > 0) drawGlow(x, y + 6 * k, 40 * k, glow(255, 245, 170, 0.8 * flash));
            drawFrame(tex, 3, Math.floor(age / 8), x, y, col, 0, k);
            if (flash > 0 && st) {
                // the bolt, from the bottom of the cloud to the ground
                const seed = st.seed + Math.floor(age / 2);
                drawBolt(st.x, st.y0, st.x, st.y1, glow(255, 230, 90, 0.8 * flash), 0.55, 9, 18, seed);
                drawBolt(st.x, st.y0, st.x, st.y1, glow(255, 255, 240, flash), 0.22, 9, 18, seed);
                drawGlow(st.x, st.y1, 34, glow(255, 240, 150, 0.8 * flash));
            }
        } catch (e) { }
        return false;
    }
}
