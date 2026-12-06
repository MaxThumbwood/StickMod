import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, hostileNPCs, strikeNPC, NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, dust, alive, strikeLine, strikeCircle, cursorOf, now } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle, shake } from './../../Sticks/StickFX.js';
import { aimTarget, nearestTo, hostileProjectiles } from './../../Sticks/StickTarget.js';
import { keys, seg, smooth, easeOut, easeIn, lerp, off, drawLine } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const NEBULA = 242, PURPLE = 27, PINK = 73;
const V = { Weave: 0, Pierce: 1, Lift: 2 };
const FORESIGHT_MAX = 3;

// ---- Precognition (per player): sidesteps incoming hits, counters up to 850px with a Nebula Blaze Ex + grants Nebula Boosters! ----
const foresight = new Map(); // player -> { n, until, dmg }
export const FORESIGHT_TIME = 720;
export function foresightOf(player) {
    const f = foresight.get(player.whoAmI);
    return f && now() < f.until && now() >= f.until - FORESIGHT_TIME ? f.n : 0;
}
function addForesight(player, dmg) {
    const n = Math.min(FORESIGHT_MAX, foresightOf(player) + 1);
    foresight.set(player.whoAmI, { n, until: now() + FORESIGHT_TIME, dmg });
    return n;
}
function grantNebulaBooster(player, tier = 1) {
    try {
        // Verified BuffIDs: NebulaUpDmg1..3 = 179..181, NebulaUpLife1..3 = 173..175
        const dmgBuff = tier >= 2 ? 180 : 179;
        const lifeBuff = tier >= 2 ? 174 : 173;
        player.AddBuff(dmgBuff, 360, true);
        player.AddBuff(lifeBuff, 360, true);
    } catch (_) { }
}
function overlaps(ax, ay, aw, ah, bx, by, bw, bh) { return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah; }

export function foresee(player) {
    const f = foresight.get(player.whoAmI);
    if (!f || foresightOf(player) <= 0 || player.immune || player.dead) return;
    const pad = 10, px = player.position.X - pad, py = player.position.Y - pad, pw = player.width + pad * 2, ph = player.height + pad * 2;
    let threat = null, attacker = null;
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (!n || !n.active || n.friendly || n.damage <= 0 || n.life <= 0) continue;
        if (overlaps(px, py, pw, ph, n.position.X + n.velocity.X, n.position.Y + n.velocity.Y, n.width, n.height)) { threat = n; attacker = n; break; }
    }
    if (!threat) for (const i of hostileProjectiles(0)) {
        const p = Main.projectile[i];
        if (!p || !p.active || !p.hostile || p.damage <= 0) continue;
        const vx = p.velocity.X, vy = p.velocity.Y;
        for (let k = 0; k <= 3; k++) {
            if (overlaps(px, py, pw, ph, p.position.X + vx * k, p.position.Y + vy * k, p.width, p.height)) { threat = p; break; }
        }
        if (threat) break;
    }
    if (!threat) return;
    f.n--;
    try { player.SetImmuneTimeForAllTypes(55); } catch (_) { player.immune = true; player.immuneTime = 55; }
    grantNebulaBooster(player, 2);
    const c = player.Center;
    sound(SoundID.Item8, c.X, c.Y, 1, 0.5, 0);
    for (let i = 0; i < 18; i++) {
        const a = i / 18 * Math.PI * 2;
        dust(c.X + Math.cos(a) * 18, c.Y + Math.sin(a) * 26, i % 2 ? NEBULA : PURPLE, Math.cos(a) * 3.5, Math.sin(a) * 3.5, 1.35);
    }
    if (!attacker) attacker = nearestTo(c.X, c.Y, 850);
    if (attacker && player.whoAmI === Main.myPlayer) {
        try { strikeNPC(player, attacker, f.dmg, 7, attacker.Center.X >= c.X ? 1 : -1, true); } catch (_) { }
        buff(attacker, BuffID.Confused, 240);
        const ax = attacker.Center.X, ay = attacker.Center.Y;
        const a = Math.atan2(ay - c.Y, ax - c.X);
        try {
            NewProjectileRaw(player.GetSource_FromThis(), Vector2.new(c.X, c.Y),
                Vector2.new(Math.cos(a) * 15, Math.sin(a) * 15), ProjectileID.NebulaBlaze2,
                Math.round(f.dmg * 0.85), 5, player.whoAmI, 0, 0, 0, null);
        } catch (_) { }
        for (let k = 0; k <= 12; k++) dust(c.X + (ax - c.X) * k / 12, c.Y + (ay - c.Y) * k / 12, NEBULA, 0, 0, 1.45);
        sound(SoundID.Item71, ax, ay, 0.85, 0.4, 0);
    }
}

