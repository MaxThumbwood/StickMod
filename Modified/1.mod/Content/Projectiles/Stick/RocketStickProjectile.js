import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, Meter, sound } from './../../Sticks/StickKit.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, rel, drawLine } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const FIRE = 6, SMOKE = 31, SPARK = 174;

const V = { Thrust: 0, Swat: 1, Backfire: 2 };
const bounced = new Set(); // proj: the Pogo Slam already bounced

// POGO (per player, 0..3): each Pogo Slam that lands within 2s of the last one chains, +15% damage per link.
export const POGO_MAX = 3;
export const pogo = new Meter(POGO_MAX, 120, 30);

// Afterburner Stick - Rocket IIIs, Nanites and Beetle Husks. A gunmetal stick with a rocket thruster for
// a head - the nozzle points back along the shaft, so every attack is jet-assisted.
//  Tap combo:
//    Rocket Thrust - couched like a lance: the thruster fires and carries you forward on the stab.
//    Swat          - wound up high, held a beat, then smashed down like a tennis smash.
//    Backfire      - a backhand; the nozzle swings past behind you and leaves a lingering jet of flame there.
//  Wide "Thrust Arc": the thruster lights mid-swing and the swing ACCELERATES - the later in the arc an enemy is
//        hit, the harder (up to +70%).
//  Twirl "Spinning Top": you spin bodily with the stick through you, drifting toward the cursor.
//  Heavy "Pogo Slam": you ride the stick down like a pogo stick - hitting an enemy or the ground bounces you
//        high into the air (no fall damage). Chain slams within 2s for +15% damage and a higher bounce (up to 3).
export class RocketStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 375;
    WideDPSMult = 1.25;
    HeavyDPSMult = 1.9;      // the slam itself
    SpinDPSMult = 1.05;
    BaseKnockback = 7;
    SizeScale = 1.25;
    Bend = 0.25;
    HitThickness = 8;

    Moves = [
        { s: StickState.Stab, v: V.Thrust },
        { s: StickState.Swing, v: V.Swat },
        { s: StickState.Swing, v: V.Backfire },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 16; StabReach = 30;
    SwingTime = 20;
    WideTime = 28;
    HeavyTime = 30;
    StabRecovery = 7; SwingRecovery = 8; WideRecovery = 11; HeavyRecovery = 12;
    BodyLean = 1.2; LungeSpeed = 1;
    SmearK = 0.5;

    JetShare = 0.42;          // the Backfire jet, per hit (x swing hit)
    ArcBonus = 0.7;
    PogoStep = 0.15;
    Colors = [[200, 80, 20], [255, 170, 60], [255, 245, 210]];
    FlashPalette = 25;

    damageBonus(player, state, npc) {
        if (state === StickState.HeavySwing) return 1 + this.PogoStep * pogo.get(player);
        if (state === StickState.WideSwing) return 0.75 + this.ArcBonus * (this._proj ? seg(this.progress(this._proj), 0.3, 0.85) : 0.5);
        return 1;
    }
    smearK(proj, player, state) { return state === StickState.Spin || state === StickState.Stab || state === StickState.HeavySwing ? 0 : this.SmearK; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.45 - pull * 1.1), -5, 1);
        if (Rand.Next(0, 3) === 0) this.exhaust(proj, 0.6 + pull);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter, v = this.variant(), feet = player.position.Y + player.height;
        if (state === StickState.Stab) {
            // couched at the hip like a lance
            return { a: off(aim, dir, 0.08), d: keys(t, [[0, -6], [0.2, 10], [0.8, 14], [1, 4]]), s: 1, oy: 6 };
        }
        if (state === StickState.Swing && v === V.Swat) {
            // high wind-up, a beat, then a smash
            const r = keys(t, [[0, 0.2], [0.25, -1.95], [0.45, -2.0], [0.72, 1.05], [1, 1.0]], (x) => easeIn(x, 2.2));
            return { a: off(aim, dir, r), d: keys(t, [[0, -4], [0.45, -8], [0.72, 4], [1, 0]]), s: 1.05 };
        }
        if (state === StickState.Swing && v === V.Backfire) {
            // a backhand from low-front up and across behind you
            const r = keys(t, [[0, 1.0], [0.6, -Math.PI + 0.7], [1, -Math.PI + 0.6]], (x) => easeOut(x, 2.5));
            return { a: rel(dir, r), d: -4, s: 1 };
        }
        if (state === StickState.WideSwing) {
            // slow start, the thruster lights and it whips round faster and faster
            const r = lerp(-1.8, 2.0, Math.pow(t, 2.6));
            return { a: off(aim, dir, r), d: -2, s: 1.1 + 0.15 * seg(t, 0.4, 0.9) };
        }
        if (state === StickState.HeavySwing) {
            // straight down under you, riding it like a pogo stick
            const lift = bounced.has(proj.whoAmI) ? 0 : keys(t, [[0, -20], [0.2, 0]]);
            return { x: c.X + dir * 3, y: feet + 18 + lift, a: Math.PI / 2 - dir * 0.08, s: 1, along: 0.5 };
        }
        return null;
    }
    armPose(proj, player) {
        const state = this.stateOf(proj), d = player.direction;
        if (state === StickState.HeavySwing) return { front: -d * 0.25, back: d * 0.25 }; // both hands gripping the shaft
        if (state === StickState.Spin) { const a = proj.rotation - Math.PI / 2; return { front: a, back: a + Math.PI }; }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction;
        if (state === StickState.Spin) return proj.ai.get_Item(1) * 0.42 * dir;
        if (state === StickState.Stab) return dir * 0.3 * Math.sin(Math.PI * seg(t, 0, 0.9));
        if (state === StickState.Swing && this.variant(proj) === V.Swat) return dir * keys(t, [[0, 0], [0.45, -0.2], [0.72, 0.35], [1, 0.05]]);
        return null;
    }
    ghostTrail(proj, state) { return state === StickState.WideSwing && this.progress(proj) > 0.5; }

    // Spinning Top: the stick through your body, both of you spinning
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        return { x: c.X, y: c.Y, a: ticks * 0.42 * dir, s: 1, along: 0, back: false };
    }
    spinSound(player) { sound(SoundID.Item34, player.Center.X, player.Center.Y, 0.6, -0.2, 0.2); }

    // flame out of the nozzle (pointing back down the shaft)
    exhaust(proj, k = 1) {
        const n = this.tipPos(proj, 0.4), r = this.shaftAngle(proj, 0.4) + Math.PI;
        const sp = 2 + 3 * k;
        this.dustAt(n.X, n.Y, Rand.Next(0, 3) ? FIRE : SPARK, Math.cos(r) * sp + Rand.NextFloat(-1, 1), Math.sin(r) * sp + Rand.NextFloat(-1, 1), 1 + 0.4 * k);
        if (Rand.Next(0, 3) === 0) this.dustAt(n.X, n.Y, SMOKE, Math.cos(r) * sp * 0.5, Math.sin(r) * sp * 0.5, 1);
    }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        bounced.delete(proj.whoAmI);
        const aim = this.aimOf(proj);
        if (state === StickState.Stab && v === V.Thrust && proj.owner === Main.myPlayer) {
            sound(SoundID.Item61, player.Center.X, player.Center.Y, 0.8, 0.1, 0.2);
            player.velocity = Vector2.new(Math.cos(aim) * 13, Math.min(player.velocity.Y, Math.sin(aim) * 9 - 1));
        }
        if (state === StickState.HeavySwing) {
            sound(SoundID.Item61, player.Center.X, player.Center.Y, 1, -0.3, 0.2);
            if (proj.owner === Main.myPlayer) player.velocity = Vector2.new(player.velocity.X * 0.6 + player.direction * 2, Math.max(player.velocity.Y, 9));
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const v = this.variant();
        const k = state === StickState.WideSwing ? (t > 0.3 ? 2 : 0.3) : state === StickState.Swing && v === V.Swat && t < 0.45 ? 0.3 : 1;
        this.exhaust(proj, k);
        if (state === StickState.WideSwing && t > 0.3) this.exhaust(proj, 2);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.3)) sound(SoundID.Item61, player.Center.X, player.Center.Y, 0.8, 0.3, 0);
        if (state === StickState.HeavySwing && !bounced.has(proj.whoAmI) && t > 0.1 && proj.owner === Main.myPlayer)
            player.velocity = Vector2.new(player.velocity.X, Math.max(player.velocity.Y, 10));
        if (state === StickState.Swing && v === V.Swat && this.crossed(prevT, t, 0.45)) sound(SoundID.Item61, player.Center.X, player.Center.Y, 0.6, 0.5, 0);
        if (state === StickState.Swing && v === V.Backfire && this.crossed(prevT, t, 0.5) && this.once(proj, 'backfire')) {
            const n = this.tipPos(proj, 0.4), r = this.shaftAngle(proj, 0.4) + Math.PI;
            sound(SoundID.Item34, n.X, n.Y, 1, -0.2, 0);
            this.shoot(proj, 'ExhaustJet', n.X + Math.cos(r) * 34, n.Y + Math.sin(r) * 34, 0, 0, this.shareDamage(proj, state, this.JetShare), 2, r, 0, 0);
        }
    }

    pogoBounce(proj, player, point) {
        if (!this.once(proj, 'pogo')) return;
        bounced.add(proj.whoAmI);
        const links = pogo.get(player);
        sound(SoundID.Item61, point.X, point.Y, 0.9, 0.2 + links * 0.1, 0);
        sound(SoundID.NPCHit4, point.X, point.Y, 0.6, -0.2, 0.1);
        for (let i = 0; i < 12; i++) this.dustAt(point.X, point.Y, i % 2 ? SMOKE : FIRE, Rand.NextFloat(-2, 2), Rand.NextFloat(1, 5), 1.4, false);
        if (proj.owner === Main.myPlayer) {
            player.velocity = Vector2.new(player.velocity.X, -13 - links * 1.5);
            player.fallStart = Math.floor(player.position.Y / 16);
        }
        pogo.add(player, 1);
    }

    OnGroundHit(proj, player, state, point) {
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? SMOKE : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.2, false);
        if (state === StickState.HeavySwing) this.pogoBounce(proj, player, point);
    }

    // Spinning Top: drift toward the cursor
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.4);
        if (ticks % 2 === 0) this.exhaust(proj, 1.2);
        this.light(a.X, a.Y, 0.7, 0.4, 0.1);
        if (proj.owner !== Main.myPlayer) return;
        const dx = Main.MouseWorld.X - player.Center.X;
        const want = Math.abs(dx) < 16 ? 0 : Math.sign(dx) * Math.min(5, Math.abs(dx) / 30);
        player.velocity = Vector2.new(lerp(player.velocity.X, want, 0.08), player.velocity.Y);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner], state = this.stateOf(proj);
        if (state === StickState.HeavySwing) this.pogoBounce(proj, player, point);
        if (state === StickState.WideSwing && this.progress(proj) > 0.6) sound(SoundID.Item14, point.X, point.Y, 0.5, 0.3, 0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? SPARK : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    cleanup(proj) { bounced.delete(proj.whoAmI); }

    drawFront(proj, player, state, lightColor) {
        const n = this.tipPos(proj, 0.4), r = this.shaftAngle(proj, 0.4) + Math.PI, tick = Number(Main.GameUpdateCount);
        let k = state === StickState.Charge ? 0.6 : 1;
        const f = 0.8 + 0.2 * Math.sin(tick * 0.9);
        let len = 0;
        if (state === StickState.WideSwing) len = 70 * seg(this.progress(proj), 0.3, 0.6) * (1 - seg(this.progress(proj), 0.9, 1));
        if (state === StickState.Stab && this.variant(proj) === V.Thrust) len = 50 * (1 - seg(this.progress(proj), 0.5, 1));
        if (state === StickState.HeavySwing && !bounced.has(proj.whoAmI)) len = 26;
        if (len > 2) {
            // the jet flame
            drawLine(n.X, n.Y, n.X + Math.cos(r) * len * f, n.Y + Math.sin(r) * len * f, glow(255, 110, 30, 0.55), 0.9, 'SmearBar');
            drawLine(n.X, n.Y, n.X + Math.cos(r) * len * 0.6 * f, n.Y + Math.sin(r) * len * 0.6 * f, glow(255, 240, 190, 0.8), 0.4, 'SmearBar');
            k = 1.4;
        }
        drawGlow(n.X + Math.cos(r) * 6, n.Y + Math.sin(r) * 6, 7 * k * f, glow(255, 140, 40, 0.6));
        drawGlow(n.X + Math.cos(r) * 3, n.Y + Math.sin(r) * 3, 3 * k * f, glow(255, 240, 200, 0.9));
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigBlast = 0.35;         // rocket blast (x that attack's hit)
    SigThrust = 0.3;         // thruster flame (x that attack's hit)
    jet(proj, k, scale = 1) {
        const b = this.tipPos(proj, -0.5), a = this.shaftAngle(proj, -0.4) + Math.PI;
        this.fx(proj, 'ThrusterFX', b.X, b.Y, a, scale, k);
    }
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj);
        if (state === StickState.Stab && cross(0.15)) this.jet(proj, 0, 1.1);
        if (state === StickState.Swing && v === V.Swat && cross(0.72)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'RocketBlastFX', h.X, h.Y, 0, 0.9, this.shareDamage(proj, state, this.SigBlast)); shake(proj, 3, 8); }
        if (state === StickState.Swing && v === V.Backfire && cross(0.35)) this.jet(proj, this.shareDamage(proj, state, this.SigThrust), 1.5);
        if (state === StickState.WideSwing) for (const x of [0.4, 0.52, 0.64, 0.76, 0.88]) if (cross(x)) this.jet(proj, this.shareDamage(proj, state, 0.12), 1 + x * 0.6);
    }
    SignatureGround(proj, player, state, point) {
        if (state === StickState.HeavySwing && this.once(proj, 'pogoBlast')) {
            this.fx(proj, 'RocketBlastFX', point.X, point.Y - 10, 0, 1.6, this.shareDamage(proj, state, 0.5));
            shake(proj, 7, 14);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 6 === 0) this.jet(proj, 0, 0.8);
        if (ticks % 24 === 12) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'RocketBlastFX', h.X, h.Y, 0, 0.7, this.shareDamage(proj, StickState.Spin, 0.4)); }
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Stab && this.once(proj, 'lance' + npc.whoAmI)) this.fx(proj, 'RocketBlastFX', point.X, point.Y, 0, 0.7, this.shareDamage(proj, state, this.SigBlast));
    }
}
