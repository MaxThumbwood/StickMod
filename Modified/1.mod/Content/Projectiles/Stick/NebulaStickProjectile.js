import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, dust, now } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { aimTarget, nearestTo, hostileProjectiles } from './../../Sticks/StickTarget.js';
import { keys, seg, smooth, easeOut, easeIn, lerp, off, drawLine } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const NEBULA = 242, PURPLE = 27, PINK = 73;
const V = { Weave: 0, Pierce: 1, Lift: 2 };
const FORESIGHT_MAX = 3;

// ---- Precognition (per player): charges that see a hit coming. Read every tick by the item's HoldItem. ----
const foresight = new Map(); // player -> { n, until, dmg }
export const FORESIGHT_TIME = 600;
export function foresightOf(player) {
    const f = foresight.get(player.whoAmI);
    return f && now() < f.until && now() >= f.until - FORESIGHT_TIME ? f.n : 0;
}
function addForesight(player, dmg) {
    const n = Math.min(FORESIGHT_MAX, foresightOf(player) + 1);
    foresight.set(player.whoAmI, { n, until: now() + FORESIGHT_TIME, dmg });
    return n;
}
function overlaps(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah; }
// Called from the item every tick while it's held: if something is about to hit you, sidestep it and counter.
// Projectiles are checked where they are AND where they'll be in 3 ticks, so fast ones can't skip past.
export function foresee(player) {
    const f = foresight.get(player.whoAmI);
    if (!f || foresightOf(player) <= 0 || player.immune || player.dead) return;
    const pad = 8, px = player.position.X - pad, py = player.position.Y - pad, pw = player.width + pad * 2, ph = player.height + pad * 2;
    let threat = null, attacker = null;
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (!n || !n.active || n.friendly || n.damage <= 0 || n.life <= 0) continue;
        if (overlaps(px, py, pw, ph, n.position.X + n.velocity.X, n.position.Y + n.velocity.Y, n.width, n.height)) { threat = n; attacker = n; break; }
    }
    if (!threat) for (const i of hostileProjectiles(2)) {
        const p = Main.projectile[i];
        if (!p || !p.active || !p.hostile || p.damage <= 0) continue;
        const vx = p.velocity.X, vy = p.velocity.Y;
        for (let k = 0; k <= 3; k++) {
            if (overlaps(px, py, pw, ph, p.position.X + vx * k, p.position.Y + vy * k, p.width, p.height)) { threat = p; break; }
        }
        if (threat) break;
    }
    if (!threat) return;
    f.n--;
    try { player.SetImmuneTimeForAllTypes(50); } catch (e) { player.immune = true; player.immuneTime = 50; }
    const c = player.Center;
    sound(SoundID.Item8, c.X, c.Y, 1, 0.5, 0);
    for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        dust(c.X + Math.cos(a) * 18, c.Y + Math.sin(a) * 26, i % 2 ? NEBULA : PURPLE, Math.cos(a) * 3, Math.sin(a) * 3, 1.3);
    }
    if (!attacker) attacker = nearestTo(c.X, c.Y, 300);
    if (attacker && player.whoAmI === Main.myPlayer) {
        try { strikeNPC(player, attacker, f.dmg, 6, attacker.Center.X >= c.X ? 1 : -1); } catch (e) { }
        buff(attacker, BuffID.Confused, 240);
        const ax = attacker.Center.X, ay = attacker.Center.Y;
        for (let k = 0; k <= 10; k++) dust(c.X + (ax - c.X) * k / 10, c.Y + (ay - c.Y) * k / 10, NEBULA, 0, 0, 1.4);
        sound(SoundID.Item71, ax, ay, 0.8, 0.4, 0);
    }
}
// little visible reminder of the charges (the stick projectile only exists while attacking)
export function foresightDust(player) {
    const n = foresightOf(player);
    if (n <= 0 || Main.netMode === 2) return;
    const t = now(), c = player.Center;
    for (let i = 0; i < n; i++) if ((t + i * 7) % 8 === 0) {
        const a = t * 0.08 + i * Math.PI * 2 / n;
        dust(c.X + Math.cos(a) * 22, c.Y - 30 + Math.sin(a) * 6, NEBULA, 0, 0, 0.9);
    }
}

const crush = new Map(); // proj -> { x, y } where Mind Crush hammers

