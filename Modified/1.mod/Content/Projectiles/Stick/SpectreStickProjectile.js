import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnFlash } from './../../Sticks/StickFX.js';
import { startRecording, recordFrame, endRecording } from './SpectreEcho.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SPIRIT = 180, BLUE = 15;

const events = new Set();
const recs = new Map(); // proj -> recording id of the running move
const V = { Pierce: 0, Reap: 1, Rend: 2 };

// Spectral Stick - crafted from Spectre Bars and Ectoplasm. A pale spectre-bar stick with a hooded mask.
//  ETHEREAL: it passes through walls and hits enemies behind them.
//  PHANTOM DOUBLE: a ghost twin of the stick follows you. Every move you make, it repeats a moment
//         later - the same stab, the same swing - for 40% damage. Twin hits heal you (1 life, up to 4/s).
//  Tap combo: Pierce -> Reap -> Rend.
//  Wide "Mirror Image": the twin swings at the same time as you, mirrored across your aim - a pincer.
//  Twirl: the twin twirls crossed with yours, a quarter-turn behind.
//  Heavy "Spirit Release": the twin repeats your slam, then breaks free and hunts enemies on its own,
//         spinning through them for 2 seconds.
export class SpectreStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 270;
    WideDPSMult = 1.25;      // + mirrored twin (0.4)
    HeavyDPSMult = 1.7;      // + twin replay + released spirit
    SpinDPSMult = 1.05;       // + crossed twin
    BaseKnockback = 4.5;
    SizeScale = 1.2;
    Bend = 0.6;
    WideScale = 1.25;
    HeavyScale = 1.3;
    PhaseThroughWalls = true;

    Moves = [
        { s: StickState.Stab, v: V.Pierce },
        { s: StickState.Swing, v: V.Reap },
        { s: StickState.Swing, v: V.Rend },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 40;
    SwingTime = 16; SwingArc = 2.6;
    WideTime = 24; WideArc = 3.6;
    HeavyTime = 30; HeavyArc = 4.4;
    SpinSpeed = 0.38;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 0.9; LungeSpeed = 3.5; HeavyHop = 0;
    HeavyHitFrom = 0.3;

    TwinShare = 0.55;         // every twin hit (x the hit it copies)
    SpiritShare = 0.45;      // released spirit, each hit every 1/3s (x heavy hit)
    TwinDelay = 16;          // ticks the twin lags behind
    Colors = [[60, 120, 230], [130, 210, 255], [235, 250, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Rend; }
    swingEase(state, t) {
        // ghostly: drifts, then cuts
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.08 * easeInOut(t / 0.3) : 0.08 + 0.92 * Math.pow((t - 0.3) / 0.7, 0.55);
        if (state === StickState.Swing) return t < 0.2 ? 0.06 * t / 0.2 : 0.06 + 0.94 * easeInOut((t - 0.2) / 0.8);
        return easeInOut(t);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.1, 0.3 + 0.3 * pull, 0.6 + 0.3 * pull);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, SPIRIT, 0, -0.8, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.3, 0.6); }

    OnMoveStart(proj, player, state, v) {
        if (proj.owner !== Main.myPlayer) return;
        const old = recs.get(proj.whoAmI);
        if (old !== undefined) endRecording(old);
        const c = player.MountedCenter, aim = this.aimOf(proj);
        const mirror = state === StickState.WideSwing;
        const delay = mirror ? 1 : state === StickState.Spin ? Math.max(2, Math.round(Math.PI / 2 / this.SpinSpeed)) : this.TwinDelay;
        const id = startRecording(c.X, c.Y, aim, this.hitRadius(proj) / Math.max(0.01, proj.scale), state === StickState.Spin);
        recs.set(proj.whoAmI, id);
        const share = state === StickState.Spin ? StickState.Spin : state;
        this.shoot(proj, 'SpectreEcho', c.X, c.Y, 0, 0, this.shareDamage(proj, share, this.TwinShare), 3, id, mirror ? 1 : 0, delay);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item103, c.X, c.Y, 1, -0.2, 0.6);
        if (mirror) Effects.PlaySound(SoundID.Item8, c.X, c.Y, 1, -0.4, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? SPIRIT : BLUE, 0, -0.5, 1);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.85) && this.once(proj, 'release')) {
            const tip = this.tipPos(proj, 0.3), aim = this.aimOf(proj);
            Effects.PlaySound(SoundID.Item71, tip.X, tip.Y, 1, -0.3, 0.8);
            spawnFlash(proj, tip.X, tip.Y, 60, 2, 10);
            this.shoot(proj, 'SpectreEcho', tip.X, tip.Y, Math.cos(aim) * 9, Math.sin(aim) * 9,
                this.shareDamage(proj, state, this.SpiritShare), 4, -1, 2, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        if (ticks % 3 === 0) this.dustAt(c.X + Rand.NextFloat(-50, 50), c.Y + Rand.NextFloat(-40, 40), SPIRIT, 0, -0.6, 0.9);
        this.light(c.X, c.Y, 0.15, 0.35, 0.7);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 2 ? SPIRIT : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 40, 0, 10);
    }

    // ---------- bookkeeping ----------
    stopRec(proj) {
        const id = recs.get(proj.whoAmI);
        if (id !== undefined) endRecording(id);
        recs.delete(proj.whoAmI);
    }
    OnSpawn(proj) { this.clearEvents(proj); this.stopRec(proj); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); this.stopRec(proj); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const state = new ProjAI(proj)[0];
        const id = recs.get(proj.whoAmI);
        if (id !== undefined) {
            if (state === StickState.Recover || state === StickState.Charge) this.stopRec(proj);
            else recordFrame(id, this.shapePoints(proj), proj.scale);
        }
        recordSmear(this, proj, Main.player[proj.owner], state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.6, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.44), pulse = 0.85 + 0.15 * Math.sin(Number(Main.GameUpdateCount) * 0.15);
            drawGlow(tip.X, tip.Y, 10 * pulse, glow(90, 170, 255, 0.4));
            // the mask's eyes
            drawGlow(tip.X, tip.Y, 3 * pulse, glow(230, 250, 255, 0.9));
        } catch (e) { }
        return res;
    }
}
