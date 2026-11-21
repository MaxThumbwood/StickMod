import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';
import { drawSmear, drawGlow, drawFlare, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID } = Terraria.ID;

const comboMem = new Map();   // player -> { step, tick }
const pending = new Map();    // player -> combo step chosen for the next attack
const variants = new Map();   // proj -> combo step (move variant)
const history = new Map();    // proj -> [{ ends: [{a, d}] }]
const eclipsed = new Set();   // heavy swings that already erupted
const HIST = 8;

// Move variants of the tap combo
const V = { Cleave: 0, RisingMoon: 1, Thrust: 2, TwinFang: 3 };

// Night's Edge Stick - forged from the four strongest pre-hardmode sticks.
//  Tap combo (4 moves):
//    1. Night Cleave   - snapping overhead slash, releases a night crescent
//    2. Rising Moon    - rising upward slash with a small hop, crescent angled upward
//    3. Umbral Thrust  - long lunging thrust that fires a piercing shadow lance
//    4. Twin Fang      - down-and-back double slash, one crescent each way
//  Wide  "Night Wheel"  - almost full-circle sweep spraying 3 crescents outward
//  Twirl                - shadow wisps orbit the player
//  Heavy "Eclipse Slam" - the stick gathers an orb of night, then slams: giant crescent
//                         plus an eclipse burst (shockwave + 6 radiating crescents)
//  Every hit inflicts Shadowflame.
export class NightsEdgeStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 91;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    SpinDPSMult = 0.9;
    HeavyDPSMult = 1.55;     // + giant crescent + eclipse burst
    BaseKnockback = 5;
    SizeScale = 1.25;
    Bend = 0.7;
    WideScale = 1.5;
    HeavyScale = 1.6;

    Combo = [StickState.Swing, StickState.Swing, StickState.Stab, StickState.Swing];
    ComboResetTicks = 60;
    StabTime = 15; StabReach = 44;
    SwingTime = 17; SwingArc = 2.7;
    WideTime = 24; WideArc = 6.0;
    HeavyTime = 32; HeavyArc = 4.6;
    SpinSpeed = 0.36;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 16;
    BodyLean = 1.1; LungeSpeed = 4.5; HeavyHop = 3;

    CrescentSpeed = 12;
    SwingCrescentShare = 0.35;  // Cleave / Rising Moon crescent (Twin Fang: 2 x 0.2)
    LanceShare = 0.4;           // thrust lance = 40% of the thrust
    WideCrescentShare = 0.6;    // 3 wheel crescents together
    HeavyCrescentShare = 0.45;  // giant crescent
    EclipseCrescentShare = 0.3; // 6 radiating crescents together
    EclipseBlastShare = 0.3;    // eclipse shockwave
    WindUp = 0.38;              // heavy: part of the swing spent gathering the orb
    SlamEnd = 0.6;

    // ---------- combo with move variants ----------
    nextComboState(player) {
        const now = Number(Main.GameUpdateCount);
        let mem = comboMem.get(player.whoAmI);
        if (!mem || now - mem.tick > this.ComboResetTicks) mem = { step: 0, tick: now };
        const step = mem.step % this.Combo.length;
        mem.step = (step + 1) % this.Combo.length;
        mem.tick = now;
        comboMem.set(player.whoAmI, mem);
        pending.set(player.whoAmI, step);
        return this.Combo[step];
    }
    markComboTime(player) {
        const mem = comboMem.get(player.whoAmI);
        if (mem) mem.tick = Number(Main.GameUpdateCount);
    }
    variant() { return this._proj ? (variants.get(this._proj.whoAmI) ?? 0) : 0; }

    OnAttackStart(proj, player, state) {
        let v = -1;
        if (state === StickState.Swing || state === StickState.Stab) v = pending.get(player.whoAmI) ?? (state === StickState.Stab ? V.Thrust : V.Cleave);
        pending.delete(player.whoAmI);
        variants.set(proj.whoAmI, v);
        if (v === V.RisingMoon && player.velocity.Y === 0) player.velocity = Vector2.new(player.velocity.X, -4.5 * player.gravDir);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y);
    }

    swingReversed(state) { return state === StickState.Swing && this.variant() === V.RisingMoon; }
    swingStartBias(state) {
        if (state === StickState.Swing && this.variant() === V.RisingMoon) return 0.6;
        if (state === StickState.HeavySwing) return 0.55;
        return 0.5;
    }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            const v = this.variant();
            if (v === V.RisingMoon) return 1 - Math.pow(1 - t, 2.5);
            if (v === V.TwinFang) return t < 0.45 ? easeInOut(t / 0.45) : 1 - 0.85 * easeInOut((t - 0.45) / 0.55);
            // Night Cleave: small wind-back, then a snap
            if (t < 0.18) return -0.08 * easeInOut(t / 0.18);
            return -0.08 + 1.08 * (1 - Math.pow(1 - (t - 0.18) / 0.82, 3));
        }
        if (state === StickState.HeavySwing) {
            if (t < this.WindUp) return -0.12 * easeInOut(t / this.WindUp);
            if (t < this.SlamEnd) { const u = (t - this.WindUp) / (this.SlamEnd - this.WindUp); return -0.12 + 1.12 * u * u; }
            return 1 + 0.04 * Math.sin((t - this.SlamEnd) / (1 - this.SlamEnd) * Math.PI);
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        // quick pull back, explosive thrust, hold, retract
        if (t < 0.15) return -0.25 * easeInOut(t / 0.15);
        if (t < 0.4) return -0.25 + 1.25 * (1 - Math.pow(1 - (t - 0.15) / 0.25, 3));
        if (t < 0.6) return 1;
        return 1 - easeInOut((t - 0.6) / 0.4);
    }

    flameSeconds(state) { return { 1: 3, 2: 4, 3: 5, 4: 3, 5: 6 }[state] ?? 3; }
    glowLight(x, y, k = 1) { this.light(x, y, 0.35 * k, 0.1 * k, 0.55 * k); }
    nightDust() { return Rand.Next(0, 3) === 0 ? DustID.CursedTorch : DustID.Shadowflame; }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.glowLight(tip.X, tip.Y, 0.5 + pull);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X, tip.Y, this.nightDust(), 0, -0.5, 1);
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.1, 1); }

    // ---------- per-tick ----------
    AI(proj) {
        this._proj = proj;
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        const state = new ProjAI(proj)[0];
        if (state === StickState.Charge) return;
        const c = player.MountedCenter;
        const tip = this.tipPos(proj, 0.5);
        const ends = [{ a: Math.atan2(tip.Y - c.Y, tip.X - c.X), d: Math.hypot(tip.X - c.X, tip.Y - c.Y) }];
        if (state === StickState.Spin) {
            const b = this.tipPos(proj, -0.5);
            ends.push({ a: Math.atan2(b.Y - c.Y, b.X - c.X), d: Math.hypot(b.X - c.X, b.Y - c.Y) });
        }
        let h = history.get(proj.whoAmI);
        if (!h) { h = []; history.set(proj.whoAmI, h); }
        h.push({ ends, state });
        if (h.length > HIST) h.shift();
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.glowLight(tip.X, tip.Y);
        const crossed = (x) => prevT < x && t >= x;
        const owner = proj.owner === Main.myPlayer;
        const aim = proj.ai.get_Item(2), dir = player.direction;
        const v = this.variant();

        // dust streaming off the blade
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, this.nightDust(), 0, 0, 1.2);
        }

        if (state === StickState.Stab) {
            if (crossed(0.2)) {
                Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, 0.5, 0.8);
                if (owner) this.release(proj, player, tip.X, tip.Y, aim, this.share(proj, state, this.LanceShare), 0.9, 2, 18);
                for (let i = 0; i < 8; i++) this.dustAt(tip.X, tip.Y, this.nightDust(), Math.cos(aim) * Rand.NextFloat(2, 7), Math.sin(aim) * Rand.NextFloat(2, 7), 1.3);
            }
            return;
        }
        if (state === StickState.Swing) {
            const times = v === V.TwinFang ? [0.25, 0.75] : [0.45];
            const share = v === V.TwinFang ? 0.2 : this.SwingCrescentShare;
            for (const at of times) {
                if (!crossed(at)) continue;
                Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, v === V.TwinFang ? 0.3 : 0, 0.7);
                const ang = v === V.RisingMoon ? aim - dir * 0.15 : aim;
                if (owner) this.release(proj, player, player.MountedCenter.X, player.MountedCenter.Y, ang, this.share(proj, state, share), v === V.TwinFang ? 0.85 : 1, 0, this.CrescentSpeed);
                sparkle(tip.X, tip.Y, Color.new(170, 90, 255, 0), 1.3);
            }
            return;
        }
        if (state === StickState.WideSwing) {
            for (const at of [0.3, 0.5, 0.7]) {
                if (!crossed(at)) continue;
                Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, 0.2, 0.7);
                const ang = Math.atan2(tip.Y - player.MountedCenter.Y, tip.X - player.MountedCenter.X);
                if (owner) this.release(proj, player, tip.X, tip.Y, ang, this.share(proj, state, this.WideCrescentShare / 3), 0.9, 0, this.CrescentSpeed);
                sparkle(tip.X, tip.Y, Color.new(150, 255, 170, 0), 1.4);
            }
            return;
        }
        if (state === StickState.HeavySwing) {
            if (t < this.WindUp) {
                // night gathers into an orb at the tip
                const r = 40 + 30 * (1 - t / this.WindUp);
                for (let i = 0; i < 2; i++) {
                    const a = Rand.NextFloat(0, Math.PI * 2);
                    const x = tip.X + Math.cos(a) * r, y = tip.Y + Math.sin(a) * r;
                    this.dustAt(x, y, this.nightDust(), (tip.X - x) / 8, (tip.Y - y) / 8, 1.3);
                }
                this.glowLight(tip.X, tip.Y, 1.5);
            }
            if (crossed(this.WindUp)) Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, -0.4, 1);
            if (crossed(0.52)) {
                Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, -0.3, 1);
                if (owner) this.release(proj, player, player.MountedCenter.X, player.MountedCenter.Y, aim, this.share(proj, state, this.HeavyCrescentShare), 2.2, 1, this.CrescentSpeed);
            }
            if (crossed(this.SlamEnd + 0.04) && !eclipsed.has(proj.whoAmI)) this.eclipse(proj, player, tip);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        this.glowLight(a.X, a.Y, 0.8);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, DustID.Shadowflame, 0, 0, 1.1);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, DustID.CursedTorch, 0, 0, 1);
        if (ticks % 10 === 0) sparkle(a.X, a.Y, Color.new(170, 90, 255, 0), 1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.3, 0.1, 0.5);
    }

    share(proj, state, k) {
        const mult = proj.localAI.get_Item(1) || 1;
        return Math.max(1, Math.round(this.damageValueFor(state) * mult * k));
    }

    release(proj, player, x, y, angle, dmg, scale, mode, speed) {
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(x, y),
            Vector2.new(Math.cos(angle) * speed, Math.sin(angle) * speed),
            ModProjectile.getTypeByName('NightCrescent'), dmg, mode === 1 ? 6 : 3, proj.owner,
            scale, mode, 0, null
        );
    }

    flash(proj, x, y, size, mode) {
        if (proj.owner !== Main.myPlayer) return;
        NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, size, mode, 0, null);
    }

    // Heavy: eclipse burst at the impact point
    eclipse(proj, player, point) {
        if (eclipsed.has(proj.whoAmI)) return;
        eclipsed.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, -0.5, 1);
        this.flash(proj, point.X, point.Y, 90, 2);
        this.flash(proj, point.X, point.Y, 150, 1);
        for (let i = 0; i < 6; i++) sparkle(point.X, point.Y, Color.new(170, 90, 255, 0), 1.8, Math.cos(i * 1.047) * 3, Math.sin(i * 1.047) * 3, 35);
        if (proj.owner !== Main.myPlayer) return;
        const st = StickState.HeavySwing;
        const each = this.share(proj, st, this.EclipseCrescentShare / 6);
        for (let i = 0; i < 6; i++) this.release(proj, player, point.X, point.Y, -Math.PI / 2 + i * Math.PI / 3, each, 0.7, 0, 9);
        NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(point.X, point.Y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('MagmaBlast'), this.share(proj, st, this.EclipseBlastShare), 6, proj.owner, 130, 2, 0, null);
    }

    OnSpawn(proj) {
        eclipsed.delete(proj.whoAmI);
        variants.delete(proj.whoAmI);
        history.delete(proj.whoAmI);
        super.OnSpawn(proj);
    }
    OnKill(proj, timeLeft) {
        history.delete(proj.whoAmI);
        super.OnKill(proj, timeLeft);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        const heavy = state === StickState.HeavySwing;
        if (heavy) {
            const t = proj.ai.get_Item(1) / this.HeavyTime;
            if (t >= this.WindUp) { this.eclipse(proj, player, point); return; }
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, this.nightDust(), Rand.NextFloat(-4, 4), Rand.NextFloat(-5, 0), 1.3);
        sparkle(point.X, point.Y, Color.new(150, 255, 170, 0), 1.1);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        try { npc.AddBuff(BuffID.ShadowFlame, this.flameSeconds(state) * 60, false); } catch (e) { tl.log('[Stick] shadowflame failed: ' + e); }
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, this.nightDust(), Rand.NextFloat(-3.5, 3.5), Rand.NextFloat(-3.5, 3.5), 1.3);
        sparkle(point.X, point.Y, Color.new(200, 120, 255, 0), 1.5, 0, 0, 25);
        const big = state === StickState.HeavySwing || state === StickState.WideSwing;
        this.flash(proj, point.X, point.Y, big ? 46 : 30, big ? 2 : 0);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const ai = new ProjAI(proj);
        const state = ai[0];
        const player = Main.player[proj.owner];
        const c = player.MountedCenter;
        const h = history.get(proj.whoAmI) ?? [];
        let t = 1;
        const dur = this.durationFor(state);
        if (state !== StickState.Spin && state !== StickState.Recover && state !== StickState.Charge) t = Math.min(1, ai[1] / dur);
        try {
            // smear behind the staff
            if (h.length >= 2 && state !== StickState.Charge) {
                let k = 1, width = 1.3;
                if (state === StickState.Spin) { k = 0.55; width = 1.1; }
                else if (state === StickState.Recover) k = 0.45;
                else if (state === StickState.Stab) { k = 0.6; width = 0.9; }
                else if (state === StickState.HeavySwing) { k = t < this.WindUp ? 0.25 : 1.2; width = 1.7; }
                else if (state === StickState.WideSwing) width = 1.5;
                drawSmear(c.X, c.Y, h, [
                    { color: [90, 25, 170], width: width * 1.5, k: 0.5 * k },
                    { color: [110, 255, 150], width: width * 0.8, k: 0.25 * k },
                    { color: [230, 210, 255], width: width * 0.4, k: 0.35 * k },
                ]);
            }
            // twirl: orbiting shadow wisps
            if (state === StickState.Spin) {
                const ticks = ai[1];
                for (let w = 0; w < 3; w++) {
                    for (let s = 4; s >= 0; s--) {
                        const a = (ticks - s * 1.5) * 0.14 * player.direction + w * Math.PI * 2 / 3;
                        const r = 50 + 6 * Math.sin(ticks * 0.1 + w);
                        const x = c.X + Math.cos(a) * r, y = c.Y + Math.sin(a) * r * 0.75;
                        drawGlow(x, y, 10 - s * 1.5, glow(130, 50, 230, 0.8 - s * 0.15));
                        if (s === 0) drawGlow(x, y, 4, glow(220, 255, 230, 0.9));
                    }
                }
            }
        } catch (e) { }

        const res = super.PreDraw(proj, lightColor);

        try {
            const tip = this.tipPos(proj, 0.5);
            const pulse = 0.85 + 0.15 * Math.sin(Number(Main.GameUpdateCount) * 0.3);
            if (state === StickState.HeavySwing && t < this.SlamEnd) {
                // the night orb
                const g = Math.min(1, t / this.WindUp);
                drawGlow(tip.X, tip.Y, (18 + 26 * g) * pulse, glow(100, 30, 200, 0.9));
                drawGlow(tip.X, tip.Y, (8 + 12 * g) * pulse, glow(140, 255, 170, 0.6));
                drawGlow(tip.X, tip.Y, (4 + 6 * g), glow(255, 255, 255, 0.9));
                drawFlare(tip.X, tip.Y, (0.6 + 1.2 * g) * pulse, glow(220, 190, 255, 0.8), Number(Main.GameUpdateCount) * 0.05);
            } else if (state === StickState.Charge) {
                const pull = Math.min(1, new ProjAI(proj, true)[0] / this.SpinTicks);
                drawGlow(tip.X, tip.Y, (8 + 12 * pull) * pulse, glow(110, 40, 210, 0.3 + 0.5 * pull));
            } else {
                drawGlow(tip.X, tip.Y, 14 * pulse, glow(110, 40, 210, state === StickState.Recover ? 0.35 : 0.6));
            }
            if (state === StickState.Stab && t > 0.15 && t < 0.6) drawFlare(tip.X, tip.Y, 1.1, glow(230, 210, 255, 0.9), proj.rotation);
        } catch (e) { }
        return res;
    }
}
