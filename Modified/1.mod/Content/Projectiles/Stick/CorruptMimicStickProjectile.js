import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow, sparkle, spawnFlash, spawnBlast } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const CURSED = 75, VILE = 14, GIBS = 18;

// ---- Hunger (per player, 0..6): built by hits, eaten by the heavy swing ----
export const HUNGER_MAX = 6;
const hunger = new Map(); // player -> { n, last }
export function getHunger(player) {
    const h = hunger.get(player.whoAmI);
    if (!h) return 0;
    const idle = Number(Main.GameUpdateCount) - h.last;
    if (idle < 180 || idle < 0) return h.n;
    return Math.max(0, h.n - 1 - Math.floor((idle - 180) / 60));
}
function setHunger(player, n) {
    n = Math.max(0, Math.min(HUNGER_MAX, n));
    hunger.set(player.whoAmI, { n, last: Number(Main.GameUpdateCount) });
    try {
        const t = ModBuff.getTypeByName('CofferHunger');
        if (t > 0) {
            const i = player.FindBuffIndex(t);
            if (n <= 0) { if (i >= 0) player.DelBuff(i); }
            else player.AddBuff(t, 180 + 60 * n, true);
        }
    } catch (e) { }
}

const events = new Set();
const hop = new Map(); // proj -> { landed } wide swing hop state
const V = { Chomp: 0, Gnash: 1, Lid: 2 };

