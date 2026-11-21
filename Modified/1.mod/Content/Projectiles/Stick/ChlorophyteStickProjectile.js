import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow, sparkle, spawnFlash } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const CHLORO = 157, TERRA = 107, LEAF = 2;

const events = new Set();
// ---- Growth (per player, 0..10): every hit grows the stave; it withers back once you stop ----
export const GROWTH_MAX = 10;
const growth = new Map(); // player -> { n, last }
export function getGrowth(player) {
    const g = growth.get(player.whoAmI);
    if (!g) return 0;
    const idle = Number(Main.GameUpdateCount) - g.last;
    if (idle < 180 || idle < 0) return g.n;
    return Math.max(0, g.n - Math.floor((idle - 180) / 45) - 1);
}
function setGrowth(player, n) { growth.set(player.whoAmI, { n: Math.max(0, Math.min(GROWTH_MAX, n)), last: Number(Main.GameUpdateCount) }); }
const growLock = new Map(); // proj -> growth when the attack started (so the stave does not jump mid-swing)
const sunLock = new Map(); // proj -> photosynthesis locked when the attack starts
const V = { Whip: 0, Recoil: 1, Thorn: 2 };

// Photosynthesis: in daylight on (or above) the surface.
export function inSunlight(player) {
    try { return Main.dayTime && player.Center.Y / 16 < Main.worldSurface; } catch (e) { return false; }
}

