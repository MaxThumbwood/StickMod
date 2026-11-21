import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, tint, drawCentered } from './../../Sticks/StickKit.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, springOut, lerp, off, rel } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const PINE = 3, SNOW = 76, GOLD = 64, RED = 60, GREEN = 61, ICE = 135;
const V = { Chop: 0, Swat: 1, Star: 2 };
const BAUBLE = [[230, 40, 50], [255, 200, 60], [70, 140, 255]];
const skate = new Map(); // player -> skating speed

// Evergloom Stick - dropped by Everscream (25%) during the Frost Moon. A dark evergreen stick crowned
// with a little pine tree and a gold star.
//  TINSEL: every stick hit wraps the enemy in a strand of tinsel. Three strands = GIFT-WRAPPED: it's
//          stuck for 1s (not bosses) with Frostburn, and can't be wrapped again for 6s.
//  Tap combo:
//    Chop      - a short axe chop from above.
//    Bough Swat- a springy swat: the stick bends right over and whips back with a wobble.
//    Star Jab  - the gold star on top jabs in; it wraps TWO strands.
//  Wide "Snowplow": a low sweep that scrapes along the ground from behind you to the front, throwing up
//        snow - everything it catches is Slowed and chilled.
//  Twirl "Ice Skater": you spin the stick low around your legs and skate - no friction, steer left/right.
//  Heavy "Timber!": the little tree shoots up into a full-size pine and you fell it - it topples over in
//        front of you and crushes everything under it (Frostburn), then sheds a spray of needles.
export class EverscreamStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 370;
    WideDPSMult = 1.25;
    HeavyDPSMult = 1.85;     // the falling tree (+ needles)
    SpinDPSMult = 1.1;
    BaseKnockback = 6;
    SizeScale = 1.25;
    Bend = 0.55;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Chop },
        { s: StickState.Swing, v: V.Swat },
        { s: StickState.Stab, v: V.Star },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 14; StabReach = 30;
    SwingTime = 18;
    WideTime = 28;
    HeavyTime = 42;
    StabRecovery = 7; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 2.5;
    HeavyHitFrom = 0.4;

    ShedShare = 0.16;        // each needle shed where the tree lands (x heavy hit)
    TimberGrow = 1.5;        // the felled tree is this much longer
    Colors = [[30, 110, 60], [120, 220, 140], [255, 240, 180]];
    FlashPalette = 16;

    bendFor(state) {
        if (state === StickState.Swing && this.variant() === V.Swat) return 2.4;
        if (state === StickState.HeavySwing) return 0.2;
        return super.bendFor(state);
    }
    // Timber: the tree grows while it's raised, and stays full size as it falls
    sizeMult(proj) {
        if (this.stateOf(proj) !== StickState.HeavySwing) return 1;
        return 1 + this.TimberGrow * smooth(seg(this.progress(proj), 0.05, 0.38));
    }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.5 - pull * 1.1), -4, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5, 0.45 + 0.2 * pull, 0.2);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y, SNOW, 0, 0.6, 1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Swing) {
            if (this.variant() === V.Swat) {
                // springs through and wobbles to rest
                return { a: off(aim, dir, lerp(-1.3, 1.1, springOut(seg(t, 0, 1), 2.5, 4.5))), d: -2, s: 1 };
            }
            // chop: up, then down hard, a small bounce on impact
            return { a: off(aim, dir, keys(t, [[0, -1.2], [0.2, -2.1], [0.62, 0.9], [0.72, 0.75], [1, 0.85]], (x) => easeIn(x, 1.6))), d: -2, s: 1 };
        }
        if (state === StickState.WideSwing) {
            // facing frame: from behind and low, scraping along the floor, then up in front
            const r = keys(t, [[0, 2.55], [0.15, 2.4], [0.62, 0.55], [1, -0.7]], smooth);
            return { a: rel(dir, r), d: keys(t, [[0, -6], [0.6, 4], [1, 0]]), s: 1.15, oy: 4 };
        }
        if (state === StickState.HeavySwing) {
            // raised straight up while it grows, then it topples - slow at first, faster and faster
            const k = t < 0.4 ? lerp(-1.5, -1.62, smooth(t / 0.4)) : lerp(-1.62, 0.42, Math.pow((t - 0.4) / 0.6, 2.2));
            return { a: rel(dir, k), d: -6, s: 1.1 };
        }
        return null;
    }
    bodyForAttack(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing) { this.animateBody(proj, player, player.direction * 0.22 * Math.sin(Math.PI * t)); return; }
        super.bodyForAttack(proj, player, state, t, prevT);
    }

    // low around your legs, like a skater's spin
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, ph = ticks * 0.34;
        return { x: c.X - Math.sin(ph) * 2, y: c.Y + 14, a: dir * ph, s: 1, along: 0, back: Math.floor(ph / Math.PI) % 2 === 1 };
    }
    armPose(proj, player) {
        if (this.stateOf(proj) !== StickState.Spin) return null;
        return { front: 0.35 * player.direction, back: -0.35 * player.direction }; // arms down at the stick
    }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) sound(SoundID.Grass, player.Center.X, player.Center.Y, 1, -0.5, 0.1);
        if (state === StickState.WideSwing) sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.4, 0);
    }

    needle(proj, x, y, a, speed, dmg, size) {
        this.shoot(proj, 'PineNeedle', x, y, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 2, size, 0, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? SNOW : PINE, 0, 0.4, 1);
        }
        if (state === StickState.WideSwing && t > 0.15 && t < 0.65) {
            // snow thrown up off the ground
            const p = this.tipPos(proj, 0.45);
            for (let i = 0; i < 2; i++) this.dustAt(p.X, p.Y, SNOW, Rand.NextFloat(-2, 2) + player.direction * 2, Rand.NextFloat(-5, -2), 1.3, false);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.45) && this.once(proj, 'creak')) sound(SoundID.Item52, player.Center.X, player.Center.Y, 0.8, -0.8, 0.1);
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.97)) this.landed(proj, player, this.tipPos(proj, 0.35));
    }

    // Timber: the tree hits the ground - needles fly off it
    landed(proj, player, point) {
        if (!this.once(proj, 'landed')) return;
        const state = StickState.HeavySwing, n = 8, dmg = this.shareDamage(proj, state, this.ShedShare);
        sound(SoundID.Dig, point.X, point.Y, 1, -0.6, 0.1);
        sound(SoundID.Item70, point.X, point.Y, 0.7, -0.3, 0.1);
        for (let i = 0; i < n; i++) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.1, 0.5)), a = -Math.PI / 2 + Rand.NextFloat(-1.1, 1.1);
            this.needle(proj, p.X, p.Y, a, Rand.NextFloat(8, 12), dmg, 0.9);
        }
        for (let i = 0; i < 18; i++) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.3, 0.5));
            this.dustAt(p.X, p.Y, i % 3 ? SNOW : PINE, Rand.NextFloat(-3, 3), Rand.NextFloat(-5, -1), 1.4, false);
        }
    }
    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && this.progress(proj) > 0.6) this.landed(proj, player, point);
        if (state === StickState.Swing && this.variant() === V.Chop) {
            sound(SoundID.Dig, point.X, point.Y, 0.7, 0.2, 0);
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, SNOW, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, -1), 1.1, false);
        }
    }

    // Ice Skater: glide with no friction while spinning
    OnSpinTick(proj, player, ticks) {
        let v = skate.get(player.whoAmI);
        if (ticks <= 1 || v === undefined) v = player.velocity.X;
        if (player.controlLeft) v -= 0.22;
        if (player.controlRight) v += 0.22;
        v = Math.max(-9, Math.min(9, v * 0.996));
        skate.set(player.whoAmI, v);
        player.velocity = Vector2.new(v, player.velocity.Y);
        const f = player.Bottom;
        if (Math.abs(v) > 1 && ticks % 2 === 0) this.dustAt(f.X - Math.sign(v) * 6, f.Y - 2, ICE, -v * 0.2, -0.5, 1.1);
        if (ticks % 3 === 0) { const a = this.tipPos(proj, 0.5); this.dustAt(a.X, a.Y, [RED, GOLD, GREEN][ticks / 3 % 3], 0, 0, 1); }
        this.light(player.Center.X, player.Center.Y, 0.45, 0.5, 0.3);
    }
    spinSound(player) { sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.6, 0.4, 0); }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        if (state === StickState.Spin || state === StickState.HeavySwing) buff(npc, BuffID.Frostburn2, 240);
        if (state === StickState.WideSwing) {
            buff(npc, BuffID.Frostburn2, 180);
            if (movable(npc)) buff(npc, BuffID.Slow, 180);
        }
        if (state !== StickState.HeavySwing && this.once(proj, 'tinsel' + npc.whoAmI + (state === StickState.Spin ? Math.floor(proj.ai.get_Item(1) / 30) : ''))) {
            const k = state === StickState.Stab && this.variant() === V.Star ? 2 : 1;
            const n = addMark(proj, npc, MARK.Tinsel, k, 0);
            sound(SoundID.Item35, point.X, point.Y, 0.45, 0.3 + n * 0.15, 0); // a little bell
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? PINE : SNOW, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    drawFront(proj, player, state, lightColor) {
        // three baubles on the little tree, the star on top
        const spots = [[0.40, -4], [0.40, 4], [0.36, 0]];
        const tick = Number(Main.GameUpdateCount);
        for (let i = 0; i < 3; i++) {
            const s = spots[i], p = this.tipPos(proj, s[0]), r = this.shaftAngle(proj, s[0]);
            const o = s[1] * proj.scale, sw = Math.sin(tick * 0.12 + i) * 0.8;
            const x = p.X - Math.sin(r) * o + sw, y = p.Y + Math.cos(r) * o + 2, c = BAUBLE[i];
            drawCentered('Bauble', x, y, tint(lightColor, c[0], c[1], c[2]), 0, proj.scale);
            drawGlow(x, y, 4, glow(c[0], c[1], c[2], 0.3));
        }
        const star = this.tipPos(proj, 0.5), pulse = 0.85 + 0.15 * Math.sin(tick * 0.15);
        const big = state === StickState.Stab && this.variant() === V.Star ? 2 : 1;
        drawGlow(star.X, star.Y, 7 * pulse * big, glow(255, 220, 90, 0.4 * big));
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigBauble = 0.35;        // ornament bursts (x that attack's hit)
    SigOrnament = 0.3;       // flung ornaments (x that attack's hit)
    SigNeedle = 0.2;         // pine needles (x that attack's hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter, aim = this.aimOf(proj);
        const fling = (n, k, spd, spread, a0) => {
            const h = this.tipPos(proj, 0.45);
            for (let i = 0; i < n; i++) {
                const a = a0 + (i - (n - 1) / 2) * spread;
                this.vanilla(proj, ProjectileID.OrnamentFriendly, h.X, h.Y, Math.cos(a) * spd, Math.sin(a) * spd - 2, this.shareDamage(proj, state, k), 3);
            }
        };
        if (state === StickState.Swing && v === V.Chop && cross(0.62)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'OrnamentBurstFX', h.X, h.Y, 0, 1, this.shareDamage(proj, state, this.SigBauble)); }
        if (state === StickState.Swing && v === V.Swat && cross(0.32)) fling(2, this.SigOrnament, 9, 0.35, aim);
        if (state === StickState.Stab && cross(0.35)) {
            const h = this.tipPos(proj, 0.5);
            for (let i = -1; i <= 1; i++) this.vanilla(proj, ProjectileID.PineNeedleFriendly, h.X, h.Y, Math.cos(aim + i * 0.18) * 13, Math.sin(aim + i * 0.18) * 13, this.shareDamage(proj, state, this.SigNeedle), 1);
        }
        if (state === StickState.WideSwing && cross(0.7)) fling(3, this.SigOrnament, 8, 0.4, aim - 0.3 * Math.cos(aim));
        if (state === StickState.HeavySwing && cross(0.97) && this.once(proj, 'felled')) {
            for (let i = 0; i < 4; i++) { const p = this.tipPos(proj, -0.2 + i * 0.22); this.fx(proj, 'OrnamentBurstFX', p.X, p.Y - 8, 0, 1.2, this.shareDamage(proj, state, 0.18)); }
            const h = this.tipPos(proj, 0.5);
            for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * 0.3; this.vanilla(proj, ProjectileID.PineNeedleFriendly, h.X, h.Y - 10, Math.cos(a) * 10, Math.sin(a) * 10, this.shareDamage(proj, state, 0.1), 1); }
            shake(proj, 6, 14);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 16 !== 8) return;
        const h = this.tipPos(proj, 0.45), c = player.MountedCenter, a = Math.atan2(h.Y - c.Y, h.X - c.X);
        this.vanilla(proj, ProjectileID.OrnamentFriendly, h.X, h.Y, Math.cos(a) * 8, Math.sin(a) * 8 - 2, this.shareDamage(proj, StickState.Spin, 0.45), 3);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state !== StickState.Spin && state !== StickState.HeavySwing && this.once(proj, 'bauble' + npc.whoAmI)) this.fx(proj, 'OrnamentBurstFX', point.X, point.Y, 0, 0.6);
    }
}
