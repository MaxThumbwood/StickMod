import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { KitStick, now, sound, tint, drawCentered, alive } from './../../Sticks/StickKit.js';
import { hostileProjectiles } from './../../Sticks/StickTarget.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, rel, jitter } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const BEETLE = 62, CHITIN = 27;
const V = { Horn: 0, Gore: 1, Back: 2 };
const WIND = 0.55, SLAM = 0.68;            // Shell Breaker timing
const carry = new Map();                   // proj -> npc index (Gore)
const wall = new Map();                    // player -> last Carapace Wall tick
export function walling(player) { const t = wall.get(player.whoAmI); return t !== undefined && now() - t <= 2 && now() >= t; }

// Beetle Stick - crafted from Beetle Husks and Chlorophyte. A purple chitin stick with a great beetle horn.
//  Tap combo:
//    Horn Jab   - a short, hard jab with the horn.
//    Gore       - you charge in low and hook upward: the first enemy it catches rides on the horn and is
//                 tossed over you (not bosses).
//    Back Bash  - without turning, you ram the butt of the stick into whatever is behind you.
//  Wide "Carapace Wall": you plant the stick upright in front of you as a chitin wall and shove forward.
//        Hostile projectiles that hit the wall are turned around (they become yours). +25% damage reduction.
//  Twirl "Beetle Flight": the stick whirs over your head like beetle wings - hold Jump / Up to rise,
//        otherwise you sink slowly; steer left / right.
//  Heavy "Shell Breaker": a long, shaking wind-up, then a crushing overhead blow that CRACKS the shell
//        (+20% damage from stick hits for 5s).
export class BeetleStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 370;
    WideDPSMult = 1.15;       // (defensive)
    HeavyDPSMult = 1.9;     // slow, + crack
    SpinDPSMult = 1.0;      // (mobility)
    BaseKnockback = 7;
    SizeScale = 1.3;
    Bend = 0.25;
    HitThickness = 8;

    Moves = [
        { s: StickState.Stab, v: V.Horn },
        { s: StickState.Swing, v: V.Gore },
        { s: StickState.Stab, v: V.Back },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 30;
    SwingTime = 24;
    WideTime = 34;
    HeavyTime = 62;
    StabRecovery = 7; SwingRecovery = 9; WideRecovery = 10; HeavyRecovery = 18;
    BodyLean = 1.2; LungeSpeed = 3;
    HeavyHitFrom = WIND;
    SmearK = 0.45;

    Colors = [[90, 40, 140], [170, 110, 230], [240, 220, 255]];
    FlashPalette = 20;

    smearK(proj, player, state) {
        if (state === StickState.Swing) return 0.6;
        if (state === StickState.HeavySwing) return this.progress(proj) > WIND ? 1 : 0;
        return 0;
    }
    damageBonus(player, state, npc) { return state === StickState.WideSwing ? 0.85 : 1; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        // horn lowered like a charging beetle
        this.place(proj, player, off(aim, player.direction, 0.35 + pull * 0.25), -6 - pull * 4, 1);
        if (Rand.Next(0, 6) === 0) { const h = this.tipPos(proj, 0.45); this.dustAt(h.X, h.Y, BEETLE, 0, 0, 0.9); }
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter, v = this.variant();
        if (state === StickState.Stab && v === V.Horn) {
            // short, hard, with a jolt on impact
            const d = keys(t, [[0, -10], [0.3, 22], [0.45, 18], [1, 4]], easeOut);
            return { a: off(aim, dir, 0.05 + (t > 0.3 && t < 0.5 ? jitter(t, 120, 0.05) : 0)), d, s: 1 };
        }
        if (state === StickState.Stab && v === V.Back) {
            // the stick slides back through your hands: the butt rams behind you
            return { a: off(aim, dir, 0.18), d: keys(t, [[0, -2], [0.12, 4], [0.38, -40], [0.55, -36], [1, -6]], easeOut), s: 1 };
        }
        if (state === StickState.Swing && v === V.Gore) {
            // low charge, then hook up and over
            const a = keys(t, [[0, 0.85], [0.35, 0.65], [0.8, -1.9], [1, -2.0]], (x) => easeIn(x, 1.6));
            return { a: off(aim, dir, a), d: keys(t, [[0, -2], [0.35, 10], [1, 0]]), s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // the stick stood upright in front of you, shoved forward
            const push = keys(t, [[0, 6], [0.2, 16], [0.45, 30], [0.8, 34], [1, 14]]);
            const tilt = keys(t, [[0, -0.5], [0.2, 0], [0.8, 0.05], [1, 0.6]]);
            return { x: c.X + dir * push, y: c.Y - 2, a: -Math.PI / 2 + dir * tilt, s: 1.05, along: 0 };
        }
        if (state === StickState.HeavySwing) {
            if (t < WIND) {
                // heaved up and back, trembling more and more
                const u = smooth(seg(t, 0, 0.3)), sh = seg(t, 0.2, WIND);
                return { a: rel(dir, lerp(0.4, -Math.PI / 2 - 0.9, u)) + jitter(t, 160, 0.07 * sh), d: lerp(-4, -8, u) + jitter(t, 210, 1.5 * sh), s: 1 + 0.1 * sh };
            }
            if (t < SLAM) {
                const u = easeIn(seg(t, WIND, SLAM), 2.5);
                return { a: rel(dir, lerp(-Math.PI / 2 - 0.9, 0.95, u)), d: lerp(-8, 2, u), s: 1.15 };
            }
            return { a: rel(dir, 0.95 + jitter(t, 90, 0.04 * (1 - seg(t, SLAM, 0.85)))), d: 2, s: lerp(1.15, 1, seg(t, SLAM, 1)) };
        }
        return null;
    }
    armPose(proj, player) {
        if (this.stateOf(proj) === StickState.WideSwing) {
            const d = player.direction;
            return { front: -d * Math.PI / 2 + d * 0.15, back: -d * Math.PI / 2 - d * 0.2 }; // both hands braced on the wall
        }
        if (this.stateOf(proj) === StickState.Spin) {
            const d = player.direction;
            return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.95 }; // holding the rotor overhead
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction, v = this.variant(proj);
        if (state === StickState.Stab && v === V.Back) return -dir * 0.22 * Math.sin(Math.PI * seg(t, 0.1, 0.8));
        if (state === StickState.Swing && v === V.Gore) return dir * keys(t, [[0, 0.1], [0.35, 0.35], [0.8, -0.2], [1, 0]]);
        if (state === StickState.WideSwing) return dir * 0.25 * Math.sin(Math.PI * seg(t, 0.1, 0.9));
        if (state === StickState.HeavySwing) return dir * keys(t, [[0, 0], [0.3, -0.25], [WIND, -0.3], [SLAM, 0.4], [1, 0]]);
        if (state === StickState.Spin) return Math.max(-0.3, Math.min(0.3, player.velocity.X * 0.04));
        return null;
    }
    // Back Bash rams backwards instead of lunging forwards
    lunge(player, speed) {
        const p = this._proj;
        if (p && this.stateOf(p) === StickState.Stab && this.variant(p) === V.Back) {
            const vx = player.velocity.X;
            if (Math.abs(vx) < 5) player.velocity = Vector2.new(vx - player.direction * speed * 0.6, player.velocity.Y);
            return;
        }
        super.lunge(player, speed);
    }
    ghostTrail(proj, state) { return state === StickState.HeavySwing && this.progress(proj) > WIND; }

    // Beetle Flight: a rotor over your head (seen from the side: its length flickers as it turns)
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, ph = ticks * 0.7;
        const s = 0.35 + 0.65 * Math.abs(Math.cos(ph));
        return { x: c.X, y: c.Y - 30, a: Math.cos(ph) >= 0 ? 0 : Math.PI, s, along: 0, back: Math.sin(ph) < 0 };
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        carry.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.Swing && v === V.Gore && proj.owner === Main.myPlayer) {
            const vx = player.velocity.X;
            if (Math.abs(vx) < 7) player.velocity = Vector2.new(vx + player.direction * 6, player.velocity.Y);
            sound(SoundID.Item1, c.X, c.Y, 0.9, -0.3, 0);
        }
        if (state === StickState.WideSwing) sound(SoundID.NPCHit4, c.X, c.Y, 0.7, -0.5, 0.1);
        if (state === StickState.HeavySwing) sound(SoundID.Item45, c.X, c.Y, 0.6, -0.8, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const dir = player.direction;
        if (Rand.Next(0, 4) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? BEETLE : CHITIN, 0, 0, 1);
        }
        if (state === StickState.Swing && this.variant() === V.Gore) this.carryTick(proj, player, t);
        if (state === StickState.WideSwing) {
            wall.set(player.whoAmI, now());
            if (proj.owner === Main.myPlayer && t > 0.15 && t < 0.85) {
                const vx = player.velocity.X;
                player.velocity = Vector2.new(lerp(vx, dir * 2.5, 0.2), player.velocity.Y);
                this.reflect(proj, player);
            }
        }
        if (state === StickState.HeavySwing) {
            const head = this.tipPos(proj, 0.45);
            if (t < WIND) {
                // power gathers into the horn
                const k = seg(t, 0.1, WIND);
                this.light(head.X, head.Y, 0.4 * k, 0.2 * k, 0.6 * k);
                if (Rand.NextFloat(0, 1) < k) {
                    const a = Rand.NextFloat(0, Math.PI * 2);
                    this.dustAt(head.X + Math.cos(a) * 26, head.Y + Math.sin(a) * 26, BEETLE, -Math.cos(a) * 2.5, -Math.sin(a) * 2.5, 1.1);
                }
                if (this.crossed(prevT, t, 0.3)) sound(SoundID.Item15, head.X, head.Y, 0.6, -0.5, 0);
            }
            if (this.crossed(prevT, t, WIND)) sound(SoundID.Item71, head.X, head.Y, 1, -0.4, 0);
        }
    }

    carryTick(proj, player, t) {
        if (proj.owner !== Main.myPlayer) return;
        const i = carry.get(proj.whoAmI);
        if (i === undefined) return;
        const n = Main.npc[i];
        if (!alive(n)) { carry.delete(proj.whoAmI); return; }
        const tip = this.tipPos(proj, 0.45);
        if (t < 0.85) {
            n.position = Vector2.new(tip.X - n.width / 2, tip.Y - n.height / 2);
            n.velocity = Vector2.new(0, 0);
        } else {
            n.velocity = Vector2.new(-player.direction * 4, -8);
            carry.delete(proj.whoAmI);
            sound(SoundID.Item1, tip.X, tip.Y, 0.8, -0.5, 0);
        }
        n.netUpdate = true;
    }

    // Carapace Wall: turns hostile projectiles around
    reflect(proj, player) {
        const pts = this.shapePoints(proj), r = this.hitRadius(proj) + 8;
        for (const i of hostileProjectiles(2)) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile || p.damage <= 0) continue;
            if (!polylineHitsRect(pts, r, p.position.X, p.position.Y, p.width, p.height)) continue;
            const x = p.Center.X, y = p.Center.Y;
            try {
                p.hostile = false;
                p.friendly = true;
                const v = p.velocity, sp = Math.max(6, Math.hypot(v.X, v.Y)) * 1.2;
                const a = Math.atan2(y - player.Center.Y, x - player.Center.X);
                p.velocity = Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
                p.damage = Math.max(p.damage * 2, Math.round(proj.damage * 0.5));
                p.netUpdate = true;
            } catch (e) { continue; }
            sound(SoundID.Item150, x, y, 0.8, 0.3, 0.1);
            for (let k = 0; k < 8; k++) this.dustAt(x, y, BEETLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        }
    }

    // Beetle Flight: rise while Jump / Up is held, otherwise sink slowly
    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        if (ticks % 4 === 0) sound(SoundID.Item32, c.X, c.Y, 0.35, 0.4, 0);
        if (ticks % 3 === 0) this.dustAt(c.X + Rand.NextFloat(-30, 30), c.Y - 30, BEETLE, 0, 1.5, 0.9);
        this.light(c.X, c.Y - 20, 0.3, 0.15, 0.45);
        if (proj.owner !== Main.myPlayer) return;
        const up = player.controlJump || player.controlUp;
        const ix = (player.controlRight ? 1 : 0) - (player.controlLeft ? 1 : 0);
        const g = player.gravity ?? 0.4, vy = player.velocity.Y * player.gravDir;
        const want = up ? -4.5 : 1.6;
        const nvy = (lerp(vy, want, up ? 0.12 : 0.2) - g) * player.gravDir;
        player.velocity = Vector2.new(lerp(player.velocity.X, ix * 5, 0.1), nvy);
        player.fallStart = Math.floor(player.position.Y / 16);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant();
        if (state === StickState.Swing && v === V.Gore && !carry.has(proj.whoAmI) && movable(npc) && this.progress(proj) < 0.7) {
            carry.set(proj.whoAmI, npc.whoAmI);
            sound(SoundID.NPCHit2, point.X, point.Y, 0.8, -0.2, 0);
        }
        if (state === StickState.Stab && v === V.Back) sound(SoundID.Item10, point.X, point.Y, 0.7, -0.5, 0);
        if (state === StickState.HeavySwing) {
            addMark(proj, npc, MARK.Crack, 1, 0);
            sound(SoundID.NPCHit2, point.X, point.Y, 1, -0.6, 0);
            sound(SoundID.Item70, point.X, point.Y, 0.8, -0.3, 0);
            for (let i = 0; i < 14; i++) this.dustAt(point.X, point.Y, CHITIN, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 1), 1.4, false);
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? CHITIN : BEETLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    OnGroundHit(proj, player, state, point) {
        if (state !== StickState.HeavySwing) return;
        sound(SoundID.Item14, point.X, point.Y, 0.8, -0.4, 0);
        for (let i = 0; i < 18; i++) this.dustAt(point.X + Rand.NextFloat(-30, 30), point.Y, i % 3 ? CHITIN : BEETLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-5, -1), 1.3, false);
    }

    cleanup(proj) { carry.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        if (state === StickState.Spin) {
            // beetle wings buzzing on your back
            const c = player.MountedCenter, tick = Number(Main.GameUpdateCount), d = player.direction;
            for (const s of [-1, 1]) {
                const flap = Math.sin(tick * 1.3 + (s > 0 ? 0 : 0.6)) * 0.5;
                drawCentered('Crescent', c.X - d * 8, c.Y - 4, glow(160, 110, 230, 0.3), -Math.PI / 2 - d * (0.7 + flap) * s, 0.5, s < 0);
            }
            // the rotor disc
            drawGlow(c.X, c.Y - 30, 34, glow(150, 90, 220, 0.12));
        }
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount);
        if (state === StickState.WideSwing) {
            // a chitin shell around the upright stick
            const mid = this.tipPos(proj, 0), t = this.progress(proj), k = Math.sin(Math.PI * seg(t, 0.05, 0.95));
            drawCentered('Hex', mid.X, mid.Y, glow(170, 110, 240, 0.35 * k), 0, 1.0 * proj.scale);
            drawGlow(mid.X, mid.Y, 36 * k, glow(120, 60, 200, 0.2 * k));
        }
        if (state === StickState.HeavySwing) {
            const t = this.progress(proj), head = this.tipPos(proj, 0.45);
            const k = t < WIND ? seg(t, 0.1, WIND) : 1 - seg(t, SLAM, 1);
            drawGlow(head.X, head.Y, 8 + 18 * k, glow(180, 110, 255, 0.5 * k));
            if (t < WIND) drawCentered('Ring', head.X, head.Y, glow(200, 150, 255, 0.4 * k), 0, 0.35 * (1.2 - k));
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigCrack = 0.3;          // chitin crack burst (x that attack's hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj);
        if (state === StickState.Stab && v === V.Back && cross(0.38)) { const b = this.tipPos(proj, -0.5); this.fx(proj, 'BeetleCrackFX', b.X, b.Y, 0, 0.9, this.shareDamage(proj, state, this.SigCrack)); }
        if (state === StickState.Swing && v === V.Gore && cross(0.62)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'BeetleCrackFX', h.X, h.Y, 0, 0.8); }
        if (state === StickState.WideSwing && cross(0.45)) { const m = this.tipPos(proj, 0); this.fx(proj, 'BeetleCrackFX', m.X, m.Y, 0, 1.3, this.shareDamage(proj, state, 0.4)); shake(proj, 2.5, 8); }
        if (state === StickState.HeavySwing && cross(SLAM) && this.once(proj, 'quake')) {
            const h = this.tipPos(proj, 0.45), y = this.floorUnder(h.X, h.Y - 16, 100), dir = this.facing(proj);
            for (let i = 0; i < 3; i++) this.fx(proj, 'BeetleCrackFX', h.X + dir * i * 46, y - 14, 0, 1.6 - i * 0.25, this.shareDamage(proj, state, 0.3));
            shake(proj, 8, 16);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 18 !== 9) return;
        const h = this.tipPos(proj, 0.45);
        this.fx(proj, 'BeetleCrackFX', h.X, h.Y, 0, 0.6, this.shareDamage(proj, StickState.Spin, 0.35));
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Stab && this.variant(proj) === V.Horn && this.once(proj, 'horn' + npc.whoAmI))
            this.fx(proj, 'BeetleCrackFX', point.X, point.Y, 0, 0.9, this.shareDamage(proj, state, this.SigCrack));
    }
}