// Nebular Stick - 18 Nebula Fragments at the Ancient Manipulator. A violet stick with a nebula-brain crystal
// on top, wreathed in pink mist. A mind weapon: it often isn't in your hands at all.
//  Tap combo:
//    Weave  - an S-shaped cut that sways through the air.
//    Pierce - a quick thrust that leaves two afterimages a beat behind it.
//    Lift   - a rising cut: enemies it touches are LIFTED by telekinesis and held in the air (not bosses).
//  Wide "Telekinetic Sweep": you let go - the stick floats far out from you and sweeps the arc on its own,
//        turning over once, while you hold it with your mind.
//  Twirl "Mind's Eye": the stick floats above your head, slowly turning. Every full turn gives a PRECOGNITION
//        charge (up to 3, 10s): a charge sees the next hit coming, sidesteps it and counters the attacker.
//  Heavy "Mind Crush": the stick flies to the target and hammers it from above three times (Confused).
export class NebulaStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 690;
    WideDPSMult = 1.35;       // reach
    HeavyDPSMult = 1.65;     // three hammer blows
    SpinDPSMult = 1.0;       // (it's mostly for the charges)
    BaseKnockback = 5;
    SizeScale = 1.3;
    Bend = 0.4;
    HitThickness = 8;
    PhaseThroughWalls = true;

    Moves = [
        { s: StickState.Swing, v: V.Weave },
        { s: StickState.Stab, v: V.Pierce },
        { s: StickState.Swing, v: V.Lift },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 32;
    SwingTime = 18;
    WideTime = 30;
    HeavyTime = 54;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 10;
    BodyLean = 0.9; LungeSpeed = 2.5;
    HeavyHitFrom = 0.28;

    CounterShare = 1.2;      // precognition counter (x tap hit)
    Colors = [[150, 40, 200], [240, 110, 255], [255, 230, 255]];
    FlashPalette = 28;
    SmearK = 0.55;

    damageBonus(player, state, npc) { return state === StickState.HeavySwing ? 0.55 : 1; }
    smearK(proj, player, state) { return state === StickState.WideSwing || state === StickState.HeavySwing ? 0 : this.SmearK; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.4 - pull * 1.1), -5, 1);
        const h = this.tipPos(proj, 0.45);
        this.light(h.X, h.Y, 0.5, 0.2, 0.6);
        if (Rand.Next(0, 4) === 0) this.dustAt(h.X, h.Y, NEBULA, 0, -0.5, 1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter;
        if (state === StickState.Swing) {
            if (this.variant() === V.Lift) return { a: off(aim, dir, lerp(1.5, -1.9, easeOut(seg(t, 0.05, 0.8), 2))), d: -2, s: 1 };
            // S-curve: the arc sways out and back as it goes
            const u = seg(t, 0, 0.9);
            return { a: off(aim, dir, lerp(-1.3, 1.4, smooth(u)) + 0.45 * Math.sin(u * Math.PI * 2)), d: -4 + 6 * Math.sin(u * Math.PI), s: 1 };
        }
        if (state === StickState.WideSwing) {
            // floating free, far out, sweeping the arc and turning over once
            const u = smooth(seg(t, 0.05, 0.92)), a = off(aim, dir, lerp(-1.9, 1.9, u));
            const R = keys(t, [[0, 30], [0.15, 78], [0.85, 78], [1, 34]]);
            return { x: c.X + Math.cos(a) * R, y: c.Y + Math.sin(a) * R, a: a + dir * Math.PI * 2 * u, s: 1.1, along: 0 };
        }
        if (state === StickState.HeavySwing) {
            const m = crush.get(proj.whoAmI) ?? { x: c.X + Math.cos(aim) * 200, y: c.Y + Math.sin(aim) * 200 };
            const L = this.StickLength * this.SizeScale;
            if (t < 0.24) {
                // flies out, turning tip-down
                const k = easeOut(seg(t, 0, 0.24), 2);
                return { x: lerp(c.X, m.x, k), y: lerp(c.Y, m.y - L * 0.9, k), a: lerp(aim, Math.PI / 2, k), s: 1.1, along: 0 };
            }
            if (t < 0.9) {
                // three blows: rise, then slam down onto the target
                const u = (seg(t, 0.24, 0.9) * 3) % 1, h = u < 0.55 ? easeOut(u / 0.55, 2) : 1 - easeIn((u - 0.55) / 0.45, 3);
                return { x: m.x, y: m.y - L * 0.55 - h * 56, a: Math.PI / 2 + Math.sin(t * 40) * 0.03, s: 1.1, along: 0 };
            }
            const k = easeIn(seg(t, 0.9, 1), 2);
            return { x: lerp(m.x, c.X, k), y: lerp(m.y - L * 0.6, c.Y, k), a: lerp(Math.PI / 2, aim, k), s: 1.1, along: 0 };
        }
        return null;
    }
    // hands: one held out to the stick, one at your temple
    armPose(proj, player) {
        const state = this.stateOf(proj);
        if (state !== StickState.WideSwing && state !== StickState.HeavySwing && state !== StickState.Spin) return null;
        const m = this.tipPos(proj, 0), c = player.MountedCenter, a = Math.atan2(m.Y - c.Y, m.X - c.X) - Math.PI / 2;
        return { front: a, back: Math.PI - 0.6 * player.direction };
    }
    bodyForAttack(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing || state === StickState.HeavySwing) { this.animateBody(proj, player, -player.direction * 0.06); return; }
        super.bodyForAttack(proj, player, state, t, prevT);
    }
    ghostTrail(proj, state) { return false; }

    // floats above your head, turning slowly
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        return { x: c.X, y: c.Y - 52 + Math.sin(ticks * 0.08) * 4, a: -Math.PI / 2 + dir * ticks * 0.12, s: 1, along: 0, back: false };
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) {
            const m = aimTarget(proj, player, 560);
            crush.set(proj.whoAmI, { x: m.X, y: m.npc ? m.npc.position.Y + 4 : m.Y });
            sound(SoundID.Item8, player.Center.X, player.Center.Y, 1, -0.4, 0);
        }
        if (state === StickState.WideSwing) sound(SoundID.Item8, player.Center.X, player.Center.Y, 0.7, 0.2, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const m = this.tipPos(proj, 0);
        if (Rand.Next(0, 3) === 0) { const p = this.tipPos(proj, Rand.NextFloat(-0.4, 0.5)); this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? NEBULA : PINK, 0, 0, 0.9); }
        if (state === StickState.HeavySwing) {
            for (let k = 0; k < 3; k++) {
                const top = 0.24 + 0.22 * (k + 0.55), bottom = 0.24 + 0.22 * (k + 1) - 0.01;
                if (this.crossed(prevT, t, top)) this.resetHits(proj);
                if (this.crossed(prevT, t, bottom)) {
                    const tip = this.tipPos(proj, 0.5);
                    sound(SoundID.Item70, tip.X, tip.Y, 0.6, 0.2, 0);
                    for (let i = 0; i < 8; i++) this.dustAt(tip.X, tip.Y, i % 2 ? NEBULA : PURPLE, Rand.NextFloat(-4, 4), Rand.NextFloat(-3, 0), 1.3);
                }
            }
            this.light(m.X, m.Y, 0.5, 0.2, 0.6);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const turn = Math.round(Math.PI * 2 / 0.12);
        if (ticks % turn === 0) {
            const n = addForesight(player, this.shareDamage(proj, StickState.Swing, this.CounterShare));
            sound(SoundID.Item29, player.Center.X, player.Center.Y, 0.6, -0.2 + n * 0.2, 0);
            const c = player.MountedCenter;
            for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.dustAt(c.X + Math.cos(a) * 14, c.Y - 30 + Math.sin(a) * 6, NEBULA, Math.cos(a) * 2, Math.sin(a), 1.2); }
        }
        const m = this.tipPos(proj, 0);
        this.light(m.X, m.Y, 0.5, 0.2, 0.6);
        if (ticks % 4 === 0) this.dustAt(m.X + Rand.NextFloat(-20, 20), m.Y + Rand.NextFloat(-8, 8), PINK, 0, 0.5, 0.8);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        if (state === StickState.Swing && this.variant() === V.Lift) addMark(proj, npc, MARK.Lift, 1, 0);
        if (state === StickState.HeavySwing) buff(npc, BuffID.Confused, 180);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? NEBULA : PURPLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    cleanup(proj) { crush.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
        if (state === StickState.Stab && this.variant() === V.Pierce && tex) {
            // two afterimages a beat behind the thrust
            const t = this.progress(proj), aim = this.aimOf(proj), c = player.MountedCenter, dir = player.direction;
            for (let k = 1; k <= 2; k++) {
                const tt = Math.max(0, t - k * 0.12), d = -10 + this.stabMotion(tt) * this.StabReach - this.GripBack * proj.scale;
                const a = aim + dir * (k === 1 ? 0.12 : -0.12), L = this.StickLength * proj.scale;
                const mx = c.X + Math.cos(a) * (d + L / 2), my = c.Y + Math.sin(a) * (d + L / 2);
                drawFX(tex, mx, my, glow(240, 120, 255, 0.35 / k), a + Math.PI / 4, tex.Width / 2, tex.Height / 2, proj.scale, proj.scale);
            }
        }
        if (state === StickState.WideSwing || state === StickState.HeavySwing || state === StickState.Spin) {
            // the psychic thread from your head to the stick
            const c = player.MountedCenter, m = this.tipPos(proj, 0), tick = Number(Main.GameUpdateCount);
            drawLine(c.X, c.Y - 14, m.X, m.Y, glow(220, 100, 255, 0.25 + 0.1 * Math.sin(tick * 0.3)), 0.3);
            drawGlow(m.X, m.Y, 26 * proj.scale / this.SizeScale, glow(200, 80, 255, 0.25));
        }
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), brain = this.tipPos(proj, 0.42), pulse = 0.85 + 0.15 * Math.sin(tick * 0.18);
        drawGlow(brain.X, brain.Y, 9 * pulse, glow(255, 120, 230, 0.45));
        if (state === StickState.Spin) {
            const eye = fxTexture('Eye'), c = player.MountedCenter, n = foresightOf(player);
            if (eye) drawFX(eye, c.X, c.Y - 82, glow(230, 140, 255, 0.35 + 0.15 * n), 0, 32, 20, 0.35, 0.35 * (0.6 + 0.4 * Math.abs(Math.sin(tick * 0.05))));
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigMist = 0.2;           // nebula mist flames (x that attack's hit)
    SigBlaze = 0.4;          // the Nebula Blaze loosed by Pierce (x stab hit)
    SigMind = 0.3;           // each Mind Crush blow's psychic burst (x heavy hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter;
        const mist = (k) => {
            const h = this.tipPos(proj, 0.45), a = Math.atan2(h.Y - c.Y, h.X - c.X);
            this.fx(proj, 'NebulaFlameFX', h.X, h.Y, a, 1.1, this.shareDamage(proj, state, k));
            const i = this.fx(proj, 'NebulaFlameFX', h.X, h.Y, a, 1.1, 0);
            if (i >= 0) Main.projectile[i].velocity = Vector2.new(Math.cos(a) * 3, Math.sin(a) * 3);
        };
        if (state === StickState.Swing && v === V.Weave && (cross(0.3) || cross(0.65))) mist(this.SigMist);
        if (state === StickState.Stab && cross(0.35) && this.once(proj, 'blaze')) {
            const m = this.targetOf(proj, player, 640), h = this.tipPos(proj, 0.5), a = Math.atan2(m.Y - h.Y, m.X - h.X);
            this.vanilla(proj, ProjectileID.NebulaBlaze1, h.X, h.Y, Math.cos(a) * 11, Math.sin(a) * 11, this.shareDamage(proj, state, this.SigBlaze), 3);
            sound(SoundID.Item117, h.X, h.Y, 0.6, 0.3, 0);
        }
        if (state === StickState.WideSwing && (cross(0.25) || cross(0.45) || cross(0.65) || cross(0.85))) mist(this.SigMist);
        if (state === StickState.HeavySwing) for (const b of [0.46, 0.68, 0.9]) if (cross(b)) {
            const h = this.tipPos(proj, 0.5);
            this.fx(proj, 'NebulaMindFX', h.X, h.Y, 0, b === 0.9 ? 1.5 : 1.05, this.shareDamage(proj, state, this.SigMind));
            shake(proj, b === 0.9 ? 5 : 3, 10);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 30 !== 15) return;
        const h = this.tipPos(proj, 0.4);
        this.fx(proj, 'NebulaMindFX', h.X, h.Y, 0, 0.8);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Swing && this.variant(proj) === V.Lift && this.once(proj, 'lift' + npc.whoAmI))
            this.fx(proj, 'NebulaMindFX', npc.Center.X, npc.Center.Y, 0, 0.9, 0, false, npc);
    }
}
