import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFlare, glow, sparkle, spawnFlash, spawnBlast } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const PINK = 242, BLUE = 254, SPARK = 27;

const events = new Set();
const flight = new Map();   // proj -> { x, y } current offset of the possessed staff from the player
const lastFlight = new Map(); // player -> { x, y, tick } where the staff was when the twirl ended
const V = { Glide: 0, Flicker: 1, GlideBack: 2 };

// Enchanted Coffer Stick (Hallowed Mimic) - a staff with a sparkling, enchanted Hallowed chest on top.
//  Tap combo: Glide -> Flicker (a blinking double jab) -> Glide back.
//  Twirl "Possessed Flight": the staff leaves your hands and flies (spinning) toward the cursor, up to
//         ~21 tiles away, cutting through walls like the Flying Knife.
//  Wide "Stormbow Volley": six holy arrows rain from the sky onto the cursor.
//  Heavy "Crystal Vile": a chain of crystals erupts from the staff toward the cursor. Released after a
//         Possessed Flight, the spot where the staff was flying also bursts.
export class HallowedMimicStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 120;
    WideDPSMult = 1.2;       // + arrows
    HeavyDPSMult = 1.4;      // + crystal chain
    SpinDPSMult = 0.9;       // trades damage for ~21 tiles of reach
    BaseKnockback = 4.5;
    SizeScale = 1.15;
    Bend = 0.55;
    WideScale = 1.2;
    HeavyScale = 1.35;

    Moves = [
        { s: StickState.Swing, v: V.Glide },
        { s: StickState.Stab, v: V.Flicker },
        { s: StickState.Swing, v: V.GlideBack },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 45;
    StabTime = 15; StabReach = 34;
    SwingTime = 17; SwingArc = 2.5;
    WideTime = 26; WideArc = 3.8;
    HeavyTime = 28; HeavyArc = 4.2;
    SpinSpeed = 0.42;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 0.9; LungeSpeed = 2.5; HeavyHop = 0;

    FlightRange = 340;
    ArrowShare = 0.22;       // per arrow (6)
    CrystalShare = 0.3;      // per crystal (8, each enemy is usually hit by 2-3)
    BurstShare = 0.6;
    Colors = [[90, 120, 230], [240, 120, 220], [255, 245, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.GlideBack; }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            // floats: a slow start and a long, soft follow-through
            return Math.sin(Math.min(1, t) * Math.PI / 2) * (0.92 + 0.08 * t);
        }
        if (state === StickState.HeavySwing) {
            if (t < 0.3) return -0.12 * easeInOut(t / 0.3);
            return -0.12 + 1.12 * easeInOut((t - 0.3) / 0.7);
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        // Flicker: the staff blinks out to full reach twice without travelling in between
        const u = (t * 2) % 1;
        if (u < 0.15) return 0.15;
        if (u < 0.7) return 1;
        return 0.15 + 0.85 * (1 - easeInOut((u - 0.7) / 0.3));
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.35 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.3, 0.25, 0.4 * pull + 0.2);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, -0.4, 0.9);
    }
    spinSound(player) {
        const f = flight.get(player.heldProj);
        const x = player.Center.X + (f ? f.x : 0), y = player.Center.Y + (f ? f.y : 0);
        Effects.PlaySound(SoundID.Item7, x, y, 1, 0.3, 0.6);
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, -0.3, 0.5);
        if (state === StickState.WideSwing) Effects.PlaySound(SoundID.Item5, player.Center.X, player.Center.Y, 1, 0.2, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.4, 0.3, 0.6);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, 0, 0.9);
        }
        if (state === StickState.Stab) {
            for (const at of [0.08, 0.58]) if (this.crossed(prevT, t, at)) {
                Effects.PlaySound(SoundID.Item8, tip.X, tip.Y, 1, 0.5, 0.35);
                for (let i = 0; i < 4; i++) this.dustAt(tip.X, tip.Y, SPARK, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1.1);
            }
            return;
        }
        if (state === StickState.WideSwing && t >= 0.5 && this.once(proj, 'volley')) {
            this.volley(proj, player);
            return;
        }
        if (state === StickState.HeavySwing && t >= 0.6 && this.once(proj, 'vile')) this.crystalVile(proj, player, tip);
    }

    cursor(proj, player) {
        if (proj.owner === Main.myPlayer) return { X: Main.MouseWorld.X, Y: Main.MouseWorld.Y };
        const a = this.aimOf(proj);
        return { X: player.Center.X + Math.cos(a) * 240, Y: player.Center.Y + Math.sin(a) * 240 };
    }

    volley(proj, player) {
        const c = this.cursor(proj, player);
        const dmg = this.shareDamage(proj, StickState.WideSwing, this.ArrowShare);
        for (let i = 0; i < 6; i++) {
            const x = c.X + (i - 2.5) * 26 + Rand.NextFloat(-10, 10) - player.direction * 120;
            const y = c.Y - 560 - Rand.NextFloat(0, 80);
            const dx = c.X + (i - 2.5) * 18 - x, dy = c.Y - y, d = Math.hypot(dx, dy) || 1, sp = 15 + Rand.NextFloat(0, 2);
            this.shoot(proj, 'HolyArrow', x, y, dx / d * sp, dy / d * sp, dmg, 2, 0, 0, c.Y);
        }
        Effects.PlaySound(SoundID.Item5, c.X, c.Y - 200, 1, 0.1, 0.7);
        const tip = this.tipPos(proj);
        sparkle(tip.X, tip.Y, Color.new(255, 180, 240, 0), 1.3, 0, -1, 20);
    }

    crystalVile(proj, player, tip) {
        const c = this.cursor(proj, player);
        const a = Math.atan2(c.Y - tip.Y, c.X - tip.X);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.CrystalShare);
        this.shoot(proj, 'VileCrystal', tip.X + Math.cos(a) * 20, tip.Y + Math.sin(a) * 20, 0, 0, dmg, 3, 7, a, 0);
        spawnFlash(proj, tip.X, tip.Y, 60, 0, 11);
        // a Possessed Flight that just ended leaves an echo where the staff was
        const lf = lastFlight.get(player.whoAmI);
        if (lf && Number(Main.GameUpdateCount) - lf.tick < 60 && Math.hypot(lf.x, lf.y) > 60) {
            const x = player.MountedCenter.X + lf.x, y = player.MountedCenter.Y + lf.y;
            spawnFlash(proj, x, y, 120, 1, 11);
            spawnBlast(proj, x, y, 130, this.shareDamage(proj, StickState.HeavySwing, this.BurstShare), 6, 18);
            Effects.PlaySound(SoundID.Item101, x, y, 1, -0.2, 0.7);
        }
        lastFlight.delete(player.whoAmI);
    }

    // Possessed Flight: re-place the twirling staff at an offset that drifts toward the cursor.
    OnSpinTick(proj, player, ticks) {
        let f = flight.get(proj.whoAmI);
        if (!f) { f = { x: 0, y: 0 }; flight.set(proj.whoAmI, f); }
        const m = player.MountedCenter, c = this.cursor(proj, player);
        let tx = c.X - m.X, ty = c.Y - m.Y;
        const d = Math.hypot(tx, ty);
        if (d > this.FlightRange) { tx *= this.FlightRange / d; ty *= this.FlightRange / d; }
        const ease = Math.min(0.14, 0.03 + ticks * 0.004); // leaves the hands gently, then tracks
        f.x += (tx - f.x) * ease; f.y += (ty - f.y) * ease;
        const bob = Math.sin(ticks * 0.15) * 4;
        this.place(proj, player, proj.rotation, (this.GripBack - this.StickLength * this.SpinPivot) * this.SpinScale, this.SpinScale, f.x, f.y + bob);
        proj.drawLayer = 8;
        player.itemRotation = 0;
        if (Math.hypot(f.x, f.y) > 40) player.ChangeDir(f.x >= 0 ? 1 : -1);
        lastFlight.set(player.whoAmI, { x: f.x, y: f.y, tick: Number(Main.GameUpdateCount) });
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ticks % 4 ? PINK : BLUE, 0, 0, 1);
        if (ticks % 12 === 0) sparkle(m.X + f.x, m.Y + f.y, Color.new(200, 210, 255, 0), 0.8, 0, 0, 16);
        this.light(m.X + f.x, m.Y + f.y, 0.45, 0.35, 0.7);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? PINK : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        if (state !== StickState.Spin) spawnFlash(proj, point.X, point.Y, 28, 0, 11);
        else Effects.PlaySound(SoundID.Item101, point.X, point.Y, 1, 0.5, 0.25);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); flight.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); flight.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        // the flying staff hits through walls (like Flying Knife); everything else needs line of sight
        this.PhaseThroughWalls = new ProjAI(proj)[0] === StickState.Spin;
        super.AI(proj);
        this.PhaseThroughWalls = false;
        if (!proj.active) return;
        const state = new ProjAI(proj)[0];
        if (state !== StickState.Spin) flight.delete(proj.whoAmI);
        recordSmear(this, proj, Main.player[proj.owner], state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        if (state !== StickState.Spin) { try { drawStickSmear(proj, player, state, this.Colors, 0.55, 1.1); } catch (e) { } }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5), tk = Number(Main.GameUpdateCount);
            drawGlow(tip.X, tip.Y, 11, glow(200, 150, 255, 0.3));
            if (state === StickState.Spin) {
                const mid = this.staffMid(proj);
                drawGlow(mid.X, mid.Y, 34, glow(160, 130, 255, 0.22));
                drawFlare(mid.X, mid.Y, 30, glow(255, 200, 250, 0.5), tk * 0.05);
            }
        } catch (e) { }
        return res;
    }
}
