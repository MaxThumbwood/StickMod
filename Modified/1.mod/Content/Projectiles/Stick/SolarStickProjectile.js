import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, now, npcsNear } from './../../Sticks/StickKit.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow, shake, heatArc } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, lerp, off } from './../../Sticks/StickMoves.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { heatUp } from './SolarHeatHaze.js';

const thrown = new Set(); // stick projectiles whose stick is out as a javelin
const cracks = new Map(); // proj -> { x, y, t } (Eruption Lash sweet-spot crack)
const aegis = new Map();  // player -> last Solar Aegis tick
export function aegisActive(player) { const t = aegis.get(player.whoAmI); return t !== undefined && now() - t <= 2 && now() >= t; }

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const SOLAR = 259, FIRE = 6, FLARE = 174;
const V = { Cut: 0, Lash: 1, Chop: 2 };

// Flarecrest Stick - 18 Solar Fragments at the Ancient Manipulator. A solar-forged stick with a blazing
// crest of flame-spikes, made like the Selenian blades and the Solar Eruption.
//  Tap combo:
//    Flare Cut     - a quick, low cut.
//    Eruption Lash - the stick rears back and CRACKS out like the Solar Eruption, twice as long. Hitting
//                    with the very tip at full stretch is a SWEET SPOT: an extra +50% crack and Daybreak.
//    Crest Chop    - a hop and an overhead chop. Where it hits the ground it leaves a burning sunscar.
//  Wide "Selenian Roll": you curl up and roll forward like a Selenian, the stick a burning wheel around you,
//        leaving a trail of solar fire on the ground behind you.
//  Twirl "Solar Aegis": the stick wheels above your head like a corona. While it spins you take 20% less
//        damage, and anything that touches you is seared (Daybreak) and thrown back.
//  Heavy "Daybreak": over-the-shoulder javelin throw. The stick impales the first enemy, PINNING it in place
//        (not bosses) with Daybreak, then tears out and flies back to your hand, cutting on the way.
export class SolarStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 720;
    WideDPSMult = 1.3;      // + fire trail
    HeavyDPSMult = 1.65;      // all of it is the javelin
    SpinDPSMult = 1.1;       // + aegis retaliation
    BaseKnockback = 7;
    SizeScale = 1.35;
    Bend = 0.5;
    HitThickness = 9;

    Moves = [
        { s: StickState.Swing, v: V.Cut },
        { s: StickState.Swing, v: V.Lash },
        { s: StickState.Swing, v: V.Chop },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    SwingTime = 18;
    WideTime = 32;
    HeavyTime = 32;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 10; HeavyRecovery = 15;
    BodyLean = 1.2; LungeSpeed = 3;

    CrackShare = 0.8;        // Eruption Lash sweet spot (x that hit)
    TrailShare = 0.2;       // fire trail tick (x wide hit)
    ScarShare = 0.4;        // sunscar tick (x swing hit)
    AegisShare = 1.1;        // aegis retaliation (x twirl hit)
    ThrowShare = 1.2;        // the javelin going out (x heavy hit)
    ReturnShare = 0.6;      // and on its way back
    Colors = [[230, 90, 10], [255, 180, 50], [255, 250, 220]];
    FlashPalette = 26;
    SmearK = 0.65;

    sizeMult(proj) {
        if (this.stateOf(proj) !== StickState.Swing || this.variant(proj) !== V.Lash) return 1;
        return keys(this.progress(proj), [[0, 1], [0.32, 0.9], [0.5, 1.95], [0.62, 1.85], [0.9, 1]]);
    }
    smearK(proj, player, state) { return state === StickState.WideSwing ? 0.35 : this.SmearK; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.45 - pull * 1.2), -5, 1);
        const h = this.tipPos(proj, 0.45);
        this.light(h.X, h.Y, 0.9, 0.5, 0.15);
        if (Rand.Next(0, 3) === 0) this.dustAt(h.X, h.Y, Rand.Next(0, 2) ? SOLAR : FIRE, 0, -1, 1.2);
    }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Swing) {
            const v = this.variant();
            if (v === V.Lash) return { a: off(aim, dir, keys(t, [[0, -1.0], [0.32, -1.4], [0.5, 0.15], [1, 0.4]])), d: -4, s: 1 };
            if (v === V.Chop) return { a: off(aim, dir, keys(t, [[0, -2.3], [0.25, -2.5], [0.72, 1.25], [1, 1.3]], (x) => easeIn(x, 2))), d: keys(t, [[0, -8], [0.7, 2]]), s: 1.08 };
            return { a: off(aim, dir, lerp(-0.9, 1.6, 1 - Math.pow(1 - seg(t, 0, 0.8), 2))), d: -2, s: 0.95 };
        }
        if (state === StickState.WideSwing) {
            // a wheel through your body, turning twice with the roll
            const c = player.MountedCenter, r = dir * Math.PI * 4 * smooth(seg(t, 0.05, 0.92));
            return { x: c.X, y: c.Y + 2, a: aim + r, s: 1.05, along: 0 };
        }
        if (state === StickState.HeavySwing) {
            // drawn back over the shoulder, point a little up, then thrown
            return { a: off(aim, dir, keys(t, [[0, 0.3], [0.45, -0.32], [0.56, -0.15]])), d: keys(t, [[0, -4], [0.45, -36], [0.56, 10]], (x) => easeIn(x, 2)), s: 1 };
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction;
        if (state === StickState.WideSwing) return dir * Math.PI * 2 * smooth(seg(t, 0.05, 0.92));
        if (state === StickState.HeavySwing) return dir * keys(t, [[0, 0], [0.45, -0.28], [0.58, 0.25], [1, 0.05]]);
        return null;
    }
    armPose(proj, player) {
        if (this.stateOf(proj) !== StickState.WideSwing) return null;
        const r = proj.rotation - Math.PI / 2;
        return { front: r, back: r + Math.PI };
    }
    bodyForAttack(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing) return;
        super.bodyForAttack(proj, player, state, t, prevT);
    }

    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        return { x: c.X, y: c.Y - 40 + Math.sin(ticks * 0.2) * 2, a: proj.ai.get_Item(2) + dir * ticks * 0.38, s: 1.0, along: 0, back: false };
    }
    spinSound(player) { sound(SoundID.Item34, player.Center.X, player.Center.Y, 0.7, -0.1, 0.2); }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        if (state === StickState.Swing && v === V.Chop && player.velocity.Y === 0) player.velocity = Vector2.new(player.velocity.X, -4.5 * player.gravDir);
        if (state === StickState.Swing && v === V.Lash) sound(SoundID.Item153, player.Center.X, player.Center.Y, 0.8, 0.1, 0);
        if (state === StickState.WideSwing) sound(SoundID.Item45, player.Center.X, player.Center.Y, 0.8, -0.3, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (thrown.has(proj.whoAmI)) return;
        // solar heat warping the air along the crest
        heatArc(this, proj, player, state, { 1: 0.6, 2: 1, 3: 1.3, 5: 1.4 }[state] ?? 1);
        const n = state === StickState.WideSwing ? 2 : 1;
        for (let i = 0; i < n; i++) if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.5, 0.5) * (state === StickState.WideSwing ? 1 : 0.4) + (state === StickState.WideSwing ? 0 : 0.3));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? SOLAR : FLARE, 0, -0.5, 1.3);
        }
        if (state === StickState.Swing && this.variant() === V.Lash && this.crossed(prevT, t, 0.5)) {
            const tip = this.tipPos(proj, 0.5);
            sound(SoundID.Item14, tip.X, tip.Y, 0.35, 0.6, 0); // the crack of the whip
        }
        if (state === StickState.WideSwing) {
            const dir = player.direction;
            if (t > 0.08 && t < 0.85) {
                const vx = player.velocity.X;
                player.velocity = Vector2.new(vx + (dir * 8.5 - vx) * 0.35, player.velocity.Y);
                if (Math.round(proj.ai.get_Item(1)) % 3 === 0) {
                    const b = player.Bottom;
                    this.shoot(proj, 'SolarTrail', b.X, b.Y - 6, 0, 0, this.shareDamage(proj, state, this.TrailShare), 0, 0, 0, 0);
                }
            }
            if (this.crossed(prevT, t, 0.5)) sound(SoundID.Item34, player.Center.X, player.Center.Y, 0.8, 0, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.56) && this.once(proj, 'throw')) this.hurl(proj, player);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Swing && this.variant() === V.Chop && this.progress(proj) > 0.4) {
            sound(SoundID.Item74, point.X, point.Y, 0.6, 0.3, 0);
            this.shoot(proj, 'SolarTrail', point.X, point.Y - 8, 0, 0, this.shareDamage(proj, state, this.ScarShare), 0, 0, 1, 0);
            for (let i = 0; i < 10; i++) this.dustAt(point.X, point.Y, i % 2 ? SOLAR : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.4);
        }
    }

    // ---- Daybreak: the stick leaves your hand ----
    hurl(proj, player) {
        const state = StickState.HeavySwing, c = player.MountedCenter;
        const m = aimTarget(proj, player, 700, 0.5), a = Math.atan2(m.Y - c.Y, m.X - c.X);
        thrown.add(proj.whoAmI);
        sound(SoundID.Item1, c.X, c.Y, 1, -0.3, 0);
        sound(SoundID.Item45, c.X, c.Y, 0.8, 0.2, 0);
        this.shoot(proj, 'SolarJavelin', c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20, Math.cos(a) * 15, Math.sin(a) * 15,
            this.shareDamage(proj, state, this.ThrowShare), 8, 0, this.shareDamage(proj, state, this.ReturnShare), 0);
    }
    cleanup(proj) { thrown.delete(proj.whoAmI); cracks.delete(proj.whoAmI); }
    staffHits(proj, state) { return !thrown.has(proj.whoAmI) && state !== StickState.HeavySwing; }
    PreDraw(proj, lightColor) {
        if (thrown.has(proj.whoAmI)) return false;
        return super.PreDraw(proj, lightColor);
    }

    // ---- Solar Aegis ----
    // heat haze on your screen while the Flarecrest burns: stronger on wide / twirl, strongest on the heavy
    KitAI(proj, player, state) {
        const lv = { [StickState.Charge]: 0.25, [StickState.Swing]: 0.4, [StickState.Stab]: 0.4, [StickState.WideSwing]: 0.6, [StickState.Spin]: 0.65, [StickState.HeavySwing]: 1 }[state];
        if (lv) heatUp(proj, player, lv);
    }

    OnSpinTick(proj, player, ticks) {
        aegis.set(player.whoAmI, now());
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        heatArc(this, proj, player, StickState.Spin, 1.1);
        if (ticks % 2 === 0) { this.dustAt(a.X, a.Y, SOLAR, 0, -0.5, 1.3); this.dustAt(b.X, b.Y, FIRE, 0, -0.5, 1.1); }
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.9, 0.5, 0.15);
        if (proj.owner !== Main.myPlayer) return;
        for (const n of npcsNear(c.X, c.Y, 30)) {
            if (n.damage <= 0 || !this.once(proj, 'aegis' + n.whoAmI + ':' + Math.floor(ticks / 20))) continue;
            try { strikeNPC(player, n, this.shareDamage(proj, StickState.Spin, this.AegisShare), 9, n.Center.X >= c.X ? 1 : -1); } catch (e) { }
            buff(n, BuffID.Daybreak, 300);
            if (movable(n)) { n.velocity = Vector2.new((n.Center.X >= c.X ? 1 : -1) * 9, -4); n.netUpdate = true; }
            sound(SoundID.Item74, n.Center.X, n.Center.Y, 0.5, 0.4, 0);
            for (let i = 0; i < 10; i++) this.dustAt(n.Center.X, n.Center.Y, i % 2 ? SOLAR : FIRE, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.4);
        }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        buff(npc, BuffID.Daybreak, state === StickState.Swing && this.variant() === V.Chop ? 300 : 180);
        if (state === StickState.Swing && this.variant() === V.Lash && this.sizeMult(proj) > 1.35 && this.alongOf(proj, point) > 0.12) {
            // sweet spot: the very tip at full stretch
            try { strikeNPC(player, npc, Math.round(proj.damage * this.CrackShare), 4, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            buff(npc, BuffID.Daybreak, 420);
            cracks.set(proj.whoAmI, { x: point.X, y: point.Y, t: now() });
            sound(SoundID.Item74, point.X, point.Y, 0.6, 0.6, 0);
            for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; this.dustAt(point.X, point.Y, FLARE, Math.cos(a) * 4, Math.sin(a) * 4, 1.5); }
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? SOLAR : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.3);
    }

    // ---------- drawing ----------
    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.Spin) return;
        // the corona around you while the aegis is up
        const ring = fxTexture('Ring'), c = player.MountedCenter, tick = Number(Main.GameUpdateCount);
        if (!ring) return;
        for (let i = 0; i < 3; i++) {
            const k = 0.9 + 0.08 * Math.sin(tick * 0.2 + i * 2);
            drawFX(ring, c.X, c.Y, glow(255, 130 + i * 40, 30, 0.35 - i * 0.08), tick * 0.05 * (i % 2 ? -1 : 1), 64, 64, 0.42 * k + i * 0.04, 0.48 * k + i * 0.04);
        }
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), crest = this.tipPos(proj, 0.42), pulse = 0.85 + 0.15 * Math.sin(tick * 0.25);
        drawGlow(crest.X, crest.Y, 12 * pulse * proj.scale, glow(255, 140, 30, 0.4));
        if (state === StickState.Swing && this.variant() === V.Lash) {
            // the stretched stick glows white-hot along its length
            const k = Math.max(0, this.sizeMult(proj) - 1);
            for (let i = 0; i < 4; i++) { const p = this.tipPos(proj, 0.5 - i * 0.12); drawGlow(p.X, p.Y, 8 * k + 2, glow(255, 200, 90, 0.35 * k)); }
        }
        const cr = cracks.get(proj.whoAmI);
        if (cr && now() - cr.t < 10) {
            const k = 1 - (now() - cr.t) / 10, snap = fxTexture('Snap');
            if (snap) drawFX(snap, cr.x, cr.y, glow(255, 230, 150, 0.9 * k), cr.t * 0.7, 24, 24, 0.9 + (1 - k) * 0.6, 0.9 + (1 - k) * 0.6);
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigFlare = 0.3;          // solar flare on a Flare Cut hit (x that hit)
    SigEruption = 0.6;       // Solar Eruption explosion on the Lash sweet spot (x that hit)
    SigDaybreak = 0.7;       // Daybreak explosion where the Crest Chop lands (x that hit)
    SigWheel = 0.25;         // flare bursts of the Selenian Roll (x wide hit)
    SigCorona = 0.45;        // corona flare of the aegis (x twirl hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter;
        if (state === StickState.Swing && v === V.Lash && cross(0.5)) { const h = this.tipPos(proj, 0.5); this.fx(proj, 'SolarFlareFX', h.X, h.Y, 0, 0.6); }
        if (state === StickState.WideSwing && (cross(0.2) || cross(0.4) || cross(0.6) || cross(0.8)))
            this.fx(proj, 'SolarFlareFX', c.X, c.Y + 4, Rand.NextFloat(0, 6.28), 1.25, this.shareDamage(proj, state, this.SigWheel));
        if (state === StickState.HeavySwing && cross(0.5)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'SolarFlareFX', h.X, h.Y, 0, 0.8); }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 20 !== 10) return;
        const c = player.MountedCenter;
        this.fx(proj, 'SolarFlareFX', c.X, c.Y - 20, ticks * 0.3, 1.5, this.shareDamage(proj, StickState.Spin, this.SigCorona));
    }
    SignatureHit(proj, player, state, npc, point) {
        const v = this.variant(proj);
        if (state === StickState.Swing && v === V.Cut && this.once(proj, 'flare' + npc.whoAmI))
            this.fx(proj, 'SolarFlareFX', point.X, point.Y, 0, 0.8, this.shareDamage(proj, state, this.SigFlare));
        if (state === StickState.Swing && v === V.Lash && cracks.has(proj.whoAmI) && this.once(proj, 'eruption'))
            this.vanilla(proj, ProjectileID.SolarWhipSwordExplosion, point.X, point.Y, 0, 0, this.shareDamage(proj, state, this.SigEruption), 10, 0, 1.6);
    }
    SignatureGround(proj, player, state, point) {
        if (state === StickState.Swing && this.variant(proj) === V.Chop && this.progress(proj) > 0.4) {
            this.vanilla(proj, ProjectileID.DaybreakExplosion, point.X, point.Y - 8, 0, 0, this.shareDamage(proj, state, this.SigDaybreak), 8, 0, 1.2);
            this.fx(proj, 'SolarFlareFX', point.X, point.Y - 10, 0, 1.2);
            shake(proj, 3, 10);
        }
    }
}
