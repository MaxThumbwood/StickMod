import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnFlash } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SHROOM = 41, SPRAY = 113;

const events = new Set();
const V = { Jab: 0, Jab2: 1, Sweep: 2 };

// ---- Stealth (per player, 0..1): standing still with the stick out builds it; attacking spends it ----
const still = new Map();       // player -> tick the player last moved / attacked
const stealthLock = new Map(); // proj -> stealth spent by this attack
export const STEALTH_DELAY = 30, STEALTH_BUILD = 90, STEALTH_BONUS = 0.45;
export function trackStealth(player) {
    const now = Number(Main.GameUpdateCount);
    const moving = Math.abs(player.velocity.X) > 0.4 || Math.abs(player.velocity.Y) > 0.4;
    const s = still.get(player.whoAmI);
    if (s === undefined || moving || now < s) still.set(player.whoAmI, now);
}
export function stealthOf(player) {
    const s = still.get(player.whoAmI), now = Number(Main.GameUpdateCount);
    if (s === undefined || now < s) return 0;
    return Math.max(0, Math.min(1, (now - s - STEALTH_DELAY) / STEALTH_BUILD));
}
function spendStealth(player) { still.set(player.whoAmI, Number(Main.GameUpdateCount)); }

// ---- Mushrooms growing on the shaft (per player, 0..8). They wilt one by one after 5s without a hit ----
export const SHROOM_MAX = 8;
const shrooms = new Map(); // player -> { n, last }
export function shroomsOf(player) {
    const g = shrooms.get(player.whoAmI);
    if (!g) return 0;
    const idle = Number(Main.GameUpdateCount) - g.last;
    if (idle < 300 || idle < 0) return g.n;
    return Math.max(0, g.n - Math.floor((idle - 300) / 40) - 1);
}
function setShrooms(player, n) { shrooms.set(player.whoAmI, { n: Math.max(0, Math.min(SHROOM_MAX, n)), last: Number(Main.GameUpdateCount) }); }
// where mushroom i sits on the shaft (along: -0.5 butt .. 0.5 tip) and which side
function shroomSpot(i) { return { along: -0.3 + 0.62 * ((i * 5) % SHROOM_MAX) / (SHROOM_MAX - 1), side: i % 2 ? 1 : -1 }; }

