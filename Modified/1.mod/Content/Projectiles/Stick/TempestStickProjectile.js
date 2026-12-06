import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, drawCentered, npcsNear } from './../../Sticks/StickKit.js';
import { aimTarget, hostileProjectiles } from './../../Sticks/StickTarget.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, spawnFlash, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, backOut, lerp, off, rel, jitter, drawLine, drawBolt } from './../../Sticks/StickMoves.js';
import { addMark, marksOf, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const CLOUD = 16, ELEC = 226, RAIN = 33;
const V = { Gust: 0, Jolt: 1, Squall: 2 };
const ROD_UP = 0.4, STRUCK = 0.46, ROD_DOWN = 0.66;
const slowed = new Map(); // projectile index -> tick it was slowed (Windwall / Gale: once each)

// Tempest Stick - Sirocco + Permafrost + Maelstrom Sticks. A slate-grey lightning-rod stick with a copper
// coil and a little thundercloud brewing over its tip.
//  Tap combo:
//    Gust    - a fast fan-like flick; the wind shoves enemies away.
//    Jolt    - a buzzing jab that CHARGES the enemy with static (Electrified, 7s).
//    Squall  - a swing out and straight back again (hits twice).
//  Wide "Gale": a slow sweep against the wind - the stick bends hard, enemies in front are blown back and
//        hostile projectiles in front are slowed to a crawl.
//  Twirl "Windwall": the stick swings like a pendulum in front of you; hostile projectiles that come
//        within reach are slowed to a third.
//  Heavy "Lightning Rod": you hold the stick straight up - lightning strikes it - then swing it down:
//        a bolt falls on EVERY charged enemy within reach (using up the charge) and on the target.
export class TempestStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 375;
    WideDPSMult = 1.2;      // (control)
    HeavyDPSMult = 1.6;      // the bolts
    SpinDPSMult = 1.0;       // (defensive)
    BaseKnockback = 6;
    SizeScale = 1.3;
    Bend = 0.3;
    WideBend = 5;
    MaxBend = 1.15;
    HitThickness = 7;

    Moves = [
        { s: StickState.Swing, v: V.Gust },
        { s: StickState.Stab, v: V.Jolt },
        { s: StickState.Swing, v: V.Squall },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 16; StabReach = 30;
    SwingTime = 18;
    WideTime = 38;
    HeavyTime = 52;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1.0; LungeSpeed = 2.5;
    HeavyHitFrom = ROD_DOWN - 0.1;
    SmearK = 0.4;

    BoltShare = 1.0;         // each Lightning Rod bolt (x heavy hit)
    Colors = [[80, 100, 130], [170, 200, 240], [240, 250, 255]];
    FlashPalette = 24;

    damageBonus(player, state, npc) {
        if (state === StickState.Swing && this.variant() === V.Squall) return 0.75;
        if (state === StickState.HeavySwing) return 0.8;
        return 1;
    }
    smearK(proj, player, state) { return state === StickState.Stab || state === StickState.Spin ? 0 : this.SmearK; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.4 - pull * 1.2), -5, 1);
        const tip = this.tipPos(proj, 0.5);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y - 6, CLOUD, 0, -0.3, 1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const v = this.variant();
        if (state === StickState.Swing && v === V.Gust) {
            // a quick fan flick that overshoots and snaps back
            const k = backOut(seg(t, 0.05, 0.75), 2.2);
            return { a: off(aim, dir, lerp(-1.0, 0.9, k)), d: -4, s: 1 };
        }
        if (state === StickState.Stab && v === V.Jolt) {
            const d = keys(t, [[0, -10], [0.3, 22], [0.7, 20], [1, 4]], easeOut);
            const buzz = t > 0.3 && t < 0.7 ? jitter(t, 300, 0.045) : 0;
            return { a: off(aim, dir, buzz), d: d + (buzz ? jitter(t, 410, 1.2) : 0), s: 1 };
        }
        if (state === StickState.Swing && v === V.Squall) {
            // out and straight back again
            const k = keys(t, [[0, -1.2], [0.45, 1.25], [0.5, 1.3], [0.95, -1.15], [1, -1.15]], (x) => smooth(x));
            return { a: off(aim, dir, k), d: -3, s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // dragged slowly through the wind with both hands
            const k = keys(t, [[0, -1.6], [0.15, -1.7], [0.85, 1.4], [1, 1.45]], (x) => easeOut(x, 1.6));
            return { a: off(aim, dir, k), d: 0, s: 1.15 };
        }
        if (state === StickState.HeavySwing) {
            if (t < ROD_UP) {
                const u = smooth(seg(t, 0, ROD_UP));
                return { a: lerp(off(aim, dir, 0.5), -Math.PI / 2, u), d: lerp(-4, 6, u), s: lerp(1, 1.15, u) };
            }
            if (t < ROD_DOWN - 0.12) {
                const shake = t > STRUCK ? jitter(t, 200, 0.05) : 0;
                return { a: -Math.PI / 2 + shake, d: 6, s: 1.15 };
            }
            const u = easeIn(seg(t, ROD_DOWN - 0.12, ROD_DOWN), 2.5);
            return { a: lerp(-Math.PI / 2, rel(dir, 0.9), u), d: lerp(6, -2, u), s: 1.15 };
        }
        return null;
    }
    armPose(proj, player) {
        const state = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (state === StickState.HeavySwing && t > ROD_UP * 0.6 && t < ROD_DOWN - 0.12) return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.92 };
        return null;
    }
    staffHits(proj, state) {
        if (state === StickState.HeavySwing) return this.progress(proj) >= ROD_DOWN - 0.12;
        return true;
    }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction;
        if (state === StickState.WideSwing) return dir * keys(t, [[0, -0.2], [0.5, 0.3], [1, 0.1]]);
        if (state === StickState.HeavySwing) return dir * keys(t, [[0, 0], [ROD_UP, -0.12], [ROD_DOWN - 0.12, -0.1], [ROD_DOWN, 0.35], [1, 0]]);
        return null;
    }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    // Windwall: a pendulum flourish in front of you
    spinPose(proj, player, ticks, dir) {
        const sw = Math.sin(ticks * 0.21) * 2.6;
        const c = player.MountedCenter;
        return { x: c.X + dir * 8, y: c.Y - 4, a: Math.PI / 2 + sw * 0.9 * dir, s: 1, along: -0.4, back: false };
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        const c = player.Center;
        if (state === StickState.Swing && v === V.Gust) sound(SoundID.Item7, c.X, c.Y, 0.9, 0.3, 0);
        if (state === StickState.Stab) sound(SoundID.Item93, c.X, c.Y, 0.4, 0.5, 0);
        if (state === StickState.WideSwing) sound(SoundID.Item45, c.X, c.Y, 0.5, -0.6, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item93, c.X, c.Y, 0.6, -0.6, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const v = this.variant(), aim = this.aimOf(proj), dir = player.direction;
        if (Rand.Next(0, 4) === 0) { const p = this.tipPos(proj, 0.5); this.dustAt(p.X, p.Y - 4, CLOUD, 0, -0.3, 0.9); }
        if (state === StickState.Swing && v === V.Squall) {
            if (this.crossed(prevT, t, 0.48)) { this.resetHits(proj); sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.8, 0.1, 0); }
            if (Rand.Next(0, 2) === 0) { const p = this.tipPos(proj, Rand.NextFloat(0, 0.5)); this.dustAt(p.X, p.Y, RAIN, Rand.NextFloat(-1, 1), 3, 0.9, false); }
        }
        if (state === StickState.Stab && v === V.Jolt && t > 0.3 && t < 0.7 && Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, 0.5);
            this.dustAt(p.X, p.Y, ELEC, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 0.8);
        }
        if (state === StickState.WideSwing && t > 0.15 && t < 0.9) {
            if (Rand.Next(0, 2) === 0) {
                const p = this.tipPos(proj, Rand.NextFloat(-0.2, 0.5));
                this.dustAt(p.X, p.Y, CLOUD, Math.cos(aim) * 7, Math.sin(aim) * 7, 1.1);
            }
            if (proj.owner === Main.myPlayer) this.gale(proj, player);
        }
        if (state === StickState.HeavySwing) {
            const tip = this.tipPos(proj, 0.5);
            if (t < STRUCK && t > 0.1) {
                // the cloud gathers over the rod
                if (Rand.Next(0, 2) === 0) this.dustAt(tip.X + Rand.NextFloat(-30, 30), tip.Y - Rand.NextFloat(10, 30), CLOUD, 0, 0.4, 1.3);
            }
            if (this.crossed(prevT, t, STRUCK)) {
                sound(SoundID.Item122, tip.X, tip.Y, 1, -0.2, 0);
                spawnFlash(proj, tip.X, tip.Y, 54, 12, 24, -Math.PI * 0.5);
                for (let i = 0; i < 16; i++) this.dustAt(tip.X, tip.Y, ELEC, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), 1.4);
            }
            if (t > STRUCK) { this.light(tip.X, tip.Y, 0.5, 0.6, 1); if (Rand.Next(0, 2) === 0) { const p = this.tipPos(proj, Rand.NextFloat(-0.5, 0.5)); this.dustAt(p.X, p.Y, ELEC, 0, 0, 0.8); } }
            if (this.crossed(prevT, t, ROD_DOWN) && this.once(proj, 'bolts')) this.callBolts(proj, player);
        }
    }

    // Gale: blows enemies in front away and slows hostile projectiles in front
    gale(proj, player) {
        const c = player.MountedCenter, aim = this.aimOf(proj), reach = 220;
        for (const n of npcsNear(c.X + Math.cos(aim) * reach / 2, c.Y + Math.sin(aim) * reach / 2, reach / 2)) {
            if (!movable(n)) continue;
            const k = Math.max(0.3, n.knockBackResist);
            const vx = n.velocity.X, vy = n.velocity.Y;
            n.velocity = Vector2.new(lerp(vx, Math.cos(aim) * 9 * k, 0.15), lerp(vy, Math.sin(aim) * 9 * k - 1, 0.15));
            n.netUpdate = true;
        }
        this.slowProjectiles(c.X + Math.cos(aim) * 90, c.Y + Math.sin(aim) * 90, 130, 0.25);
    }
    slowProjectiles(x, y, r, k) {
        const now = Number(Main.GameUpdateCount);
        for (const i of hostileProjectiles(3)) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile) continue;
            const last = slowed.get(i);
            if (last !== undefined && now - last < 120 && now >= last) continue;
            if (Math.hypot(p.Center.X - x, p.Center.Y - y) > r) continue;
            slowed.set(i, now);
            p.velocity = Vector2.new(p.velocity.X * k, p.velocity.Y * k);
            p.netUpdate = true;
            for (let j = 0; j < 4; j++) this.dustAt(p.Center.X, p.Center.Y, CLOUD, Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 1.5), 1);
        }
        if (slowed.size > 300) slowed.clear();
    }

    callBolts(proj, player) {
        const c = player.MountedCenter, dmg = this.shareDamage(proj, StickState.HeavySwing, this.BoltShare / 0.6);
        sound(SoundID.Item94, c.X, c.Y, 1, -0.3, 0);
        const hit = new Set();
        let i = 0;
        for (const m of marksOf(proj.owner, MARK.Static)) {
            if (Math.hypot(m.npc.Center.X - c.X, m.npc.Center.Y - c.Y) > 600) continue;
            hit.add(m.npc.whoAmI);
            this.shoot(proj, 'TempestStrike', m.npc.Center.X, m.npc.Center.Y, 0, 0, dmg, 6, 2 + i * 3, 0, 0);
            m.proj.Kill();
            i++;
        }
        const t = aimTarget(proj, player, 560);
        if (!t.npc || !hit.has(t.npc.whoAmI)) this.shoot(proj, 'TempestStrike', t.X, t.Y, 0, 0, dmg, 6, 2 + i * 3, 0, 0);
    }

    // Windwall: slows hostile projectiles that come near
    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter, tip = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(tip.X, tip.Y, CLOUD, 0, 0, 1);
        if (ticks % 15 === 1) sound(SoundID.Item7, c.X, c.Y, 0.5, -0.2, 0);
        if (proj.owner === Main.myPlayer) this.slowProjectiles(c.X, c.Y, 90, 0.35);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant(), player = Main.player[proj.owner];
        if (state === StickState.Stab && v === V.Jolt) {
            addMark(proj, npc, MARK.Static, 1, 0);
            sound(SoundID.Item93, point.X, point.Y, 0.5, 0.3, 0);
        }
        if (state === StickState.Swing && v === V.Gust && movable(npc)) {
            const dx = npc.Center.X - player.Center.X, dy = npc.Center.Y - player.Center.Y, d = Math.hypot(dx, dy) || 1;
            const k = 10 * Math.max(0.4, npc.knockBackResist);
            npc.velocity = Vector2.new(dx / d * k, dy / d * k - 2);
            npc.netUpdate = true;
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? CLOUD : ELEC, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
    }

    drawBehind(proj, player, state, lightColor) {
        const aim = this.aimOf(proj), c = player.MountedCenter, tick = Number(Main.GameUpdateCount);
        if ((state === StickState.Swing && this.variant(proj) === V.Gust) || state === StickState.WideSwing) {
            // wind streaks blowing away from you
            const t = this.progress(proj), k = Math.sin(Math.PI * seg(t, 0.1, 1)) * (state === StickState.WideSwing ? 1 : 0.7);
            for (let i = 0; i < 5; i++) {
                const off2 = (i - 2) * 14 + Math.sin(tick * 0.3 + i) * 4, run = ((tick * 9 + i * 37) % 120);
                const nx = -Math.sin(aim), ny = Math.cos(aim);
                const x0 = c.X + Math.cos(aim) * (30 + run) + nx * off2, y0 = c.Y + Math.sin(aim) * (30 + run) + ny * off2;
                drawLine(x0, y0, x0 + Math.cos(aim) * 40, y0 + Math.sin(aim) * 40, glow(220, 235, 255, 0.25 * k), 0.15);
            }
        }
        if (state === StickState.Spin) drawCentered('Ring', c.X, c.Y, glow(190, 215, 255, 0.15), tick * 0.04, 0.72);
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), tip = this.tipPos(proj, 0.5);
        // the little cloud over the tip
        drawCentered('StormCloud', tip.X, tip.Y - 8, glow(160, 170, 190, 0.6), 0, proj.scale);
        if (state === StickState.HeavySwing) {
            const t = this.progress(proj);
            if (t > STRUCK - 0.02 && t < STRUCK + 0.1) {
                const k = 1 - seg(t, STRUCK, STRUCK + 0.1);
                drawBolt(tip.X, tip.Y - 500, tip.X, tip.Y, glow(180, 210, 255, 0.9 * k), 0.5 * k + 0.1, 8, 14, Math.floor(tick / 2));
                drawGlow(tip.X, tip.Y, 40 * k + 10, glow(200, 220, 255, 0.6 * k));
            }
            if (t > STRUCK) {
                // the rod hums with the stored charge
                const k = t < ROD_DOWN ? 1 : 1 - seg(t, ROD_DOWN, 1), a = this.tipPos(proj, -0.3);
                drawBolt(a.X, a.Y, tip.X, tip.Y, glow(170, 200, 255, 0.6 * k), 0.15, 4, 5, Math.floor(tick / 2));
                drawGlow(tip.X, tip.Y, 14 * k, glow(170, 200, 255, 0.5 * k));
            }
        }
        if (state === StickState.Stab && this.variant(proj) === V.Jolt) {
            const t = this.progress(proj);
            if (t > 0.3 && t < 0.7) drawGlow(tip.X, tip.Y, 10, glow(170, 200, 255, 0.5));
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigGust = 0.2;           // gust ring (x that attack's hit)
    SigStrike = 0.4;         // a lightning strike from the sky (x that attack's hit)
    strike(proj, x, y, dmg, scale = 1) {
        const gy = this.floorUnder(x, y - 10, 240);
        this.fx(proj, 'LightningStrikeFX', x, Math.min(gy, y + 40), -Math.PI / 2, scale, dmg);
        sound(SoundID.Item122, x, y, 0.5, 0.4, 0.1);
    }
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj);
        if (state === StickState.Swing && v === V.Gust && cross(0.4)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'GustRingFX', h.X, h.Y, 0, 0.8, this.shareDamage(proj, state, this.SigGust)); }
        if (state === StickState.Stab && cross(0.35) && this.once(proj, 'jolt')) {
            const h = this.tipPos(proj, 0.5), n = this.nearest(h.X, h.Y, 280);
            if (n) this.strike(proj, n.Center.X, n.Center.Y, this.shareDamage(proj, state, this.SigStrike));
        }
        if (state === StickState.Swing && v === V.Squall && (cross(0.3) || cross(0.76))) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'GustRingFX', h.X, h.Y, 0, 0.7, this.shareDamage(proj, state, 0.15)); }
        if (state === StickState.WideSwing && (cross(0.25) || cross(0.5) || cross(0.75))) { const h = this.tipPos(proj, 0.4); this.fx(proj, 'GustRingFX', h.X, h.Y, 0, 1.1, this.shareDamage(proj, state, this.SigGust)); }
        if (state === StickState.HeavySwing) {
            if (cross(STRUCK)) { const h = this.tipPos(proj, 0.5); this.fx(proj, 'LightningStrikeFX', h.X, h.Y, -Math.PI / 2, 1.1); shake(proj, 4, 10); }
            if (cross(ROD_DOWN) && this.once(proj, 'rods')) {
                const m = this.targetOf(proj, player, 640);
                this.strike(proj, m.X, m.Y, this.shareDamage(proj, state, 0.35), 1.3);
                for (const o of [-70, 70]) this.strike(proj, m.X + o, m.Y, this.shareDamage(proj, state, 0.2), 1.0);
                shake(proj, 7, 16);
            }
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 30 !== 15) return;
        const c = player.MountedCenter, n = this.nearest(c.X, c.Y, 420);
        if (n) this.strike(proj, n.Center.X, n.Center.Y, this.shareDamage(proj, StickState.Spin, 0.8), 0.9);
        else this.fx(proj, 'GustRingFX', c.X, c.Y, 0, 1);
    }
}
