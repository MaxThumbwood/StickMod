import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { nearestTo, shootSolo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnFlash } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const ZAP = 226, VORTEX = 229;

const events = new Set();
const V = { Zap: 0, Arc: 1, Discharge: 2 };

// ---- Charge cells (per player, 0..8): lit along the shaft by hits, spent by the Discharge and the Deathray ----
export const CELL_MAX = 8;
const cells = new Map(); // player -> { n, last }
export function cellsOf(player) {
    const c = cells.get(player.whoAmI);
    if (!c) return 0;
    const idle = Number(Main.GameUpdateCount) - c.last;
    if (idle < 360 || idle < 0) return c.n;
    return Math.max(0, c.n - Math.floor((idle - 360) / 30) - 1); // drains one cell per 0.5s after 6s idle
}
function setCells(player, n) { cells.set(player.whoAmI, { n: Math.max(0, Math.min(CELL_MAX, n)), last: Number(Main.GameUpdateCount) }); }
const CELL_AT = [-0.34, -0.26, -0.18, -0.1, -0.02, 0.06, 0.14, 0.22]; // cell lights along the shaft (butt -> head)

// Conduit Stick - dropped by the Martian Saucer (25%). A martian alloy stick lined with 8 charge cells,
// with the saucer's tractor emitter on the head.
//  CHARGE: every attack that connects lights a cell (up to 8; they drain after 6s idle).
//         With 3+ cells lit, the first hit of an attack arcs lightning on to 1 / 2 / 3 more enemies
//         (3 / 6 / 8 cells).
//  Tap combo: Zap -> Arc -> Discharge (the Discharge spends 2 cells for a 5-jump chain).
//  Wide "Tractor Beam": the emitter projects a beam that drags light enemies in toward the head.
//  Twirl "Tesla Field": the cells arc lightning at nearby enemies.
//  Heavy "Deathray": the slam spends every cell to fire the saucer's deathray from the head - it follows
//         your cursor and lasts 0.5s + 0.2s per cell (+8% damage per cell).
export class MartianStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 260;
    WideDPSMult = 1.05;      // + tractor control
    HeavyDPSMult = 1.4;      // + deathray
    SpinDPSMult = 1.0;
    BaseKnockback = 4.5;
    SizeScale = 1.2;
    Bend = 0.45;
    WideScale = 1.2;
    HeavyScale = 1.3;

    Moves = [
        { s: StickState.Stab, v: V.Zap },
        { s: StickState.Swing, v: V.Arc },
        { s: StickState.Stab, v: V.Discharge },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 40;
    SwingTime = 16; SwingArc = 2.6;
    WideTime = 24; WideArc = 4.0;
    HeavyTime = 30; HeavyArc = 4.2;
    SpinSpeed = 0.4;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 0.9; LungeSpeed = 3.5; HeavyHop = 0;
    HeavyHitFrom = 0.3;

    ChainShare = 0.3;        // each arc jump (x hit)
    TeslaShare = 0.3;        // tesla arc every 18 ticks (x twirl hit)
    RayShare = 0.16;         // deathray, every 8 ticks (x heavy hit), +8% per cell
    BeamRange = 230; BeamWidth = 50;
    Colors = [[40, 150, 200], [110, 240, 230], [230, 255, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // Lightning from (x, y) to enemy npc, then on to `jumps` more enemies.
    arc(proj, x, y, npc, jumps, dmg) {
        this.shoot(proj, 'MartianArc', x, y, 0, 0, dmg, 1, npc.whoAmI, jumps, Rand.Next(1, 1000000));
    }

    // ---------- animation ----------
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.25) return 1 - Math.pow(1 - t / 0.25, 3);
        if (t < 0.45) return 1 + 0.03 * Math.sin(t * 90);   // buzzing at full reach
        return 1 - easeInOut((t - 0.45) / 0.55);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.15, 0.5 + 0.3 * pull, 0.6 + 0.3 * pull);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X + Rand.NextFloat(-4, 4), tip.Y + Rand.NextFloat(-4, 4), ZAP, 0, 0, 0.7);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y, 1, 0.2, 0.5); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.Stab && v === V.Discharge) Effects.PlaySound(SoundID.Item94, player.Center.X, player.Center.Y, 1, 0.2, 0.5);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y, 1, -0.4, 0.8);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? ZAP : VORTEX, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.8);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.WideSwing && t > 0.15 && t < 0.85) this.tractor(proj, player, t);
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'ray')) {
            const n = cellsOf(player), c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item122, c.X, c.Y, 1, -0.2, 0.9);
            shootSolo(this, proj, 'MartianRay', c.X, c.Y, Math.cos(aim), Math.sin(aim),
                Math.round(this.shareDamage(proj, state, this.RayShare) * (1 + 0.08 * n)), 0, 30 + 12 * n, 0, 0);
            if (n > 0) setCells(player, 0);
        }
    }

    // Tractor Beam: enemies in the beam ahead of the head are dragged toward it.
    tractor(proj, player, t) {
        const a = this.tipPos(proj, 0.3), b = this.tipPos(proj, 0.5);
        const r = Math.atan2(b.Y - a.Y, b.X - a.X), cx = Math.cos(r), cy = Math.sin(r);
        if (Rand.Next(0, 2) === 0) {
            const k = Rand.NextFloat(10, this.BeamRange);
            this.dustAt(b.X + cx * k, b.Y + cy * k, ZAP, -cx * 3, -cy * 3, 0.8);
        }
        if (proj.owner !== Main.myPlayer) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.life <= 0 || n.dontTakeDamage) continue;
            const dx = n.Center.X - b.X, dy = n.Center.Y - b.Y;
            const along = dx * cx + dy * cy, side = Math.abs(dx * -cy + dy * cx);
            if (along < 0 || along > this.BeamRange || side > this.BeamWidth / 2 + n.width / 2) continue;
            if (!movable(n)) continue;
            const k = 2.2 * Math.min(1, n.knockBackResist + 0.4);
            n.velocity = Vector2.new(n.velocity.X * 0.8 - dx / (Math.hypot(dx, dy) || 1) * k, n.velocity.Y * 0.8 - dy / (Math.hypot(dx, dy) || 1) * k - 0.3);
            n.netUpdate = true;
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ZAP, 0, 0, 0.9);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, VORTEX, 0, 0, 0.8);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.15, 0.5, 0.6);
        if (ticks % 18 !== 9 || proj.owner !== Main.myPlayer) return;
        const n = nearestTo(c.X, c.Y, 260);
        if (!n) return;
        Effects.PlaySound(SoundID.Item93, c.X, c.Y, 1, 0.4, 0.4);
        const lit = cellsOf(player);
        this.arc(proj, a.X, a.Y, n, lit >= 6 ? 2 : 1, this.shareDamage(proj, StickState.Spin, this.TeslaShare));
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        if (state !== StickState.Spin && state !== StickState.HeavySwing && this.once(proj, 'chain')) {
            let lit = cellsOf(player), jumps = lit >= 8 ? 3 : lit >= 6 ? 2 : lit >= 3 ? 1 : 0;
            if (state === StickState.Stab && this.variant() === V.Discharge && lit >= 2) {
                jumps = 5; lit -= 2;
                Effects.PlaySound(SoundID.Item94, point.X, point.Y, 1, -0.1, 0.7);
                spawnFlash(proj, point.X, point.Y, 50, 1, 14);
            } else lit++;
            setCells(player, lit);
            if (jumps > 0) {
                const next = nearestTo(npc.Center.X, npc.Center.Y, 280, new Set([npc.whoAmI]));
                if (next) this.arc(proj, npc.Center.X, npc.Center.Y, next, jumps - 1, this.shareDamage(proj, state, this.ChainShare));
                Effects.PlaySound(SoundID.Item94, point.X, point.Y, 1, 0.5, 0.35);
            }
        }
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? VORTEX : ZAP, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 44, 2, 14);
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
        try { drawStickSmear(proj, player, state, this.Colors, 0.7, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tk = Number(Main.GameUpdateCount), lit = cellsOf(player);
            const buzz = 0.75 + 0.25 * Math.abs(Math.sin(tk * 0.9));
            // the charge cells along the shaft
            for (let i = 0; i < CELL_MAX; i++) {
                const p = this.tipPos(proj, CELL_AT[i]);
                if (i < lit) {
                    drawGlow(p.X, p.Y, 4.5 * buzz, glow(80, 255, 200, 0.6));
                    drawGlow(p.X, p.Y, 1.8, glow(230, 255, 245, 1));
                } else drawGlow(p.X, p.Y, 1.6, glow(40, 90, 80, 0.4));
            }
            const a = this.tipPos(proj, 0.3), tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 10 * buzz, glow(80, 230, 255, 0.5));
            drawGlow(tip.X, tip.Y, 4 * buzz, glow(240, 255, 255, 0.9));
            // the tractor beam: a widening green cone from the emitter
            if (state === StickState.WideSwing) {
                const t = this.progress(proj), k = t > 0.15 && t < 0.85 ? Math.min(1, Math.min(t - 0.15, 0.85 - t) * 8) : 0;
                const ray = fxTexture('Ray');
                if (ray && k > 0) {
                    const r = Math.atan2(tip.Y - a.Y, tip.X - a.X);
                    for (let j = 0; j < 3; j++) drawFX(ray, tip.X, tip.Y, glow(90, 255, 170, (0.28 - j * 0.07) * k), r + (j - 1) * 0.08, 0, ray.Height / 2,
                        this.BeamRange / ray.Width, (this.BeamWidth / ray.Height) * (0.5 + 0.25 * j) * (0.9 + 0.1 * Math.sin(tk * 0.6 + j)));
                }
            }
        } catch (e) { }
        return res;
    }
}
