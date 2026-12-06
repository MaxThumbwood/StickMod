import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { aimTarget, shootSolo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnBlast } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const FIRE = 6, SHADOW = 27, ON_FIRE = 24;

const events = new Set();
const sky = new Map();     // player -> { k: 0..100, until: totality end tick, tick }
const flareCd = new Map(); // npc -> tick of last corona flare
const V = { Penumbra: 0, Umbra: 1, Corona: 2 };
const TOTALITY = 360, FILL_KEEP = 300;

function skyOf(player) {
    let s = sky.get(player.whoAmI);
    const now = Number(Main.GameUpdateCount);
    if (s && now < s.tick) s = null;
    if (!s) { s = { k: 0, until: 0, tick: now }; sky.set(player.whoAmI, s); }
    if (now >= s.until && now - s.tick > FILL_KEEP) s.k = 0;
    return s;
}
function inTotality(player) { return Number(Main.GameUpdateCount) < skyOf(player).until; }

// Totality Stick - dropped by Mothron (25%) during a Solar Eclipse. A black staff banded in gold, crowned by an
// eclipsed sun with a burning corona.
//  ECLIPSE: hits slide the moon across the sun (gauge over your head). When it covers it: TOTALITY for 6s -
//         staff hits deal +25% and call down a corona flare on the target.
//  Tap combo: Penumbra -> Umbra -> Corona (a stab that bursts into flame at the tip).
//  Wide "Solar Flare": the swing hurls three flares that pierce and set enemies on fire.
//  Twirl "Ring of Fire": a burning corona circles you, scorching everything it touches.
//  Heavy "Black Sun": the slam hangs a black sun over the target - it scorches and Confuses everything
//         under it, then sets and sheds its corona as a ring of flares (more during Totality).
export class EclipseStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 310;
    WideDPSMult = 1.3;       // + flares
    HeavyDPSMult = 1.85;      // + black sun
    SpinDPSMult = 1.05;       // + ring of fire
    BaseKnockback = 6;
    SizeScale = 1.15;
    Bend = 0.3;
    WideScale = 1.2;
    HeavyScale = 1.25;

    Moves = [
        { s: StickState.Swing, v: V.Penumbra },
        { s: StickState.Swing, v: V.Umbra },
        { s: StickState.Stab, v: V.Corona },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 36;
    SwingTime = 17; SwingArc = 2.6;
    WideTime = 25; WideArc = 3.9;
    HeavyTime = 42; HeavyArc = 3.2;
    SpinSpeed = 0.38;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.35;

    CoronaShare = 0.45;      // corona stab burst (x tap hit)
    FlareShare = 0.34;       // each of 3 flares (x wide hit)
    RingShare = 0.5;         // ring of fire, each enemy every 12 ticks (x twirl hit)
    SunBiteShare = 0.26;     // black sun, every 15 ticks (x heavy hit)
    SunBurstShare = 0.3;      // each corona flare when it sets (x heavy hit), x1.6 in totality
    TotalityFlareShare = 0.22;// per hit in totality, each enemy at most every 20 ticks (x that hit)
    TotalityBonus = 1.25;
    Fill = { [StickState.Stab]: 7, [StickState.Swing]: 7, [StickState.WideSwing]: 10, [StickState.Spin]: 3, [StickState.HeavySwing]: 14 };
    Colors = [[60, 20, 10], [255, 130, 40], [255, 230, 160]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    damageBonus(player, state, npc) { return inTotality(player) ? this.TotalityBonus : 1; }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Umbra; }
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.28) return 1 - Math.pow(1 - t / 0.28, 3);
        if (t < 0.5) return 1;
        return 1 - easeInOut((t - 0.5) / 0.5);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, FIRE, 0, -1, 1.1); }
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item20, player.Center.X, player.Center.Y, 1, -0.2, 0.5); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, -0.6, 0.7);
    }

    fill(player, k) {
        const s = skyOf(player), now = Number(Main.GameUpdateCount);
        s.tick = now;
        if (now < s.until) return;
        s.k = Math.min(100, s.k + k);
        if (s.k >= 100) {
            s.k = 0; s.until = now + TOTALITY;
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item119, c.X, c.Y, 1, -0.5, 0.8);
            for (let i = 0; i < 20; i++) {
                const a = i / 20 * Math.PI * 2;
                this.dustAt(c.X + Math.cos(a) * 30, c.Y - 50 + Math.sin(a) * 30, i % 2 ? FIRE : SHADOW, Math.cos(a) * 3, Math.sin(a) * 3, 1.4);
            }
        }
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const aim = this.aimOf(proj), tot = inTotality(player);
        if (Rand.Next(0, tot ? 2 : 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, tot && Rand.Next(0, 2) ? SHADOW : FIRE, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1.1);
        }
        if (state === StickState.Stab && this.variant() === V.Corona && this.crossed(prevT, t, 0.3) && this.once(proj, 'corona')) {
            const tip = this.tipPos(proj, 0.5);
            Effects.PlaySound(SoundID.Item74, tip.X, tip.Y, 1, 0.2, 0.5);
            spawnBlast(proj, tip.X, tip.Y, 70, this.shareDamage(proj, state, this.CoronaShare), 4, 20);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'flares')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item20, c.X, c.Y, 1, 0, 0.8);
            const dmg = this.shareDamage(proj, state, this.FlareShare);
            for (let i = -1; i <= 1; i++) {
                const a = aim + i * 0.22;
                this.shoot(proj, 'EclipseFlare', c.X + Math.cos(a) * 30, c.Y + Math.sin(a) * 30, Math.cos(a) * 13, Math.sin(a) * 13, dmg, 3, 0, 0, 0);
            }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'sun')) {
            const m = aimTarget(proj, player, 450);
            const k = tot ? 1.6 : 1;
            shootSolo(this, proj, 'BlackSun', m.X, m.Y, 0, 0, this.shareDamage(proj, state, this.SunBiteShare), 0,
                this.shareDamage(proj, state, this.SunBurstShare * k), tot ? 1 : 0, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter, R = 90;
        if (ticks % 2 === 0) {
            const a = ticks * 0.3;
            this.dustAt(c.X + Math.cos(a) * R, c.Y + Math.sin(a) * R, FIRE, -Math.sin(a) * 2, Math.cos(a) * 2, 1.3);
        }
        if (ticks % 4 === 0) this.light(c.X, c.Y, 0.8, 0.4, 0.1);
        if (ticks % 12 !== 0 || proj.owner !== Main.myPlayer) return;
        const dmg = this.shareDamage(proj, StickState.Spin, this.RingShare);
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y, d = Math.hypot(dx, dy), r = Math.max(n.width, n.height) / 2;
            if (d > R + r + 10 || d < R - r - 20) continue;   // the burning ring itself
            try { strikeNPC(player, n, dmg, 2, dx >= 0 ? 1 : -1); n.AddBuff(ON_FIRE, 180, false); } catch (e) { }
            this.fill(player, this.Fill[StickState.Spin]);
        }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        const tot = inTotality(player);
        for (let i = 0; i < 4; i++) this.dustAt(point.X, point.Y, i % 2 && tot ? SHADOW : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.2);
        if (tot && proj.owner === Main.myPlayer) {
            const now = Number(Main.GameUpdateCount), last = flareCd.get(npc.whoAmI);
            if (last === undefined || now - last >= 20 || now < last) {
                flareCd.set(npc.whoAmI, now);
                spawnBlast(proj, npc.Center.X, npc.Center.Y, 60, Math.max(1, Math.round(proj.damage * this.TotalityFlareShare)), 2, 20);
            }
        }
        this.fill(player, this.Fill[state] ?? 6);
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
        const tot = inTotality(player);
        try { drawStickSmear(proj, player, state, tot ? [[20, 0, 30], [255, 120, 30], [255, 240, 200]] : this.Colors, tot ? 0.55 : 0.4, 1.1); } catch (e) { }
        const c = player.MountedCenter, now = Number(Main.GameUpdateCount);
        try {
            // ring of fire while twirling
            const ring = fxTexture('Ring');
            if (ring && state === StickState.Spin) drawFX(ring, c.X, c.Y, glow(255, 120, 30, 0.45 + 0.1 * Math.sin(now * 0.3)), now * 0.05, ring.Width / 2, ring.Height / 2, 190 / ring.Width, 190 / ring.Height);
        } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, tot ? 12 : 8, glow(255, 150, 50, tot ? 0.6 : 0.4));
            // eclipse gauge: the moon sliding over the sun
            const disc = fxTexture('Disc'), s = skyOf(player);
            if (disc && (s.k > 0 || tot)) {
                const y = c.Y - 46 * player.gravDir, R = 9;
                drawGlow(c.X, y, tot ? 18 + Math.sin(now * 0.2) * 2 : 11, glow(255, 160, 50, tot ? 0.7 : 0.55));
                drawFX(disc, c.X, y, Color.new(255, 210, 110, 255), 0, disc.Width / 2, disc.Height / 2, 2 * R / disc.Width, 2 * R / disc.Height);
                const off = tot ? 0 : (1 - s.k / 100) * 2 * R;
                drawFX(disc, c.X + off, y - off * 0.3, Color.new(12, 6, 18, 255), 0, disc.Width / 2, disc.Height / 2, 2 * R / disc.Width, 2 * R / disc.Height);
            }
        } catch (e) { }
        return res;
    }
}
