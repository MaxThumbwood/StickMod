import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const COBALT = 48, SPARK = 59; // dust: cobalt ore, blue torch

// Momentum per player: { n, last } - stacks fall off one by one once you stop hitting.
const momentum = new Map();
const MAX = 5, HOLD = 120, DECAY = 30;
export function addMomentum(player) { setStacks(player, Math.min(MAX, cobaltStacks(player) + 1)); }
export function cobaltStacks(player) {
    const m = momentum.get(player.whoAmI);
    if (!m) return 0;
    const idle = Number(Main.GameUpdateCount) - m.last;
    if (idle < HOLD) return m.n;
    return Math.max(0, m.n - 1 - Math.floor((idle - HOLD) / DECAY));
}
function setStacks(player, n) {
    momentum.set(player.whoAmI, { n, last: Number(Main.GameUpdateCount) });
    try {
        const t = ModBuff.getTypeByName('CobaltMomentum');
        if (t > 0) {
            const i = player.FindBuffIndex(t);
            if (n <= 0) { if (i >= 0) player.DelBuff(i); }
            else player.AddBuff(t, HOLD + DECAY * n, true);
        }
    } catch (e) { }
}
const speedOf = new Map(); // proj -> time multiplier locked when the attack starts
const fired = new Set();
const wakes = new Map(); // proj -> { a0, last, sweep, r } traced during the wide swing
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// Cobalt Quarter Stick - light and quick.
//  - Every hit builds MOMENTUM (up to 5): each stack makes attacks 8% faster.
//    Stacks fade one by one after 2s without a hit.
//  - Wide swing "Cobalt Wake": the arc you cut lingers for half a second as a blue blade wake,
//    cutting every enemy that touches it (and building momentum).
//  - Heavy swing "Needle Storm": spends all momentum to fire 2 + 1 per stack cobalt needles at the cursor.
export class CobaltStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 104;             // + up to 40% faster attacks (~104 at full momentum)
    HeavyDPSMult = 1.85;      // + needles
    BaseKnockback = 4.5;
    SizeScale = 1.15;
    Bend = 0.7;
    WideScale = 1.3;
    HeavyScale = 1.35;

    StabTime = 11; StabReach = 34;
    SwingTime = 14; SwingArc = 2.4;
    WideTime = 19; WideArc = 4.2;
    HeavyTime = 22; HeavyArc = 5.0;
    SpinSpeed = 0.38;
    StabRecovery = 4; SwingRecovery = 6; WideRecovery = 9; HeavyRecovery = 13;
    BodyLean = 0.9; LungeSpeed = 3.5; HeavyHop = 2;

    SpeedPerStack = 0.08;
    WakeShare = 0.4;         // the wake = 40% of the wide swing
    NeedleShare = 0.28;      // each needle = 15% of the heavy swing
    Colors = [[30, 90, 230], [90, 170, 255], [220, 245, 255]];

    timeMult(proj) {
        let m = speedOf.get(proj.whoAmI);
        if (m === undefined) {
            m = 1 / (1 + this.SpeedPerStack * cobaltStacks(Main.player[proj.owner]));
            speedOf.set(proj.whoAmI, m);
        }
        return m;
    }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.3 + pull * 1.3), -6, 1);
        if (Rand.Next(0, 5) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, SPARK, 0, 0, 0.9); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.3, 0.8); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const n = cobaltStacks(player);
        this.light(tip.X, tip.Y, 0.1, 0.3 + n * 0.06, 0.8);
        if (Rand.Next(0, Math.max(1, 4 - Math.floor(n / 2))) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, SPARK, 0, 0, 0.9 + n * 0.08);
        }
        if (state === StickState.HeavySwing && prevT < 0.4 && t >= 0.4 && !fired.has(proj.whoAmI)) {
            fired.add(proj.whoAmI);
            this.needleStorm(proj, player);
        }
    }

    needleStorm(proj, player) {
        const n = cobaltStacks(player), count = 2 + n;
        setStacks(player, 0);
        Effects.PlaySound(SoundID.Item72, player.Center.X, player.Center.Y, 1, 0.2, 0.9);
        const c = player.MountedCenter, aim = proj.ai.get_Item(2);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.NeedleShare);
        for (let i = 0; i < count; i++) {
            const a = aim + (count > 1 ? (i / (count - 1) - 0.5) * 0.35 : 0) + Rand.NextFloat(-0.03, 0.03);
            const sp = Rand.NextFloat(15, 18);
            this.shoot(proj, 'CobaltBolt', c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 2, i * 2);
        }
        for (let i = 0; i < 10; i++) this.dustAt(c.X + Math.cos(aim) * 24, c.Y + Math.sin(aim) * 24, SPARK, Math.cos(aim) * Rand.NextFloat(2, 6), Math.sin(aim) * Rand.NextFloat(2, 6) + Rand.NextFloat(-1, 1), 1.3);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, SPARK, 0, 0, 1);
        if (ticks % 4 === 0) this.dustAt(b.X, b.Y, SPARK, 0, 0, 0.9);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? COBALT : SPARK, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1, i % 2 === 0);
        const n = cobaltStacks(player);
        if (n < MAX) {
            Effects.PlaySound(SoundID.Item9, point.X, point.Y, 1, -0.2 + n * 0.15, 0.45);
        }
        setStacks(player, Math.min(MAX, n + 1));
    }

    OnSpawn(proj) { speedOf.delete(proj.whoAmI); fired.delete(proj.whoAmI); wakes.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { speedOf.delete(proj.whoAmI); fired.delete(proj.whoAmI); wakes.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        const state = new ProjAI(proj)[0];
        recordSmear(this, proj, player, state);
        // trace the wide swing's arc, then leave it behind as a wake
        if (state === StickState.WideSwing) {
            const c = player.MountedCenter, tip = this.tipPos(proj, 0.5);
            const a = Math.atan2(tip.Y - c.Y, tip.X - c.X), r = Math.hypot(tip.X - c.X, tip.Y - c.Y);
            const w = wakes.get(proj.whoAmI);
            if (!w) wakes.set(proj.whoAmI, { a0: a, last: a, sweep: 0, r });
            else { w.sweep += wrap(a - w.last); w.last = a; w.r = Math.max(w.r, r); }
        } else if (state === StickState.Recover && wakes.has(proj.whoAmI)) {
            const w = wakes.get(proj.whoAmI);
            wakes.delete(proj.whoAmI);
            if (Math.abs(w.sweep) > 0.5) {
                const c = player.MountedCenter;
                Effects.PlaySound(SoundID.Item60, c.X, c.Y, 1, 0.4, 0.5);
                this.shoot(proj, 'CobaltWake', c.X, c.Y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.WakeShare), 2, w.a0, w.sweep, w.r);
            }
        }
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        const n = cobaltStacks(player);
        try { drawStickSmear(proj, player, state, this.Colors, 0.45 + n * 0.11, 1 + n * 0.06); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            // momentum pips: small blue diamonds above the head, the newest one pulsing
            const c = player.MountedCenter, tk = Number(Main.GameUpdateCount);
            for (let i = 0; i < n; i++) {
                const x = c.X + (i - (n - 1) / 2) * 9, y = c.Y - 36 - (i === n - 1 ? Math.sin(tk * 0.3) : 0);
                drawGlow(x, y, 6, glow(40, 120, 255, 0.7));
                drawGlow(x, y, 2.5, glow(220, 245, 255, 1));
            }
            if (n >= 3) {
                const tip = this.tipPos(proj, 0.5);
                drawGlow(tip.X, tip.Y, 6 + n * 2, glow(60, 140, 255, 0.4));
            }
        } catch (e) { }
        return res;
    }
}
