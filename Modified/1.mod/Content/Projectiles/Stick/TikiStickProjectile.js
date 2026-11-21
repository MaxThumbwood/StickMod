import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, alive } from './../../Sticks/StickKit.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, drawLine } from './../../Sticks/StickMoves.js';
import { addMark, marksOf, markCount, clearMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const JUNGLE = 61, VENOM = 46, WOOD = 7, SPIRIT = 75;
const V = { Hex: 0, Bash: 1, Hop: 2 };
const MAX_TOTEMS = 2, BEAT = 16;
const flight = new Map(); // proj -> { x0, y0, x1, y1 } Totem Throw

// Tiki Totem Stick - sold by the Witch Doctor once Golem is defeated. A carved jungle-wood stick with a
// grinning tiki mask on top, feathers and a blowpipe in its mouth.
//  VOODOO PINS: some attacks stick pins in enemies (up to 5 each, 8s). Every hit gives Venom.
//  Tap combo:
//    Hex Jab    - a quick jab; sticks a pin.
//    Mask Bash  - a blunt sideways bash that stops dead; an enemy with 2+ pins is Confused.
//    Spirit Hop - a little hop and an overhead pound; sticks a pin.
//  Wide "Blowdart": you hold the stick to your lips like a blowpipe and blow one heavy voodoo dart
//        (Venom, two pins).
//  Twirl "Tribal Dance": the stick passes hand to hand to a drum beat. Every beat drains each pinned
//        enemy nearby (a small hit per pin) and heals you a little for it.
//  Heavy "Totem Throw": you hurl the stick end over end at the target. It plants itself in the ground,
//        a Tiki Totem rises there (up to 2, spits darts for 10s) and EVERY pin in every enemy bursts.
export class TikiStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 360;
    WideDPSMult = 1.3;       // all of it is the dart
    HeavyDPSMult = 1.5;      // + pins + totem
    SpinDPSMult = 1.05;       // + drain
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 0.4;
    HitThickness = 8;

    Moves = [
        { s: StickState.Stab, v: V.Hex },
        { s: StickState.Swing, v: V.Bash },
        { s: StickState.Swing, v: V.Hop },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 12; StabReach = 28;
    SwingTime = 18;
    WideTime = 28;
    HeavyTime = 46;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 10; HeavyRecovery = 12;
    BodyLean = 1.0; LungeSpeed = 2.5;

    PinShare = 0.5;         // each pin when it bursts (x swing hit)
    DrainShare = 0.12;       // each pin per dance beat (x swing hit)
    TotemDartShare = 0.45;    // totem darts (x heavy hit)
    Colors = [[60, 120, 30], [150, 220, 80], [240, 255, 200]];
    FlashPalette = 19;

    pinDamage(proj) { return this.shareDamage(proj, StickState.Swing, this.PinShare); }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.5 - pull * 1.1), -5, 1);
        const head = this.tipPos(proj, 0.45);
        if (Rand.Next(0, 5) === 0) this.dustAt(head.X, head.Y, JUNGLE, 0, -0.5, 1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter;
        if (state === StickState.Swing) {
            if (this.variant() === V.Bash) return { a: off(aim, dir, keys(t, [[0, -1.4], [0.42, 0.5], [0.5, 0.32], [0.6, 0.4], [1, 0.42]], (x) => x)), d: keys(t, [[0, -6], [0.42, 6], [1, 2]]), s: 1 };
            return { a: off(aim, dir, keys(t, [[0, -1.9], [0.45, -2.35], [0.8, 1.25], [1, 1.3]], (x) => easeIn(x, 1.8))), d: -2, s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // a blowpipe at your lips: breathe in, puff, recoil
            const back = keys(t, [[0, 0], [0.45, -5], [0.55, 4], [0.7, -6], [1, -2]]);
            return { x: c.X + dir * 4 + Math.cos(aim) * back, y: c.Y - 9 + Math.sin(aim) * back, a: aim, s: 1, along: -0.5 };
        }
        if (state === StickState.HeavySwing) {
            const f = flight.get(proj.whoAmI);
            if (t < 0.36 || !f) return { a: off(aim, dir, keys(t, [[0, 0.6], [0.3, -2.1], [0.36, -2.2]])), d: keys(t, [[0, -4], [0.36, -12]]), s: 1 };
            if (t < 0.74) {
                // end over end along an arc, ending upright in the ground
                const u = seg(t, 0.36, 0.74), x = lerp(f.x0, f.x1, u), y = lerp(f.y0, f.y1, u) - Math.sin(Math.PI * u) * 90;
                return { x, y, a: -Math.PI / 2 + dir * (1 - u) * Math.PI * 4, s: 1.05, along: lerp(0, -0.5, u) };
            }
            if (t < 0.88) return { x: f.x1, y: f.y1, a: -Math.PI / 2, s: 1.05, along: -0.5 };
            const u = easeIn(seg(t, 0.88, 1), 2);
            return { x: lerp(f.x1, c.X, u), y: lerp(f.y1, c.Y, u), a: lerp(-Math.PI / 2, aim, u), s: 1.05, along: lerp(-0.5, 0, u) };
        }
        return null;
    }
    armPose(proj, player) {
        const state = this.stateOf(proj);
        if (state === StickState.WideSwing) { const a = this.aimOf(proj) - Math.PI / 2; return { front: a, back: a + 0.25 * player.direction }; }
        if (state === StickState.HeavySwing && this.progress(proj) >= 0.36) {
            const f = flight.get(proj.whoAmI); if (!f) return null;
            const a = Math.atan2(f.y1 - player.Center.Y, f.x1 - player.Center.X) - Math.PI / 2;
            return { front: a, back: Math.PI * 0.8 * player.direction };
        }
        return null;
    }
    staffHits(proj, state) {
        if (state === StickState.WideSwing) return false;
        if (state === StickState.HeavySwing) { const t = this.progress(proj); return t > 0.38 && t < 0.75; }
        return true;
    }
    ghostTrail(proj, state) { return false; }

    // passed hand to hand: a quick half-turn on each drum beat, then a beat of stillness
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, beat = Math.floor(ticks / BEAT), f = (ticks % BEAT) / 6;
        const turn = beat + smooth(Math.min(1, f));
        const hand = beat % 2 ? 10 : -6;
        return { x: c.X + dir * hand, y: c.Y - 4 - (f < 1 ? Math.sin(f * Math.PI) * 6 : 0), a: -Math.PI / 2 + dir * (Math.PI * turn + 0.4), s: 1, along: 0, back: false };
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.Spin) return (Math.floor(proj.ai.get_Item(1) / BEAT) % 2 ? 0.12 : -0.12);
        return null;
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        flight.delete(proj.whoAmI);
        if (state === StickState.Swing && v === V.Hop && player.velocity.Y === 0) player.velocity = Vector2.new(player.velocity.X, -5 * player.gravDir);
        if (state === StickState.HeavySwing) {
            const c = player.MountedCenter, m = aimTarget(proj, player, 420);
            let x = m.X, y = m.npc ? m.npc.position.Y + m.npc.height : m.Y;
            for (let k = 0; k < 40 && !solidAt(x - 2, y + 2, 4, 4); k++) y += 8;
            for (let k = 0; k < 12 && solidAt(x - 2, y - 2, 4, 4); k++) y -= 8;
            flight.set(proj.whoAmI, { x0: c.X, y0: c.Y - 10, x1: x, y1: y + 6 });
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 4) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? JUNGLE : VENOM, 0, 0, 1);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'dart')) {
            const tip = this.tipPos(proj, 0.5);
            sound(SoundID.Item63, tip.X, tip.Y, 1, -0.3, 0); // the puff
            this.shoot(proj, 'StickDart', tip.X, tip.Y, Math.cos(aim) * 19, Math.sin(aim) * 19, this.shareDamage(proj, state, 1), 4, this.pinDamage(proj), 3, 0);
        }
        if (state === StickState.HeavySwing) {
            if (this.crossed(prevT, t, 0.36)) sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.4, 0);
            if (t > 0.36 && t < 0.74 && Math.round(proj.ai.get_Item(1)) % 5 === 0) sound(SoundID.Item7, this.tipPos(proj, 0).X, this.tipPos(proj, 0).Y, 0.5, 0.2, 0);
            if (this.crossed(prevT, t, 0.74) && this.once(proj, 'plant')) this.plant(proj, player);
        }
    }

    plant(proj, player) {
        const f = flight.get(proj.whoAmI);
        if (!f) return;
        sound(SoundID.Dig, f.x1, f.y1, 1, -0.4, 0);
        for (let i = 0; i < 10; i++) this.dustAt(f.x1, f.y1, i % 2 ? WOOD : JUNGLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.2, false);
        this.raiseTotem(proj, f.x1 + player.direction * 26, f.y1 - 6);
        // every pin bursts
        if (proj.owner !== Main.myPlayer) return;
        let any = false;
        for (const m of marksOf(proj.owner, MARK.Pin)) {
            try { strikeNPC(player, m.npc, m.proj.damage * m.count, 2, 0); } catch (e) { }
            buff(m.npc, BuffID.Venom, 300);
            for (let i = 0; i < 4 + m.count * 2; i++) this.dustAt(m.npc.Center.X, m.npc.Center.Y, i % 2 ? VENOM : 5, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 2), 1.3);
            m.proj.Kill();
            any = true;
        }
        if (any) sound(SoundID.NPCDeath19, player.Center.X, player.Center.Y, 0.6, 0.3, 0);
    }

    raiseTotem(proj, x, y) {
        const type = ModProjectile.getTypeByName('TikiTotem'), mine = [];
        for (let i = 0; i < Main.maxProjectiles; i++) {
            const p = Main.projectile[i];
            if (p && p.active && p.type === type && p.owner === proj.owner) mine.push(p);
        }
        mine.sort((a, b) => a.timeLeft - b.timeLeft);
        while (mine.length >= MAX_TOTEMS) mine.shift().Kill();
        sound(SoundID.Item14, x, y, 0.6, -0.5, 0);
        this.shoot(proj, 'TikiTotem', x, y - 22, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.TotemDartShare), 2, 0, 0, 0);
    }

    // Tribal Dance: each beat drains the pinned enemies around you
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.45);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, JUNGLE, 0, 0, 1);
        if (ticks % BEAT !== 1) return;
        sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.9, -0.7, 0); // drum
        if (proj.owner !== Main.myPlayer) return;
        let heal = 0;
        const c = player.Center;
        for (const m of marksOf(proj.owner, MARK.Pin)) {
            if (Math.hypot(m.npc.Center.X - c.X, m.npc.Center.Y - c.Y) > 420) continue;
            try { strikeNPC(player, m.npc, this.shareDamage(proj, StickState.Swing, this.DrainShare) * m.count, 0, 0); } catch (e) { }
            heal += m.count;
            for (let k = 0; k < 4; k++) {
                const f = k / 4;
                this.dustAt(m.npc.Center.X + (c.X - m.npc.Center.X) * f, m.npc.Center.Y + (c.Y - m.npc.Center.Y) * f, SPIRIT, 0, 0, 1);
            }
        }
        heal = Math.min(6, heal);
        if (heal > 0) { try { player.Heal(heal); } catch (e) { } }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant();
        buff(npc, BuffID.Venom, 240);
        if ((state === StickState.Stab && v === V.Hex) || (state === StickState.Swing && v === V.Hop)) {
            const n = addMark(proj, npc, MARK.Pin, 1, this.pinDamage(proj));
            sound(SoundID.Item17, point.X, point.Y, 0.5, 0.3 + n * 0.1, 0);
        }
        if (state === StickState.Swing && v === V.Bash) {
            sound(SoundID.Dig, point.X, point.Y, 0.7, 0.4, 0);
            if (markCount(proj.owner, npc, MARK.Pin) >= 2) buff(npc, BuffID.Confused, 150);
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? VENOM : JUNGLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    cleanup(proj) { flight.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.Spin) return;
        // spirit threads from the pinned enemies to you
        const c = player.MountedCenter, k = 1 - (proj.ai.get_Item(1) % BEAT) / BEAT;
        for (const m of marksOf(proj.owner, MARK.Pin)) {
            if (Math.hypot(m.npc.Center.X - c.X, m.npc.Center.Y - c.Y) > 420) continue;
            drawLine(m.npc.Center.X, m.npc.Center.Y, c.X, c.Y, glow(120, 255, 90, 0.35 * k), 0.25);
        }
    }
    drawFront(proj, player, state, lightColor) {
        const eyes = this.tipPos(proj, 0.45), tick = Number(Main.GameUpdateCount);
        drawGlow(eyes.X, eyes.Y, 5 + Math.sin(tick * 0.2), glow(160, 255, 80, 0.35));
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigSpirit = 0.25;        // a tiki spirit (x that attack's hit)
    SigVenom = 0.3;          // a venom splash (x that attack's hit)
    SigDart = 0.15;          // poison darts (x that attack's hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter, aim = this.aimOf(proj);
        if (state === StickState.Swing && v === V.Bash && cross(0.42)) {
            const h = this.tipPos(proj, 0.45);
            this.fx(proj, 'TikiVenomFX', h.X, h.Y, 0, 1, this.shareDamage(proj, state, this.SigVenom));
            for (let i = -1; i <= 1; i++) this.vanilla(proj, ProjectileID.PoisonDartBlowgun, h.X, h.Y, Math.cos(aim + i * 0.25) * 12, Math.sin(aim + i * 0.25) * 12, this.shareDamage(proj, state, this.SigDart), 1);
        }
        if (state === StickState.WideSwing && cross(0.5)) {
            const h = this.tipPos(proj, 0.5);
            this.vanilla(proj, ProjectileID.PoisonDartBlowgun, h.X, h.Y, Math.cos(aim) * 16, Math.sin(aim) * 16, this.shareDamage(proj, state, 0.3), 2);
            this.fx(proj, 'TikiVenomFX', h.X, h.Y, 0, 0.6);
        }
        if (state === StickState.HeavySwing && cross(0.75) && this.once(proj, 'spirits')) {
            const h = this.tipPos(proj, -0.45);
            this.fx(proj, 'TikiVenomFX', h.X, h.Y, 0, 1.6, this.shareDamage(proj, state, 0.3));
            for (let i = 0; i < 4; i++) {
                const k = this.fx(proj, 'TikiSpiritFX', h.X, h.Y - 10, 0, 1.1, this.shareDamage(proj, state, 0.15));
                const a = -Math.PI / 2 + (i - 1.5) * 0.5;
                if (k >= 0) Main.projectile[k].velocity = Vector2.new(Math.cos(a) * 5, Math.sin(a) * 5);
            }
            shake(proj, 4, 12);
        }
    }
    SignatureGround(proj, player, state, point) {
        if (state === StickState.Swing && this.variant(proj) === V.Hop) {
            this.fx(proj, 'TikiVenomFX', point.X, point.Y - 6, 0, 1.3, this.shareDamage(proj, state, this.SigVenom));
            shake(proj, 2, 8);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 14 !== 7) return;
        const h = this.tipPos(proj, 0.45), c = player.MountedCenter, a = Math.atan2(h.Y - c.Y, h.X - c.X);
        const k = this.fx(proj, 'TikiSpiritFX', h.X, h.Y, 0, 1, this.shareDamage(proj, StickState.Spin, 0.35));
        if (k >= 0) Main.projectile[k].velocity = Vector2.new(Math.cos(a) * 4, Math.sin(a) * 4 - 1);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Stab && this.variant(proj) === V.Hex && this.once(proj, 'hex' + npc.whoAmI)) {
            const k = this.fx(proj, 'TikiSpiritFX', npc.Center.X, npc.Center.Y, 0, 1, this.shareDamage(proj, state, this.SigSpirit));
            if (k >= 0) Main.projectile[k].velocity = Vector2.new(0, -1.5);
        }
    }
}
