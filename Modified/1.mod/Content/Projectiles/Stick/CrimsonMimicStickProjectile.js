import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnFlash, spawnBlast } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const ICHOR = 170, ICHOR2 = 169, BLOOD = 5;

const events = new Set();
const lastLeech = new Map(); // player -> tick of the last blood orb
const V = { Rend: 0, RendBack: 1, Gnash: 2 };

// Fleshmaw Coffer Stick (Crimson Mimic) - a staff topped with a fleshy, toothed Crimson chest.
//  Tap combo: Rend -> Rend back -> Gnash: a fast three-hit flurry. Every hit inflicts Ichor.
//  LEECH: hitting an enemy already covered in Ichor tears off a blood orb that flies back and heals you
//         (1-2 HP, at most twice a second).
//  Wide "Tendon Hook": a quick swing that throws a barbed tendon at the cursor. It latches onto the first
//         enemy or wall it hits and yanks you there.
//  Twirl: spatters ichor around you.
//  Heavy "Ichor Geyser": slam the coffer down - it erupts in a fountain of ichor that rains back down.
export class CrimsonMimicStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 116;
    WideDPSMult = 1.15;      // + the hook's hit and mobility
    HeavyDPSMult = 1.35;     // + geyser
    BaseKnockback = 4.5;
    SizeScale = 1.2;
    Bend = 0.6;
    WideScale = 1.2;
    HeavyScale = 1.4;

    Moves = [
        { s: StickState.Swing, v: V.Rend },
        { s: StickState.Swing, v: V.RendBack },
        { s: StickState.Stab, v: V.Gnash },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 40;
    StabTime = 13; StabReach = 36;
    SwingTime = 13; SwingArc = 2.2;
    WideTime = 22; WideArc = 3.6;
    HeavyTime = 30; HeavyArc = 3.4;
    SpinSpeed = 0.36;
    StabRecovery = 4; SwingRecovery = 4; WideRecovery = 10; HeavyRecovery = 16;
    BodyLean = 1.0; LungeSpeed = 2; HeavyHop = 0;
    SwingWeight = 1.2;

    LeechCooldown = 30;
    HookShare = 0.5;
    GeyserShare = 0.55;
    DropShare = 0.14;
    Colors = [[110, 10, 20], [230, 60, 40], [255, 220, 90]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.RendBack; }
    swingStartBias(state) {
        if (state === StickState.HeavySwing) return 0.9;
        return 0.5;
    }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            // claw rake: snaps through quickly, then drags
            return 1 - Math.pow(1 - Math.min(1, t * 1.25), 3);
        }
        if (state === StickState.HeavySwing) {
            // raise the coffer high, hang, then slam it into the ground
            if (t < 0.4) return -0.1 * easeInOut(t / 0.4);
            return -0.1 + 1.1 * Math.min(1, Math.pow((t - 0.4) / 0.25, 2));
        }
        return easeInOut(t);
    }
    swingAngleOffset(state, t) {
        // the rakes wobble like a chewing jaw
        if (state === StickState.Swing) return 0.08 * Math.sin(t * Math.PI * 3);
        return 0;
    }
    stabMotion(t) {
        // Gnash: lunge in, then three fast chews at full reach
        if (t < 0.3) return easeInOut(t / 0.3);
        if (t < 0.8) return 0.85 + 0.15 * Math.abs(Math.cos((t - 0.3) / 0.5 * Math.PI * 3));
        return 1 - easeInOut((t - 0.8) / 0.2) * 0.6;
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.3 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.4 * pull + 0.2, 0.15, 0.05);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, BLOOD, 0, 0.5, 1, false);
    }
    spinSound(player) { Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, 0.2, 0.4); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.NPCDeath13, player.Center.X, player.Center.Y, 1, -0.2, 0.5);
        if (state === StickState.Stab) Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.3, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.55, 0.2, 0.08);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? ICHOR : BLOOD, 0, 0, 1, Rand.Next(0, 2) === 0);
        }
        if (state === StickState.Stab) {
            for (const at of [0.4, 0.57, 0.73]) if (this.crossed(prevT, t, at)) Effects.PlaySound(SoundID.NPCHit1, tip.X, tip.Y, 1, 0.6, 0.3);
            return;
        }
        if (state === StickState.WideSwing && t >= 0.45 && this.once(proj, 'hook')) {
            // throw the tendon from the coffer at the cursor
            const a = this.aimOf(proj), sp = 17;
            this.shoot(proj, 'TendonHook', tip.X, tip.Y, Math.cos(a) * sp, Math.sin(a) * sp, this.shareDamage(proj, StickState.WideSwing, this.HookShare), 3, 0, 0, -1);
            Effects.PlaySound(SoundID.Item17, tip.X, tip.Y, 1, -0.3, 0.7);
            for (let i = 0; i < 6; i++) this.dustAt(tip.X, tip.Y, BLOOD, Math.cos(a) * 3 + Rand.NextFloat(-1, 1), Math.sin(a) * 3 + Rand.NextFloat(-1, 1), 1.2, false);
            return;
        }
        if (state === StickState.HeavySwing && t >= 0.68 && this.once(proj, 'geyser')) {
            // erupts where the coffer lands (or at the tip if it hit nothing)
            this.geyser(proj, player, tip);
        }
    }

    geyser(proj, player, at) {
        const x = at.X, y = at.Y;
        Effects.PlaySound(SoundID.Item14, x, y, 1, -0.1, 0.6);
        Effects.PlaySound(SoundID.NPCDeath13, x, y, 1, 0.3, 0.5);
        spawnFlash(proj, x, y, 130, 1, 10);
        spawnBlast(proj, x, y, 120, this.shareDamage(proj, StickState.HeavySwing, this.GeyserShare), 6, 13);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.DropShare);
        for (let i = 0; i < 7; i++) {
            const a = -Math.PI / 2 + (i - 3) * 0.17 + Rand.NextFloat(-0.06, 0.06);
            const sp = Rand.NextFloat(9, 13);
            this.shoot(proj, 'IchorDrop', x, y - 6, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 2, 0, 0, 0);
        }
        for (let i = 0; i < 18; i++) this.dustAt(x, y, i % 2 ? ICHOR : ICHOR2, Rand.NextFloat(-3, 3), Rand.NextFloat(-9, -2), 1.4, false);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ICHOR, 0, 0, 1);
        if (ticks % 4 === 0) this.dustAt(a.X, a.Y, BLOOD, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 0), 1, false);
        this.light(a.X, a.Y, 0.5, 0.2, 0.05);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        let wasIchored = false;
        try { wasIchored = npc.FindBuffIndex(BuffID.Ichor) >= 0; } catch (e) { }
        try { npc.AddBuff(BuffID.Ichor, state === StickState.Spin ? 180 : 360, false); } catch (e) { }
        // Leech: blood orb back to the owner
        const now = Number(Main.GameUpdateCount), last = lastLeech.get(player.whoAmI) ?? -9999;
        if (wasIchored && (now - last >= this.LeechCooldown || now < last) && !npc.friendly && npc.lifeMax > 5) {
            lastLeech.set(player.whoAmI, now);
            const heal = state === StickState.HeavySwing || state === StickState.WideSwing ? 2 : 1 + (Rand.Next(0, 3) === 0 ? 1 : 0);
            this.shoot(proj, 'IchorDrop', point.X, point.Y, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 0, 0, heal, 1, 0);
        }
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 2 ? BLOOD : ICHOR, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2, i % 2 === 0);
        if (state !== StickState.Spin) spawnFlash(proj, point.X, point.Y, 28, 0, 10);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && this.once(proj, 'geyser')) this.geyser(proj, player, point);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
        try { drawStickSmear(proj, player, state, this.Colors, 0.6, 1.0); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            const pulse = 0.5 + 0.5 * Math.sin(Number(Main.GameUpdateCount) * 0.15); // a heartbeat
            drawGlow(tip.X, tip.Y, 10 + pulse * 3, glow(230, 60, 40, 0.25 + pulse * 0.15));
        } catch (e) { }
        return res;
    }
}
