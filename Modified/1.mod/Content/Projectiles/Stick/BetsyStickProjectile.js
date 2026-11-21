import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, now, npcsNear, alive } from './../../Sticks/StickKit.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, rel } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const FIRE = 6, EMBER = 174, SCALE = 60;
const V = { Claw: 0, Rip: 1, Tail: 2 };
const grabbed = new Map(); // proj -> npc index (Jaws)
const glide = new Map();   // player -> glide until tick (Wingbeat)
export function gliding(player) { const t = glide.get(player.whoAmI); return t !== undefined && now() < t && now() >= t - 200; }

// Dragonbreath Stick - dropped by Betsy (25%). A dark-red scaled stick topped with Betsy's horned head.
//  Tap combo:
//    Claw Rake - three quick zig-zag rakes in one move (three hits).
//    Scale Rip - a heavy tearing cut down that rips armour away: Betsy's Curse.
//    Tail Lash - a rising backhand like a tail sweep, with huge knockback.
//  Wide "Wingbeat": you beat upward into the air while the stick sweeps down under you, then GLIDE on
//        dragon wings for a moment (slow fall).
//  Twirl "Fire Pinwheel": the head spins in front of you breathing fire the whole time - a spiral of
//        flame pours out of it (Hellfire).
//  Heavy "Jaws": you lunge and the head BITES the first enemy (not bosses), swings it over your head and
//        slams it into the ground behind you - the slam also hurts what's near it. Bosses just get bitten
//        (Betsy's Curse).
export class BetsyStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 370;
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.75;      // bite + slam
    SpinDPSMult = 1.0;      // + flames
    BaseKnockback = 6;
    KnockbackMult = { 1: 0.7, 2: 1, 3: 1.35, 4: 0.5, 5: 1.5 };
    SizeScale = 1.25;
    Bend = 0.45;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Claw },
        { s: StickState.Swing, v: V.Rip },
        { s: StickState.Swing, v: V.Tail },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    SwingTime = 18;
    WideTime = 30;
    HeavyTime = 46;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1.1; LungeSpeed = 2.5;

    FlameShare = 0.5;       // each flame puff (x twirl hit)
    SlamShare = 1.1;        // the slam on the bitten enemy (x heavy hit)
    SplashShare = 0.5;      // others near the slam
    Colors = [[160, 30, 20], [255, 110, 40], [255, 230, 170]];
    FlashPalette = 17;

    damageBonus(player, state, npc) {
        if (state === StickState.Swing && this.variant() === V.Claw) return 0.5;
        if (state === StickState.HeavySwing) return 0.6;
        return 1;
    }
    knockbackFor(state) {
        const k = super.knockbackFor(state);
        return state === StickState.Swing && this.variant() === V.Tail ? k * 2 : k;
    }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.45 - pull * 1.1), -5, 1);
        const h = this.tipPos(proj, 0.46);
        this.light(h.X, h.Y, 0.7, 0.3, 0.1);
        if (Rand.Next(0, 4) === 0) this.dustAt(h.X, h.Y, FIRE, 0, -1, 1.1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Swing) {
            const v = this.variant();
            if (v === V.Claw) {
                // three rakes: down-up-down zig-zags drifting forward
                const u = seg(t, 0, 0.9) * 3, f = u % 1, z = (Math.floor(u) % 2 === 0 ? f : 1 - f);
                return { a: off(aim, dir, lerp(-0.75, 0.75, smooth(z)) + 0.2 * seg(t, 0, 1)), d: -4 + 8 * Math.sin(f * Math.PI), s: 0.95 };
            }
            if (v === V.Rip) return { a: off(aim, dir, keys(t, [[0, -1.6], [0.2, -2.0], [0.7, 1.55], [1, 1.6]], (x) => easeIn(x, 1.8))), d: keys(t, [[0, -6], [0.7, 4]]), s: 1.05 };
            return { a: off(aim, dir, lerp(1.7, -1.7, easeOut(seg(t, 0.05, 0.8), 3))), d: -4, s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // the stick beats down under you as you rise
            return { a: off(aim, dir, keys(t, [[0, -2.2], [0.15, -2.5], [0.7, 2.3], [1, 2.4]], (x) => easeIn(x, 1.5))), d: -4, s: 1.15 };
        }
        if (state === StickState.HeavySwing) {
            const g = grabbed.has(proj.whoAmI);
            if (t < 0.3) return { a: aim, d: keys(t, [[0, -8], [0.12, -18], [0.28, 42], [0.3, 40]]), s: 1.05 };
            // over your head and down behind you
            const u = seg(t, 0.3, 0.8), start = Math.atan2(Math.sin(aim), Math.cos(aim) * dir); // aim in the facing frame
            const r = lerp(start, -Math.PI - 0.45, easeIn(u, g ? 1.6 : 1.3)); // up through the top, down behind
            return { a: rel(dir, r), d: keys(t, [[0.3, 34], [0.55, 8], [0.8, 10], [1, 4]]), s: 1.05 };
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.HeavySwing) return player.direction * keys(t, [[0, 0], [0.28, 0.25], [0.55, -0.1], [0.8, -0.35], [1, -0.1]]);
        return null;
    }
    bodyForAttack(proj, player, state, t, prevT) {
        if (state === StickState.HeavySwing) return;
        super.bodyForAttack(proj, player, state, t, prevT);
    }

    // a pinwheel held out in front of your chest
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        return { x: c.X + dir * 20, y: c.Y - 2, a: proj.ai.get_Item(2) + dir * ticks * 0.42, s: 1, along: 0, back: false };
    }
    armPose(proj, player) {
        if (this.stateOf(proj) !== StickState.Spin) return null;
        const a = (player.direction > 0 ? 0 : Math.PI) - Math.PI / 2;
        return { front: a, back: a + 0.3 * player.direction };
    }
    spinSound(player) { sound(SoundID.DD2_BetsyFlameBreath, player.Center.X, player.Center.Y, 0.25, 0.3, 0); }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        grabbed.delete(proj.whoAmI);
        if (state === StickState.WideSwing) sound(SoundID.DD2_BetsyWindAttack, player.Center.X, player.Center.Y, 0.7, 0.2, 0);
        if (state === StickState.HeavySwing) sound(SoundID.DD2_BetsyScream, player.Center.X, player.Center.Y, 0.35, 0.3, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const dir = player.direction;
        if (state === StickState.Swing && this.variant() === V.Claw) {
            for (const x of [1 / 3 * 0.9, 2 / 3 * 0.9]) if (this.crossed(prevT, t, x)) { this.resetHits(proj); sound(SoundID.Item1, player.Center.X, player.Center.Y, 0.6, 0.4, 0.1); }
        }
        if (state === StickState.WideSwing) {
            if (this.crossed(prevT, t, 0.1)) {
                player.velocity = Vector2.new(player.velocity.X, -8 * player.gravDir);
                player.fallStart = Math.floor(player.position.Y / 16);
            }
            if (this.crossed(prevT, t, 0.9)) glide.set(player.whoAmI, now() + 80);
        }
        if (state === StickState.HeavySwing) {
            if (this.crossed(prevT, t, 0.12)) this.lunge(player, 7);
            const i = grabbed.get(proj.whoAmI);
            if (i !== undefined) {
                const n = Main.npc[i];
                if (!alive(n)) grabbed.delete(proj.whoAmI);
                else if (t < 0.8) {
                    const jaw = this.tipPos(proj, 0.5);
                    n.velocity = Vector2.new(0, 0);
                    n.position = Vector2.new(jaw.X - n.width / 2, jaw.Y - n.height / 2);
                    n.netUpdate = true;
                }
            }
            if (this.crossed(prevT, t, 0.8)) this.slam(proj, player);
        }
        if (Rand.Next(0, 3) === 0) { const p = this.tipPos(proj, 0.46); this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? FIRE : EMBER, 0, -0.5, 1); }
    }

    slam(proj, player) {
        const i = grabbed.get(proj.whoAmI), at = this.tipPos(proj, 0.5), state = StickState.HeavySwing;
        sound(SoundID.Item14, at.X, at.Y, 0.5, -0.2, 0);
        sound(SoundID.Dig, at.X, at.Y, 1, -0.5, 0);
        for (let k = 0; k < 16; k++) this.dustAt(at.X, at.Y, k % 2 ? FIRE : 31, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, -1), 1.4, false);
        if (i === undefined || proj.owner !== Main.myPlayer) return;
        const n = Main.npc[i];
        grabbed.delete(proj.whoAmI);
        if (alive(n)) {
            try { strikeNPC(player, n, this.shareDamage(proj, state, this.SlamShare), 6, n.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            n.velocity = Vector2.new(0, 8);
            buff(n, BuffID.BetsysCurse, 300);
        }
        for (const o of npcsNear(at.X, at.Y, 64)) {
            if (o.whoAmI === i) continue;
            try { strikeNPC(player, o, this.shareDamage(proj, state, this.SplashShare), 7, o.Center.X >= at.X ? 1 : -1); } catch (e) { }
        }
    }

    OnSpinTick(proj, player, ticks) {
        if (ticks % 2 === 0) {
            const tip = this.tipPos(proj, 0.5), a = this.shaftAngle(proj, 0.45), sp = 4.5;
            this.shoot(proj, 'DragonFlame', tip.X, tip.Y, Math.cos(a) * sp, Math.sin(a) * sp, this.shareDamage(proj, StickState.Spin, this.FlameShare), 1, 0, 0, 0);
        }
        this.light(player.Center.X, player.Center.Y, 0.8, 0.35, 0.1);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant();
        if (state === StickState.Swing && v === V.Rip) {
            buff(npc, BuffID.BetsysCurse, 300);
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, SCALE, Rand.NextFloat(-3, 3), Rand.NextFloat(-1, 3), 1.1, false);
        }
        if (state === StickState.HeavySwing && this.progress(proj) < 0.4 && !grabbed.has(proj.whoAmI) && this.once(proj, 'bite')) {
            sound(SoundID.NPCHit18, point.X, point.Y, 0.8, -0.2, 0);
            buff(npc, BuffID.BetsysCurse, 300);
            if (movable(npc)) grabbed.set(proj.whoAmI, npc.whoAmI);
        }
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? FIRE : EMBER, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.2);
    }

    cleanup(proj) { grabbed.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.WideSwing && !gliding(player)) return;
        // dragon wings on your back
        const wing = fxTexture('Crescent'), c = player.MountedCenter, dir = player.direction;
        if (!wing) return;
        const flap = state === StickState.WideSwing ? Math.sin(this.progress(proj) * Math.PI * 2) * 0.6 : Math.sin(now() * 0.25) * 0.25;
        for (const s of [1, -1]) {
            const a = -Math.PI / 2 - dir * (0.7 + flap) * s * 0.6 - dir * 0.6;
            drawFX(wing, c.X - dir * 6, c.Y - 4, glow(200, 60, 30, 0.55), a, 24, 44, 0.55, 0.85, false, dir < 0);
        }
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), head = this.tipPos(proj, 0.46), pulse = 0.85 + 0.15 * Math.sin(tick * 0.3);
        drawGlow(head.X, head.Y, 8 * pulse, glow(255, 110, 30, 0.4));
        if (grabbed.has(proj.whoAmI)) drawGlow(head.X, head.Y, 16, glow(255, 80, 20, 0.35));
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigRake = 0.22;          // each claw rake (x claw hit)
    SigBreath = 0.35;        // flame breath (x that attack's hit)
    SigQuake = 0.5;          // the slam's fire explosion (x heavy hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter, aim = this.aimOf(proj), dir = this.facing(proj);
        if (state === StickState.Swing && v === V.Claw) for (const r of [0.3, 0.6, 0.9]) if (cross(r)) {
            const h = this.tipPos(proj, 0.4);
            this.fx(proj, 'BetsyClawFX', h.X, h.Y, aim + Rand.NextFloat(-0.4, 0.4), 0.9, this.shareDamage(proj, state, this.SigRake), r === 0.6);
        }
        if (state === StickState.Swing && v === V.Rip && cross(0.55)) {
            const p = this.outward(proj, player, 50);
            this.fx(proj, 'BetsyClawFX', p.x, p.y, aim, 1.5, this.shareDamage(proj, state, this.SigRake * 2));
        }
        if (state === StickState.Swing && v === V.Tail && cross(0.4)) {
            const h = this.tipPos(proj, 0.45);
            this.fx(proj, 'BetsyBreathFX', h.X, h.Y, aim, 0.7, this.shareDamage(proj, state, this.SigBreath));
        }
        if (state === StickState.WideSwing && cross(0.5)) {
            this.fx(proj, 'BetsyBreathFX', c.X, c.Y + 10, Math.PI / 2, 1.1, this.shareDamage(proj, state, this.SigBreath));
            sound(SoundID.Item34, c.X, c.Y, 0.8, -0.2, 0);
        }
        if (state === StickState.HeavySwing) {
            if (cross(0.28)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'BetsyClawFX', h.X, h.Y, aim, 1.3); }
            if (cross(0.8) && this.once(proj, 'quake')) {
                const h = this.tipPos(proj, 0.45), y = this.floorUnder(h.X, h.Y - 20, 120);
                this.vanilla(proj, ProjectileID.DD2ExplosiveTrapT3Explosion, h.X, y - 30, 0, 0, this.shareDamage(proj, state, this.SigQuake), 8);
                this.fx(proj, 'BetsyBreathFX', h.X, y - 10, 0, 1, this.shareDamage(proj, state, 0.2));
                this.fx(proj, 'BetsyBreathFX', h.X, y - 10, Math.PI, 1, this.shareDamage(proj, state, 0.2));
                shake(proj, 7, 16);
            }
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 10 !== 5) return;
        const h = this.tipPos(proj, 0.45), c = player.MountedCenter, a = Math.atan2(h.Y - c.Y, h.X - c.X);
        this.fx(proj, 'BetsyBreathFX', h.X, h.Y, a, 0.6, this.shareDamage(proj, StickState.Spin, 0.3));
    }
}
