import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';
import { heartTick, onBeat, beatHit, beatPhase, tempoOf, setTempo, takeBeatHeal, heal, TEMPO_MAX } from './Heartbeat.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const BLOOD = 5, CRIMSON = 60;

const events = new Set();
const spinMem = new Map(); // proj -> turns already paid for
const V = { Systole: 0, Diastole: 1, Murmur: 2 };

// Heartstring Stick - dropped by the Crimson Mimic (20%). A sinew-strung staff with a living heart caged at its tip.
//  HEARTBEAT: the heart beats on its own (you hear it; a closing ring shows the next beat while you attack).
//  ON THE BEAT: hits that land on a beat deal +40% (+6% per tempo). The first on-beat hit of each beat
//         raises the TEMPO (max 5) - the heart beats faster - and heals 1 HP (2 at tempo 3+).
//         Miss two beats in a row and the tempo drops.
//  Tap combo: Systole (a quick jab) -> Diastole (a long, slow thrust) -> Murmur (a throbbing swing).
//  Wide "Lifeline": enemies it hits are tethered by a vein (max 3). For the next 4 beats every beat
//         squeezes blood out of them, down the vein to you (damage + a small heal, once per beat).
//  Twirl "Racing Heart": pay 3 HP per turn to raise the tempo (never below 40 life).
//  Heavy "Cardiac Arrest": a deep thrust. The first enemy it pierces has its heart stopped - held in
//         place (bosses are slowed) for 3 beats, crushed on each one, then shocked back for double.
//         Spends the tempo: more tempo = harder beats and a bigger heal at the end.
export class HeartstringStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 128;            // + 40-70% on the beat
    WideDPSMult = 1.3;       // + lifelines
    HeavyDPSMult = 1.85;      // + the stopped heart
    BaseKnockback = 4;
    SizeScale = 1.15;
    Bend = 0.7;
    WideScale = 1.2;
    HeavyScale = 1.25;

    Moves = [
        { s: StickState.Stab, v: V.Systole },
        { s: StickState.Stab, v: V.Diastole },
        { s: StickState.Swing, v: V.Murmur },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 36;
    SwingTime = 18; SwingArc = 2.4;
    WideTime = 26; WideArc = 3.8;
    HeavyTime = 42; HeavyArc = 3;
    SpinSpeed = 0.34;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;

    LifelineShare = 0.35;    // per pulse (4)
    MaxLifelines = 3;
    HeavyHitFrom = 0.35;     // the pull-back never spends the thrust
    HeartShare = 0.46;        // per beat (3, last one double), +15% per tempo spent
    Colors = [[120, 0, 20], [230, 40, 60], [255, 200, 200]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    damageBonus(player, state) { return onBeat(player) ? 1.4 + 0.06 * tempoOf(player) : 1; }

    // ---------- animation ----------
    swingAngleOffset(state, t) {
        // Murmur throbs: two little stutters in the cut, like an irregular heartbeat
        return state === StickState.Swing ? 0.07 * Math.sin(t * Math.PI * 4) * Math.sin(t * Math.PI) : 0;
    }
    swingEase(state, t) {
        if (state === StickState.WideSwing) return 1 - Math.pow(1 - t, 2.5);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (this.variant() === V.Diastole) {
            // a slow, deep thrust that eases out like the heart filling
            if (t < 0.55) return 1.2 * easeInOut(t / 0.55);
            if (t < 0.7) return 1.2;
            return 1.2 * (1 - easeInOut((t - 0.7) / 0.3));
        }
        if (t < 0.25) return 0.85 * (1 - Math.pow(1 - t / 0.25, 3));
        return 0.85 * (1 - easeInOut((t - 0.25) / 0.75));
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.35 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        const ph = beatPhase(player), beat = ph < 0.15 ? 1 - ph / 0.15 : 0;
        this.light(tip.X, tip.Y, 0.35 + 0.4 * beat, 0.05, 0.08);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.3, 0.6); }

    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const dir = player.direction;
        this.animateBody(proj, player, t < 0.35 ? -dir * 0.12 : dir * 0.25 * (t < 0.8 ? 1 : (1 - t) * 5));
        if (proj.owner === Main.myPlayer && this.crossed(prevT, t, 0.36)) this.lunge(player, 6);
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.NPCHit13, player.Center.X, player.Center.Y, 1, -0.6, 0.5);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5, 0.08, 0.1);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.dustAt(p.X, p.Y, BLOOD, 0, 0.5, 1, false);
        }
        if (state === StickState.HeavySwing) {
            // Cardiac Arrest: pull back, then drive the staff straight through
            const aim = this.aimOf(proj);
            let reach;
            if (t < 0.35) reach = -16 * easeInOut(t / 0.35);
            else if (t < 0.48) reach = -16 + 66 * (1 - Math.pow(1 - (t - 0.35) / 0.13, 3));
            else if (t < 0.8) reach = 50;
            else reach = 50 * (1 - easeInOut((t - 0.8) / 0.2));
            this.place(proj, player, aim + (t < 0.35 ? Math.sin(t * 60) * 0.015 : 0), -10 + reach, t >= 0.35 && t < 0.8 ? this.HeavyScale : 1);
            if (this.crossed(prevT, t, 0.36)) Effects.PlaySound(SoundID.Item71, tip.X, tip.Y, 1, 0.5, 0.7);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, BLOOD, 0, 0, 1, false);
        // Racing Heart: every full turn costs blood and quickens the heart
        const turn = Math.round(Math.PI * 2 / this.SpinSpeed);
        if (ticks % turn === 0 && proj.owner === Main.myPlayer) {
            if (player.statLife > 40 && tempoOf(player) < TEMPO_MAX) {
                player.statLife = player.statLife - 3;
                try { Terraria.CombatText['int NewText(Rectangle location, Color color, int amount, bool dramatic, bool dot)'](player.Hitbox, Color.new(200, 30, 40, 255), 3, false, true); } catch (e) { }
                setTempo(player, tempoOf(player) + 1);
                Effects.PlaySound(SoundID.NPCHit13, player.Center.X, player.Center.Y, 1, 0.2 + tempoOf(player) * 0.1, 0.45);
                for (let i = 0; i < 8; i++) this.dustAt(player.Center.X, player.Center.Y, BLOOD, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.2, false);
            }
        }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        const res = beatHit(player);
        if (res) {
            if (res === 'first') {
                if (takeBeatHeal(player)) heal(player, tempoOf(player) >= 3 ? 2 : 1);
                Effects.PlaySound(SoundID.NPCHit13, point.X, point.Y, 1, 0.3 + tempoOf(player) * 0.08, 0.6);
            }
            this.shoot(proj, 'PulseMark', point.X, point.Y, 0, 0, 0, 0, res === 'first' ? 1.2 : 0.8, 0, 0);
        }
        for (let i = 0; i < (res ? 8 : 4); i++) this.dustAt(point.X, point.Y, i % 2 ? BLOOD : CRIMSON, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1, false);
        if (state === StickState.WideSwing) this.tether(proj, player, npc);
        if (state === StickState.HeavySwing && this.once(proj, 'arrest')) {
            const tempo = tempoOf(player);
            setTempo(player, 0);
            this.shoot(proj, 'Heartstop', npc.Center.X, npc.Center.Y, 0, 0,
                this.shareDamage(proj, StickState.HeavySwing, this.HeartShare * (1 + 0.15 * tempo)), 0, npc.whoAmI, 3, tempo);
            Effects.PlaySound(SoundID.NPCHit13, point.X, point.Y, 1, -0.8, 0.9);
        }
    }

    tether(proj, player, npc) {
        if (proj.owner !== Main.myPlayer) return;
        const type = ModProjectile.getTypeByName('Lifeline');
        let count = 0;
        const max = Main.maxProjectiles ?? 1000;
        for (let i = 0; i < max; i++) {
            const p = Main.projectile[i];
            if (!p || !p.active || p.type !== type || p.owner !== proj.owner) continue;
            if (Math.round(p.ai.get_Item(0)) === npc.whoAmI) return; // already tethered
            count++;
        }
        if (count >= this.MaxLifelines) return;
        this.shoot(proj, 'Lifeline', npc.Center.X, npc.Center.Y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.LifelineShare), 0, npc.whoAmI, 0, 0);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        heartTick(Main.player[proj.owner]);
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.5, 1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const ph = beatPhase(player), beat = ph < 0.18 ? 1 - ph / 0.18 : 0, tempo = tempoOf(player);
            const tip = this.tipPos(proj, 0.5), c = player.MountedCenter;
            // the caged heart throbs on every beat
            drawGlow(tip.X, tip.Y, 8 + 10 * beat, glow(255, 40, 60, 0.3 + 0.6 * beat));
            // the closing ring: hit when it reaches you
            const ring = fxTexture('Ring');
            if (ring && state !== StickState.Charge) {
                const r = 24 + 70 * (1 - ph);
                const k = onBeat(player) ? 0.85 : 0.3;
                drawFX(ring, c.X, c.Y, glow(230, 40, 60, k), 0, ring.Width / 2, ring.Height / 2, r * 2 / ring.Width, r * 2 / ring.Height);
                if (beat > 0) drawFX(ring, c.X, c.Y, glow(255, 200, 200, beat * 0.7), 0, ring.Width / 2, ring.Height / 2, 52 / ring.Width, 52 / ring.Height);
            }
            // tempo: little hearts over your head
            const ht = fxTexture('Heart');
            if (ht) for (let i = 0; i < tempo; i++) {
                const x = c.X + (i - (tempo - 1) / 2) * 11, y = c.Y - 38;
                const s = 0.32 * (1 + 0.25 * beat);
                drawFX(ht, x, y, glow(255, 60, 80, 0.9), 0, ht.Width / 2, ht.Height / 2, s, s);
            }
        } catch (e) { }
        return res;
    }
}