// Gnashing Coffer Stick (Corrupt Mimic) - a staff with a living, toothed Corruption chest for a head.
//  Tap combo: Chomp (a double bite) -> Gnash (a deeper double bite) -> Lid Slam (an overhead smash).
//             Bites and slams inflict Cursed Inferno.
//  HUNGER: every hit feeds the coffer (max 6, shown above you as teeth). It gets hungry again if you stop.
//  Wide "Mimic Hop": you hop at the cursor like a mimic and swing as you land - landing sends out a
//             cursed shockwave.
//  Twirl: the coffer chatters; spin bites feed Hunger.
//  Heavy "Gorge": the coffer throws up everything it ate - 2 + 2 per Hunger cursed bile globs that land
//             as burning puddles.
export class CorruptMimicStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 116;
    WideDPSMult = 1.25;      // + landing shockwave
    HeavyDPSMult = 1.4;      // + bile (scales with Hunger)
    BaseKnockback = 5.5;
    SizeScale = 1.2;
    Bend = 0.5;
    WideScale = 1.25;
    HeavyScale = 1.4;

    Moves = [
        { s: StickState.Stab, v: V.Chomp },
        { s: StickState.Stab, v: V.Gnash },
        { s: StickState.Swing, v: V.Lid },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 16; StabReach = 34;
    SwingTime = 19; SwingArc = 2.6;
    WideTime = 30; WideArc = 4.0;
    HeavyTime = 32; HeavyArc = 4.4;
    SpinSpeed = 0.33;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 1.1; LungeSpeed = 2.5; HeavyHop = 0;

    HopSpeed = 7;
    QuakeShare = 0.45;
    BileShare = 0.12;        // per glob (its puddle keeps hurting)
    Colors = [[90, 40, 140], [140, 230, 40], [230, 255, 190]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingStartBias(state) {
        if (state === StickState.Swing && this.variant() === V.Lid) return 0.85;
        return 0.5;
    }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            // Lid Slam: lift, hang, SLAM
            if (t < 0.35) return -0.12 * easeInOut(t / 0.35);
            return -0.12 + 1.12 * Math.min(1, Math.pow((t - 0.35) / 0.4, 2.2));
        }
        if (state === StickState.HeavySwing) {
            // rear back and heave forward (the coffer "throws up")
            if (t < 0.4) return -0.2 * easeInOut(t / 0.4);
            if (t < 0.55) return -0.2 + 0.8 * easeInOut((t - 0.4) / 0.15);
            return 0.6 + 0.08 * Math.sin((t - 0.55) * 30) * (1 - t); // shudders while spewing
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        // two bites: jab-snap, jab-snap
        const bites = this.variant() === V.Gnash ? 2 : 2;
        const reach = this.variant() === V.Gnash ? 1 : 0.8;
        const u = (t * bites) % 1, which = Math.floor(t * bites);
        const r = u < 0.45 ? easeInOut(u / 0.45) : 1 - easeInOut((u - 0.45) / 0.55) * 0.7;
        return Math.min(1, r * (which === bites - 1 ? reach : reach * 0.85)) * (t > 0.9 ? 1 - (t - 0.9) * 10 * 0.3 : 1);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.3 + pull * 1.2), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.2, 0.45 * pull + 0.15, 0.1);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, CURSED, 0, -0.5, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, 0.4, 0.4); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.WideSwing && proj.owner === Main.myPlayer) {
            // Mimic Hop
            const aim = this.aimOf(proj), dir = Math.cos(aim) >= 0 ? 1 : -1;
            player.velocity = Vector2.new(dir * this.HopSpeed, -7.5 * player.gravDir);
            try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
            hop.set(proj.whoAmI, { airborne: false });
            Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.4, 1);
        }
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.NPCDeath12, player.Center.X, player.Center.Y, 1, 0.2, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const n = getHunger(player);
        this.light(tip.X, tip.Y, 0.25, 0.5 + n * 0.05, 0.1);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? VILE : CURSED, 0, 0, 1);
        }
        if (state === StickState.Stab) {
            // each bite clacks shut
            for (const at of [0.22, 0.72]) if (this.crossed(prevT, t, at)) Effects.PlaySound(SoundID.NPCHit1, tip.X, tip.Y, 1, 0.5, 0.35);
            return;
        }
        if (state === StickState.WideSwing && proj.owner === Main.myPlayer) {
            const h = hop.get(proj.whoAmI);
            if (h) {
                if (player.velocity.Y !== 0) h.airborne = true;
                else if (h.airborne && this.once(proj, 'land')) this.quake(proj, player);
            }
            if (t >= 1 && this.once(proj, 'land')) this.quake(proj, player);
            return;
        }
        if (state === StickState.HeavySwing && t >= 0.55 && t < 0.85) {
            // Gorge: spew bile in pulses
            const total = 2 + 2 * getHunger(player);
            const step = Math.floor((t - 0.55) / 0.3 * total), prevStep = Math.floor((Math.max(0.55, prevT) - 0.55) / 0.3 * total);
            if (t >= 0.55 && (step !== prevStep || prevT < 0.55)) this.spew(proj, player, tip);
            if (this.crossed(prevT, t, 0.84)) setHunger(player, 0);
        }
    }

    spew(proj, player, tip) {
        const aim = this.aimOf(proj);
        const a = aim + Rand.NextFloat(-0.25, 0.25) - 0.25 * (Math.cos(aim) >= 0 ? 1 : -1) * (Math.abs(Math.cos(aim)) > 0.3 ? 1 : 0);
        const sp = Rand.NextFloat(7, 10);
        this.shoot(proj, 'CursedBile', tip.X, tip.Y, Math.cos(a) * sp, Math.sin(a) * sp - 2, this.shareDamage(proj, StickState.HeavySwing, this.BileShare), 2, 0, 0);
        Effects.PlaySound(SoundID.Item95, tip.X, tip.Y, 1, Rand.NextFloat(-0.2, 0.2), 0.4);
        for (let i = 0; i < 3; i++) this.dustAt(tip.X, tip.Y, CURSED, Math.cos(a) * 4 + Rand.NextFloat(-1, 1), Math.sin(a) * 4 + Rand.NextFloat(-1, 1), 1.3);
    }

    quake(proj, player) {
        const x = player.Center.X, y = player.position.Y + player.height;
        Effects.PlaySound(SoundID.Item14, x, y, 1, -0.2, 0.7);
        spawnFlash(proj, x, y, 120, 1, 9);
        spawnBlast(proj, x, y - 10, 140, this.shareDamage(proj, StickState.WideSwing, this.QuakeShare), 7, 12);
        for (let i = 0; i < 16; i++) this.dustAt(x, y, i % 2 ? CURSED : VILE, (i % 2 ? 1 : -1) * Rand.NextFloat(2, 7), Rand.NextFloat(-3, -0.5), 1.4);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, CURSED, 0, 0, 1.1);
        if (ticks % 5 === 0) this.dustAt(a.X, a.Y, GIBS, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1, false);
        if (ticks % 10 === 0) Effects.PlaySound(SoundID.NPCHit1, a.X, a.Y, 1, 0.6, 0.25);
        this.light(a.X, a.Y, 0.2, 0.5, 0.1);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        try { npc.AddBuff(BuffID.CursedInferno, state === StickState.Stab ? 120 : 240, false); } catch (e) { }
        const before = getHunger(player);
        setHunger(player, before + 1);
        if (before + 1 === HUNGER_MAX && before < HUNGER_MAX) Effects.PlaySound(SoundID.NPCDeath13, player.Center.X, player.Center.Y, 1, 0.3, 0.5);
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? VILE : CURSED, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        if (state !== StickState.Spin) spawnFlash(proj, point.X, point.Y, 30, 0, 9);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Swing && this.variant() === V.Lid) {
            Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, 0.4, 0.4);
            for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, CURSED, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, -1), 1.2);
        }
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); hop.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); hop.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
        const n = getHunger(player), tk = Number(Main.GameUpdateCount);
        try { drawStickSmear(proj, player, state, this.Colors, 0.5 + n * 0.06, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 10 + n * 2, glow(120, 230, 30, 0.3 + n * 0.06));
            // Hunger: little fangs above the head, the newest twitching
            const c = player.MountedCenter;
            for (let i = 0; i < n; i++) {
                const x = c.X + (i - (n - 1) / 2) * 8, y = c.Y - 36 + (i === n - 1 ? Math.sin(tk * 0.4) : 0);
                drawGlow(x, y, 5, glow(120, 230, 40, 0.6));
                drawGlow(x, y + 2, 2, glow(240, 255, 210, 0.95));
            }
        } catch (e) { }
        return res;
    }
}
