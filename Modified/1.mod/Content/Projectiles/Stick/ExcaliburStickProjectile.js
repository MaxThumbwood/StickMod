import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFlare, drawFX, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GOLD = 228, HOLY = 297, WHITE = 63;

// ---- Radiance (per player): built by hits, spent by the heavy swing ----
export const RADIANCE_MAX = 100;
const radiance = new Map(); // player -> { v, last }
export function getRadiance(player) {
    const r = radiance.get(player.whoAmI);
    if (!r) return 0;
    const idle = Number(Main.GameUpdateCount) - r.last;
    if (idle < 0) return r.v;
    return Math.max(0, r.v - Math.max(0, idle - 240) * 0.5); // fades after 4s without a hit
}
export function setRadiance(player, v) {
    v = Math.max(0, Math.min(RADIANCE_MAX, v));
    radiance.set(player.whoAmI, { v, last: Number(Main.GameUpdateCount) });
    try {
        const t = ModBuff.getTypeByName('Radiance');
        if (t > 0) {
            const i = player.FindBuffIndex(t);
            if (v <= 0) { if (i >= 0) player.DelBuff(i); }
            else player.AddBuff(t, 240 + Math.ceil(v * 2), true);
        }
    } catch (e) { }
}

const events = new Set(); // 'proj:tag' one-shot events of the running attack
const guards = new Map(); // proj -> Oath Guard state of the running heavy swing
const V = { Forehand: 0, Backhand: 1, Lunge: 2, Crown: 3 };

