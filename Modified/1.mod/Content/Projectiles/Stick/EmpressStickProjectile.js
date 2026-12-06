import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, easeInOut, hostileNPCs, polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { aimTarget, nearestTo } from './../../Sticks/StickTarget.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, glow, spawnFlash, spawnBlast } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const RAINBOW = 267;

const events = new Set();
const dayLock = new Map(); // proj -> daytime when the attack started
const V = { Prism: 0, Lance: 1, Radiant: 2 };

// hue 0..1 -> [r, g, b] (full saturation, pastel-ish)
export function prismColor(h, pastel = 0.25) {
    h = ((h % 1) + 1) % 1;
    const f = (n) => { const k = (n + h * 6) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)].map(v => Math.round(255 * (pastel + (1 - pastel) * v)));
}

// ---- Lance wings (per player, 0..8 ethereal lances hovering behind you) ----
export const WING_MAX = 8;
const wings = new Map(); // player -> { n, last }
export function lancesOf(player) {
    const w = wings.get(player.whoAmI);
    if (!w) return 0;
    const idle = Number(Main.GameUpdateCount) - w.last;
    if (idle < 300 || idle < 0) return w.n;
    return Math.max(0, w.n - Math.floor((idle - 300) / 30) - 1); // fade one every 0.5s after 5s idle
}
function setLances(player, n) { wings.set(player.whoAmI, { n: Math.max(0, Math.min(WING_MAX, n)), last: Number(Main.GameUpdateCount) }); }
const ringHits = new Map(); // npc -> tick (twirl ring cooldown)

// Where wing lance i hovers (world pos + the way it points). ring = twirl: they circle you instead.
export function wingSlot(player, i, n, ring, tk) {
    const c = player.MountedCenter;
    if (ring) {
        const a = tk * 0.12 + i * Math.PI * 2 / Math.max(1, n);
        return { X: c.X + Math.cos(a) * 64, Y: c.Y + Math.sin(a) * 46, r: a + Math.PI / 2 * (player.direction || 1) };
    }
    const side = i % 2 === 0 ? -1 : 1, row = Math.floor(i / 2);       // alternate left / right wing, fanning upward
    const a = -Math.PI / 2 + side * (0.55 + row * 0.3);
    const d = 30 + row * 5, bob = Math.sin(tk * 0.07 + i) * 2;
    return { X: c.X + Math.cos(a) * d - (player.direction || 1) * 6, Y: c.Y - 6 + Math.sin(a) * d + bob, r: a };
}

