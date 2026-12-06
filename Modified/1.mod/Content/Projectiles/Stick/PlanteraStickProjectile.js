import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnFlash, spawnBlast } from './../../Sticks/StickFX.js';
import { hooksOf, plantHook } from './PlanteraHook.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const PETAL = 166, LEAF = 167, JUNGLE = 40;

const events = new Set();
const rageLock = new Map(); // proj -> was the owner below half life when the attack started
const V = { Lash: 0, Backlash: 1, Bite: 2 };

// Wild Bloom: below half life the bulb's jaws open (Plantera's second phase).
export function blooming(player) {
    try { return player.statLife * 2 < player.statLifeMax2; } catch (e) { return false; }
}

// Thornbloom Stick - dropped by Plantera (25%). A thorny tentacle-vine with Plantera's bulb at the head.
//  Tentacle-bendy: it lags and coils through every swing.
//  HOOKS: the Hook Bite drives one of Plantera's hooks into the enemy (up to 3 at once, 8s). Each hook
//         stays tethered to you by a thorny vine: the enemy is LEASHED (light enemies can't get further
//         than ~18 tiles from you) and the thorns squeeze it every second.
//  Tap combo: Lash -> Backlash -> Hook Bite.
//  WILD BLOOM: below half life the jaws open - attacks are 12% faster and every Hook Bite heals 3 life.
//  Wide "Spiked Volley": the swing flings 3 spiky balls that bounce around the room.
//  Twirl "Reel": the twirl winds the vines in, dragging every hooked enemy toward you.
//  Heavy "Uproot": the slam tears every hook out at once - each hooked enemy is ripped toward you
//         for a big hit. With no hooks out, the bulb slams a poisonous bloom instead.
export class PlanteraStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 265;
    WideDPSMult = 1.35;       // + spiky balls
    HeavyDPSMult = 1.85;      // + uproot / bloom
    SpinDPSMult = 1.0;
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 1.2;              // tentacle
    WideBend = 1.5;
    MaxBend = 0.9;
    Segments = 6;
    WideScale = 1.2;
    HeavyScale = 1.35;

    Moves = [
        { s: StickState.Swing, v: V.Lash },
        { s: StickState.Swing, v: V.Backlash },
        { s: StickState.Stab, v: V.Bite },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 15; StabReach = 44;
    SwingTime = 16; SwingArc = 2.5;
    WideTime = 24; WideArc = 4.0;
    HeavyTime = 32; HeavyArc = 4.4;
    SpinSpeed = 0.36;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 4.5; HeavyHop = 2;
    HeavyHitFrom = 0.3;

    SqueezeShare = 0.28;     // vine squeeze per second, per hook (x tap hit)
    BallShare = 0.36;        // each spiky ball hit (x wide hit)
    UprootShare = 1.15;       // each hook torn out (x heavy hit)
    BloomShare = 0.9;        // bloom with no hooks (x heavy hit)
    BiteHeal = 3;
    Colors = [[200, 40, 120], [255, 120, 190], [255, 230, 240]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    raging(proj) {
        let r = rageLock.get(proj.whoAmI);
        if (r === undefined) { r = blooming(Main.player[proj.owner]); rageLock.set(proj.whoAmI, r); }
        return r;
    }
    timeMult(proj) { return this.raging(proj) ? 0.88 : 1; }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Backlash; }
    swingEase(state, t) {
        // a tentacle: slow start, whipping finish
        if (state === StickState.HeavySwing) return t < 0.3 ? -0.1 * easeInOut(t / 0.3) : -0.1 + 1.1 * Math.pow((t - 0.3) / 0.7, 0.6);
        return Math.pow(easeInOut(t), 1.3);
    }
    swingAngleOffset(state, t) {
        // coils: a slithering sway on top of every swing
        return state === StickState.Swing || state === StickState.WideSwing ? 0.08 * Math.sin(t * Math.PI * 3) * (1 - t) : 0;
    }
    stabMotion(t) {
        // the bite: lunge, snap the jaws (a small recoil), lunge again, pull back
        if (t < 0.25) return 1 - Math.pow(1 - t / 0.25, 3);
        if (t < 0.35) return 1 - 0.18 * Math.sin((t - 0.25) / 0.1 * Math.PI);
        if (t < 0.5) return 1.05;
        return 1.05 - 1.05 * easeInOut((t - 0.5) / 0.5);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.4 + 0.3 * pull, 0.1, 0.3);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, PETAL, 0, -0.5, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Grass, player.Center.X, player.Center.Y, 1, -0.2, 0.7); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.Stab && v === V.Bite) Effects.PlaySound(SoundID.Item17, player.Center.X, player.Center.Y, 1, -0.3, 0.7);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? PETAL : JUNGLE, 0, 0, 1);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'balls')) {
            const tip = this.tipPos(proj, 0.4);
            Effects.PlaySound(SoundID.Item17, tip.X, tip.Y, 1, 0.1, 0.8);
            const dmg = this.shareDamage(proj, state, this.BallShare);
            for (let i = -1; i <= 1; i++) {
                const a = aim + i * 0.3, sp = 9 + Rand.NextFloat(0, 2);
                this.shoot(proj, 'PlanteraThornBall', tip.X, tip.Y, Math.cos(a) * sp, Math.sin(a) * sp - 2, dmg, 4, 0, 0, 0);
            }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'uproot')) this.uproot(proj, player);
    }

    uproot(proj, player) {
        const state = StickState.HeavySwing;
        const hooks = hooksOf(proj.owner);
        const c = player.MountedCenter;
        if (hooks.length === 0) {
            const tip = this.tipPos(proj);
            Effects.PlaySound(SoundID.Item14, tip.X, tip.Y, 1, 0.2, 0.6);
            spawnFlash(proj, tip.X, tip.Y, 90, 2, 9);
            spawnBlast(proj, tip.X, tip.Y, 170, this.shareDamage(proj, state, this.BloomShare), 6, 22);
            return;
        }
        Effects.PlaySound(SoundID.Item17, c.X, c.Y, 1, -0.6, 0.9);
        const dmg = this.shareDamage(proj, state, this.UprootShare);
        for (const h of hooks) {
            const ai = new ProjAI(h);
            ai[1] = 1;      // rip
            ai[2] = dmg;
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, PETAL, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1.1);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, LEAF, 0, 0, 1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.4, 0.1, 0.3);
        // reel: hooked enemies are wound in
        if (ticks % 4 === 0) for (const h of hooksOf(proj.owner)) new ProjAI(h, true)[2] = 1;
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        try { npc.AddBuff(BuffID.Poisoned, 240, false); } catch (e) { }
        if (state === StickState.Stab && this.variant() === V.Bite && this.once(proj, 'hook')) {
            Effects.PlaySound(SoundID.NPCHit18, point.X, point.Y, 1, 0.2, 0.6);
            plantHook(this, proj, npc, this.shareDamage(proj, state, this.SqueezeShare));
            if (this.raging(proj)) try { player.Heal(this.BiteHeal); } catch (e) { }
        }
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? PETAL : JUNGLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.15);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 40, 0, 9);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, LEAF, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.1, false);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); rageLock.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); rageLock.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        const rage = state === StickState.Charge ? blooming(player) : this.raging(proj);
        try { drawStickSmear(proj, player, state, this.Colors, rage ? 0.8 : 0.55, 1.15); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.42), tk = Number(Main.GameUpdateCount);
            const pulse = 0.85 + 0.15 * Math.sin(tk * (rage ? 0.4 : 0.2));
            drawGlow(tip.X, tip.Y, (rage ? 14 : 8) * pulse, glow(255, 90, 170, rage ? 0.5 : 0.3));
            if (rage) {
                // Wild Bloom: the jaws open around the bulb, gnashing
                const jaws = fxTexture('PlanteraJaws'), a = this.tipPos(proj, 0.3), b = this.tipPos(proj, 0.5);
                const r = Math.atan2(b.Y - a.Y, b.X - a.X), gnash = 0.25 + 0.2 * Math.abs(Math.sin(tk * 0.3));
                if (jaws) for (const s of [-1, 1])
                    drawFX(jaws, tip.X, tip.Y, lightColor, r + s * gnash, 2, jaws.Height / 2, proj.scale, proj.scale, s < 0);
            }
        } catch (e) { }
        return res;
    }
}