// Caliburn Stick (Excalibur) - a knight's quarterstaff of hallowed light.
//  Tap combo "Knight's Form": Forehand cut -> snapping Backhand -> feinting Lunge -> overhead Crown Cut.
//  RADIANCE: every hit builds Radiance (max 100). At 50+ the staff is Radiant: its light edge reaches 15% further.
//  Wide "Aurora Weave": a figure-eight sweep (out and back) that raises 3 Vigil blades behind you;
//            they hover, aim, then launch at the nearest enemies.
//  Twirl: a halo of light spins around you.
//  Heavy "Oath Guard": you raise the staff as a shield of light. If an enemy or a hostile projectile
//            reaches you while you guard, it is PARRIED (you take nothing) and you instantly RIPOSTE -
//            a dashing thrust straight through the attacker. Radiance is spent to empower the riposte
//            (up to 2.2x at full) and the parry gives some back. Nobody comes? The guard ends in a chop.
export class ExcaliburStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 135;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    WideDPSMult = 1.3;       // + 3 vigil blades
    HeavyDPSMult = 2.3;      // the chop; a parried riposte deals much more
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 0.55;
    WideBend = 1.2;
    WideScale = 1.3;
    HeavyScale = 1.45;

    Moves = [
        { s: StickState.Swing, v: V.Forehand },
        { s: StickState.Swing, v: V.Backhand },
        { s: StickState.Stab, v: V.Lunge },
        { s: StickState.Swing, v: V.Crown },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 42;
    SwingTime = 15; SwingArc = 2.5;
    WideTime = 30; WideArc = 3.4;
    HeavyTime = 44; HeavyArc = 4.4;
    SpinSpeed = 0.4;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 4; HeavyHop = 0;

    VigilShare = 0.22;       // each of the 3 vigil blades
    GuardEnd = 0.55;         // guard window (fraction of the heavy swing)
    HeavyHitFrom = 0.55;     // the guard itself never spends the chop
    GuardReach = 30;         // px around you that counts as "reaching" you
    RiposteShare = 1.0;      // x the heavy hit, + up to 0.9 more from Radiance
    RiposteTicks = 9;
    Colors = [[255, 170, 40], [255, 230, 140], [255, 255, 235]];

    radiant(player) { return getRadiance(player) >= RADIANCE_MAX / 2; }
    sizeMult(proj) {
        const st = this.stateOf(proj);
        return (st === StickState.Stab || st === StickState.Swing) && this.radiant(Main.player[proj.owner]) ? 1.15 : 1;
    }
    // the guard itself only bumps (25%); the chop hits in full
    damageBonus(player, state) {
        if (state !== StickState.HeavySwing || !this._proj) return 1;
        const g = guards.get(this._proj.whoAmI);
        if (g && g.parried) return 0.25;
        return this.progress(this._proj) < this.GuardEnd ? 0.25 : 1;
    }
    // no automatic heavy-swing lunge: the guard stands its ground
    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const g = guards.get(proj.whoAmI);
        this.animateBody(proj, player, player.direction * (g && g.parried && g.rip >= 0 ? 0.25 : -0.06));
    }
    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Backhand; }
    swingStartBias(state) {
        if (state === StickState.Swing && this.variant() === V.Crown) return 0.85;
        if (state === StickState.HeavySwing) return 0.7;
        return 0.5;
    }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            const v = this.variant();
            if (v === V.Backhand) return 1 - Math.pow(1 - t, 3);
            if (v === V.Crown) {
                if (t < 0.3) return -0.1 * easeInOut(t / 0.3);
                return -0.1 + 1.1 * Math.pow((t - 0.3) / 0.7, 1.7);
            }
            return easeInOut(t);
        }
        if (state === StickState.WideSwing) {
            // figure eight: sweep out, then sweep most of the way back
            return t < 0.5 ? easeInOut(t / 0.5) : 1 - 0.9 * easeInOut((t - 0.5) / 0.5);
        }
        if (state === StickState.HeavySwing) {
            if (t < 0.35) return -0.15 * easeInOut(t / 0.35);
            if (t < 0.55) return -0.15 + 1.15 * Math.pow((t - 0.35) / 0.2, 2);
            return 1 + 0.03 * Math.sin((t - 0.55) / 0.45 * Math.PI);
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        // feint, draw back, long lunge, hold, return
        if (t < 0.12) return 0.25 * easeInOut(t / 0.12);
        if (t < 0.22) return 0.25 - 0.35 * easeInOut((t - 0.12) / 0.1);
        if (t < 0.45) return -0.1 + 1.1 * (1 - Math.pow(1 - (t - 0.22) / 0.23, 3));
        if (t < 0.62) return 1;
        return 1 - easeInOut((t - 0.62) / 0.38);
    }
    chargePose(proj, player, aim, pull) {
        // raise the staff overhead like a drawn sword
        this.place(proj, player, aim - player.direction * (0.5 + pull * 1.6), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5 * pull + 0.2, 0.42 * pull + 0.15, 0.15);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, GOLD, 0, -0.6, 0.9);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.45, 0.8); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, -0.4, 0.5);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const rad = getRadiance(player);
        this.light(tip.X, tip.Y, 0.6 + rad / 250, 0.5 + rad / 300, 0.2);
        if (Rand.Next(0, rad >= 50 ? 1 : 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? GOLD : HOLY, 0, 0, 1 + rad / 200);
        }
        const c = player.MountedCenter, aim = this.aimOf(proj);
        const v = this.variant();
        if (state === StickState.WideSwing) {
            [0.2, 0.5, 0.8].forEach((at, i) => {
                if (!this.crossed(prevT, t, at) || !this.once(proj, 'vigil' + i)) return;
                const a = aim + Math.PI + (i - 1) * 0.75 * player.direction;
                const x = c.X + Math.cos(a) * 58, y = c.Y + Math.sin(a) * 46 - 16;
                Effects.PlaySound(SoundID.Item8, x, y, 1, 0.3 + i * 0.15, 0.6);
                this.shoot(proj, 'HolySword', x, y, 0, 0, this.shareDamage(proj, state, this.VigilShare), 3, 34 + i * 8, 1, aim);
                sparkle(x, y, Color.new(255, 230, 150, 0), 1.4, 0, 0, 26);
            });
        }
        if (state === StickState.HeavySwing) this.oathGuard(proj, player, t, prevT);
    }

    // ---------- heavy: Oath Guard -> Parry -> Riposte ----------
    guardOf(proj) {
        let g = guards.get(proj.whoAmI);
        if (!g) { g = { parried: false, at: 0, rip: -1, target: -1, a: 0, hits: new Set(), from: null, rad: 0 }; guards.set(proj.whoAmI, g); }
        return g;
    }

    oathGuard(proj, player, t, prevT) {
        const g = this.guardOf(proj), dir = player.direction, c = player.MountedCenter;
        const tk = Number(Main.GameUpdateCount);
        const centred = this.GripBack - this.StickLength / 2;
        if (!g.parried) {
            if (t < this.GuardEnd) {
                // staff raised upright in front of you, trembling with light
                const up = -Math.PI / 2 * player.gravDir + dir * 0.32;
                const rise = easeInOut(Math.min(1, t / 0.12));
                this.place(proj, player, up, centred, 1.05, dir * (6 + 12 * rise), Math.sin(tk * 0.9) * 0.6);
                player.itemRotation = 0;
                this.light(c.X + dir * 20, c.Y, 0.55, 0.5, 0.25);
                if (Rand.Next(0, 3) === 0) {
                    const y = c.Y + Rand.NextFloat(-30, 30);
                    this.dustAt(c.X + dir * 20, y, Rand.Next(0, 2) ? GOLD : HOLY, dir * 0.6, 0, 0.9);
                }
                if (proj.owner === Main.myPlayer && t > 0.04) this.checkParry(proj, player, g);
                return;
            }
            // nobody came: the guard ends in a short chop
            const u = (t - this.GuardEnd) / (1 - this.GuardEnd), aim = this.aimOf(proj);
            const from = -Math.PI / 2 * player.gravDir + dir * 0.32, to = aim + dir * 0.55;
            const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
            const e = Math.min(1, Math.pow(u / 0.45, 2));
            this.place(proj, player, from + delta * e, -4, 1 + (this.HeavyScale - 1) * Math.sin(Math.PI * Math.min(1, u * 1.2)));
            if (this.crossed(prevT, t, this.GuardEnd + 0.05)) Effects.PlaySound(SoundID.Item71, c.X, c.Y, 1, 0.1, 0.7);
            return;
        }
        // parried: a heartbeat of stillness, then the riposte
        const since = tk - g.at;
        if (since < 4) {
            const up = -Math.PI / 2 * player.gravDir + dir * 0.32;
            this.place(proj, player, up, centred, 1.05, dir * 18 + Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1));
            player.itemRotation = 0;
            player.velocity = Vector2.new(0, Math.min(0, player.velocity.Y) * 0.5);
            return;
        }
        if (g.rip < 0) this.startRiposte(proj, player, g);
        g.rip++;
        const k = Math.min(1, g.rip / this.RiposteTicks);
        this.place(proj, player, g.a, -12 + 46 * (1 - Math.pow(1 - k, 3)), 1.25);
        if (g.rip <= this.RiposteTicks) {
            player.velocity = Vector2.new(Math.cos(g.a) * 17, Math.sin(g.a) * 17);
            player.immune = true;
            player.immuneTime = Math.max(player.immuneTime, 12);
            try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
            if (proj.owner === Main.myPlayer) this.riposteHits(proj, player, g);
            for (let i = 0; i < 2; i++) this.dustAt(c.X + Rand.NextFloat(-8, 8), c.Y + Rand.NextFloat(-14, 14), GOLD, -Math.cos(g.a) * 3, -Math.sin(g.a) * 3, 1.3);
        } else if (g.rip === this.RiposteTicks + 1) {
            player.velocity = Vector2.new(player.velocity.X * 0.25, player.velocity.Y * 0.25);
            this.shoot(proj, 'RiposteTrail', g.from.X, g.from.Y, 0, 0, 0, 0, c.X, c.Y, g.rad);
        }
    }

    checkParry(proj, player, g) {
        const R = this.GuardReach;
        const x0 = player.position.X - R, y0 = player.position.Y - R, w = player.width + R * 2, h = player.height + R * 2;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.damage <= 0 || n.dontTakeDamage) continue;
            if (n.position.X > x0 + w || n.position.X + n.width < x0 || n.position.Y > y0 + h || n.position.Y + n.height < y0) continue;
            this.parry(proj, player, g, n, n.Center);
            return;
        }
        const max = Main.maxProjectiles ?? 1000;
        for (let i = 0; i < max; i++) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile || p.damage <= 0) continue;
            if (p.position.X > x0 + w || p.position.X + p.width < x0 || p.position.Y > y0 + h || p.position.Y + p.height < y0) continue;
            const where = p.Center;
            try { p.Kill(); } catch (e) { p.active = false; }
            const n = nearestNPC(player.Center.X, player.Center.Y, 480);
            this.parry(proj, player, g, n, where);
            return;
        }
    }

    parry(proj, player, g, npc, where) {
        g.parried = true;
        g.at = Number(Main.GameUpdateCount);
        g.target = npc ? npc.whoAmI : -1;
        g.where = { X: where.X, Y: where.Y };
        player.immune = true;
        player.immuneTime = Math.max(player.immuneTime, 40);
        const c = player.MountedCenter;
        Effects.PlaySound(SoundID.Item37, c.X, c.Y, 1, 0.5, 1);
        Effects.PlaySound(SoundID.NPCHit4, c.X, c.Y, 1, 0.3, 0.7);
        for (let i = 0; i < 4; i++) sparkle(c.X + player.direction * 20, c.Y, Color.new(255, 240, 200, 0), 1.6, Math.cos(i * 1.57) * 3, Math.sin(i * 1.57) * 3, 20);
        for (let i = 0; i < 12; i++) this.dustAt(c.X + player.direction * 20, c.Y + Rand.NextFloat(-24, 24), WHITE, player.direction * Rand.NextFloat(1, 5), Rand.NextFloat(-2, 2), 1.3);
    }

    startRiposte(proj, player, g) {
        const c = player.MountedCenter;
        const n = g.target >= 0 ? Main.npc[g.target] : null;
        g.a = n && n.active ? Math.atan2(n.Center.Y - c.Y, n.Center.X - c.X) : this.aimOf(proj);
        player.ChangeDir(Math.cos(g.a) >= 0 ? 1 : -1);
        g.from = { X: c.X, Y: c.Y };
        g.rad = getRadiance(player);
        setRadiance(player, Math.max(25, 0));  // spent - the parry gives 25 back
        g.rip = 0;
        Effects.PlaySound(SoundID.Item71, c.X, c.Y, 1, 0.5, 0.9);
    }

    riposteHits(proj, player, g) {
        const pts = this.shapePoints(proj).concat([{ X: player.Center.X, Y: player.Center.Y }]);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.RiposteShare + 0.9 * g.rad / RADIANCE_MAX) / Math.max(0.01, this.damageBonus(player, StickState.HeavySwing));
        for (const i of hostileNPCs()) {
            if (g.hits.has(i)) continue;
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const hit = polylineHitsRect(pts, 14, n.position.X, n.position.Y, n.width, n.height);
            if (!hit) continue;
            g.hits.add(i);
            try { strikeNPC(player, n, Math.round(dmg), 7, Math.cos(g.a) >= 0 ? 1 : -1); } catch (e) { }
            Effects.PlaySound(SoundID.Item37, hit.X, hit.Y, 1, 0.8, 0.6);
            sparkle(hit.X, hit.Y, Color.new(255, 230, 160, 0), 2, 0, 0, 24);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, GOLD, 0, 0, 1.1);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, HOLY, 0, 0, 1);
        if (ticks % 12 === 0) sparkle(a.X, a.Y, Color.new(255, 230, 160, 0), 1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.5, 0.42, 0.15);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        const gain = state === StickState.WideSwing || state === StickState.HeavySwing ? 12 : state === StickState.Spin ? 4 : 7;
        const before = getRadiance(player);
        setRadiance(player, before + gain);
        if (before < RADIANCE_MAX / 2 && before + gain >= RADIANCE_MAX / 2) Effects.PlaySound(SoundID.Item4, player.Center.X, player.Center.Y, 1, 0.4, 0.5);
        if (before < RADIANCE_MAX && before + gain >= RADIANCE_MAX) Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, 0.3, 0.8);
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? WHITE : GOLD, Rand.NextFloat(-3.5, 3.5), Rand.NextFloat(-3.5, 3.5), 1.2);
        sparkle(point.X, point.Y, Color.new(255, 240, 190, 0), 1.3, 0, 0, 22);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); guards.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); guards.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
        const rad = getRadiance(player);
        try { drawStickSmear(proj, player, state, this.Colors, 0.55 + rad / 180, 1.1 + rad / 300); } catch (e) { }
        try {
            if (state === StickState.Spin) {
                // halo: a ring of light around the twirl
                const ring = fxTexture('Ring'), c = player.MountedCenter;
                if (ring) {
                    const s = 150 / ring.Width, tk = Number(Main.GameUpdateCount);
                    drawFX(ring, c.X, c.Y, glow(255, 200, 80, 0.35), tk * 0.02, ring.Width / 2, ring.Height / 2, s, s * 0.85);
                    drawFX(ring, c.X, c.Y, glow(255, 250, 220, 0.25), -tk * 0.03, ring.Width / 2, ring.Height / 2, s * 0.9, s * 0.78);
                }
            }
        } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try { if (state === StickState.HeavySwing || state === StickState.Recover) this.drawAegis(proj, player); } catch (e) { }
        try {
            const tip = this.tipPos(proj, 0.5);
            const tk = Number(Main.GameUpdateCount), pulse = 0.85 + 0.15 * Math.sin(tk * 0.3);
            drawGlow(tip.X, tip.Y, (10 + rad / 8) * pulse, glow(255, 200, 80, 0.35 + rad / 250));
            if (rad >= RADIANCE_MAX) drawFlare(tip.X, tip.Y, 0.9 * pulse, glow(255, 250, 220, 0.9), tk * 0.06);
            else if (rad >= RADIANCE_MAX / 2) drawFlare(tip.X, tip.Y, 0.5 * pulse, glow(255, 240, 190, 0.6), tk * 0.04);
        } catch (e) { }
        return res;
    }

    // The Oath Guard shield: a kite shield of light in front of you; it flares and cracks open on a parry.
    drawAegis(proj, player) {
        const g = guards.get(proj.whoAmI), tex = fxTexture('Aegis');
        if (!tex) return;
        const st = this.stateOf(proj), tk = Number(Main.GameUpdateCount), c = player.MountedCenter, dir = player.direction;
        const W = tex.Width, H = tex.Height;
        if (g && g.parried) {
            const age = tk - g.at;
            if (age > 22) return;
            const k = 1 - age / 22, s = 1 + age * 0.05;
            const x = (g.where ? (g.where.X + c.X + dir * 22) / 2 : c.X + dir * 22), y = c.Y;
            drawFX(tex, x, y, glow(255, 230, 150, k), 0, W / 2, H / 2, s * 0.9, s * 0.9);
            drawFX(tex, x, y, glow(255, 255, 255, k * 0.8), 0, W / 2, H / 2, 0.7 + age * 0.02, 0.7 + age * 0.02);
            const ray = fxTexture('Ray');
            if (ray) for (let i = 0; i < 8; i++) {
                const a = i * Math.PI / 4 + 0.2;
                drawFX(ray, x, y, glow(255, 220, 140, k * 0.8), a, 0, ray.Height / 2, (30 + age * 6) / ray.Width, 0.25 * k);
            }
            return;
        }
        if (st !== StickState.HeavySwing) return;
        const t = this.progress(proj);
        if (t >= this.GuardEnd) return;
        const rise = easeInOut(Math.min(1, t / 0.12)), late = t > this.GuardEnd - 0.12 ? (this.GuardEnd - t) / 0.12 : 1;
        const flicker = 0.75 + 0.25 * Math.sin(tk * 0.7);
        drawFX(tex, c.X + dir * 24, c.Y, glow(255, 200, 90, 0.5 * rise * late * flicker), 0, W / 2, H / 2, 0.85, 0.85);
        drawFX(tex, c.X + dir * 24, c.Y, glow(255, 250, 225, 0.3 * rise * late), 0, W / 2, H / 2, 0.6, 0.6);
    }
}
