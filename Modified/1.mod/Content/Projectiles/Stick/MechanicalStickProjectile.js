import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow, sparkle, spawnBurst } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID } = Terraria.ID;
const SPARKS = 260, STEAM = 303;

// player -> { mode: 'extend' | 'overdrive', start, end }
export const mechModes = new Map();
const activated = new Set(); // attacks that already switched a mode on

const MODES = {
    // wide swing: +50% length/range, +10% damage, 30% slower
    extend: { size: 1.5, damage: 1.1, speed: 0.7, buff: 'MechExtended' },
    // heavy swing: +100% length/range, +30% damage, 50% slower
    overdrive: { size: 2.0, damage: 1.3, speed: 0.5, buff: 'MechOverdrive' },
};
const DURATION = 480; // 8 seconds
const notified = new Map(); // player -> mode end already announced

// Called every tick while the item is held: powers down with steam when a mode runs out.
export function mechHoldTick(player) {
    const m = mechModes.get(player.whoAmI);
    if (!m) return;
    const now = Number(Main.GameUpdateCount);
    if (now >= m.end && notified.get(player.whoAmI) !== m.end) {
        notified.set(player.whoAmI, m.end);
        Effects.PlaySound(SoundID.Item13, player.Center.X, player.Center.Y, 1, -0.5, 0.8);
        for (let i = 0; i < 14; i++) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(player.Center.X + Rand.NextFloat(-14, 14), player.Center.Y + Rand.NextFloat(-18, 10)),
                STEAM, Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-3, -1)), 0, Color.White, 1.3);
            d.noGravity = true;
        }
    }
}
const GROW = 14;      // ticks to grow / shrink

