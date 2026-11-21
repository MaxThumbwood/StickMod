import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, now, cursorOf } from './../../Sticks/StickKit.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { ZENITH_PARTS, hsv, tintDust } from './MoonLordSides.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const V = { Rise: 0, Fall: 1, Pierce: 2 };
const pick = (n, f) => { try { return SoundID[n] || f; } catch (e) { return f; } };
const ZSOUND = pick('Item169', SoundID.Item1), FLARE_SOUND = pick('Item122', SoundID.Item14);
const cycle = new Map(); // player -> next part index

// Pinnacle Stick (ZenithStick) - forged from the Terra, Purrfect, Heavenwrath, Conduit, Hollowjack, Thornbloom, Starfall, Hive,
// Glimmer and Wooden Sticks at the Ancient Manipulator. Like the Zenith, every attack sends spectral copies of
// the sticks it was made from looping out to the cursor and back, cutting everything on the way (twice).
//  Tap combo: Rising Apex, Falling Apex, Apex Pierce - one copy per move (the pierce sends two).
//  Wide: three copies fanned in different loops.
//  Twirl: a copy flies out every ~0.15s while you spin.
//  Heavy "Culmination": all ten copies at once, then a prismatic flare bursts at the cursor.
//  Copies keep a little of their stick: Hive / Thornbloom poison, Hollowjack burns, Conduit electrifies.
export class ZenithStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 1050;           // the staff itself; the copies add most of the damage on top
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    WideDPSMult = 1.2;
    HeavyDPSMult = 1.4;
    SpinDPSMult = 0.8;
    BaseKnockback = 6;
    SizeScale = 1.35;
    Bend = 0.45;
    HitThickness = 9;

    Moves = [{ s: StickState.Swing, v: V.Rise }, { s: StickState.Swing, v: V.Fall }, { s: StickState.Stab, v: V.Pierce }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 12; StabReach = 36;
    SwingTime = 15; SwingArc = 2.8;
    WideTime = 22;
    HeavyTime = 30; HeavyArc = 6;
    SpinSpeed = 0.5;
    StabRecovery = 4; SwingRecovery = 5; WideRecovery = 9; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 4;

    CopyShare = 0.6;        // tap copy, per pass (x that hit)
    WideCopyShare = 0.5;   // wide copies, per pass (x wide hit)
    SpinCopyShare = 0.6;   // twirl copy, per pass (x twirl hit)
    SpinCopyEvery = 9;
    HeavyCopyShare = 0.17;  // each of the ten heavy copies, per pass (x heavy hit)
    FlareShare = 0.6;       // the closing flare (x heavy hit)
    SmearK = 0.7;

    smearColors(proj) {
        const h = 0.45 + Math.sin(now() * 0.03) * 0.1;
        return [hsv(h, 0.7, 0.7), hsv(h + 0.08, 0.45, 1), [255, 255, 255]];
    }
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Fall; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 4); }
    spinSound(player) { sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.4, 0.3); }

    // sends one spectral copy looping out to the cursor (part = index into ZENITH_PARTS, -1 = next in the cycle)
    copy(proj, player, dmg, part = -1, spread = 0) {
        if (proj.owner !== Main.myPlayer) return;
        let k = part;
        if (k < 0) { k = cycle.get(player.whoAmI) ?? 0; cycle.set(player.whoAmI, (k + 1) % ZENITH_PARTS.length); }
        const c = player.MountedCenter, m = cursorOf(proj, player, 900);
        let dx = m.X - c.X, dy = m.Y - c.Y;
        const d = Math.max(140, Math.hypot(dx, dy)), a = Math.atan2(dy, dx) + spread + Rand.NextFloat(-0.12, 0.12);
        const D = d * Rand.NextFloat(0.95, 1.1);
        dx = Math.cos(a) * D; dy = Math.sin(a) * D;
        this.shoot(proj, 'ZenithPhantom', c.X, c.Y, dx / 60, dy / 60, dmg, 4, k, Rand.Next(0, 2), Rand.NextFloat(0.12, 0.38));
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) sound(SoundID.Item105, player.Center.X, player.Center.Y, 0.7, 0.3, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj, 0.45), c = player.MountedCenter;
        if (Rand.Next(0, 2) === 0) tintDust(tip.X, tip.Y, 267, 0, 0, hsv(0.42 + Rand.NextFloat(0, 0.15), 0.5), 1.2);
        this.light(tip.X, tip.Y, 0.4, 0.9, 0.9);
        if ((state === StickState.Swing || state === StickState.Stab) && this.crossed(prevT, t, 0.3)) {
            sound(ZSOUND, c.X, c.Y, 0.6, 0, 0.2);
            const dmg = this.shareDamage(proj, state, this.CopyShare);
            this.copy(proj, player, dmg);
            if (this.variant() === V.Pierce) this.copy(proj, player, dmg, -1, 0.15);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.35)) {
            sound(ZSOUND, c.X, c.Y, 0.8, -0.1, 0);
            const dmg = this.shareDamage(proj, state, this.WideCopyShare);
            for (let i = 0; i < 3; i++) this.copy(proj, player, dmg, -1, (i - 1) * 0.3);
        }
        if (state === StickState.HeavySwing) {
            // the ten copies leave one after another between 25% and 61% of the swing, then the flare
            for (let i = 0; i < ZENITH_PARTS.length; i++) {
                if (!this.crossed(prevT, t, 0.25 + i * 0.04)) continue;
                this.copy(proj, player, this.shareDamage(proj, state, this.HeavyCopyShare), i, (i % 2 ? 1 : -1) * 0.08 * (i % 4));
                if (i % 3 === 0) sound(ZSOUND, c.X, c.Y, 0.7, i * 0.03, 0);
            }
            if (this.crossed(prevT, t, 0.7)) {
                const m = cursorOf(proj, player, 900);
                this.fx(proj, 'ZenithFlareFX', m.X, m.Y, 0, 1.7, this.shareDamage(proj, state, this.FlareShare));
                sound(FLARE_SOUND, m.X, m.Y, 0.9, 0.2, 0);
                shake(proj, 4, 12);
            }
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) { tintDust(a.X, a.Y, 267, 0, 0, hsv(ticks * 0.02), 1.1); tintDust(b.X, b.Y, 267, 0, 0, hsv(ticks * 0.02 + 0.5), 1); }
        this.light(c.X, c.Y, 0.3, 0.7, 0.7);
        if (ticks % this.SpinCopyEvery === 4) this.copy(proj, player, this.shareDamage(proj, StickState.Spin, this.SpinCopyShare), -1, Rand.NextFloat(-0.3, 0.3));
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 8; i++) tintDust(point.X, point.Y, 267, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), hsv(0.4 + i * 0.08, 0.5), 1.3);
    }

    drawFront(proj, player, state, lightColor) {
        const h = this.tipPos(proj, 0.4), pulse = 0.85 + 0.15 * Math.sin(now() * 0.3);
        drawGlow(h.X, h.Y, 14 * pulse * proj.scale, glow(140, 255, 245, 0.4));
    }
}
