import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, now, cursorOf } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { hsv, tintDust } from './MoonLordSides.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const RAINBOW = 267;
const V = { Pounce: 0, Swat: 1, Thrust: 2 };

// Purrfect Stick (MeowmereStick) - dropped by the Moon Lord. A white staff with a rainbow band and a cat's head on the tip.
//  Tap combo: Pounce Cut, Back Swat, Nyan Thrust - every move throws a bouncing Meowmere cat at the cursor
//             (the thrust also pops a rainbow burst at the tip).
//  Wide "Rainbow Fan": five cats fanned out at once.
//  Twirl "Nyan Wheel": a rainbow wheel around you that flings a cat off the tip every ~0.23s.
//  Heavy "Nyan Comet": hurls a giant rainbow cat that bounces off walls up to 4 times, bursting into
//        rainbows and little cats at every bounce.
export class MeowmereStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 790;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    WideDPSMult = 1.2;      // + the cat fan
    HeavyDPSMult = 1.5;     // + the Nyan Comet
    SpinDPSMult = 0.8;      // + flung cats
    BaseKnockback = 6;
    SizeScale = 1.3;
    Bend = 0.6;
    HitThickness = 8;

    Moves = [{ s: StickState.Swing, v: V.Pounce }, { s: StickState.Swing, v: V.Swat }, { s: StickState.Stab, v: V.Thrust }];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 36;
    SwingTime = 16;
    WideTime = 24;
    HeavyTime = 28;
    SpinSpeed = 0.42;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 4;

    CatShare = 0.45;        // each tap cat (x that hit)
    FanShare = 0.3;         // each wide cat (x wide hit)
    SpinCatShare = 0.5;     // twirl cat (x twirl hit)
    SpinCatEvery = 14;
    CometShare = 0.9;       // the comet, per hit (x heavy hit); its bounces burst for more
    BurstShare = 0.4;       // thrust burst (x that hit)
    CatSpeed = 12;
    SmearK = 0.7;

    smearColors(proj) {
        const h = now() * 0.01;
        return [hsv(h, 0.8, 0.9), hsv(h + 0.15, 0.6, 1), [255, 255, 255]];
    }
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Swat; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 3); }
    spinSound(player) { sound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.3, 0.3); }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 0.8), -6, 1);
        const h = this.tipPos(proj, 0.45);
        if (Rand.Next(0, 3) === 0) tintDust(h.X, h.Y, RAINBOW, 0, -1, hsv(now() * 0.02), 1.1);
    }

    cat(proj, x, y, a, dmg, speed = this.CatSpeed) {
        this.vanilla(proj, ProjectileID.Meowmere, x, y, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 4);
    }
    aimAngle(proj, player) {
        const c = player.MountedCenter, m = cursorOf(proj, player, 900);
        return Math.atan2(m.Y - c.Y, m.X - c.X);
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) sound(SoundID.Item57, player.Center.X, player.Center.Y, 0.6, -0.4, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj, 0.45), c = player.MountedCenter;
        const h = now() * 0.02;
        if (Rand.Next(0, 2) === 0) tintDust(tip.X, tip.Y, RAINBOW, 0, 0, hsv(h + Rand.NextFloat(0, 0.3)), 1.2);
        this.light(tip.X, tip.Y, 0.8, 0.6, 0.9);
        if ((state === StickState.Swing || state === StickState.Stab) && this.crossed(prevT, t, 0.35)) {
            sound(SoundID.Item57, c.X, c.Y, 0.5, 0.2, 0.2);
            const a = this.aimAngle(proj, player);
            this.cat(proj, c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20, a, this.shareDamage(proj, state, this.CatShare));
            if (this.variant() === V.Thrust) {
                const p = this.tipPos(proj, 0.5);
                this.fx(proj, 'RainbowBurstFX', p.X, p.Y, 0, 0.9, this.shareDamage(proj, state, this.BurstShare));
            }
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.45)) {
            sound(SoundID.Item57, c.X, c.Y, 0.8, 0, 0);
            const a = this.aimAngle(proj, player), dmg = this.shareDamage(proj, state, this.FanShare);
            for (let i = 0; i < 5; i++) { const b = a + (i - 2) * 0.22; this.cat(proj, c.X + Math.cos(b) * 20, c.Y + Math.sin(b) * 20, b, dmg); }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.5)) {
            sound(SoundID.Item57, c.X, c.Y, 1, -0.3, 0);
            sound(SoundID.Item67, c.X, c.Y, 0.7, 0.2, 0);
            const a = this.aimAngle(proj, player);
            this.shoot(proj, 'NyanComet', c.X + Math.cos(a) * 30, c.Y + Math.sin(a) * 30, Math.cos(a) * 13, Math.sin(a) * 13, this.shareDamage(proj, state, this.CometShare), 7);
            this.fx(proj, 'RainbowBurstFX', tip.X, tip.Y, 0, 1.2);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) { tintDust(a.X, a.Y, RAINBOW, 0, 0, hsv(ticks * 0.03), 1.2); tintDust(b.X, b.Y, RAINBOW, 0, 0, hsv(ticks * 0.03 + 0.5), 1.1); }
        this.light(c.X, c.Y, 0.6, 0.5, 0.8);
        if (ticks % this.SpinCatEvery === 7) {
            const ang = Math.atan2(a.Y - c.Y, a.X - c.X);
            this.cat(proj, a.X, a.Y, ang, this.shareDamage(proj, StickState.Spin, this.SpinCatShare), 10);
            sound(SoundID.Item57, a.X, a.Y, 0.35, 0.4, 0.2);
        }
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 8; i++) tintDust(point.X, point.Y, RAINBOW, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), hsv(i / 8), 1.3);
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Swing && this.once(proj, 'pop')) this.fx(proj, 'RainbowBurstFX', point.X, point.Y, 0, 0.6);
    }

    // the Nyan Wheel: a turning rainbow behind you while twirling
    drawBehind(proj, player, state, lightColor) {
        if (state !== StickState.Spin) return;
        const ring = fxTexture('Ring'), c = player.MountedCenter, tick = now();
        if (!ring) return;
        for (let i = 0; i < 6; i++) {
            const col = hsv(tick * 0.01 + i / 6, 0.8, 1), r = 0.5 - i * 0.035;
            drawFX(ring, c.X, c.Y, glow(col[0], col[1], col[2], 0.35), tick * 0.04, ring.Width / 2, ring.Height / 2, r, r);
        }
    }
    drawFront(proj, player, state, lightColor) {
        const h = this.tipPos(proj, 0.42), col = hsv(now() * 0.01, 0.5, 1);
        drawGlow(h.X, h.Y, 12 * proj.scale, glow(col[0], col[1], col[2], 0.35));
    }
}
