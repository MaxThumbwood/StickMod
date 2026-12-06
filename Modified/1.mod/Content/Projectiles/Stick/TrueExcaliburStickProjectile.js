import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFlare, drawFX, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { addBrand, ripBrands, brandCount, brandedNPCs } from './LightBrand.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GOLD = 228, PINK = 242, VIOLET = 27, WHITE = 63;

// ---- Stance (per player): Dawn (thrusts that brand) / Dusk (cuts that rip brands out) ----
const stances = new Map(); // player -> { dusk: bool, at: tick of the last change }
export function isDusk(player) { return stances.get(player.whoAmI)?.dusk ?? false; }
function setDusk(player, dusk) { stances.set(player.whoAmI, { dusk, at: Number(Main.GameUpdateCount) }); }
function stanceAge(player) { const s = stances.get(player.whoAmI); return s ? Number(Main.GameUpdateCount) - s.at : 9999; }

const events = new Set();
const healCd = new Map();
const V = { Morning1: 0, Morning2: 1, Morning3: 2, Vesper: 3, Compline: 4 };
const DAWN = [[255, 170, 50], [255, 225, 130], [255, 255, 235]];
const DUSK = [[120, 40, 170], [240, 110, 200], [255, 230, 250]];

// True Caliburn Stick (True Excalibur) - the Caliburn reforged with chlorophyte; it holds both day and night.
//  Two stances. The WIDE swing "Turn of Day" (a full-circle flourish) switches between them.
//  DAWN stance - tap combo: three Morning Thrusts, each reaching further. Every hit drives a LIGHT BRAND
//                (a needle of light) into the enemy - up to 5 per enemy, 8s.
//  DUSK stance - tap combo: Vesper / Compline, two broad sweeping cuts. Hits RIP every brand back out:
//                +22% of the cut per brand, and ripping 3+ heals 1 HP.
//  Twirl: brands (Dawn) or rips (Dusk) whatever it touches.
//  Heavy "Oath of Binding": the staff is raised and planted in the ground; a chain of light shoots out to
//                every branded enemy within 40 tiles, drags it to the staff and tears all its brands out at
//                once (damage grows per brand). No brands anywhere? It binds the 3 closest enemies.
export class TrueExcaliburStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 205;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.9;      // the planted staff; the chains add per-brand damage on top
    BaseKnockback = 5.5;
    SizeScale = 1.3;
    Bend = 0.5;
    WideScale = 1.25;
    HeavyScale = 1.2;
    SwingWeight = 1.65;      // 2 dusk cuts take as long as 3 dawn thrusts

    Moves = [
        { s: StickState.Stab, v: V.Morning1 },
        { s: StickState.Stab, v: V.Morning2 },
        { s: StickState.Stab, v: V.Morning3 },
        { s: StickState.Swing, v: V.Vesper },
        { s: StickState.Swing, v: V.Compline },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 12; StabReach = 40;
    SwingTime = 20; SwingArc = 3.0;
    WideTime = 30; WideArc = 6.3;
    HeavyTime = 46; HeavyArc = 3;
    SpinSpeed = 0.38;
    StabRecovery = 4; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;

    RipShare = 0.44;         // per brand ripped
    ChainBase = 0.75;        // chain snap = (base + per brand) x heavy hit
    ChainPerBrand = 0.3;
    HeavyHitFrom = 0.3;
    ChainRange = 640;

    comboList(player) { return isDusk(player) ? [3, 4] : [0, 1, 2]; }
    comboTag(player) { return isDusk(player) ? 'dusk' : 'dawn'; }
    colors(player) { return isDusk(player) ? DUSK : DAWN; }

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Compline; }
    swingStartBias(state) { return state === StickState.Swing ? 0.6 : 0.5; }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            // a slow, heavy dusk cut: long wind, strong middle, long follow-through
            if (t < 0.25) return -0.08 * easeInOut(t / 0.25);
            return -0.08 + 1.08 * easeInOut((t - 0.25) / 0.75);
        }
        if (state === StickState.WideSwing) {
            // Turn of Day: one full turn, slowing at the top (noon / midnight) where the stance flips
            return t < 0.5 ? 0.5 * Math.sin(t / 0.5 * Math.PI / 2) : 0.5 + 0.5 * (1 - Math.cos((t - 0.5) / 0.5 * Math.PI / 2));
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        const v = this.variant();
        const reach = v === V.Morning1 ? 0.7 : v === V.Morning2 ? 0.95 : 1.3;
        if (v === V.Morning3) {
            // the third thrust is a long lance that holds
            if (t < 0.3) return -0.2 * easeInOut(t / 0.3);
            if (t < 0.45) return -0.2 + (reach + 0.2) * (1 - Math.pow(1 - (t - 0.3) / 0.15, 3));
            if (t < 0.7) return reach;
            return reach * (1 - easeInOut((t - 0.7) / 0.3));
        }
        if (t < 0.4) return reach * (1 - Math.pow(1 - t / 0.4, 3));
        return reach * (1 - easeInOut((t - 0.4) / 0.6));
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj), d = isDusk(player);
        this.light(tip.X, tip.Y, d ? 0.4 : 0.6, d ? 0.2 : 0.5, d ? 0.5 : 0.2);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, d ? PINK : GOLD, 0, -0.5, 0.9);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, isDusk(player) ? -0.1 : 0.4, 0.8); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, -0.5, 0.6);
        if (v === V.Morning3) Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, 0.6, 0.5);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj), d = isDusk(player);
        this.light(tip.X, tip.Y, d ? 0.5 : 0.75, d ? 0.25 : 0.6, d ? 0.6 : 0.25);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, d ? (Rand.Next(0, 2) ? PINK : VIOLET) : GOLD, 0, 0, 1);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'turn')) {
            setDusk(player, !d);
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item35, c.X, c.Y, 1, d ? 0.5 : -0.2, 0.7);
            Effects.PlaySound(SoundID.Item29, c.X, c.Y, 1, d ? 0.4 : -0.3, 0.6);
            for (let i = 0; i < 16; i++) {
                const a = i / 16 * Math.PI * 2;
                this.dustAt(c.X + Math.cos(a) * 40, c.Y + Math.sin(a) * 40, !d ? PINK : GOLD, Math.cos(a) * 2, Math.sin(a) * 2, 1.2);
            }
        }
        if (state === StickState.HeavySwing) this.oath(proj, player, t, prevT);
    }

    // Heavy: lift the staff high, drive it point-first into the ground in front of you and hold it there.
    oath(proj, player, t, prevT) {
        const dir = player.direction, g = player.gravDir, aim = this.aimOf(proj);
        const up = -Math.PI / 2 * g, down = Math.PI / 2 * g;
        if (t < 0.3) {
            const e = easeInOut(t / 0.3);
            const from = aim, delta = Math.atan2(Math.sin(up - from), Math.cos(up - from));
            this.place(proj, player, from + delta * e, -6 + 10 * e, 1, 0, -8 * e * g);
            return;
        }
        if (t < 0.38) {
            // a flip of the wrist: point-up overhead -> point-down, driven at the ground in front of you
            const e = Math.pow((t - 0.3) / 0.08, 2);
            if (e < 0.5) this.place(proj, player, up + dir * 0.4 * e, -2, 1.1, dir * 12 * e, -10 * g);
            else this.place(proj, player, down, this.GripBack - this.StickLength * 0.7, 1.15, dir * 26, -30 * (1 - e) * g - 10 * g);
            return;
        }
        this.place(proj, player, down + dir * 0.06 * Math.sin((t - 0.38) * 40) * (1 - t), this.GripBack - this.StickLength * 0.7, 1.15, dir * 26, -10 * g);
        player.itemRotation = 0;
        this.plant(proj, player);
        const tip = this.tipPos(proj, 0.45);
        if (Rand.Next(0, 2) === 0) this.dustAt(tip.X + Rand.NextFloat(-30, 30), tip.Y, isDusk(player) ? PINK : GOLD, 0, -Rand.NextFloat(1, 3), 1);
    }

    plant(proj, player) {
        if (!this.once(proj, 'plant')) return;
        const tip = this.tipPos(proj, 0.4);
        Effects.PlaySound(SoundID.NPCHit4, tip.X, tip.Y, 1, -0.5, 0.8);
        Effects.PlaySound(SoundID.Item37, tip.X, tip.Y, 1, -0.6, 0.7);
        for (let i = 0; i < 14; i++) this.dustAt(tip.X, tip.Y, i % 2 ? GOLD : WHITE, (i - 7) * 0.7, -Rand.NextFloat(0.5, 3), 1.2, i % 2 === 0);
        if (proj.owner !== Main.myPlayer) return;
        let targets = brandedNPCs().filter(n => Math.hypot(n.Center.X - tip.X, n.Center.Y - tip.Y) < this.ChainRange);
        let fallback = false;
        if (targets.length === 0) {
            fallback = true;
            const skip = new Set();
            for (let i = 0; i < 3; i++) {
                const n = nearestNPC(tip.X, tip.Y, 420, skip);
                if (!n) break;
                skip.add(n.whoAmI);
                targets.push(n);
            }
        }
        for (const n of targets.slice(0, 10)) {
            const b = fallback ? 1 : brandCount(n);
            const dmg = this.shareDamage(proj, StickState.HeavySwing, this.ChainBase + this.ChainPerBrand * b);
            this.shoot(proj, 'OathChain', tip.X, tip.Y - 6, 0, 0, dmg, 0, n.whoAmI, b, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5), d = isDusk(player);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, d ? PINK : GOLD, 0, 0, 1.1);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, d ? VIOLET : GOLD, 0, 0, 1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, d ? 0.4 : 0.55, d ? 0.2 : 0.45, d ? 0.5 : 0.15);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj), d = isDusk(player);
        if (state === StickState.HeavySwing) return;
        if (!d) {
            const c = player.MountedCenter;
            const n = addBrand(proj, npc, Math.atan2(npc.Center.Y - c.Y, npc.Center.X - c.X));
            Effects.PlaySound(SoundID.Item37, point.X, point.Y, 1, 0.6 + n * 0.08, 0.35);
            for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, GOLD, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 1.1);
        } else {
            const tip = this.tipPos(proj);
            const n = ripBrands(npc, tip);
            if (n > 0 && proj.owner === Main.myPlayer) {
                const share = this.RipShare * n * (state === StickState.Spin ? 0.5 : 1);
                try { strikeNPC(player, npc, this.shareDamage(proj, state, share), 2, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
                Effects.PlaySound(SoundID.Item27, point.X, point.Y, 1, 0.3, 0.3 + n * 0.08);
                const now = Number(Main.GameUpdateCount), last = healCd.get(player.whoAmI) ?? -99;
                if (n >= 3 && (now - last >= 20 || now < last)) {
                    healCd.set(player.whoAmI, now);
                    if (player.statLife < player.statLifeMax2) { player.statLife = player.statLife + 1; try { player.HealEffect(1, true); } catch (e) { } }
                }
            }
            for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? PINK : VIOLET, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 1.1);
        }
        sparkle(point.X, point.Y, d ? Color.new(255, 150, 230, 0) : Color.new(255, 235, 170, 0), 1.1, 0, 0, 18);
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
        const d = isDusk(player), tk = Number(Main.GameUpdateCount);
        try { drawStickSmear(proj, player, state, this.colors(player), 0.65, 1.15); } catch (e) { }
        try { if (state === StickState.WideSwing) this.drawSundial(proj, player); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5), pulse = 0.85 + 0.15 * Math.sin(tk * 0.3);
            const flip = Math.max(0, 1 - stanceAge(player) / 30);
            if (d) {
                // a small crescent moon rides the tip at Dusk
                const cr = fxTexture('Crescent');
                if (cr) drawFX(cr, tip.X, tip.Y, glow(240, 130, 220, 0.8), proj.rotation, cr.Width / 2, cr.Height / 2, 0.45 * pulse, 0.45 * pulse);
                drawGlow(tip.X, tip.Y, 12 + 20 * flip, glow(200, 90, 230, 0.35 + flip * 0.4));
            } else {
                drawGlow(tip.X, tip.Y, 12 + 20 * flip, glow(255, 200, 80, 0.4 + flip * 0.4));
                drawFlare(tip.X, tip.Y, 0.55 * pulse + flip, glow(255, 245, 200, 0.7), tk * 0.05);
            }
        } catch (e) { }
        return res;
    }

    // Turn of Day: a sundial turns under you; the sun and moon swap places at the top of the flourish.
    drawSundial(proj, player) {
        const tex = fxTexture('Sundial');
        if (!tex) return;
        const t = this.progress(proj), c = player.MountedCenter;
        const k = Math.sin(Math.PI * t);
        const rot = (isDusk(player) ? Math.PI : 0) + (t < 0.5 ? t : t - 1) * Math.PI * 2 * 0.5;
        const s = (110 + 30 * k) / tex.Width;
        drawFX(tex, c.X, c.Y, glow(255, 240, 220, 0.55 * k), rot, tex.Width / 2, tex.Height / 2, s, s);
    }
}
