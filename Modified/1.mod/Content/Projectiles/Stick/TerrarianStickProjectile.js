import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, now, cursorOf } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { nearestTo } from './../../Sticks/StickTarget.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const GREEN = 107, TEAL = 110;
const V = { Jab: 0, Loop: 1, Dog: 2 };
const thrown = new Set(); // stick projectiles whose stick is out as the yoyo

// Worldspinner Stick (TerrarianStick) - dropped by the Moon Lord. A green staff with a yoyo disc on each end, its string wound
// around the shaft.
//  Tap combo: Spin Jab, Loop Cut, Walk the Dog - the first hit of each move releases a homing Terrarian orb.
//  Wide "Cradle": three orbs fly off the tip.
//  Twirl "Orbit": spins like a yoyo trick; an orb flies off the tip every ~0.27s.
//  Heavy "Around the World": throws the stick out like a yoyo. It spins at your cursor (up to 22 tiles away)
//        for ~2 s, grinding everything it touches and firing orbs at nearby enemies, then reels back in.
export class TerrarianStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 780;
    WideDPSMult = 1.2;
    HeavyDPSMult = 1.4;     // all of it is the yoyo (+ its orbs)
    SpinDPSMult = 0.85;     // + orbs
    BaseKnockback = 5;
    SizeScale = 1.3;
    Bend = 0.7;
    HitThickness = 8;

    Moves = [{ s: StickState.Stab, v: V.Jab }, { s: StickState.Swing, v: V.Loop }, { s: StickState.Swing, v: V.Dog }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 12; StabReach = 34;
    SwingTime = 16; SwingArc = 2.8;
    WideTime = 24;
    HeavyTime = 26;
    SpinSpeed = 0.5;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 12;
    BodyLean = 0.9; LungeSpeed = 3.5;

    OrbShare = 0.4;         // tap orb (x that hit)
    CradleShare = 0.3;      // each wide orb
    SpinOrbShare = 0.5;     // twirl orb (x twirl hit)
    SpinOrbEvery = 16;
    YoyoShare = 0.1;        // each yoyo grind (every 8 ticks for ~2s, x heavy hit)
    YoyoOrbShare = 0.1;     // each yoyo orb
    ThrowAt = 0.45;
    Colors = [[20, 120, 80], [80, 240, 150], [230, 255, 240]];
    SmearK = 0.6;

    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Dog; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 3); }
    spinSound(player) { sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.4, 0.2); }

    orb(proj, x, y, a, dmg, speed = 9) {
        this.vanilla(proj, ProjectileID.TerrarianBeam, x, y, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 3);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (thrown.has(proj.whoAmI)) return;
        const tip = this.tipPos(proj, 0.45), c = player.MountedCenter;
        if (Rand.Next(0, 2) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 2) ? GREEN : TEAL, 0, 0, 1.1);
        this.light(tip.X, tip.Y, 0.2, 0.8, 0.45);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5)) {
            const a0 = Math.atan2(tip.Y - c.Y, tip.X - c.X), dmg = this.shareDamage(proj, state, this.CradleShare);
            for (let i = 0; i < 3; i++) this.orb(proj, tip.X, tip.Y, a0 + (i - 1) * 0.5, dmg);
            sound(SoundID.Item9, tip.X, tip.Y, 0.7, 0.3, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, this.ThrowAt) && this.once(proj, 'throw')) {
            thrown.add(proj.whoAmI);
            const m = cursorOf(proj, player, 360), a = Math.atan2(m.Y - c.Y, m.X - c.X), H = this.shareDamage(proj, state, 1);
            sound(SoundID.Item1, c.X, c.Y, 1, -0.3, 0);
            this.shoot(proj, 'TerrarianYoyo', c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20, Math.cos(a) * 16, Math.sin(a) * 16,
                Math.max(1, Math.round(H * this.YoyoShare)), 3, Math.max(1, Math.round(H * this.YoyoOrbShare)));
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) { this.dustAt(a.X, a.Y, GREEN, 0, 0, 1.2); this.dustAt(b.X, b.Y, TEAL, 0, 0, 1.1); }
        this.light(c.X, c.Y, 0.2, 0.7, 0.4);
        if (ticks % this.SpinOrbEvery !== 8) return;
        const n = nearestTo(a.X, a.Y, 500);
        const ang = n ? Math.atan2(n.Center.Y - a.Y, n.Center.X - a.X) : Math.atan2(a.Y - c.Y, a.X - c.X);
        this.orb(proj, a.X, a.Y, ang, this.shareDamage(proj, StickState.Spin, this.SpinOrbShare));
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? GREEN : TEAL, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }
    SignatureHit(proj, player, state, npc, point) {
        if ((state !== StickState.Stab && state !== StickState.Swing) || !this.once(proj, 'orb')) return;
        this.fx(proj, 'TerraBurstFX', point.X, point.Y, 0, 0.8);
        const n = nearestTo(point.X, point.Y, 500, new Set([npc.whoAmI])) ?? npc;
        this.orb(proj, point.X, point.Y, Math.atan2(n.Center.Y - point.Y, n.Center.X - point.X) + Rand.NextFloat(-0.4, 0.4), this.shareDamage(proj, state, this.OrbShare));
    }

    cleanup(proj) { thrown.delete(proj.whoAmI); }
    staffHits(proj, state) { return !thrown.has(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        if (thrown.has(proj.whoAmI)) return false;
        return super.PreDraw(proj, lightColor);
    }
    drawFront(proj, player, state, lightColor) {
        const h = this.tipPos(proj, 0.4), pulse = 0.85 + 0.15 * Math.sin(now() * 0.25);
        drawGlow(h.X, h.Y, 13 * pulse * proj.scale, glow(60, 255, 140, 0.35));
    }
}
