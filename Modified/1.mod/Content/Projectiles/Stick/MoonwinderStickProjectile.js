import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { tensionOf, addTension, fullMoonNight, TENSION_MAX } from './Tension.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SPARK = 6, STEAM = 31, MOON = 15;

const events = new Set();
const moves = new Map(); // player -> { piston, release }
const tubes = new Map(); // proj -> telescoping tube length (heavy)
const V = { Piston: 0, Crank: 1, Piston2: 2 };

// Moonwinder Stick - sold by the Steampunker, only on a full moon night. Brass, copper pipes, a pressure gauge
// and a cog head around a pale moon lens.
//  TENSION (0..100, gauge over your head): twirling winds the mainspring (+50% faster on a full moon night),
//         every hit adds a little. It slowly unwinds if you leave it alone.
//  Tap combo: Piston -> Crank -> Piston. With 30+ tension a Piston becomes a Piston Thrust: +50% reach and
//         +25% damage for 10 tension.
//  Wide "Cogsaw": the cog head bites into what it hits and keeps grinding for a moment.
//  Twirl "Wind Up": winds the mainspring while you spin.
//  Heavy "Mainspring Release": dumps all tension into a telescoping thrust - shoving it out up to ~6 tiles further and
//         +100% damage at full tension, with a hard recoil.
export class MoonwinderStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 160;
    WideDPSMult = 1.0;       // + cogsaw
    HeavyDPSMult = 1.9;      // x (1 + 1.2 tension)
    SpinDPSMult = 1.0;
    BaseKnockback = 6;
    SizeScale = 1.15;
    Bend = 0.15;
    WideScale = 1.15;
    HeavyScale = 1.1;

    Moves = [
        { s: StickState.Stab, v: V.Piston },
        { s: StickState.Swing, v: V.Crank },
        { s: StickState.Stab, v: V.Piston2 },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 34;
    SwingTime = 17; SwingArc = 2.5;
    WideTime = 24; WideArc = 3.8;
    HeavyTime = 40; HeavyArc = 0.01;
    SpinSpeed = 0.4;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 16;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.38;

    CogShare = 0.2;           // cogsaw grind, every 6 ticks x4 (x wide hit)
    PistonCost = 10; PistonMin = 30; PistonDamage = 1.25; PistonReach = 1.5;
    WindRate = 1.5; HitTension = 5;
    ReleaseLength = 90; ReleaseDamage = 1.0;   // px of extra thrust / damage at full tension
    Colors = [[150, 100, 40], [230, 180, 90], [230, 240, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }
    mv(player) { let m = moves.get(player.whoAmI); if (!m) { m = { piston: false, release: 0 }; moves.set(player.whoAmI, m); } return m; }

    damageBonus(player, state, npc) {
        const m = this.mv(player);
        if (state === StickState.Stab && m.piston) return this.PistonDamage;
        if (state === StickState.HeavySwing) return 1 + this.ReleaseDamage * m.release / TENSION_MAX;
        return 1;
    }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Crank; }
    stabMotion(t) {
        if (t < 0.25) return 1 - Math.pow(1 - t / 0.25, 3);
        if (t < 0.45) return 1;
        return 1 - easeInOut((t - 0.45) / 0.55);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.2, 0.6); }

    OnMoveStart(proj, player, state, v) {
        const m = this.mv(player);
        m.piston = false;
        if (state === StickState.Stab && tensionOf(player) >= this.PistonMin) {
            m.piston = true;
            addTension(player, -this.PistonCost);
            Effects.PlaySound(SoundID.Item13, player.Center.X, player.Center.Y, 1, 0.3, 0.6);
        }
        if (state === StickState.HeavySwing) {
            m.release = tensionOf(player);
            addTension(player, -TENSION_MAX);
            Effects.PlaySound(SoundID.Item22, player.Center.X, player.Center.Y, 1, -0.3, 0.6);
        }
    }

    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const dir = player.direction;
        this.animateBody(proj, player, t < 0.35 ? -dir * 0.12 : dir * 0.18);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const m = this.mv(player), aim = this.aimOf(proj);
        if (state === StickState.Stab && m.piston) {
            // the piston shoves the staff further out
            this.place(proj, player, aim, -10 + this.stabMotion(t) * this.StabReach * this.PistonReach, 1.1);
            if (this.crossed(prevT, t, 0.2)) {
                const c = player.MountedCenter;
                for (let i = 0; i < 6; i++) this.dustAt(c.X - Math.cos(aim) * 10, c.Y - Math.sin(aim) * 10, STEAM, -Math.cos(aim) * 3 + Rand.NextFloat(-1, 1), -Math.sin(aim) * 3 - 1, 1.1);
            }
        }
        if (state === StickState.HeavySwing) this.release(proj, player, m, aim, t, prevT);
        else tubes.delete(proj.whoAmI);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.35, 0.35, 0.45);
    }

    release(proj, player, m, aim, t, prevT) {
        const k = m.release / TENSION_MAX, ext = this.ReleaseLength * k;
        // the mainspring shoves the whole staff out on a telescoping brass tube
        let reach, scale = this.HeavyScale;
        if (t < 0.35) { const e = easeInOut(t / 0.35); reach = -10 - 12 * e; scale = 1 + (this.HeavyScale - 1) * e; }
        else if (t < 0.45) { const e = 1 - Math.pow(1 - (t - 0.35) / 0.1, 3); reach = -22 + (50 + ext) * e; }
        else if (t < 0.75) reach = 28 + ext;
        else { const e = easeInOut((t - 0.75) / 0.25); reach = 28 + ext - (34 + ext) * e; }
        tubes.set(proj.whoAmI, Math.max(0, reach + 4));
        this.place(proj, player, aim, reach, scale);
        player.itemRotation = 0;
        if (t < 0.35 && Rand.Next(0, 2) === 0) {
            const c = player.MountedCenter;
            this.dustAt(c.X + Rand.NextFloat(-8, 8), c.Y - 10, STEAM, 0, -1.5, 1);
        }
        if (this.crossed(prevT, t, 0.35) && this.once(proj, 'release')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item62, c.X, c.Y, 1, 0.2 - 0.4 * k, 0.6 + 0.4 * k);
            for (let i = 0; i < 8 + 12 * k; i++) this.dustAt(c.X, c.Y, i % 2 ? STEAM : SPARK, -Math.cos(aim) * Rand.NextFloat(2, 6) + Rand.NextFloat(-1, 1), -Math.sin(aim) * Rand.NextFloat(2, 6) + Rand.NextFloat(-1, 1), 1.2);
            if (proj.owner === Main.myPlayer) {
                // recoil
                player.velocity = Vector2.new(player.velocity.X - Math.cos(aim) * (2 + 5 * k), player.velocity.Y - Math.sin(aim) * (1 + 3 * k));
            }
        }
        if (t >= 0.45 && t < 0.75 && k > 0.5) {
            const p = this.tipPos(proj, 0.5);
            this.dustAt(p.X, p.Y, MOON, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const rate = this.WindRate * (fullMoonNight() ? 1.5 : 1);
        const before = tensionOf(player), now = addTension(player, rate);
        if (Math.floor(before / 25) !== Math.floor(now / 25)) Effects.PlaySound(SoundID.Item37, player.Center.X, player.Center.Y, 1, -0.4 + now / 200, 0.5);
        if (now >= TENSION_MAX && before < TENSION_MAX) {
            Effects.PlaySound(SoundID.MaxMana, player.Center.X, player.Center.Y, 1, 0, 1);
            const c = player.MountedCenter;
            for (let i = 0; i < 12; i++) this.dustAt(c.X, c.Y - 30, MOON, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        }
        if (Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, SPARK, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.9);
        }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        if (state !== StickState.HeavySwing) addTension(player, this.HitTension);
        for (let i = 0; i < 4; i++) this.dustAt(point.X, point.Y, SPARK, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1);
        if (state === StickState.WideSwing && proj.owner === Main.myPlayer)
            this.shoot(proj, 'Cogsaw', point.X, point.Y, 0, 0, this.shareDamage(proj, state, this.CogShare), 0, npc.whoAmI, point.X - npc.Center.X, point.Y - npc.Center.Y);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); forgetSmear(proj); tubes.delete(proj.whoAmI); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); forgetSmear(proj); tubes.delete(proj.whoAmI); super.OnKill(proj, timeLeft); }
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
        try { if (state !== StickState.HeavySwing) drawStickSmear(proj, player, state, this.Colors, 0.35, 1.0); } catch (e) { }
        try {
            const len = tubes.get(proj.whoAmI), pipe = fxTexture('Pipe');
            if (pipe && len > 6 && state === StickState.HeavySwing) {
                // telescoping tube from the hands to the butt of the staff, in three narrowing sections
                const c = player.MountedCenter, a = this.aimOf(proj), cs = Math.cos(a), sn = Math.sin(a);
                for (let i = 0; i < 3; i++) {
                    const a0 = len * i / 3, a1 = len * (i + 1) / 3 + 2, w = 1.2 - i * 0.2;
                    drawFX(pipe, c.X + cs * (a0 + a1) / 2, c.Y + sn * (a0 + a1) / 2, lightColor, a - Math.PI / 2, pipe.Width / 2, pipe.Height / 2, w, (a1 - a0) / pipe.Height);
                }
            }
        } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5), T = tensionOf(player), k = T / TENSION_MAX, now = Number(Main.GameUpdateCount);
            drawGlow(tip.X, tip.Y, 6 + 6 * k, glow(200, 220, 255, 0.3 + 0.4 * k));
            // pressure gauge over your head
            const dial = fxTexture('Gauge'), needle = fxTexture('Needle');
            if (dial && (T > 0 || state === StickState.Spin)) {
                const c = player.MountedCenter, y = c.Y - 44 * player.gravDir;
                drawFX(dial, c.X, y, Color.White, 0, dial.Width / 2, dial.Height / 2, 1, 1);
                if (needle) {
                    const a = -Math.PI * 1.25 + Math.PI * 1.5 * k + (k >= 1 ? Math.sin(now * 0.8) * 0.05 : 0);
                    drawFX(needle, c.X, y, Color.White, a + Math.PI / 2, needle.Width / 2, needle.Height - 1, 1, 1);
                }
                if (k >= 1) drawGlow(c.X, y, 12, glow(200, 220, 255, 0.35 + 0.15 * Math.sin(now * 0.2)));
            }
        } catch (e) { }
        return res;
    }
}
