import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, npcsNear } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { spawnFlash, drawFX, fxTexture, drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, rel } from './../../Sticks/StickMoves.js';
import { triggerTraps, rearmTraps } from './LihzahrdTrap.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const LIHZ = 148, SPARK = 64, SMOKE = 31;
const V = { Tamp: 0, Prod: 1, Windmill: 2 };
const MAX_TRAPS = 3, CLANK = 8, SPEAR = 56;
const nextTrap = new Map(); // player -> next trap type (0 spear, 1 flame, 2 dart)
const plate = new Map();    // proj -> { x, y } where the stick lies (Pressure Plate)

// Trapwarden Stick - crafted at the Lihzahrd Furnace. A lihzahrd-brick stick whose head is a little
// spear-trap block bristling with spikes.
//  TRAPS: hitting the GROUND builds a lihzahrd trap there (up to 3, oldest crumbles), cycling
//    Spear Trap -> Flame Trap -> Super Dart Trap. Traps last 15s and fire by themselves at enemies.
//  Tap combo:
//    Tamp       - head down, you ram the stick into the floor twice like a tamping rod.
//    Spear Prod - a jab; the head's spear trap fires a spear out of the tip.
//    Windmill   - a full vertical windmill that crashes down in front of you.
//  Wide "Boulder Golf": a low backswing and a big golf swing that chips a rolling lihzahrd boulder forward.
//  Twirl "Ratchet": the stick turns in hard quarter-turn clanks like a ratchet; each clank re-arms your traps.
//  Heavy "Pressure Plate": you slap the stick flat on the floor and stomp on it - every trap fires at
//        double strength, a shockwave runs along the floor and a trap is built.
export class TrapwardenStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 365;
    WideDPSMult = 1.3;       // mostly the boulder
    HeavyDPSMult = 1.6;     // + traps
    SpinDPSMult = 1.0;       // + re-armed traps
    BaseKnockback = 7;
    SizeScale = 1.3;
    Bend = 0.15;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Tamp },
        { s: StickState.Stab, v: V.Prod },
        { s: StickState.Swing, v: V.Windmill },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 16; StabReach = 26;
    SwingTime = 24;
    WideTime = 36;
    HeavyTime = 50;
    StabRecovery = 7; SwingRecovery = 9; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1.2; LungeSpeed = 2.5;
    HeavyHitFrom = 0.12;
    SmearK = 0;

    BoulderShare = 1.5;      // the boulder (x wide hit)
    TrapShare = 0.45;        // each trap firing (x combo swing hit)
    WaveShare = 0.7;         // the plate shockwave (x heavy hit)
    Colors = [[150, 80, 20], [230, 160, 60], [255, 240, 180]];
    FlashPalette = 22;

    smearK(proj, player, state) { return state === StickState.Swing && this.variant(proj) === V.Windmill ? 0.8 : state === StickState.WideSwing ? 0.6 : 0; }
    damageBonus(player, state, npc) { return state === StickState.WideSwing ? 0.7 : 1; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        // resting on the shoulder, head behind
        this.place(proj, player, rel(player.direction, -Math.PI + 0.7 - pull * 0.3), -8, 1);
        if (Rand.Next(0, 6) === 0) { const h = this.tipPos(proj, 0.45); this.dustAt(h.X, h.Y, LIHZ, 0, 0, 1); }
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter, v = this.variant(), feet = player.position.Y + player.height;
        if (state === StickState.Swing && v === V.Tamp) {
            // head straight down in front, rammed into the floor twice
            const lift = keys(t, [[0, -34], [0.2, -30], [0.32, 8], [0.45, 4], [0.58, -24], [0.72, 10], [0.85, 6], [1, -12]], (x) => easeIn(x, 1.5));
            const x = c.X + dir * 22;
            return { x, y: feet + 4 + lift, a: Math.PI / 2 - dir * 0.12, s: 1, along: 0.5 };
        }
        if (state === StickState.Stab && v === V.Prod) {
            return { a: off(aim, dir, 0.04), d: keys(t, [[0, -8], [0.28, 16], [0.65, 14], [1, 2]], easeOut), s: 1 };
        }
        if (state === StickState.Swing && v === V.Windmill) {
            // one full vertical circle: down behind, up over the head, down in front into the floor
            const r = keys(t, [[0, Math.PI * 0.5], [0.15, Math.PI * 0.75], [0.85, Math.PI * 2 + 0.95], [1, Math.PI * 2 + 0.9]], (x) => easeIn(x, 1.4));
            return { a: rel(dir, r), d: -4, s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // golf: address the ball, slow backswing, fast swing through and a high follow-through
            const r = keys(t, [[0, 1.35], [0.12, 1.4], [0.45, Math.PI + 0.6], [0.52, Math.PI + 0.65], [0.72, 1.2], [0.9, -0.9], [1, -1.0]], (x) => smooth(x));
            return { a: rel(dir, r), d: -2, s: 1.1 };
        }
        if (state === StickState.HeavySwing) {
            const p = plate.get(proj.whoAmI) ?? { x: c.X + dir * 30, y: feet };
            if (t < 0.28) {
                // raised high, then slapped flat on the floor in front
                const u = easeIn(seg(t, 0.08, 0.28), 2);
                if (t < 0.08) return { a: rel(dir, -Math.PI / 2 - 0.6 * seg(t, 0, 0.08)), d: -4, s: 1 };
                return { x: lerp(c.X, p.x, u), y: lerp(c.Y - 30, p.y, u), a: rel(dir, lerp(-Math.PI / 2 - 0.6, 0, u)), s: 1.1, along: 0 };
            }
            // lying on the floor; jumps when you stomp
            const j = t > 0.62 ? Math.sin(Math.PI * seg(t, 0.62, 0.78)) * 10 : 0;
            if (t < 0.85) return { x: p.x, y: p.y - j, a: rel(dir, (t > 0.62 && t < 0.78 ? 0.08 : 0)), s: 1.1, along: 0 };
            const u = smooth(seg(t, 0.85, 1));
            return { x: lerp(p.x, c.X + dir * 10, u), y: lerp(p.y, c.Y, u), a: rel(dir, lerp(0, -1.0, u)), s: 1.1, along: lerp(0, -0.2, u) };
        }
        return null;
    }
    staffHits(proj, state) {
        if (state === StickState.HeavySwing) { const t = this.progress(proj); return t > 0.12 && t < 0.32; }
        if (state === StickState.WideSwing) return this.progress(proj) > 0.55;
        return true;
    }
    // the spear fired out of the head
    extraHitShapes(proj, state) {
        if (state !== StickState.Stab || this.variant(proj) !== V.Prod) return null;
        const e = this.spearOut(proj);
        if (e < 4) return null;
        const tip = this.tipPos(proj, 0.5), a = this.aimOf(proj);
        return [{ pts: [tip, { X: tip.X + Math.cos(a) * e, Y: tip.Y + Math.sin(a) * e }], r: 6 }];
    }
    spearOut(proj) { const t = this.progress(proj); return SPEAR * (t < 0.3 ? 0 : t < 0.4 ? seg(t, 0.3, 0.4) : 1 - seg(t, 0.55, 0.75)); }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction;
        if (state === StickState.Swing && this.variant(proj) === V.Tamp) return dir * keys(t, [[0, 0.1], [0.32, 0.3], [0.45, 0.2], [0.72, 0.32], [1, 0.05]]);
        if (state === StickState.WideSwing) return dir * keys(t, [[0, 0.15], [0.45, -0.2], [0.72, 0.15], [1, -0.15]]);
        if (state === StickState.HeavySwing) return dir * keys(t, [[0, 0], [0.28, 0.35], [0.5, 0.05], [0.62, 0.15], [1, 0]]);
        if (state === StickState.Spin) return dir * (Math.floor(proj.ai.get_Item(1) / CLANK) % 2 ? 0.08 : -0.04);
        return null;
    }
    ghostTrail(proj, state) { return false; }

    // Ratchet: stays still, then snaps a quarter turn - clank, clank, clank
    spinPose(proj, player, ticks, dir) {
        const k = Math.floor(ticks / CLANK), f = smooth(Math.min(1, (ticks % CLANK) / 3));
        const a = -Math.PI / 2 + dir * (k + f) * Math.PI / 2;
        const c = player.MountedCenter;
        return { x: c.X + dir * 12, y: c.Y - 2, a, s: 1, along: 0, back: false };
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        plate.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.HeavySwing) {
            let x = c.X + player.direction * 34, y = player.position.Y + player.height;
            for (let k = 0; k < 6 && !solidAt(x - 2, y + 1, 4, 4); k++) y += 8;
            plate.set(proj.whoAmI, { x, y: y - 3 });
            if (player.velocity.Y === 0) player.velocity = Vector2.new(player.velocity.X, -3 * player.gravDir);
        }
        if (state === StickState.WideSwing) sound(SoundID.Item1, c.X, c.Y, 0.5, -0.6, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const v = this.variant();
        if (Rand.Next(0, 5) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, LIHZ, 0, 0, 1);
        }
        if (state === StickState.Swing && v === V.Tamp && this.crossed(prevT, t, 0.58)) this.resetHits(proj);
        if (state === StickState.Stab && v === V.Prod && this.crossed(prevT, t, 0.3)) {
            const tip = this.tipPos(proj, 0.5);
            sound(SoundID.Item1, tip.X, tip.Y, 1, -0.5, 0);
            sound(SoundID.Item149, tip.X, tip.Y, 0.4, 0.4, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.7) && this.once(proj, 'golf')) this.chip(proj, player);
        if (state === StickState.HeavySwing) {
            if (this.crossed(prevT, t, 0.28)) {
                const p = plate.get(proj.whoAmI);
                if (p) { sound(SoundID.Item52, p.x, p.y, 1, -0.5, 0); for (let i = 0; i < 10; i++) this.dustAt(p.x + Rand.NextFloat(-36, 36), p.y, SMOKE, 0, -1, 1.2, false); }
            }
            if (this.crossed(prevT, t, 0.45) && proj.owner === Main.myPlayer && player.velocity.Y === 0) player.velocity = Vector2.new(player.velocity.X, -4.5 * player.gravDir);
            if (this.crossed(prevT, t, 0.55) && proj.owner === Main.myPlayer && player.velocity.Y * player.gravDir < 0) player.velocity = Vector2.new(player.velocity.X, 9 * player.gravDir);
            if (this.crossed(prevT, t, 0.62) && this.once(proj, 'stomp')) this.stomp(proj, player);
        }
    }

    // the golf swing chips a boulder off the ground in front of you
    chip(proj, player) {
        const dir = player.direction, c = player.MountedCenter;
        let x = c.X + dir * 36, y = player.position.Y + player.height - 16;
        for (let k = 0; k < 6 && solidAt(x - 14, y - 14, 28, 28); k++) y -= 8;
        sound(SoundID.Item70, x, y, 1, -0.3, 0);
        sound(SoundID.Dig, x, y, 1, -0.5, 0);
        for (let i = 0; i < 12; i++) this.dustAt(x, y + 12, i % 2 ? LIHZ : SMOKE, dir * Rand.NextFloat(1, 5), Rand.NextFloat(-4, -1), 1.3, false);
        this.shoot(proj, 'LihzahrdBoulder', x, y, dir * 9.5, -6.5, this.shareDamage(proj, StickState.WideSwing, this.BoulderShare / 0.4), 9, 0, 0, 0);
    }

    stomp(proj, player) {
        const p = plate.get(proj.whoAmI);
        if (!p) return;
        sound(SoundID.Item149, p.x, p.y, 1, 0, 0);
        sound(SoundID.Item14, p.x, p.y, 0.8, -0.5, 0);
        spawnFlash(proj, p.x, p.y - 6, 40, 1, 22);
        triggerTraps(proj.owner, 2);
        this.buildTrap(proj, player, { X: p.x + player.direction * 40, Y: p.y + 2 });
        // the shockwave runs along the floor both ways
        for (let i = 0; i < 24; i++) { const s = i % 2 ? 1 : -1; this.dustAt(p.x + s * Rand.NextFloat(0, 160), p.y, i % 3 ? SMOKE : LIHZ, s * Rand.NextFloat(2, 6), Rand.NextFloat(-3, -0.5), 1.4, false); }
        if (proj.owner !== Main.myPlayer) return;
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.WaveShare);
        for (const n of npcsNear(p.x, p.y - 20, 170)) {
            if (n.position.Y + n.height < p.y - 60 || n.position.Y > p.y + 20) continue;
            try { this.strike(player, n, dmg, 6); } catch (e) { }
            if (n.knockBackResist > 0 && !n.boss) n.velocity = Vector2.new(n.velocity.X, -6);
        }
    }
    strike(player, n, dmg, kb) {
        strikeNPC(player, n, dmg, kb, n.Center.X >= player.Center.X ? 1 : -1);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab || state === StickState.WideSwing) return;
        sound(SoundID.Item14, point.X, point.Y, 0.6, -0.4, 0.2);
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, i % 2 ? LIHZ : SMOKE, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, -1), 1.2, false);
        if (state !== StickState.HeavySwing) this.buildTrap(proj, player, point);
    }

    buildTrap(proj, player, point) {
        if (!this.once(proj, 'trap')) return;
        let x = point.X, y = point.Y;
        for (let k = 0; k < 8 && solidAt(x - 2, y - 2, 4, 4); k++) y -= 6;
        if (solidAt(x - 2, y - 2, 4, 4)) return;
        const type = ModProjectile.getTypeByName('LihzahrdTrap'), mine = [];
        for (let i = 0; i < Main.maxProjectiles; i++) {
            const p = Main.projectile[i];
            if (p && p.active && p.type === type && p.owner === proj.owner) mine.push(p);
        }
        mine.sort((a, b) => a.timeLeft - b.timeLeft);
        while (mine.length >= MAX_TRAPS) mine.shift().Kill();
        const kind = nextTrap.get(player.whoAmI) ?? 0;
        nextTrap.set(player.whoAmI, (kind + 1) % 3);
        sound(SoundID.Item37, x, y, 0.8, -0.2, 0);
        spawnFlash(proj, x, y - 8, 26, 1, 22);
        this.shoot(proj, 'LihzahrdTrap', x, y - 9, 0, 0, this.shareDamage(proj, StickState.Swing, this.TrapShare), 4, 0, kind, 0);
    }

    // Ratchet: every clank re-arms the traps
    OnSpinTick(proj, player, ticks) {
        if (ticks % CLANK !== 1) return;
        const head = this.tipPos(proj, 0.45), c = player.MountedCenter;
        sound(SoundID.Item149, c.X, c.Y, 0.5, 0.3 + (Math.floor(ticks / CLANK) % 4) * 0.1, 0);
        for (let i = 0; i < 4; i++) this.dustAt(c.X + player.direction * 12, c.Y - 2, SPARK, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 0), 1);
        this.dustAt(head.X, head.Y, LIHZ, 0, 0, 1.2);
        this.light(c.X, c.Y, 0.5, 0.35, 0.1);
        this.resetHits(proj);
        if (Math.floor(ticks / CLANK) % 2 === 1) rearmTraps(proj.owner);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        if (state === StickState.Stab) buff(npc, BuffID.Poisoned, 240);
        if (state === StickState.Spin) sound(SoundID.Item149, point.X, point.Y, 0.3, 0.6, 0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? LIHZ : SPARK, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    cleanup(proj) { plate.delete(proj.whoAmI); }

    drawFront(proj, player, state, lightColor) {
        if (state === StickState.Stab && this.variant(proj) === V.Prod) {
            const e = this.spearOut(proj), spear = fxTexture('TrapSpear');
            if (e > 2 && spear) {
                const tip = this.tipPos(proj, 0.45), a = this.aimOf(proj);
                drawFX(spear, tip.X, tip.Y, lightColor, a, 0, spear.Height / 2, (e + 6) / spear.Width, 1.2);
            }
        }
        if (state === StickState.Spin) {
            const c = player.MountedCenter, k = 1 - (proj.ai.get_Item(1) % CLANK) / CLANK;
            drawGlow(c.X + player.direction * 12, c.Y - 2, 10 * k + 2, glow(255, 170, 40, 0.5 * k));
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigSpear = 0.3;          // each lihzahrd spear out of the floor (x that attack's hit)
    SigFlame = 0.35;         // trap flame jet (x that attack's hit)
    spear(proj, player, x, y0, k, scale = 1) {
        const y = this.floorUnder(x, y0 - 40, 140);
        this.fx(proj, 'LihzahrdSpearFX', x, y + 2, -Math.PI / 2, scale, k);
    }
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter, dir = this.facing(proj), feet = this.feetY(player);
        if (state === StickState.Swing && v === V.Tamp && (cross(0.32) || cross(0.72))) {
            const n = cross(0.72) ? 2 : 1;
            for (let i = 1; i <= n; i++) this.spear(proj, player, c.X + dir * (36 + i * 26), feet, this.shareDamage(proj, state, this.SigSpear));
            sound(SoundID.Item17, c.X + dir * 50, feet, 0.7, -0.3, 0);
        }
        if (state === StickState.Stab && cross(0.28)) {
            const h = this.tipPos(proj, 0.5);
            this.fx(proj, 'TrapFlameFX', h.X, h.Y, this.aimOf(proj), 0.9, this.shareDamage(proj, state, this.SigFlame));
            sound(SoundID.Item34, h.X, h.Y, 0.7, 0, 0);
        }
        if (state === StickState.Swing && v === V.Windmill && cross(0.86))
            for (let i = 0; i < 3; i++) this.spear(proj, player, c.X + dir * (40 + i * 30), feet, this.shareDamage(proj, state, 0.2), 0.9 + i * 0.1);
        if (state === StickState.HeavySwing) {
            if (cross(0.28) && this.once(proj, 'plate')) {
                for (let i = -2; i <= 2; i++) if (i !== 0) this.spear(proj, player, c.X + i * 46, feet, this.shareDamage(proj, state, 0.15), 1.2);
                shake(proj, 4, 10);
            }
            if (cross(0.7) && this.once(proj, 'stomp')) {
                this.fx(proj, 'TrapFlameFX', c.X, feet - 12, 0, 1.3, this.shareDamage(proj, state, 0.2));
                this.fx(proj, 'TrapFlameFX', c.X, feet - 12, Math.PI, 1.3, this.shareDamage(proj, state, 0.2));
                shake(proj, 5, 12);
            }
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 20 !== 10) return;
        const c = player.MountedCenter, k = this.shareDamage(proj, StickState.Spin, 0.3);
        this.fx(proj, 'TrapFlameFX', c.X, c.Y, ticks * 0.37, 0.9, k);
        this.fx(proj, 'TrapFlameFX', c.X, c.Y, ticks * 0.37 + Math.PI, 0.9, k);
    }
}