// Prismatic Stick - dropped by the Empress of Light (25%). A pale crystal stick wound with ribbons of
// light, crowned with a prism star and the Empress's wings.
//  DAYLIGHT: during the day all its damage is 15% higher.
//  LANCE WINGS: every attack that connects adds an ethereal lance to the wings of light behind you
//               (up to 8; they fade after 5s without a hit).
//  Tap combo: Prism Arc -> Lance (the stab launches one stored lance from the wings at the target)
//             -> Radiant Arc.
//  Wide "Empress Charge": you dash along the swing in a streak of rainbow light, untouchable while it lasts.
//  Twirl: the stored lances leave the wings and circle you as a spinning ring that cuts what it touches.
//  Heavy "Sun Dance": the slam bursts with light and launches every stored lance from the wings at
//         enemies around the target.
export class EmpressStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 375;
    WideDPSMult = 1.35;      // + mobility
    HeavyDPSMult = 1.9;      // + stored lances and burst
    SpinDPSMult = 1.0;
    BaseKnockback = 5;
    SizeScale = 1.25;
    Bend = 0.55;
    WideScale = 1.25;
    HeavyScale = 1.3;

    Moves = [
        { s: StickState.Swing, v: V.Prism },
        { s: StickState.Stab, v: V.Lance },
        { s: StickState.Swing, v: V.Radiant },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 42;
    SwingTime = 16; SwingArc = 2.7;
    WideTime = 24; WideArc = 4.1;
    HeavyTime = 30; HeavyArc = 4.4;
    SpinSpeed = 0.4;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 0.9; LungeSpeed = 3.5; HeavyHop = 1;
    HeavyHitFrom = 0.3;

    LanceShare = 0.6;        // the stab's launched lance (x stab hit)
    RingShare = 0.25;        // ring lance cut, per enemy every 12 ticks (x twirl hit)
    DanceShare = 0.46;        // each stored lance launched by the Sun Dance (x heavy hit)
    BurstShare = 0.72;        // the burst of light (x heavy hit)
    ChargeSpeed = 17; ChargeUntil = 0.45;
    DayBonus = 0.15;
    Colors = [[200, 120, 255], [255, 170, 230], [255, 250, 240]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    daytime(proj) {
        let d = dayLock.get(proj.whoAmI);
        if (d === undefined) { d = !!Main.dayTime; dayLock.set(proj.whoAmI, d); }
        return d;
    }
    damageBonus(player, state, npc) {
        const p = this._proj;
        const day = p ? this.daytime(p) : !!Main.dayTime;
        return day ? 1 + this.DayBonus : 1;
    }
    hue() { return (Number(Main.GameUpdateCount) * 0.01) % 1; }

    rainbowDust(x, y, vx, vy, scale, h) {
        const c = prismColor(h ?? Rand.NextFloat(0, 1), 0.2);
        const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), RAINBOW, Vector2.new(vx, vy), 0, Color.new(c[0], c[1], c[2], 255), scale);
        d.noGravity = true;
        return d;
    }

    // Launches wing lance `i` (of n) at enemy npc (or along angle a).
    launch(proj, player, i, n, npc, a, dmg) {
        const w = wingSlot(player, i, n, false, Number(Main.GameUpdateCount));
        const r = npc ? Math.atan2(npc.Center.Y - w.Y, npc.Center.X - w.X) : a;
        this.shoot(proj, 'EmpressLance', w.X, w.Y, Math.cos(r), Math.sin(r), dmg, 3, npc ? npc.whoAmI : -1, 2, i / WING_MAX);
    }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Radiant; }
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj), c = prismColor(this.hue());
        this.light(tip.X, tip.Y, c[0] / 400 * (0.6 + pull), c[1] / 400 * (0.6 + pull), c[2] / 400 * (0.6 + pull));
        if (Rand.Next(0, 3) === 0) this.rainbowDust(tip.X, tip.Y, 0, -0.5, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item9, player.Center.X, player.Center.Y, 1, 0.3, 0.5); }

    OnMoveStart(proj, player, state, v) {
        this.daytime(proj);
        if (state === StickState.Stab && v === V.Lance && this.once(proj, 'launch')) {
            const n = lancesOf(player);
            if (n > 0) {
                const m = aimTarget(proj, player, 600);
                this.launch(proj, player, n - 1, n, m.npc, this.aimOf(proj), this.shareDamage(proj, state, this.LanceShare));
                setLances(player, n - 1);
                Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, 0.4, 0.5);
            }
        }
        if (state === StickState.WideSwing) Effects.PlaySound(SoundID.Item163, player.Center.X, player.Center.Y, 1, 0.1, 0.7);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, -0.3, 0.8);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const c = prismColor(this.hue());
        this.light(tip.X, tip.Y, c[0] / 350, c[1] / 350, c[2] / 350);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.rainbowDust(p.X, p.Y, 0, 0, 1);
        }
        const aim = this.aimOf(proj);
        // Empress Charge: dash along the aim, untouchable, trailing rainbow light
        if (state === StickState.WideSwing && t < this.ChargeUntil) {
            const cc = player.MountedCenter;
            player.velocity = Vector2.new(Math.cos(aim) * this.ChargeSpeed, Math.sin(aim) * this.ChargeSpeed * 0.8);
            player.immune = true;
            player.immuneTime = Math.max(player.immuneTime, 12);
            try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
            for (let i = 0; i < 3; i++) this.rainbowDust(cc.X + Rand.NextFloat(-10, 10), cc.Y + Rand.NextFloat(-16, 16), -Math.cos(aim) * 3, -Math.sin(aim) * 3, 1.4, (this.hue() + i * 0.3) % 1);
        } else if (state === StickState.WideSwing && this.crossed(prevT, t, this.ChargeUntil)) {
            player.velocity = Vector2.new(player.velocity.X * 0.3, player.velocity.Y * 0.3);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.6) && this.once(proj, 'dance')) this.sunDance(proj, player);
    }

    sunDance(proj, player) {
        const c = player.MountedCenter, state = StickState.HeavySwing;
        Effects.PlaySound(SoundID.Item122, c.X, c.Y, 1, 0.2, 0.8);
        spawnFlash(proj, c.X, c.Y, 110, 2, 15);
        spawnFlash(proj, c.X, c.Y, 90, 1, 15);
        spawnBlast(proj, c.X, c.Y, 200, this.shareDamage(proj, state, this.BurstShare), 6, 26);
        const n = lancesOf(player);
        if (n <= 0) return;
        const m = aimTarget(proj, player, 650), dmg = this.shareDamage(proj, state, this.DanceShare);
        // spread over the target and the enemies nearest to it
        const targets = [], skip = new Set();
        if (m.npc) { targets.push(m.npc); skip.add(m.npc.whoAmI); }
        while (targets.length < 3) {
            const t = nearestTo(m.X, m.Y, 360, skip);
            if (!t) break;
            targets.push(t); skip.add(t.whoAmI);
        }
        for (let i = 0; i < n; i++) this.launch(proj, player, i, n, targets.length ? targets[i % targets.length] : null, this.aimOf(proj) + (i - (n - 1) / 2) * 0.15, dmg);
        setLances(player, 0);
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        const a = ticks * 0.2;
        for (let k = 0; k < 2; k++) {
            const b = a + k * Math.PI;
            this.rainbowDust(c.X + Math.cos(b) * 62, c.Y + Math.sin(b) * 44, -Math.sin(b) * 1.5, Math.cos(b) * 1.5, 1.1, (ticks * 0.02 + k * 0.5) % 1);
        }
        const col = prismColor(this.hue());
        this.light(c.X, c.Y, col[0] / 400, col[1] / 400, col[2] / 400);
        // the ring of lances cuts what it touches
        const n = lancesOf(player);
        if (n <= 0 || proj.owner !== Main.myPlayer || ticks % 4 !== 0) return;
        const tk = Number(Main.GameUpdateCount), now = tk, dmg = this.shareDamage(proj, StickState.Spin, this.RingShare);
        for (const idx of hostileNPCs()) {
            const npc = Main.npc[idx];
            if (!npc || !npc.active || npc.life <= 0 || npc.dontTakeDamage) continue;
            const last = ringHits.get(idx);
            if (last !== undefined && now - last < 12 && now >= last) continue;
            for (let i = 0; i < n; i++) {
                const w = wingSlot(player, i, n, true, tk);
                const pts = [{ X: w.X - Math.cos(w.r) * 14, Y: w.Y - Math.sin(w.r) * 14 }, { X: w.X + Math.cos(w.r) * 14, Y: w.Y + Math.sin(w.r) * 14 }];
                if (!polylineHitsRect(pts, 6, npc.position.X, npc.position.Y, npc.width, npc.height)) continue;
                ringHits.set(idx, now);
                try { strikeNPC(player, npc, dmg, 2, npc.Center.X < c.X ? -1 : 1); } catch (e) { }
                for (let k = 0; k < 4; k++) this.rainbowDust(w.X, w.Y, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1, i / WING_MAX);
                break;
            }
        }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        if (state !== StickState.HeavySwing && this.once(proj, 'wing')) {
            const before = lancesOf(player);
            setLances(player, before + 1);
            if (before < WING_MAX) Effects.PlaySound(SoundID.Item25, player.Center.X, player.Center.Y, 1, 0.6, 0.5);
        }
        for (let i = 0; i < 8; i++) this.rainbowDust(point.X, point.Y, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 44, 2, 15);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); dayLock.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); dayLock.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    // ---------- drawing ----------
    drawWings(proj, player, state, h) {
        const n = lancesOf(player);
        if (n <= 0) return;
        const tex = Terraria.GameContent.TextureAssets.Projectile[ModProjectile.getTypeByName('EmpressLance')].Value;
        if (!tex) return;
        const tk = Number(Main.GameUpdateCount), ring = state === StickState.Spin;
        for (let i = 0; i < n; i++) {
            const w = wingSlot(player, i, n, ring, tk), c = prismColor(h + i / WING_MAX);
            const pulse = 0.8 + 0.2 * Math.sin(tk * 0.15 + i);
            drawGlow(w.X, w.Y, 9 * pulse, glow(c[0], c[1], c[2], 0.35));
            drawFX(tex, w.X, w.Y, glow(c[0], c[1], c[2], 0.75 * pulse), w.r, tex.Width / 2, tex.Height / 2, 0.85, 0.9);
            drawFX(tex, w.X, w.Y, glow(255, 255, 250, 0.5 * pulse), w.r, tex.Width / 2, tex.Height / 2, 0.65, 0.4);
        }
    }

    PreDraw(proj, lightColor) {
        this._proj = proj;
        const ai = new ProjAI(proj), state = ai[0];
        const player = Main.player[proj.owner];
        const h = this.hue();
        const cols = [prismColor(h, 0.1), prismColor(h + 0.15, 0.4), [255, 250, 245]];
        try { drawStickSmear(proj, player, state, cols, 0.75, 1.2); } catch (e) { }
        try { this.drawWings(proj, player, state, h); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5), pulse = 0.85 + 0.15 * Math.sin(Number(Main.GameUpdateCount) * 0.2);
            const c = prismColor(h), day = state === StickState.Charge ? !!Main.dayTime : this.daytime(proj);
            drawGlow(tip.X, tip.Y, (day ? 16 : 12) * pulse, glow(c[0], c[1], c[2], day ? 0.6 : 0.45));
            drawGlow(tip.X, tip.Y, 5 * pulse, glow(255, 255, 250, 0.9));
        } catch (e) { }
        return res;
    }
}