// Mechanical Stick - sold by the Mechanic during a Blood Moon. A telescoping steel pole with a
// wrench head and red indicator lights; its modes EXTEND the pole (longer, not thicker).
//  Wide swing  -> EXTEND for 8s: the stick grows 50% (range), +10% damage, attacks 30% slower.
//  Heavy swing -> OVERDRIVE for 8s: the stick grows 100%, +30% damage, attacks 50% slower.
//  It can't twirl: holding past the wide swing charges the heavy swing directly.
//  Wide / heavy can still be used while a mode runs (they just don't re-trigger it),
//  except a heavy swing during EXTEND upgrades it to OVERDRIVE.
export class MechanicalStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 64;
    BaseKnockback = 6;
    SizeScale = 1.15;
    Bend = 0;               // rigid steel
    WideScale = 1.3;
    HeavyScale = 1.4;

    StabTime = 14;
    SwingTime = 18; SwingArc = 2.6;
    WideTime = 22; WideArc = 4.2;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.36;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 1.1; LungeSpeed = 3; HeavyHop = 2;

    Colors = [[160, 20, 25], [255, 80, 60], [235, 240, 255]];

    modeOf(player) {
        const m = mechModes.get(player.whoAmI);
        if (!m) return null;
        if (Number(Main.GameUpdateCount) >= m.end + GROW) { mechModes.delete(player.whoAmI); return null; }
        return m;
    }
    // 0..1 how far the mode's effect is applied (grows in / shrinks out)
    modeWeight(m) {
        const now = Number(Main.GameUpdateCount);
        if (now < m.start + GROW) return Math.max(0, (now - m.start) / GROW);
        if (now > m.end) return Math.max(0, 1 - (now - m.end) / GROW);
        return 1;
    }
    sizeMult(proj) {
        const m = this.modeOf(Main.player[proj.owner]);
        if (!m) return 1;
        const now = Number(Main.GameUpdateCount);
        if (m.from > 1 && now < m.start + GROW * 2) {
            const u = Math.min(1, (now - m.start - GROW) / GROW);
            return m.from + (MODES[m.mode].size - m.from) * Math.max(0, u);
        }
        return 1 + (MODES[m.mode].size - 1) * this.modeWeight(m);
    }
    timeMult(proj) {
        const m = this.modeOf(Main.player[proj.owner]);
        return m && Number(Main.GameUpdateCount) < m.end ? 1 / MODES[m.mode].speed : 1;
    }
    damageBonus(player, state) {
        const m = this.modeOf(player);
        return m && Number(Main.GameUpdateCount) < m.end ? MODES[m.mode].damage : 1;
    }
    canTwirl(player) { return false; }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const hold = new ProjAI(proj, true)[0];
        const tip = this.tipPos(proj);
        if (hold >= this.SpinTicks) {
            // fully charged: rattling sparks + steam until released
            if (hold % 3 === 0) this.dustAt(tip.X, tip.Y, SPARKS, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, false);
            if (hold % 6 === 0) { const b = this.tipPos(proj, -0.5); this.dustAt(b.X, b.Y, STEAM, 0, -1.5, 1); }
            this.light(tip.X, tip.Y, 0.7, 0.35, 0.05);
        } else if (Rand.Next(0, 6) === 0 && pull > 0.3) this.dustAt(tip.X, tip.Y, SPARKS, 0, -1, 0.8, false);
    }

    OnFullCharge(proj, player) {
        Effects.PlaySound(SoundID.NPCHit4, player.Center.X, player.Center.Y, 1, 0.3, 0.8); // fully wound up: a metal clunk
        const tip = this.tipPos(proj);
        for (let i = 0; i < 10; i++) {
            const a = i / 10 * Math.PI * 2;
            this.dustAt(tip.X, tip.Y, SPARKS, Math.cos(a) * 3, Math.sin(a) * 3, 1.1, false);
        }
        sparkle(tip.X, tip.Y, Color.new(255, 170, 60, 0), 1.6);
    }
    // extending makes it longer, not thicker
    hitRadius(proj) { return this.HitThickness * this.SizeScale * 1.15; }

    activate(proj, player, mode) {
        if (activated.has(proj.whoAmI)) return;
        activated.add(proj.whoAmI);
        const now = Number(Main.GameUpdateCount);
        const prev = this.modeOf(player);
        mechModes.set(player.whoAmI, { mode, start: prev ? now - GROW : now, end: now + DURATION, from: prev ? MODES[prev.mode].size : 1 });
        try {
            for (const k of ['MechExtended', 'MechOverdrive']) {
                const t = ModBuff.getTypeByName(k);
                const i = t > 0 ? player.FindBuffIndex(t) : -1;
                if (i >= 0) player.DelBuff(i);
            }
            const type = ModBuff.getTypeByName(MODES[mode].buff);
            if (type > 0) player.AddBuff(type, DURATION, true);
        } catch (e) { }
        const big = mode === 'overdrive';
        Effects.PlaySound(SoundID.NPCHit4, player.Center.X, player.Center.Y, 1, big ? -0.5 : -0.2, 1);
        Effects.PlaySound(SoundID.Item22, player.Center.X, player.Center.Y, 1, big ? -0.3 : 0, 0.6); // motor revs up
        if (big) Effects.PlaySound(SoundID.Item14, player.Center.X, player.Center.Y, 1, 0.2, 0.6);
        const c = player.MountedCenter;
        const tip = this.tipPos(proj, 0.3);
        spawnBurst(proj, tip.X, tip.Y, big ? 120 : 85, 2);
        for (let i = 0; i < (big ? 30 : 18); i++) {
            const a = Rand.NextFloat(0, Math.PI * 2), s = Rand.NextFloat(2, big ? 7 : 5);
            this.dustAt(c.X, c.Y, i % 3 === 0 ? STEAM : SPARKS, Math.cos(a) * s, Math.sin(a) * s, 1.3, i % 3 === 0);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const m = this.modeOf(player);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5, 0.25, 0.05);
        if (Rand.Next(0, m ? 2 : 4) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, SPARKS, Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-2, 0), 0.9, false);
        }
        if (proj.owner === Main.myPlayer && prevT < 0.85 && t >= 0.85) {
            if (state === StickState.WideSwing && !m) this.activate(proj, player, 'extend');
            if (state === StickState.HeavySwing && (!m || m.mode === 'extend')) this.activate(proj, player, 'overdrive');
        }
        if (m) this.exhaust(proj, m);
    }

    // steam venting from the butt while a mode runs
    exhaust(proj, m) {
        if (Rand.Next(0, m.mode === 'overdrive' ? 3 : 5) !== 0) return;
        const b = this.tipPos(proj, -0.5);
        this.dustAt(b.X, b.Y, STEAM, Rand.NextFloat(-1, 1), Rand.NextFloat(-2, -0.5), 1);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, SPARKS, 0, 0, 1, false);
        if (ticks % 4 === 0) this.dustAt(b.X, b.Y, SPARKS, 0, 0, 0.9, false);
        this.light(a.X, a.Y, 0.5, 0.25, 0.05);
    }

    OnStickHit(proj, npc, point) {
        const m = this.modeOf(Main.player[proj.owner]);
        for (let i = 0; i < (m ? 10 : 6); i++) this.dustAt(point.X, point.Y, SPARKS, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 1), 1.1, false);
        sparkle(point.X, point.Y, Color.new(255, 170, 60, 0), m ? 1.6 : 1.1);
        if (m) for (let i = 0; i < 4; i++) sparkle(point.X + Rand.NextFloat(-8, 8), point.Y + Rand.NextFloat(-8, 8), Color.new(255, 70, 50, 0), 1.2);
        Effects.PlaySound(SoundID.NPCHit4, point.X, point.Y, 1, 0.3, 0.5);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, SPARKS, Rand.NextFloat(-4, 4), Rand.NextFloat(-5, -1), 1.1, false);
    }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        recordSmear(this, proj, player, new ProjAI(proj)[0]);
    }

    OnSpawn(proj) { activated.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { forgetSmear(proj); super.OnKill(proj, timeLeft); }

    // Telescoping draw: grip + outer tube, two sliding inner tubes, wrench head.
    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        const m = this.modeOf(player);
        try { drawStickSmear(proj, player, state, this.Colors, m ? 0.9 : 0.6, 1.2); } catch (e) { }
        const base = fxTexture('MechBase'), tA = fxTexture('MechTubeA'), tB = fxTexture('MechTubeB');
        const collar = fxTexture('MechCollar'), head = fxTexture('MechHead');
        if (!base || !tA || !tB || !collar || !head) return super.PreDraw(proj, lightColor);
        try {
            const pts = this.shapePoints(proj);
            const b = pts[0], e = pts[pts.length - 1];
            const L = Math.hypot(e.X - b.X, e.Y - b.Y);
            const ux = (e.X - b.X) / (L || 1), uy = (e.Y - b.Y) / (L || 1);
            const rot = Math.atan2(uy, ux);
            const flip = ux < 0;
            const k = this.SizeScale;
            const shade = lightColor;
            const at = (d) => ({ X: b.X + ux * d, Y: b.Y + uy * d });
            const baseLen = base.Width * k, headLen = head.Width * k;
            const mid = Math.max(2, L - baseLen - headLen + 2 * k);
            const lenA = mid * 0.55, lenB = mid - lenA + 2 * k;
            const aStart = baseLen - 3 * k, bStart = aStart + lenA - 2 * k;
            // innermost first
            let p = at(bStart);
            drawFX(tB, p.X, p.Y, shade, rot, 0, tB.Height / 2, lenB / tB.Width, k, flip);
            p = at(aStart);
            drawFX(tA, p.X, p.Y, shade, rot, 0, tA.Height / 2, lenA / tA.Width, k, flip);
            const joint = at(aStart + lenA - 2 * k);
            drawFX(collar, joint.X, joint.Y, shade, rot, collar.Width / 2, collar.Height / 2, k, k, flip);
            drawFX(base, b.X, b.Y, shade, rot, 0, base.Height / 2, k, k, flip);
            const h = at(L - headLen);
            drawFX(head, h.X, h.Y, shade, rot, 0, head.Height / 2, k, k, flip);
            // red indicator lights (blink fast while a mode runs, like the mechanical bosses)
            const tk = Number(Main.GameUpdateCount);
            const blink = m ? (Math.floor(tk / (m.mode === 'overdrive' ? 4 : 7)) % 2 === 0 ? 1 : 0.35) : 0.55 + 0.15 * Math.sin(tk * 0.1);
            const lights = [at(baseLen - 2 * k), joint, at(L - headLen + 2 * k)];
            for (const q of lights) drawGlow(q.X, q.Y, 7 * k, glow(255, 30, 30, 0.7 * blink));
            if (m) {
                const w = this.modeWeight(m);
                const tip = at(L - headLen * 0.4);
                drawGlow(tip.X, tip.Y, 12 * k, glow(255, 60, 40, 0.45 * w));
                const left = m.end - tk;
                if (left > 0 && left < 120 && Math.floor(left / 6) % 2 === 0) for (const q of lights) drawGlow(q.X, q.Y, 12 * k, glow(255, 200, 60, 0.6));
            }
        } catch (e) {
            return super.PreDraw(proj, lightColor);
        }
        return false;
    }
}
