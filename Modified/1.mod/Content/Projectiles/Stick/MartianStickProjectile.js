import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { strikeLine, buff } from './../../Sticks/StickKit.js';
import { nearestTo, shootSolo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, spawnFlash } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const ZAP = 226, VORTEX = 229;

const events = new Set();
const tractorHits = new Map();
const V = { Zap: 0, Arc: 1, Discharge: 2 };

export const CELL_MAX = 8;
const cells = new Map(); // player -> { n, last }
export function cellsOf(player) {
    const c = cells.get(player.whoAmI);
    if (!c) return 0;
    const idle = Number(Main.GameUpdateCount) - c.last;
    if (idle < 420 || idle < 0) return c.n;
    return Math.max(0, c.n - Math.floor((idle - 420) / 35) - 1);
}
function setCells(player, n) { cells.set(player.whoAmI, { n: Math.max(0, Math.min(CELL_MAX, n)), last: Number(Main.GameUpdateCount) }); }
const CELL_AT = [-0.34, -0.26, -0.18, -0.1, -0.02, 0.06, 0.14, 0.22];

// Conduit Stick (Post-Golem, Martian Saucer 25%) — Alien Tesla Rail-Conduit!
//  CHARGE: Every hit, Tractor Beam sweep, and Tesla Spin builds up to 8 charge cells.
//  Tap combo: Zap -> Arc (fires ranged Tesla Arc up to 310px!) -> Overload Discharge (spends 2 cells for 6-jump chain or Boss Overload!).
//  Wide "Tractor Flux Cannon": Projects a live-damage electromagnetic flux cone (hurts bosses too!) pulling mobs in & charging +2 cells.
//  Twirl "Tesla Pylon Field": Rapidly arcs lightning up to 330px while charging cells to prime your Deathray!
//  Heavy "Saucer Deathray": Fires a live-damage, cursor-tracking Saucer Deathray (0.9s + 0.23s/cell, +12% dmg/cell) with terminus plasma blasts!
export class MartianStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 375;
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.85;
    SpinDPSMult = 1.15;
    BaseKnockback = 5;
    SizeScale = 1.24;
    Bend = 0.4;
    WideScale = 1.22;
    HeavyScale = 1.32;

    Moves = [
        { s: StickState.Stab, v: V.Zap },
        { s: StickState.Swing, v: V.Arc },
        { s: StickState.Stab, v: V.Discharge },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 12; StabReach = 42;
    SwingTime = 15; SwingArc = 2.6;
    WideTime = 24; WideArc = 4.0;
    HeavyTime = 28; HeavyArc = 4.2;
    SpinSpeed = 0.42;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 12;
    BodyLean = 0.9; LungeSpeed = 3.5; HeavyHop = 0;
    HeavyHitFrom = 0.28;

    ChainShare = 0.46;
    TeslaShare = 0.44;
    RayShare = 0.44;         // Every 6 ticks, +12% per cell!
    BeamRange = 270; BeamWidth = 58;
    Colors = [[40, 165, 215], [110, 250, 235], [235, 255, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    arc(proj, x, y, npc, jumps, dmg) {
        this.shoot(proj, 'MartianArc', x, y, 0, 0, dmg, 1.5, npc.whoAmI, jumps, Rand.Next(1, 1000000));
    }

    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.28 ? 0.1 * easeInOut(t / 0.28) : 0.1 + 0.9 * Math.pow((t - 0.28) / 0.72, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.25) return 1 - Math.pow(1 - t / 0.25, 3);
        if (t < 0.45) return 1 + 0.03 * Math.sin(t * 90);
        return 1 - easeInOut((t - 0.45) / 0.55);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.15, 0.55 + 0.35 * pull, 0.65 + 0.3 * pull);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X + Rand.NextFloat(-4, 4), tip.Y + Rand.NextFloat(-4, 4), ZAP, 0, 0, 0.75);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y, 1, 0.2, 0.5); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.Stab && v === V.Discharge) Effects.PlaySound(SoundID.Item94, player.Center.X, player.Center.Y, 1, 0.2, 0.5);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y, 1, -0.4, 0.8);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? ZAP : VORTEX, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.85);
        }
        const aim = this.aimOf(proj);

        // Tap combo ranged Tesla spark: snaps lightning to any enemy within 310px of the tip even at mid-range!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.36) && this.once(proj, 'rangedZap') && proj.owner === Main.myPlayer) {
            const tip = this.tipPos(proj, 0.5);
            const target = nearestTo(tip.X, tip.Y, 310);
            if (target) {
                let lit = cellsOf(player);
                let jumps = lit >= 8 ? 4 : lit >= 6 ? 3 : lit >= 4 ? 2 : lit >= 2 ? 1 : 0;
                if (state === StickState.Stab && this.variant() === V.Discharge && lit >= 2) {
                    jumps = 6; lit -= 2;
                    Effects.PlaySound(SoundID.Item94, tip.X, tip.Y, 1, -0.1, 0.7);
                } else {
                    lit = Math.min(CELL_MAX, lit + 1);
                }
                setCells(player, lit);
                this.arc(proj, tip.X, tip.Y, target, jumps, this.shareDamage(proj, state, this.ChainShare));
                Effects.PlaySound(SoundID.Item94, tip.X, tip.Y, 1, 0.45, 0.35);
            }
        }

        // Wide Swing: live-damage Tractor Flux Beam (hits bosses + drags light foes!)
        if (state === StickState.WideSwing && t > 0.14 && t < 0.86) this.tractor(proj, player);

        // Heavy Swing: Saucer Deathray (FIXED live strikeLine beam!)
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.48) && this.once(proj, 'ray')) {
            const n = cellsOf(player), c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item122, c.X, c.Y, 1, -0.18, 0.95);
            shootSolo(this, proj, 'MartianRay', c.X, c.Y, Math.cos(aim), Math.sin(aim),
                Math.round(this.shareDamage(proj, state, this.RayShare) * (1 + 0.12 * n)), 3.5, 54 + 14 * n, 0, 0);
            if (n > 0) setCells(player, 0);
        }
    }

    // Tractor Flux Cannon: deals continuous electromagnetic flux damage along the 270px cone + pulls mobs in!
    tractor(proj, player) {
        const a = this.tipPos(proj, 0.3), b = this.tipPos(proj, 0.5);
        const r = Math.atan2(b.Y - a.Y, b.X - a.X), cx = Math.cos(r), cy = Math.sin(r);
        if (Rand.Next(0, 2) === 0) {
            const k = Rand.NextFloat(12, this.BeamRange);
            this.dustAt(b.X + cx * k, b.Y + cy * k, ZAP, -cx * 3.5, -cy * 3.5, 0.9);
        }
        if (proj.owner !== Main.myPlayer) return;
        let hitMap = tractorHits.get(proj.whoAmI);
        if (!hitMap) { hitMap = new Map(); tractorHits.set(proj.whoAmI, hitMap); }
        const end = { X: b.X + cx * this.BeamRange, Y: b.Y + cy * this.BeamRange };
        const hits = strikeLine(proj, [b, end], this.BeamWidth * 0.55, this.shareDamage(proj, StickState.WideSwing, 0.32), 2, hitMap, (npc) => {
            buff(npc, BuffID.Electrified, 180);
        }, 6, true);
        if (hits > 0 && this.once(proj, 'tractorCell')) {
            setCells(player, cellsOf(player) + 2);
        }
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.life <= 0 || n.dontTakeDamage || !movable(n)) continue;
            const dx = n.Center.X - b.X, dy = n.Center.Y - b.Y;
            const along = dx * cx + dy * cy, side = Math.abs(dx * -cy + dy * cx);
            if (along < 0 || along > this.BeamRange || side > this.BeamWidth / 2 + n.width / 2) continue;
            const k = 2.6 * Math.min(1, n.knockBackResist + 0.45);
            n.velocity = Vector2.new(n.velocity.X * 0.78 - dx / (Math.hypot(dx, dy) || 1) * k, n.velocity.Y * 0.78 - dy / (Math.hypot(dx, dy) || 1) * k - 0.35);
            n.netUpdate = true;
        }
    }

    // Spin: Tesla Pylon Field — rapidly arcs chain lightning up to 330px AND recharges cells!
    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ZAP, 0, 0, 0.95);
        if (ticks % 3 === 0) this.dustAt(b.X, b.Y, VORTEX, 0, 0, 0.85);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.2, 0.6, 0.72);
        if (proj.owner !== Main.myPlayer) return;
        if (ticks > 0 && ticks % 20 === 0) setCells(player, cellsOf(player) + 1);
        if (ticks % 12 !== 6) return;
        const n = nearestTo(c.X, c.Y, 330);
        if (!n) return;
        Effects.PlaySound(SoundID.Item93, c.X, c.Y, 1, 0.38, 0.42);
        const lit = cellsOf(player);
        this.arc(proj, a.X, a.Y, n, lit >= 6 ? 3 : 2, this.shareDamage(proj, StickState.Spin, this.TeslaShare));
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        buff(npc, BuffID.Electrified, 180);
        if (state !== StickState.HeavySwing && this.once(proj, 'chain')) {
            let lit = cellsOf(player), jumps = lit >= 8 ? 4 : lit >= 6 ? 3 : lit >= 4 ? 2 : lit >= 2 ? 1 : 0;
            if (state === StickState.Stab && this.variant() === V.Discharge && lit >= 2) {
                jumps = 6; lit -= 2;
                Effects.PlaySound(SoundID.Item94, point.X, point.Y, 1, -0.1, 0.75);
                spawnFlash(proj, point.X, point.Y, 56, 1, 14);
            } else {
                lit = Math.min(CELL_MAX, lit + 1);
            }
            setCells(player, lit);
            if (jumps > 0) {
                const next = nearestTo(npc.Center.X, npc.Center.Y, 340, new Set([npc.whoAmI]));
                if (next) {
                    this.arc(proj, npc.Center.X, npc.Center.Y, next, jumps - 1, this.shareDamage(proj, state, this.ChainShare));
                } else {
                    // Solo Boss Overload Arc straight onto the target!
                    this.arc(proj, point.X, point.Y - 90, npc, jumps, this.shareDamage(proj, state, this.ChainShare));
                }
                Effects.PlaySound(SoundID.Item94, point.X, point.Y, 1, 0.5, 0.35);
            }
        }
        for (let i = 0; i < 7; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? VORTEX : ZAP, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
        if (state === StickState.HeavySwing) spawnFlash(proj, point.X, point.Y, 48, 2, 14);
    }

    OnSpawn(proj) { this.clearEvents(proj); tractorHits.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); tractorHits.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.75, 1.15); } catch (_) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tk = Number(Main.GameUpdateCount), lit = cellsOf(player);
            const buzz = 0.75 + 0.25 * Math.abs(Math.sin(tk * 0.9));
            for (let i = 0; i < CELL_MAX; i++) {
                const p = this.tipPos(proj, CELL_AT[i]);
                if (i < lit) {
                    drawGlow(p.X, p.Y, 5.2 * buzz, glow(80, 255, 205, 0.68));
                    drawGlow(p.X, p.Y, 2.0, glow(230, 255, 245, 1));
                } else drawGlow(p.X, p.Y, 1.6, glow(40, 90, 80, 0.4));
            }
            const a = this.tipPos(proj, 0.3), tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, (10 + lit * 0.8) * buzz, glow(80, 235, 255, 0.58));
            drawGlow(tip.X, tip.Y, 4.5 * buzz, glow(240, 255, 255, 0.95));
            if (state === StickState.WideSwing) {
                const t = this.progress(proj), k = t > 0.14 && t < 0.86 ? Math.min(1, Math.min(t - 0.14, 0.86 - t) * 8) : 0;
                const ray = fxTexture('Ray');
                if (ray && k > 0) {
                    const r = Math.atan2(tip.Y - a.Y, tip.X - a.X);
                    for (let j = 0; j < 3; j++) drawFX(ray, tip.X, tip.Y, glow(90, 255, 175, (0.34 - j * 0.08) * k), r + (j - 1) * 0.08, 0, ray.Height / 2,
                        this.BeamRange / ray.Width, (this.BeamWidth / ray.Height) * (0.55 + 0.25 * j) * (0.9 + 0.1 * Math.sin(tk * 0.6 + j)));
                }
            }
        } catch (_) { }
        return res;
    }
}
