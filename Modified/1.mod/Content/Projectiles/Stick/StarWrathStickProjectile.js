import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, now, cursorOf } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { nearestTo } from './../../Sticks/StickTarget.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const PINK = 58, GOLD = 57, PTORCH = 242;
const V = { Wrath: 0, Heaven: 1, Comet: 2 };
const halo = new Map(); // proj -> twirl tick (halo stars)

// Heavenwrath Stick (StarWrathStick) - dropped by the Moon Lord. A dark violet staff crowned with a pink star.
//  Tap combo: Wrath Cut, Heaven Cut, Comet Thrust - each move calls a Star Wrath star down from the sky
//             onto the cursor (the thrust calls three).
//  Wide "Starfall Arc": five stars rain across the cursor.
//  Twirl "Wrath Halo": five stars circle you; every ~0.3s one falls on the nearest enemy.
//  Heavy "Wrath of the Heavens": a giant star crashes down on the cursor, exploding in a starburst
//        and scattering shards.
export class StarWrathStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 800;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    WideDPSMult = 1.2;      // + starfall
    HeavyDPSMult = 1.5;     // + the comet
    SpinDPSMult = 0.85;     // + halo stars
    BaseKnockback = 6.5;
    SizeScale = 1.3;
    Bend = 0.55;
    HitThickness = 8;

    Moves = [{ s: StickState.Swing, v: V.Wrath }, { s: StickState.Swing, v: V.Heaven }, { s: StickState.Stab, v: V.Comet }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 36;
    SwingTime = 18; SwingArc = 2.7;
    WideTime = 26;
    HeavyTime = 30; HeavyArc = 5.8;
    SpinSpeed = 0.38;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 3.5;

    StarShare = 0.45;       // each tap star (x that hit)
    TripleShare = 0.25;     // each thrust star
    FallShare = 0.3;        // each wide star
    HaloShare = 0.6;        // halo star (x twirl hit)
    HaloEvery = 18;
    CometShare = 1.0;       // comet explosion (x heavy hit); it also cuts on the way down
    StarSpeed = 18;
    Colors = [[150, 30, 120], [255, 110, 200], [255, 235, 250]];
    SmearK = 0.7;

    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Heaven; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 3); }
    spinSound(player) { sound(SoundID.Item9, player.Center.X, player.Center.Y, 0.8, 0.2, 0.3); }

    chargePose(proj, player, aim, pull) {
        let delta = -Math.PI / 2 - aim;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        this.place(proj, player, aim + delta * (0.25 + pull * 0.55), -6, 1);
        const h = this.tipPos(proj, 0.45);
        this.light(h.X, h.Y, 0.6 + pull * 0.4, 0.2, 0.5);
        if (Rand.Next(0, 3) === 0) this.dustAt(h.X, h.Y, PINK, 0, -1, 1.2);
    }

    // vanilla Star Wrath star falling from the sky onto (tx, ty); ai1 = the height it starts hitting tiles at
    star(proj, tx, ty, dmg, height = 640) {
        const sx = tx + Rand.NextFloat(-180, 180), sy = ty - height, dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy) || 1;
        this.vanilla(proj, ProjectileID.StarWrath, sx, sy, dx / d * this.StarSpeed, dy / d * this.StarSpeed, dmg, 4, 0, ty);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj, 0.45);
        if (Rand.Next(0, 2) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 3) ? PINK : GOLD, 0, 0, 1.2);
        this.light(tip.X, tip.Y, 0.8, 0.3, 0.6);
        if ((state === StickState.Swing || state === StickState.Stab) && this.crossed(prevT, t, 0.35)) {
            const m = cursorOf(proj, player, 900);
            sound(SoundID.Item9, m.X, m.Y - 300, 0.8, 0, 0.2);
            if (this.variant() === V.Comet) for (let i = 0; i < 3; i++) this.star(proj, m.X + (i - 1) * 36, m.Y, this.shareDamage(proj, state, this.TripleShare), 600 + i * 70);
            else this.star(proj, m.X, m.Y, this.shareDamage(proj, state, this.StarShare));
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.4)) {
            const m = cursorOf(proj, player, 900), dmg = this.shareDamage(proj, state, this.FallShare);
            sound(SoundID.Item105, m.X, m.Y - 300, 0.8, 0.1, 0);
            for (let i = 0; i < 5; i++) this.star(proj, m.X + (i - 2) * 70, m.Y, dmg, 560 + Rand.NextFloat(0, 200));
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.5)) {
            const m = cursorOf(proj, player, 900), side = player.direction;
            sound(SoundID.Item105, m.X, m.Y - 400, 1, -0.4, 0);
            const sx = m.X - side * 320, sy = m.Y - 760, dx = m.X - sx, dy = m.Y - sy, d = Math.hypot(dx, dy) || 1;
            this.shoot(proj, 'WrathComet', sx, sy, dx / d * 14, dy / d * 14, this.shareDamage(proj, state, this.CometShare), 9, m.Y);
            this.fx(proj, 'StarImpactFX', tip.X, tip.Y, 0, 0.7);
        }
    }

    OnSpinTick(proj, player, ticks) {
        halo.set(proj.whoAmI, ticks);
        const a = this.tipPos(proj, 0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, Rand.Next(0, 2) ? PINK : PTORCH, 0, 0, 1.2);
        this.light(c.X, c.Y, 0.6, 0.25, 0.5);
        if (ticks % this.HaloEvery !== 9) return;
        const n = nearestTo(c.X, c.Y, 700);
        if (!n) return;
        const k = Math.floor(ticks / this.HaloEvery) % 5, ang = ticks * 0.06 + k / 5 * Math.PI * 2;
        for (let i = 0; i < 6; i++) this.dustAt(c.X + Math.cos(ang) * 60, c.Y - 30 + Math.sin(ang) * 22, PINK, 0, -3, 1.4);
        this.star(proj, n.Center.X, n.Center.Y, this.shareDamage(proj, StickState.Spin, this.HaloShare), 560);
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 2 ? PINK : GOLD, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.3);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Stab && this.once(proj, 'twinkle')) this.fx(proj, 'StarImpactFX', point.X, point.Y, 0, 0.5);
    }
    cleanup(proj) { halo.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.Spin) return;
        const c = player.MountedCenter, tick = now();
        for (let k = 0; k < 5; k++) {
            const ang = tick * 0.06 + k / 5 * Math.PI * 2, x = c.X + Math.cos(ang) * 60, y = c.Y - 30 + Math.sin(ang) * 22;
            drawGlow(x, y, 14, glow(255, 90, 200, 0.45));
            drawFlare(x, y, 0.7, glow(255, 220, 245, 0.85), tick * 0.08 + k);
        }
    }
    drawFront(proj, player, state, lightColor) {
        const h = this.tipPos(proj, 0.4), pulse = 0.85 + 0.15 * Math.sin(now() * 0.2);
        drawGlow(h.X, h.Y, 14 * pulse * proj.scale, glow(255, 100, 200, 0.4));
    }
}
