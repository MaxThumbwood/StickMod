import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { keys, seg, smooth, easeOut, backOut, lerp, off } from './../../Sticks/StickMoves.js';
import { holdOrbit, stitchStars, starsOf } from './StarNode.js';
import { dragonReady, markDragon } from './StarweaverDragon.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const STAR = 88, WHITE = 91;
const V = { Corkscrew: 0, Lash: 1, Flick: 2 };
const SEGS = 7;
const tails = new Map(); // proj -> [{X, Y}] (Dragon Uncoil)

// Starweaver Stick - 18 Stardust Fragments at the Ancient Manipulator. A pale-blue starlit stick with a
// little stardust dragon coiled round its head. It weaves the sky: every tap leaves a star behind.
//  Tap combo: Corkscrew (a spiralling thrust) -> Lash (a whipping cut) -> Star Flick (a snapping upward flick).
//    Each tap leaves a STAR where the tip ends (up to 4, 5s). Each star is joined to the one before by a
//    THREAD of starlight that cuts anything crossing it.
//  Wide "Dragon Uncoil": the stardust dragon unwinds from the head and streams behind the swing like a
//        whip - every segment of it hits.
//  Twirl "Orrery": you juggle the stick, tossing it spinning above your head - and your stars swing into
//        orbit around you, their threads turning with them.
//  Heavy "Weaver's Cut": a big overhead cut. Every star then dives through the target and back like a
//        needle, three stitches each.
export class StardustStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 710;
    WideDPSMult = 1.3;       // + tail
    HeavyDPSMult = 1.55;     // + stitches
    SpinDPSMult = 1.1;       // + orbiting threads
    BaseKnockback = 5.5;
    SizeScale = 1.25;
    Bend = 0.6;
    HitThickness = 8;

    Moves = [
        { s: StickState.Stab, v: V.Corkscrew },
        { s: StickState.Swing, v: V.Lash },
        { s: StickState.Swing, v: V.Flick },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;
    StabTime = 15; StabReach = 34;
    SwingTime = 17;
    WideTime = 30;
    HeavyTime = 34;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1.0; LungeSpeed = 2.5;
    HeavyHitFrom = 0.35;

    ThreadShare = 0.45;       // star thread (x that tap's hit)
    StitchShare = 0.18;      // each stitch pass (x heavy hit)
    TailShare = 0.95;        // dragon tail hit (x wide hit)
    Colors = [[40, 110, 220], [120, 200, 255], [240, 250, 255]];
    FlashPalette = 29;

    bendFor(state) {
        if (state === StickState.Swing && this.variant() === V.Lash) return 1.8;
        return super.bendFor(state);
    }
    damageBonus(player, state, npc) { return 1; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.45 - pull * 1.1), -5, 1);
        const h = this.tipPos(proj, 0.48);
        if (Rand.Next(0, 4) === 0) this.dustAt(h.X, h.Y, STAR, 0, 0, 1);
        this.light(h.X, h.Y, 0.25, 0.5, 0.9);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter;
        if (state === StickState.Stab) {
            // the tip spirals as it drives in
            const wob = 0.24 * Math.sin(t * Math.PI * 4) * (1 - t);
            return { a: aim + wob, d: -10 + this.stabMotion(t) * this.StabReach, s: 1 };
        }
        if (state === StickState.Swing) {
            if (this.variant() === V.Flick) return { a: off(aim, dir, lerp(0.7, -1.5, backOut(seg(t, 0.1, 0.6), 2.2))), d: -2, s: 0.95 };
            return { a: off(aim, dir, lerp(-1.6, 1.6, easeOut(seg(t, 0, 0.75), 2.5))), d: -4, s: 1.05 };
        }
        if (state === StickState.WideSwing) return { a: off(aim, dir, keys(t, [[0, -1.8], [0.15, -2.3], [0.8, 2.0], [1, 2.1]])), d: -4, s: 1.1 };
        if (state === StickState.HeavySwing) return { a: off(aim, dir, keys(t, [[0, 0.9], [0.32, -2.3], [0.42, -2.35], [0.6, 1.3], [1, 1.4]])), d: keys(t, [[0, -6], [0.6, 4]]), s: 1.15 };
        return null;
    }

    // juggling: tossed up spinning, caught, tossed again
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, ph = (ticks * 0.075) % Math.PI, h = Math.sin(ph);
        return { x: c.X + dir * 8, y: c.Y - 26 - 66 * h, a: proj.ai.get_Item(2) + dir * ticks * 0.42, s: 1, along: 0, back: false };
    }
    armPose(proj, player) {
        if (this.stateOf(proj) !== StickState.Spin) return null;
        const up = Math.PI, ph = (proj.ai.get_Item(1) * 0.075) % Math.PI;
        const reach = ph < 0.4 || ph > Math.PI - 0.4 ? 0.5 : 0.25; // the hand reaches up to catch it
        return { front: up - reach * player.direction, back: up + reach * player.direction };
    }
    spinSound(player) { }
    ghostTrail(proj, state) { return state === StickState.Spin; }

    // ---------- events ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.25, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? STAR : WHITE, 0, 0, 1);
        }
        // each tap leaves a star where the tip finishes
        const at = state === StickState.Stab ? 0.45 : state === StickState.Swing ? (this.variant() === V.Flick ? 0.6 : 0.75) : -1;
        if (at > 0 && this.crossed(prevT, t, at) && this.once(proj, 'star')) {
            const tip = this.tipPos(proj, 0.5);
            this.shoot(proj, 'StarNode', tip.X, tip.Y, 0, 0, this.shareDamage(proj, state, this.ThreadShare), 1, 0, 0, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.12)) sound(SoundID.Item9, player.Center.X, player.Center.Y, 0.8, -0.4, 0);
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'stitch')) {
            const m = aimTarget(proj, player, 640);
            if (m.npc && stitchStars(proj.owner, m.npc, this.shareDamage(proj, state, this.StitchShare))) sound(SoundID.Item105, m.X, m.Y, 0.8, 0.2, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        holdOrbit(proj.owner);
        const m = this.tipPos(proj, 0);
        if (ticks % 3 === 0) this.dustAt(m.X + Rand.NextFloat(-12, 12), m.Y + Rand.NextFloat(-12, 12), STAR, 0, 0, 0.9);
        const ph = (ticks * 0.075) % Math.PI, pph = ((ticks - 1) * 0.075) % Math.PI;
        if (ph < pph) sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.6, 0.3, 0); // caught it
        this.light(m.X, m.Y, 0.25, 0.5, 0.9);
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? STAR : WHITE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
    }

    // ---- Dragon Uncoil: the tail follows the tip, link by link ----
    KitAI(proj, player, state) {
        if (state !== StickState.WideSwing) { tails.delete(proj.whoAmI); return; }
        const tip = this.tipPos(proj, 0.5), c = player.MountedCenter;
        let tl_ = tails.get(proj.whoAmI);
        if (!tl_) { tl_ = []; for (let i = 0; i < SEGS; i++) tl_.push({ X: tip.X, Y: tip.Y }); tails.set(proj.whoAmI, tl_); }
        const gap = 13 * proj.scale, out = Math.min(1, this.progress(proj) / 0.2);
        tl_[0] = { X: tip.X, Y: tip.Y };
        for (let i = 1; i < SEGS; i++) {
            const a = tl_[i - 1], b = tl_[i];
            // a little outward fling so the dragon streams out wide
            const ox = b.X - c.X, oy = b.Y - c.Y, od = Math.hypot(ox, oy) || 1;
            let x = b.X + ox / od * 2.2, y = b.Y + oy / od * 2.2;
            const dx = x - a.X, dy = y - a.Y, d = Math.hypot(dx, dy) || 1;
            tl_[i] = { X: a.X + dx / d * gap * out, Y: a.Y + dy / d * gap * out };
        }
    }
    extraHitShapes(proj, state) {
        if (state !== StickState.WideSwing) return null;
        const t = tails.get(proj.whoAmI);
        return t ? [{ pts: t, r: 9 * proj.scale }] : null;
    }
    cleanup(proj) { tails.delete(proj.whoAmI); }

    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), head = this.tipPos(proj, 0.46), pulse = 0.85 + 0.15 * Math.sin(tick * 0.2);
        drawGlow(head.X, head.Y, 8 * pulse, glow(120, 200, 255, 0.45));
        const t = tails.get(proj.whoAmI);
        if (state === StickState.WideSwing && t) {
            const body = fxTexture('StarDragonBody'), hd = fxTexture('StarDragonHead'), tail = fxTexture('StarDragonTail');
            for (let i = t.length - 1; i >= 1; i--) {
                const a = t[i], b = t[i - 1], r = Math.atan2(a.Y - b.Y, a.X - b.X);
                const tex = i === t.length - 1 ? hd : body;
                drawGlow(a.X, a.Y, 9, glow(90, 170, 255, 0.3));
                if (tex) drawFX(tex, a.X, a.Y, glow(220, 240, 255, 0.95), r, tex.Width / 2, tex.Height / 2, proj.scale * 1.2, proj.scale * 1.2);
            }
            if (tail) drawFX(tail, t[0].X, t[0].Y, glow(220, 240, 255, 0.8), 0, tail.Width / 2, tail.Height / 2, proj.scale, proj.scale);
        }
        if (state === StickState.Spin) {
            const n = starsOf(proj.owner).length;
            drawGlow(player.MountedCenter.X, player.MountedCenter.Y, 30 + n * 8, glow(60, 120, 255, 0.12 + 0.04 * n));
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigTwinkle = 0.2;        // star twinkle on a hit (x that hit)
    SigGuardian = 0.5;       // stardust guardian blast at the end of the stitches (x heavy hit)
    SigTail = 0.35;          // guardian blast at the dragon's head (x wide hit)
    // Weaver's Cut summons a Stardust Dragon: summon damage = the stick's base damage; 30 s, then 20 s rest
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj);
        const at = state === StickState.Stab ? 0.45 : state === StickState.Swing ? (v === V.Flick ? 0.6 : 0.75) : -1;
        if (at > 0 && cross(at)) { const h = this.tipPos(proj, 0.5); this.fx(proj, 'StarweaveFX', h.X, h.Y, 0, 1.1); }
        if (state === StickState.WideSwing && cross(0.55)) {
            const h = this.tipPos(proj, 0.5);
            this.vanilla(proj, ProjectileID.StardustGuardianExplosion, h.X, h.Y, 0, 0, this.shareDamage(proj, state, this.SigTail), 6, 0, 1);
        }
        if (state === StickState.HeavySwing && cross(0.75) && this.once(proj, 'guardian')) {
            const m = this.targetOf(proj, player, 640);
            this.vanilla(proj, ProjectileID.StardustGuardianExplosion, m.X, m.Y, 0, 0, this.shareDamage(proj, state, this.SigGuardian), 8, 0, 1.6);
            this.fx(proj, 'StarweaveFX', m.X, m.Y, 0, 2);
            shake(proj, 5, 12);
        }
        // Weaver's Cut calls the Stardust Dragon down for 30 s (then it rests for 20 s)
        if (state === StickState.HeavySwing && cross(0.6) && this.once(proj, 'dragon') && dragonReady(player)) {
            const h = this.tipPos(proj, 0.5);
            let base = 0;
            try { base = player.HeldItem.damage; } catch (e) { }
            if (!(base > 0)) base = this.shareDamage(proj, StickState.Swing, 1);
            const idx = this.shoot(proj, 'StarweaverDragon', h.X, h.Y - 30, 0, -10, base, 3, base, 0, 0);
            if (idx >= 0) {
                markDragon(player, idx);
                this.vanilla(proj, ProjectileID.StardustGuardianExplosion, h.X, h.Y - 30, 0, 0, this.shareDamage(proj, state, 0.3), 6, 0, 1.3);
                shake(proj, 6, 16);
            }
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 12 !== 6) return;
        const h = this.tipPos(proj, Rand.NextFloat(-0.4, 0.5));
        this.fx(proj, 'StarweaveFX', h.X, h.Y, 0, 0.7);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (this.once(proj, 'twinkle' + npc.whoAmI)) this.fx(proj, 'StarweaveFX', point.X, point.Y, 0, 0.75, this.shareDamage(proj, state, this.SigTwinkle));
    }
}