export function foresightDust(player) {
    const n = foresightOf(player);
    if (n <= 0 || Main.netMode === 2) return;
    const t = now(), c = player.Center;
    for (let i = 0; i < n; i++) if ((t + i * 7) % 8 === 0) {
        const a = t * 0.08 + i * Math.PI * 2 / n;
        dust(c.X + Math.cos(a) * 22, c.Y - 30 + Math.sin(a) * 6, NEBULA, 0, 0, 0.95);
    }
}

const crush = new Map(); // proj -> { x, y, npcId, npcType }

// Nebular Stick (Lunar Pillar, 18 Nebula Fragments) — Psychic Telekinesis, Astral Afterimages & Nebula Singularity!
//  Tap combo:
//    Weave  - S-cut loosing twin damaging Nebula Flames (FIXED dmg bug!) + homing Nebula Bolt!
//    Pierce - Thrust whose 2 Psychic Afterimages deal REAL bonus line damage + fires Nebula Blaze Ex!
//    Lift   - Rising telekinetic cut granting Nebula Booster buffs (Damage + Life Regen!) + Psychic Nova!
//  Wide "Telekinetic Sweep": Orbiting free-floating sweep unleashing damaging Nebula Flames & Nebula Arcanum orb!
//  Twirl "Mind's Eye": Orbits around you (hitting close foes!), builds Precognition 2.5x faster (every 22t) & fires homing Nebula Blazes!
//  Heavy "Mind Crush Singularity": Dynamically TRACKS moving targets/cursor (never whiffs on bosses!), hammering 3 Astral Novas + Gravity Arcanum!
export class NebulaStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 745;
    WideDPSMult = 1.45;
    HeavyDPSMult = 1.95;
    SpinDPSMult = 1.15;
    BaseKnockback = 5.5;
    SizeScale = 1.32;
    Bend = 0.38;
    HitThickness = 9;
    PhaseThroughWalls = true;

    Moves = [
        { s: StickState.Swing, v: V.Weave },
        { s: StickState.Stab, v: V.Pierce },
        { s: StickState.Swing, v: V.Lift },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;
    StabTime = 12; StabReach = 36;
    SwingTime = 16;
    WideTime = 26;
    HeavyTime = 46;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 9;
    BodyLean = 0.9; LungeSpeed = 2.8;
    HeavyHitFrom = 0.22;

    CounterShare = 2.2;
    Colors = [[155, 42, 210], [245, 115, 255], [255, 232, 255]];
    FlashPalette = 28;
    SmearK = 0.6;

    damageBonus(player, state) { return state === StickState.HeavySwing ? 0.72 : 1; }
    smearK(proj, player, state) { return state === StickState.WideSwing || state === StickState.HeavySwing ? 0 : this.SmearK; }

    // Live target tracking for Mind Crush so bosses NEVER walk out from under it!
    updateCrushPoint(proj, player) {
        const m = crush.get(proj.whoAmI);
        if (!m) return null;
        const npc = m.npcId >= 0 ? Main.npc[m.npcId] : null;
        if (alive(npc) && npc.type === m.npcType) {
            m.x = lerp(m.x, npc.Center.X, 0.28);
            m.y = lerp(m.y, npc.position.Y + 4, 0.28);
        } else if (proj.owner === Main.myPlayer) {
            const cur = cursorOf(proj, player, 640);
            const near = nearestTo(cur.X, cur.Y, 220);
            if (near) {
                m.npcId = near.whoAmI; m.npcType = near.type;
                m.x = lerp(m.x, near.Center.X, 0.25);
                m.y = lerp(m.y, near.position.Y + 4, 0.25);
            } else {
                m.x = lerp(m.x, cur.X, 0.22);
                m.y = lerp(m.y, cur.Y, 0.22);
            }
        }
        return m;
    }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.4 - pull * 1.1), -5, 1);
        const h = this.tipPos(proj, 0.45);
        this.light(h.X, h.Y, 0.55, 0.22, 0.68);
        if (Rand.Next(0, 4) === 0) this.dustAt(h.X, h.Y, NEBULA, 0, -0.5, 1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter;
        if (state === StickState.Swing) {
            if (this.variant() === V.Lift) return { a: off(aim, dir, lerp(1.5, -1.9, easeOut(seg(t, 0.05, 0.8), 2))), d: -2, s: 1.04 };
            const u = seg(t, 0, 0.9);
            return { a: off(aim, dir, lerp(-1.35, 1.45, smooth(u)) + 0.45 * Math.sin(u * Math.PI * 2)), d: -4 + 6 * Math.sin(u * Math.PI), s: 1.04 };
        }
        if (state === StickState.WideSwing) {
            const u = smooth(seg(t, 0.04, 0.92)), a = off(aim, dir, lerp(-1.95, 1.95, u));
            const R = keys(t, [[0, 32], [0.15, 86], [0.85, 86], [1, 34]]);
            return { x: c.X + Math.cos(a) * R, y: c.Y + Math.sin(a) * R, a: a + dir * Math.PI * 2 * u, s: 1.15, along: 0 };
        }
        if (state === StickState.HeavySwing) {
            const m = this.updateCrushPoint(proj, player) ?? { x: c.X + Math.cos(aim) * 200, y: c.Y + Math.sin(aim) * 200 };
            const L = this.StickLength * this.SizeScale;
            if (t < 0.20) {
                const k = easeOut(seg(t, 0, 0.20), 2);
                return { x: lerp(c.X, m.x, k), y: lerp(c.Y, m.y - L * 0.85, k), a: lerp(aim, Math.PI / 2, k), s: 1.18, along: 0 };
            }
            if (t < 0.90) {
                const u = (seg(t, 0.20, 0.90) * 3) % 1, h = u < 0.52 ? easeOut(u / 0.52, 2) : 1 - easeIn((u - 0.52) / 0.48, 3);
                return { x: m.x, y: m.y - L * 0.52 - h * 58, a: Math.PI / 2 + Math.sin(t * 42) * 0.03, s: 1.18, along: 0 };
            }
            const k = easeIn(seg(t, 0.90, 1), 2);
            return { x: lerp(m.x, c.X, k), y: lerp(m.y - L * 0.55, c.Y, k), a: lerp(Math.PI / 2, aim, k), s: 1.12, along: 0 };
        }
        return null;
    }

    armPose(proj, player) {
        const state = this.stateOf(proj);
        if (state !== StickState.WideSwing && state !== StickState.HeavySwing && state !== StickState.Spin) return null;
        const m = this.tipPos(proj, 0), c = player.MountedCenter, a = Math.atan2(m.Y - c.Y, m.X - c.X) - Math.PI / 2;
        return { front: a, back: Math.PI - 0.6 * player.direction };
    }
    bodyForAttack(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing || state === StickState.HeavySwing) { this.animateBody(proj, player, -player.direction * 0.06); return; }
        super.bodyForAttack(proj, player, state, t, prevT);
    }
    ghostTrail() { return false; }

    // Mind's Eye Spin: orbits around the player (radius 54px) so it slices nearby enemies instead of floating out of reach!
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        const a = dir * ticks * 0.22;
        return { x: c.X + Math.cos(a) * 52, y: c.Y + Math.sin(a) * 38, a: a + Math.PI * 0.5, s: 1.08, along: 0, back: Math.sin(a) < 0 };
    }
    spinSound() { }

    OnMoveStart(proj, player, state) {
        if (state === StickState.HeavySwing) {
            const m = aimTarget(proj, player, 640);
            crush.set(proj.whoAmI, {
                x: m.X,
                y: m.npc ? m.npc.position.Y + 4 : m.Y,
                npcId: m.npc ? m.npc.whoAmI : -1,
                npcType: m.npc ? m.npc.type : 0,
            });
            sound(SoundID.Item8, player.Center.X, player.Center.Y, 1, -0.4, 0);
        }
        if (state === StickState.WideSwing) sound(SoundID.Item8, player.Center.X, player.Center.Y, 0.75, 0.2, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const m = this.tipPos(proj, 0);
        if (Rand.Next(0, 3) === 0) { const p = this.tipPos(proj, Rand.NextFloat(-0.4, 0.5)); this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? NEBULA : PINK, 0, 0, 0.95); }

        // Pierce Afterimage REAL Damage! Both flanking psychic echoes strike along their lines!
        if (state === StickState.Stab && this.variant() === V.Pierce && this.crossed(prevT, t, 0.42) && this.once(proj, 'echoHit') && proj.owner === Main.myPlayer) {
            const aim = this.aimOf(proj), c = player.MountedCenter, dir = player.direction;
            const L = this.StickLength * proj.scale + 26;
            const echoDmg = this.shareDamage(proj, state, 0.52);
            for (const offA of [-0.14, 0.14]) {
                const a = aim + dir * offA;
                strikeLine(proj, [{ X: c.X, Y: c.Y }, { X: c.X + Math.cos(a) * L, Y: c.Y + Math.sin(a) * L }], 16, echoDmg, 3, new Set(), null, 0, true);
            }
        }

        if (state === StickState.HeavySwing) {
            for (let k = 0; k < 3; k++) {
                const top = 0.20 + 0.233 * (k + 0.52), bottom = 0.20 + 0.233 * (k + 1) - 0.01;
                if (this.crossed(prevT, t, top)) this.resetHits(proj);
                if (this.crossed(prevT, t, bottom)) {
                    const tip = this.tipPos(proj, 0.5);
                    sound(SoundID.Item70, tip.X, tip.Y, 0.7, 0.15, 0);
                    if (proj.owner === Main.myPlayer) {
                        strikeCircle(proj, tip.X, tip.Y, 155, this.shareDamage(proj, state, 0.62), 6, null, (npc) => buff(npc, BuffID.Confused, 180), 0, true);
                        // 3rd slam unleashes a swirling Nebula Arcanum singularity!
                        if (k === 2) {
                            this.vanilla(proj, ProjectileID.NebulaArcanum, tip.X, tip.Y, 0, 0, this.shareDamage(proj, state, 0.78), 5);
                        }
                    }
                    for (let i = 0; i < 12; i++) this.dustAt(tip.X, tip.Y, i % 2 ? NEBULA : PURPLE, Rand.NextFloat(-5, 5), Rand.NextFloat(-4, 1), 1.35);
                }
            }
            this.light(m.X, m.Y, 0.6, 0.24, 0.75);
        }
    }

    // Mind's Eye Spin: builds Precognition every 22 ticks (2.5x faster!) + fires homing Nebula Blazes!
    OnSpinTick(proj, player, ticks) {
        if (ticks > 0 && ticks % 22 === 0) {
            const n = addForesight(player, this.shareDamage(proj, StickState.Swing, this.CounterShare));
            sound(SoundID.Item29, player.Center.X, player.Center.Y, 0.62, -0.15 + n * 0.2, 0);
            const c = player.MountedCenter;
            for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.dustAt(c.X + Math.cos(a) * 18, c.Y - 26 + Math.sin(a) * 8, NEBULA, Math.cos(a) * 2.5, Math.sin(a), 1.25); }
        }
        if (ticks > 0 && ticks % 16 === 0 && proj.owner === Main.myPlayer) {
            const h = this.tipPos(proj, 0.45);
            const target = nearestTo(h.X, h.Y, 660);
            if (target) {
                const a = Math.atan2(target.Center.Y - h.Y, target.Center.X - h.X);
                this.vanilla(proj, ProjectileID.NebulaBlaze1, h.X, h.Y, Math.cos(a) * 14, Math.sin(a) * 14,
                    this.shareDamage(proj, StickState.Spin, 0.58), 3);
            }
        }
        const m = this.tipPos(proj, 0);
        this.light(m.X, m.Y, 0.55, 0.22, 0.7);
        if (ticks % 4 === 0) this.dustAt(m.X + Rand.NextFloat(-20, 20), m.Y + Rand.NextFloat(-8, 8), PINK, 0, 0.5, 0.85);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        if (state === StickState.Swing && this.variant() === V.Lift) {
            addMark(proj, npc, MARK.Lift, 1, 0);
            grantNebulaBooster(player, 1);
        }
        if (state === StickState.HeavySwing) {
            buff(npc, BuffID.Confused, 180);
            grantNebulaBooster(player, 2);
        }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? NEBULA : PURPLE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    cleanup(proj) { crush.delete(proj.whoAmI); }

    drawBehind(proj, player, state) {
        const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
        if (state === StickState.Stab && this.variant() === V.Pierce && tex) {
            const t = this.progress(proj), aim = this.aimOf(proj), c = player.MountedCenter, dir = player.direction;
            for (let k = 1; k <= 2; k++) {
                const tt = Math.max(0, t - k * 0.12), d = -10 + this.stabMotion(tt) * this.StabReach - this.GripBack * proj.scale;
                const a = aim + dir * (k === 1 ? 0.14 : -0.14), L = this.StickLength * proj.scale;
                const mx = c.X + Math.cos(a) * (d + L / 2), my = c.Y + Math.sin(a) * (d + L / 2);
                drawFX(tex, mx, my, glow(240, 120, 255, 0.48 / k), a + Math.PI / 4, tex.Width / 2, tex.Height / 2, proj.scale, proj.scale);
            }
        }
        if (state === StickState.WideSwing || state === StickState.HeavySwing || state === StickState.Spin) {
            const c = player.MountedCenter, m = this.tipPos(proj, 0), tick = Number(Main.GameUpdateCount);
            drawLine(c.X, c.Y - 14, m.X, m.Y, glow(225, 105, 255, 0.32 + 0.12 * Math.sin(tick * 0.3)), 0.32);
            drawGlow(m.X, m.Y, 28 * proj.scale / this.SizeScale, glow(205, 85, 255, 0.3));
        }
    }
    drawFront(proj, player, state) {
        const tick = Number(Main.GameUpdateCount), brain = this.tipPos(proj, 0.42), pulse = 0.85 + 0.15 * Math.sin(tick * 0.18);
        drawGlow(brain.X, brain.Y, 11 * pulse, glow(255, 125, 235, 0.55));
        if (state === StickState.Spin) {
            const eye = fxTexture('Eye'), c = player.MountedCenter, n = foresightOf(player);
            if (eye) drawFX(eye, c.X, c.Y - 58, glow(235, 145, 255, 0.45 + 0.18 * n), 0, 32, 20, 0.4, 0.4 * (0.6 + 0.4 * Math.abs(Math.sin(tick * 0.06))));
        }
    }

    // ======== Signature Effects — FIXED moving NebulaFlameFX dmg = 0 bug! ========
    SigMist = 0.36;
    SigBlaze = 0.56;
    SigMind = 0.45;
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter;
        const mist = (k) => {
            const h = this.tipPos(proj, 0.45), a = Math.atan2(h.Y - c.Y, h.X - c.X);
            const dmg = this.shareDamage(proj, state, k);
            this.fx(proj, 'NebulaFlameFX', h.X, h.Y, a, 1.15, dmg);
            // FIXED: moving flame now deals real damage instead of dmg = 0!
            const i = this.fx(proj, 'NebulaFlameFX', h.X, h.Y, a, 1.2, dmg);
            if (i >= 0) Main.projectile[i].velocity = Vector2.new(Math.cos(a) * 5.2, Math.sin(a) * 5.2);
        };
        if (state === StickState.Swing && v === V.Weave && (cross(0.28) || cross(0.62))) mist(this.SigMist);
        if (state === StickState.Stab && cross(0.32) && this.once(proj, 'blaze')) {
            const m = this.targetOf(proj, player, 720), h = this.tipPos(proj, 0.5), a = Math.atan2(m.Y - h.Y, m.X - h.X);
            // Fires 2 homing Nebula Blazes + 1 supercharged Nebula Blaze Ex!
            this.vanilla(proj, ProjectileID.NebulaBlaze2, h.X, h.Y, Math.cos(a) * 14.5, Math.sin(a) * 14.5, this.shareDamage(proj, state, this.SigBlaze * 1.15), 4);
            for (const offA of [-0.18, 0.18]) {
                this.vanilla(proj, ProjectileID.NebulaBlaze1, h.X, h.Y, Math.cos(a + offA) * 12.5, Math.sin(a + offA) * 12.5, this.shareDamage(proj, state, this.SigBlaze * 0.72), 3);
            }
            sound(SoundID.Item117, h.X, h.Y, 0.65, 0.3, 0);
        }
        if (state === StickState.WideSwing) {
            if (cross(0.24) || cross(0.46) || cross(0.68) || cross(0.86)) mist(this.SigMist);
            if (cross(0.52) && this.once(proj, 'wideArcanum')) {
                const m = this.targetOf(proj, player, 680), h = this.tipPos(proj, 0.45), a = Math.atan2(m.Y - h.Y, m.X - h.X);
                this.vanilla(proj, ProjectileID.NebulaArcanum, h.X, h.Y, Math.cos(a) * 7.5, Math.sin(a) * 7.5, this.shareDamage(proj, state, 0.68), 4);
            }
        }
        if (state === StickState.HeavySwing) for (const b of [0.43, 0.66, 0.89]) if (cross(b)) {
            const h = this.tipPos(proj, 0.5);
            this.fx(proj, 'NebulaMindFX', h.X, h.Y, 0, b === 0.89 ? 1.65 : 1.15, this.shareDamage(proj, state, this.SigMind));
            shake(proj, b === 0.89 ? 6 : 3.5, 10);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 24 !== 12) return;
        const h = this.tipPos(proj, 0.4);
        this.fx(proj, 'NebulaMindFX', h.X, h.Y, 0, 0.9, this.shareDamage(proj, StickState.Spin, 0.32));
    }
    SignatureHit(proj, player, state, npc) {
        if (state === StickState.Swing && this.variant(proj) === V.Lift && this.once(proj, 'lift' + npc.whoAmI)) {
            this.fx(proj, 'NebulaMindFX', npc.Center.X, npc.Center.Y, 0, 1.05, this.shareDamage(proj, state, 0.35), false, npc);
            sparkle(npc.Center.X, npc.Center.Y, Color.new(245, 125, 255, 0), 1.3, 0, 0, 16);
        }
    }
}