// Shroomite Stick - crafted from Shroomite Bars. A dark shroomite rod with glowing blue seams.
//  STEALTH: standing still with it out builds Stealth over 2s; your next attack spends it for up to +45%
//           damage (the seams glow brighter as it builds).
//  MUSHROOMS: every hit grows a glowing mushroom on the shaft (up to 8; an Ambush - a full-Stealth
//           hit - grows 3). They wilt after 5s without a hit.
//  Tap combo: Jab -> Jab -> Fungal Sweep.
//  Twirl "Spore Trail": the twirling stick sheds a mushroom every 1/4s that hangs in the air and pops
//           (each one costs a mushroom off the shaft; with none it just puffs spores).
//  Wide "Spore Cloud": the swing shakes out lingering spores that hurt anything drifting through them.
//  Heavy "Shroom Volley": the slam flicks every mushroom off the shaft at once - they fly out as spinning
//           shroomite rounds - and if it hits the floor a ripple of mushrooms sprouts along it.
export class ShroomiteStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 185;
    WideDPSMult = 1.0;       // + spores
    HeavyDPSMult = 1.3;      // + volley / ripple
    SpinDPSMult = 0.9;       // + shed mushrooms
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 0.5;
    WideScale = 1.2;
    HeavyScale = 1.3;

    Moves = [
        { s: StickState.Stab, v: V.Jab },
        { s: StickState.Stab, v: V.Jab2 },
        { s: StickState.Swing, v: V.Sweep },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 11; StabReach = 40;
    SwingTime = 17; SwingArc = 2.8;
    WideTime = 24; WideArc = 4.0;
    HeavyTime = 30; HeavyArc = 4.2;
    SpinSpeed = 0.36;
    StabRecovery = 5; SwingRecovery = 8; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.3;

    SporeShare = 0.1;        // each spore hit, every 1/3s (x wide hit)
    ShedShare = 0.3;         // each shed mushroom pop (x twirl hit)
    RoundShare = 0.22;       // each shroomite round (x heavy hit)
    RippleShare = 0.25;      // each of the 8 floor mushrooms (x heavy hit)
    Colors = [[30, 60, 200], [80, 150, 255], [210, 235, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    lockedStealth(proj) {
        let s = stealthLock.get(proj.whoAmI);
        if (s === undefined) { s = stealthOf(Main.player[proj.owner]); stealthLock.set(proj.whoAmI, s); }
        return s;
    }
    damageBonus(player, state, npc) {
        const p = this._proj;
        return 1 + STEALTH_BONUS * (p ? this.lockedStealth(p) : stealthOf(player));
    }

    // ---------- animation ----------
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        // quick, precise jabs
        if (t < 0.22) return 1 - Math.pow(1 - t / 0.22, 4);
        if (t < 0.35) return 1;
        return 1 - easeInOut((t - 0.35) / 0.65);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.1, 0.25, 0.6 + 0.3 * pull);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y, SHROOM, 0, -0.4, 0.9);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.1, 0.7); }

    OnMoveStart(proj, player, state, v) {
        this.lockedStealth(proj);
        spendStealth(player);
        if (this.lockedStealth(proj) >= 1) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item8, c.X, c.Y, 1, -0.4, 0.6);
            for (let i = 0; i < 10; i++) this.dustAt(c.X + Rand.NextFloat(-16, 16), c.Y + Rand.NextFloat(-22, 22), SHROOM, 0, -1, 1.2);
        }
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? SHROOM : SPRAY, 0, 0, 0.9);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'spores')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item8, c.X, c.Y, 1, -0.5, 0.6);
            const dmg = this.shareDamage(proj, state, this.SporeShare);
            for (let i = 0; i < 6; i++) {
                const a = aim + (i - 2.5) * 0.3, sp = Rand.NextFloat(3, 5.5);
                this.shoot(proj, 'ShroomiteMushroom', c.X + Math.cos(a) * 40, c.Y + Math.sin(a) * 40, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 1, 0, 1, 0);
            }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.6) && this.once(proj, 'volley')) {
            const n = shroomsOf(player);
            if (n > 0) {
                Effects.PlaySound(SoundID.Item61, player.Center.X, player.Center.Y, 1, 0.2, 0.8);
                const dmg = this.shareDamage(proj, state, this.RoundShare);
                for (let i = 0; i < n; i++) {
                    const s = shroomSpot(i), p = this.tipPos(proj, s.along);
                    const a = aim + (i - (n - 1) / 2) * 0.09, sp = 13 + Rand.NextFloat(0, 3);
                    this.shoot(proj, 'ShroomiteMushroom', p.X, p.Y, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 3, 0, 3, 0);
                }
                setShrooms(player, 0);
            }
        }
    }

    ripple(proj, player, point) {
        if (!this.once(proj, 'burst')) return;
        Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, 0.4, 0.4);
        spawnFlash(proj, point.X, point.Y, 60, 1, 11);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.RippleShare);
        for (const side of [-1, 1]) for (let k = 1; k <= 4; k++) {
            const x = point.X + side * k * 44;
            let y = point.Y;
            for (let j = -3; j <= 4; j++) {
                const yy = point.Y + j * 16;
                if (!solidAt(x - 8, yy - 16, 16, 16) && solidAt(x - 8, yy, 16, 16)) { y = yy; break; }
            }
            this.shoot(proj, 'ShroomiteMushroom', x, y - 12, 0, 0, dmg, 4, k * 7, 2, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, SHROOM, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 0), 1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.1, 0.2, 0.55);
        if (ticks % 15 !== 0 || proj.owner !== Main.myPlayer) return;
        const n = shroomsOf(player);
        if (n <= 0) { for (let i = 0; i < 5; i++) this.dustAt(b.X, b.Y, SPRAY, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1); return; }
        setShrooms(player, n - 1);
        const p = ticks % 30 ? a : b;
        this.shoot(proj, 'ShroomiteMushroom', p.X, p.Y, 0, 0, this.shareDamage(proj, StickState.Spin, this.ShedShare), 3, 0, 0, 0);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        const s = this.lockedStealth(proj);
        if (state !== StickState.Spin && state !== StickState.HeavySwing && this.once(proj, 'grow')) {
            const before = shroomsOf(player), add = s >= 1 ? 3 : 1;
            setShrooms(player, before + add);
            if (before < SHROOM_MAX) Effects.PlaySound(SoundID.Item2, point.X, point.Y, 1, 0.6, 0.25);
        }
        for (let i = 0; i < 6 + Math.round(6 * s); i++) this.dustAt(point.X, point.Y, i % 2 ? SHROOM : SPRAY, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        if (s >= 1) spawnFlash(proj, point.X, point.Y, 36, 2, 11);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && this.progress(proj) >= 0.4) this.ripple(proj, player, point);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); stealthLock.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); stealthLock.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        const state = new ProjAI(proj)[0];
        if (state !== StickState.Charge) spendStealth(player);
        recordSmear(this, proj, player, state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        const s = state === StickState.Charge ? stealthOf(player) : this.lockedStealth(proj);
        try { drawStickSmear(proj, player, state, this.Colors, 0.45 + 0.4 * s, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tk = Number(Main.GameUpdateCount);
            // the seams glow with Stealth
            if (s > 0) for (const along of [-0.25, 0, 0.25]) {
                const p = this.tipPos(proj, along);
                drawGlow(p.X, p.Y, 5 + 6 * s, glow(60, 140, 255, 0.45 * s));
            }
            // mushrooms on the shaft
            const n = shroomsOf(player), cap = fxTexture('ShroomCap');
            if (cap) for (let i = 0; i < n; i++) {
                const sp = shroomSpot(i), p = this.tipPos(proj, sp.along), q = this.tipPos(proj, sp.along + 0.05);
                const ax = Math.atan2(q.Y - p.Y, q.X - p.X), bob = Math.sin(tk * 0.1 + i) * 0.12;
                drawFX(cap, p.X, p.Y, Color.White, ax + sp.side * Math.PI / 2 + bob + Math.PI / 2, cap.Width / 2, cap.Height, proj.scale * 0.9, proj.scale * 0.9);
                drawGlow(p.X, p.Y, 5, glow(60, 130, 255, 0.35));
            }
            const tip = this.tipPos(proj, 0.5), pulse = 0.85 + 0.15 * Math.sin(tk * 0.12);
            drawGlow(tip.X, tip.Y, (7 + 7 * s) * pulse, glow(60, 120, 255, 0.3 + 0.35 * s));
        } catch (e) { }
        return res;
    }
}