// Chlorophyte Stick - a living, whip-flexible staff.
//  Very bendy: the staff lags and cracks like a whip, overshooting every swing and springing back.
//  Tap combo: Whip Cut (overshoots) -> Recoil (snaps back the other way) -> Thorn Jab (a wobbling stab).
//  GROWTH: every hit makes the stave grow (max 10): +4% length per stage, sprouting more leaves.
//          It withers back one stage at a time after 3s without a hit. Hits also poison.
//  PHOTOSYNTHESIS: in daylight on the surface, attacks are 15% faster and every hit grows 2 stages.
//  Wide "Vine Lash": the staff shoots out into a long vine mid-swing (longer with Growth); enemies it
//             hits are entangled (slowed, poisoned and squeezed for 3s).
//  Twirl: a ring of leaves.
//  Heavy "Verdant Bloom": the slam plants a chlorophyte bulb that swells and bursts into razor leaves -
//             6 + 1 per Growth stage. The bloom spends the Growth.
export class ChlorophyteStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 150;
    WideDPSMult = 1.3;       // + vines
    HeavyDPSMult = 1.7;      // + bloom
    BaseKnockback = 4.5;
    SizeScale = 1.25;
    Bend = 1.4;              // very whippy
    WideBend = 1.6;
    MaxBend = 0.95;
    Segments = 6;
    WideScale = 1.1;         // the vine growth comes from sizeMult instead
    HeavyScale = 1.4;

    Moves = [
        { s: StickState.Swing, v: V.Whip },
        { s: StickState.Swing, v: V.Recoil },
        { s: StickState.Stab, v: V.Thorn },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 38;
    SwingTime = 17; SwingArc = 2.3;
    WideTime = 26; WideArc = 3.8;
    HeavyTime = 30; HeavyArc = 4.6;
    SpinSpeed = 0.34;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 3.5; HeavyHop = 2;

    VineShare = 0.1;         // vine squeeze, 6 times over 3s
    LeafShare = 0.15;        // each razor leaf (6 + growth)
    VineGrowth = 0.75;       // +75% length at the peak of the vine lash
    GrowthStep = 0.04;
    Colors = [[40, 200, 60], [150, 255, 110], [235, 255, 210]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- modifiers ----------
    timeMult(proj) {
        let sun = sunLock.get(proj.whoAmI);
        if (sun === undefined) { sun = inSunlight(Main.player[proj.owner]); sunLock.set(proj.whoAmI, sun); }
        return sun ? 0.87 : 1;
    }
    lockedGrowth(proj) {
        let g = growLock.get(proj.whoAmI);
        if (g === undefined) { g = getGrowth(Main.player[proj.owner]); growLock.set(proj.whoAmI, g); }
        return g;
    }
    sizeMult(proj) {
        const grown = 1 + this.GrowthStep * this.lockedGrowth(proj);
        if (this.stateOf(proj) !== StickState.WideSwing) return grown;
        const t = this.progress(proj);
        return grown + (this.VineGrowth + 0.04 * this.lockedGrowth(proj)) * Math.sin(Math.PI * Math.min(1, t * 1.05));
    }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Recoil; }
    swingEase(state, t) {
        // ease-out-back: overshoot past the end of the arc, then settle
        const back = (u, k) => 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2);
        if (state === StickState.Swing) return this.variant() === V.Recoil ? back(t, 2.2) : back(t, 1.6);
        if (state === StickState.WideSwing) return back(t, 1.2);
        if (state === StickState.HeavySwing) {
            if (t < 0.35) return -0.15 * easeInOut(t / 0.35);
            const u = (t - 0.35) / 0.65;
            return -0.15 + 1.15 * back(u, 1.4);
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        // a thorn jab that wobbles at full reach
        if (t < 0.35) return 1 - Math.pow(1 - t / 0.35, 3);
        if (t < 0.65) return 1 + 0.08 * Math.sin((t - 0.35) / 0.3 * Math.PI * 3);
        return 1 - easeInOut((t - 0.65) / 0.35);
    }
    swingAngleOffset(state, t) {
        // the Thorn Jab and swings sway a little like a branch in wind
        return state === StickState.Swing ? 0.05 * Math.sin(t * Math.PI * 4) * (1 - t) : 0;
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.35 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.1, 0.4 + 0.4 * pull, 0.15);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, CHLORO, 0, -0.4, 0.9);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.1, 0.8); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.WideSwing) Effects.PlaySound(SoundID.Item17, player.Center.X, player.Center.Y, 1, -0.2, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const sun = this.timeMult(proj) < 1;
        this.light(tip.X, tip.Y, 0.15, sun ? 0.75 : 0.55, 0.2);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? LEAF : CHLORO, 0, 0, 1);
        }
        if (state === StickState.WideSwing && Rand.Next(0, 2) === 0) {
            // leaves shed along the growing vine
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, LEAF, Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 0.5), 1.1, false);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.6) && this.once(proj, 'bloomAir')) {
            // if the slam did not reach the ground, the bulb sprouts at the tip
            if (!this.groundBloomed(proj)) this.bloom(proj, player, tip);
        }
    }

    groundBloomed(proj) { return events.has(proj.whoAmI + ':bloom'); }

    bloom(proj, player, point) {
        if (!this.once(proj, 'bloom')) return;
        Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, 0.3, 0.5);
        spawnFlash(proj, point.X, point.Y, 80, 1, 8);
        const g = getGrowth(player);
        this.shoot(proj, 'ChloroBulb', point.X, point.Y - 20, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.LeafShare), 3, 6 + g);
        setGrowth(player, 0);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, CHLORO, 0, 0, 1);
        if (ticks % 4 === 0) this.dustAt(b.X, b.Y, LEAF, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1, false);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.1, 0.45, 0.15);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        try { npc.AddBuff(BuffID.Poisoned, 300, false); } catch (e) { }
        const sun = this.timeMult(proj) < 1;
        if (state !== StickState.HeavySwing) {
            const before = getGrowth(player), after = Math.min(GROWTH_MAX, before + (sun ? 2 : 1));
            setGrowth(player, after);
            if (after === GROWTH_MAX && before < GROWTH_MAX) Effects.PlaySound(SoundID.Item4, player.Center.X, player.Center.Y, 1, 0.6, 0.4);
            if (after > before) for (let i = 0; i < 3; i++) this.dustAt(point.X, point.Y, LEAF, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, false);
        }
        if (state === StickState.WideSwing) {
            Effects.PlaySound(SoundID.Item17, point.X, point.Y, 1, 0.4, 0.6);
            this.shoot(proj, 'ChloroVine', npc.Center.X, npc.Center.Y, 0, 0, this.shareDamage(proj, state, this.VineShare), 0, npc.whoAmI);
        }
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? TERRA : CHLORO, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.15);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 40, 2, 8);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) {
            // during the wind-up the tip can brush the floor behind you - the air fallback blooms later instead
            if (this.progress(proj) >= 0.4) this.bloom(proj, player, point);
            return;
        }
        if (state === StickState.Stab) return;
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, LEAF, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.1, false);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); sunLock.delete(proj.whoAmI); growLock.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); sunLock.delete(proj.whoAmI); growLock.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const ai = new ProjAI(proj), state = ai[0];
        const player = Main.player[proj.owner];
        const tk = Number(Main.GameUpdateCount);
        const sun = this.timeMult(proj) < 1;
        try { drawStickSmear(proj, player, state, this.Colors, sun ? 0.8 : 0.6, 1.2); } catch (e) { }
        try {
            if (state === StickState.Spin) {
                const c = player.MountedCenter;
                for (let w = 0; w < 6; w++) {
                    const a = -ai[1] * 0.1 * player.direction + w * Math.PI / 3;
                    drawGlow(c.X + Math.cos(a) * 46, c.Y + Math.sin(a) * 36, 6, glow(80, 230, 80, 0.55));
                }
            }
        } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5), pulse = 0.85 + 0.15 * Math.sin(tk * 0.25);
            drawGlow(tip.X, tip.Y, (sun ? 16 : 11) * pulse, glow(80, 240, 90, sun ? 0.6 : 0.4));
            if (sun) drawGlow(player.MountedCenter.X, player.MountedCenter.Y - 34, 7 * pulse, glow(255, 240, 140, 0.5));
            // Growth: leaves sprout along the stave, one pair per stage
            const g = this.lockedGrowth(proj), leaf = fxTexture('Leaf');
            if (leaf) for (let i = 0; i < g; i++) {
                const along = -0.35 + 0.8 * (i + 0.5) / GROWTH_MAX;
                const p = this.tipPos(proj, along), q = this.tipPos(proj, along + 0.05);
                const ax = Math.atan2(q.Y - p.Y, q.X - p.X), side = i % 2 ? 1 : -1;
                const sway = Math.sin(tk * 0.12 + i) * 0.25;
                drawFX(leaf, p.X, p.Y, Color.Multiply(lightColor, 1), ax + side * (0.9 + sway), 0, leaf.Height / 2, proj.scale * 0.8, proj.scale * 0.8);
            }
        } catch (e) { }
        return res;
    }
}
