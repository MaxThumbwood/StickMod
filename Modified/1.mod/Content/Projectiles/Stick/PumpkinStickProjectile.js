import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnFlash } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const FIRE = 6, EMBER = 174, SMOKE = 31;

const events = new Set();
const V = { Bash: 0, BashBack: 1, Reap: 2 };

// ---- Candles in the lantern (per player, 0..3): lit by harvested souls, spent by the heavy ----
export const CANDLE_MAX = 3;
const candles = new Map(); // player -> { n, last }
export function candlesOf(player) {
    const c = candles.get(player.whoAmI);
    if (!c) return 0;
    const idle = Number(Main.GameUpdateCount) - c.last;
    if (idle < 900 || idle < 0) return c.n;   // they burn down after 15s
    return 0;
}
function setCandles(player, n) { candles.set(player.whoAmI, { n: Math.max(0, Math.min(CANDLE_MAX, n)), last: Number(Main.GameUpdateCount) }); }

// Hollowjack Stick - dropped by Pumpking (25%). A gnarled spooky-wood stick carrying a jack-o'-lantern,
// with Pumpking's scythe blade folded along the shaft.
//  Every hit sets enemies ablaze with Hellfire.
//  THE BLADE: for the Reap, the wide swing, the twirl and the heavy, the scythe blade flicks open at the
//         head - the stick reaches further and cuts with a reaper's edge.
//  HARVEST: a bladed hit on an enemy below 20% life reaps it (finished outright; bosses take +50%
//         instead) and its soul lights a candle in the lantern (up to 3, they burn out after 15s).
//  Tap combo: Bash -> Bash Back (blunt lantern blows) -> Reap (blade out, a long low cut).
//  Wide "Scythe Wave": blade open, the sweep throws a flaming scythe crescent.
//  Twirl "Reaper's Wheel": the open blade whirls in a ring of fire - it harvests too.
//  Heavy "Jack's Bounty": the slam spends the candles - 2 + 2 per candle jack-o'-lanterns crash down
//         around the target.
export class PumpkinStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 355;
    WideDPSMult = 1.35;      // + scythe wave
    HeavyDPSMult = 1.85;     // + pumpkins
    SpinDPSMult = 1.0;
    BaseKnockback = 6;
    SizeScale = 1.2;
    Bend = 0.7;
    WideScale = 1.2;
    HeavyScale = 1.25;

    Moves = [
        { s: StickState.Stab, v: V.Bash },
        { s: StickState.Swing, v: V.BashBack },
        { s: StickState.Swing, v: V.Reap },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 34;
    SwingTime = 17; SwingArc = 2.7;
    WideTime = 24; WideArc = 4.0;
    HeavyTime = 32; HeavyArc = 4.4;
    SpinSpeed = 0.36;
    StabRecovery = 7; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 3; HeavyHop = 2;
    HeavyHitFrom = 0.3;

    BladeReach = 0.12;       // +12% length with the blade open
    ReapBelow = 0.2;         // harvest threshold (life fraction)
    ReapCap = 12;            // a harvest finishes for at most 12x the hit
    ScytheShare = 0.62;      // scythe wave hit (x wide hit)
    BountyShare = 0.44;      // each falling jack-o'-lantern (x heavy hit)
    Colors = [[230, 90, 10], [255, 170, 40], [255, 240, 170]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    bladeOut(proj) {
        const state = this.stateOf(proj);
        if (state === StickState.Swing) return this.variant(proj) === V.Reap;
        return state === StickState.WideSwing || state === StickState.Spin || state === StickState.HeavySwing;
    }
    sizeMult(proj) { return this.bladeOut(proj) ? 1 + this.BladeReach : 1; }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.BashBack; }
    swingEase(state, t) {
        // the Reap: a slow, low draw, then the cut
        if (state === StickState.Swing && this.variant() === V.Reap) return t < 0.35 ? 0.12 * easeInOut(t / 0.35) : 0.12 + 0.88 * Math.pow((t - 0.35) / 0.65, 0.5);
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        // a blunt lantern bash: shove, hold, pull
        if (t < 0.3) return 1 - Math.pow(1 - t / 0.3, 2);
        if (t < 0.5) return 1;
        return 1 - easeInOut((t - 0.5) / 0.5);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.6 + 0.3 * pull, 0.35, 0.05);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X, tip.Y, FIRE, 0, -1, 1.1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, 0.2, 0.4); }

    OnMoveStart(proj, player, state, v) {
        if (this.bladeOut(proj)) Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.6, 0.6); // the blade snapping open
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item20, player.Center.X, player.Center.Y, 1, -0.4, 0.7);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.7, 0.4, 0.05);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? EMBER : FIRE, 0, -1, 1.1);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'scythe')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item71, c.X, c.Y, 1, -0.2, 0.9);
            this.shoot(proj, 'PumpkinScythe', c.X + Math.cos(aim) * 40, c.Y + Math.sin(aim) * 40, Math.cos(aim) * 9, Math.sin(aim) * 9,
                this.shareDamage(proj, state, this.ScytheShare), 5, 1.4, 0, 0);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'bounty')) {
            const m = aimTarget(proj, player, 500), lit = candlesOf(player);
            Effects.PlaySound(SoundID.Item20, m.X, m.Y, 1, -0.5, 0.8);
            const dmg = this.shareDamage(proj, state, this.BountyShare), n = 2 + 2 * lit;
            for (let i = 0; i < n; i++) {
                const x = m.X + (i - (n - 1) / 2) * 40 + Rand.NextFloat(-10, 10), y = m.Y - 420 - i % 2 * 60;
                this.shoot(proj, 'PumpkinBomb', x, y, Rand.NextFloat(-0.5, 0.5), 11, dmg, 6, m.Y - 8, 1, 0);
            }
            if (lit > 0) setCandles(player, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        const a = ticks * 0.3;
        for (let k = 0; k < 2; k++) {
            const b = a + k * Math.PI;
            this.dustAt(c.X + Math.cos(b) * 64, c.Y + Math.sin(b) * 44, k ? EMBER : FIRE, -Math.sin(b) * 2, -1, 1.3);
        }
        this.light(c.X, c.Y, 0.8, 0.45, 0.1);
    }

    // Harvest: a bladed hit on a weakened enemy finishes it.
    hitFlat(player, state, npc) {
        const p = this._proj;
        if (!p || !npc || !this.bladeOut(p) || npc.life > npc.lifeMax * this.ReapBelow) return 0;
        const base = this.damageValueFor(state);
        if (npc.boss) return Math.round(base * 0.5);
        return Math.min(npc.life + npc.defense, base * this.ReapCap);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        try { npc.AddBuff(BuffID.OnFire3, 240, false); } catch (e) { }
        const reaped = this.bladeOut(proj) && (npc.life <= 0 || (npc.boss && npc.life <= npc.lifeMax * this.ReapBelow));
        if (reaped && state !== StickState.HeavySwing) {
            const before = candlesOf(player);
            setCandles(player, before + 1);
            Effects.PlaySound(SoundID.NPCDeath6, point.X, point.Y, 1, 0.3, 0.6);
            spawnFlash(proj, point.X, point.Y, 50, 2, 12);
            for (let i = 0; i < 10; i++) this.dustAt(npc.Center.X, npc.Center.Y, EMBER, Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-4, -1), 1.4);
        }
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? SMOKE : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.2);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 44, 2, 12);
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
        try { drawStickSmear(proj, player, state, this.Colors, this.bladeOut(proj) ? 0.8 : 0.45, 1.2); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tk = Number(Main.GameUpdateCount);
            if (this.bladeOut(proj)) {
                // the scythe blade, opened at the head and curving back against the swing
                const blade = fxTexture('ScytheBlade'), a = this.tipPos(proj, 0.3), b = this.tipPos(proj, 0.45);
                const r = Math.atan2(b.Y - a.Y, b.X - a.X), dir = new ProjAI(proj, true)[2] || player.direction;
                const open = Math.min(1, this.progress(proj) * 5);
                if (blade) drawFX(blade, b.X, b.Y, lightColor, r + dir * (Math.PI / 2) * open, 0, blade.Height / 2, proj.scale, proj.scale, dir < 0);
            }
            // the lantern, brighter for every candle
            const tip = this.tipPos(proj, 0.44), lit = candlesOf(player);
            const flicker = 0.8 + 0.2 * Math.sin(tk * 0.5) * Math.sin(tk * 0.17);
            drawGlow(tip.X, tip.Y, (10 + 4 * lit) * flicker, glow(255, 130, 20, 0.35 + 0.12 * lit));
            for (let i = 0; i < lit; i++) drawGlow(tip.X + (i - (lit - 1) / 2) * 4, tip.Y - 2, 2.5 * flicker, glow(255, 240, 160, 0.9));
        } catch (e) { }
        return res;
    }
}
