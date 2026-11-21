import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, sound, now } from './../../Sticks/StickKit.js';
import { solidAt, movable } from './../../Sticks/StickPhysics.js';
import { aimTarget, nearestTo, hostileProjectiles } from './../../Sticks/StickTarget.js';
import { RIFT } from './VortexSingularity.js';
import { addMark, hasMark, clearMark, MARK } from './StickMark.js';
import { drawFX, drawGlow, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut, lerp, off } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const VORTEX = 229, TEAL = 226;
const V = { Shear: 0, Phase: 1, Back: 2 };
const plunge = new Map();  // proj -> { x, y, a } rift the heavy plunges into
const ghosts = new Map();  // proj -> [{ rot, x, y }] Shear afterimages

// Riftwalker Stick - 18 Vortex Fragments at the Ancient Manipulator. A teal alien-alloy stick with a
// spinning vortex eye in a split, clawed head. It doesn't stay in one place - it reaches through rifts.
//  Tap combo:
//    Shear       - the cut doesn't travel, it SKIPS: the stick blinks through the arc in four jumps.
//    Phase Thrust- a rift opens beside the enemy nearest the cursor (up to 30 tiles) and the stick's ghost
//                  stabs out of it. Doubled on an Unstable enemy (and that uses up the instability).
//    Backshear   - a rising backhand; enemies it cuts become UNSTABLE for 4s.
//  Wide "Transposition": the first enemy the swing cuts TRADES PLACES with you (bosses: you come out of a
//        rift on its far side).
//  Twirl "Gyre": the stick spins like a buzzsaw at arm's length, following the cursor. Hostile projectiles
//        that touch it fall into a rift and come out as a rift stab at the nearest enemy.
//  Heavy "Rift Plunge": you drive the stick into a rift in front of you - six ghost sticks stab out of rifts
//        around the target one after another, then the stick slides back out of the rift.
export class VortexStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 700;
    WideDPSMult = 1.3;
    HeavyDPSMult = 1.6;      // all of it is the barrage
    SpinDPSMult = 1.1;      // + displaced projectiles
    BaseKnockback = 5;
    SizeScale = 1.3;
    Bend = 0.3;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Shear },
        { s: StickState.Stab, v: V.Phase },
        { s: StickState.Swing, v: V.Back },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 30;
    SwingTime = 16;
    WideTime = 24;
    HeavyTime = 40;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 12;
    BodyLean = 1.1; LungeSpeed = 3; HeavyHop = 0;
    PhaseThroughWalls = true;

    PhaseShare = 1.0;       // phase thrust rift stab (x stab hit)
    UnstableBonus = 2;       // phase thrust on an Unstable enemy
    DisplaceShare = 1.1;     // a swallowed projectile's rift stab (x twirl hit)
    BarrageShare = 0.28;      // each of 6 barrage stabs (x heavy hit)
    Colors = [[20, 120, 120], [80, 230, 200], [220, 255, 250]];
    FlashPalette = 27;

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.4 - pull * 1.2), -5, 1);
        const h = this.tipPos(proj, 0.45);
        if (Rand.Next(0, 4) === 0) this.dustAt(h.X, h.Y, VORTEX, 0, 0, 1);
        this.light(h.X, h.Y, 0.1, 0.5, 0.45);
    }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Swing) {
            if (this.variant() === V.Shear) {
                // four blinks: each quarter it jumps most of the way and then hangs
                const u = seg(t, 0, 0.85) * 4, step = Math.min(3, Math.floor(u)), f = Math.min(1, (u - step) * 3);
                const k = t >= 0.85 ? 1 : (step + smooth(f)) / 4;
                return { a: off(aim, dir, lerp(-1.4, 1.5, k)), d: -2, s: 1 };
            }
            return { a: off(aim, dir, lerp(1.4, -1.5, easeOut(seg(t, 0, 0.8), 3))), d: -4, s: 1 };
        }
        if (state === StickState.WideSwing) return { a: off(aim, dir, lerp(-2.1, 2.0, easeOut(seg(t, 0, 0.75), 3))), d: -4, s: 1.15 };
        if (state === StickState.HeavySwing) {
            // chamber, plunge forward into the rift (shrinking into it), hang there, slide back out
            const d = keys(t, [[0, -4], [0.25, -20], [0.42, 30], [0.85, 30], [1, -4]]);
            const s = keys(t, [[0, 1], [0.38, 1], [0.5, 0.2], [0.85, 0.2], [1, 1]]);
            return { a: aim, d, s };
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.HeavySwing) return player.direction * keys(t, [[0, 0], [0.25, -0.12], [0.45, 0.3], [0.85, 0.25], [1, 0]]);
        return null;
    }

    // a buzzsaw held out toward the cursor
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, a = proj.ai.get_Item(2);
        return { x: c.X + Math.cos(a) * 48, y: c.Y + Math.sin(a) * 48, a: a + dir * ticks * 0.55, s: 0.9, along: 0, back: false };
    }
    armPose(proj, player) {
        const state = this.stateOf(proj);
        if (state !== StickState.Spin) return null;
        const a = proj.ai.get_Item(2) - Math.PI / 2;
        return { front: a, back: a + 0.15 * player.direction };
    }
    // Shear cuts once per blink (4 blinks)
    damageBonus(player, state, npc) { return state === StickState.Swing && this.variant() === V.Shear ? 0.45 : 1; }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }
    staffHits(proj, state) { return state !== StickState.HeavySwing; }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) sound(SoundID.Item8, player.Center.X, player.Center.Y, 0.8, -0.3, 0);
    }

    riftStab(proj, tx, ty, from, off_, dmg, delay = 0) {
        const x = tx - Math.cos(from) * off_, y = ty - Math.sin(from) * off_;
        this.shoot(proj, 'VortexSingularity', x, y, 0, 0, dmg, 3, from, RIFT.Stab, delay);
        if (delay === 0) this.fx(proj, 'VortexRiftFX', x, y, from, 0.7, dmg * 0.25);
    }
    PortalShare = 0.45;      // a rift opening cuts whatever is inside it (x that attack's hit)
    portal(proj, x, y, size) {
        this.shoot(proj, 'VortexSingularity', x, y, 0, 0, 0, 0, size, RIFT.Portal, 0);
        const st = this.stateOf(proj);
        this.fx(proj, 'VortexRiftFX', x, y, Rand.NextFloat(0, Math.PI * 2), size, this.shareDamage(proj, st === StickState.Recover || st === StickState.Charge ? StickState.Swing : st, this.PortalShare));
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const c = player.MountedCenter, aim = this.aimOf(proj);
        if (state === StickState.Swing && this.variant() === V.Shear) {
            const u = seg(t, 0, 0.85) * 4, pu = seg(prevT, 0, 0.85) * 4;
            if (Math.floor(u) !== Math.floor(pu) || prevT === 0) {
                if (prevT > 0) this.resetHits(proj); // every blink cuts again
                sound(SoundID.Item8, c.X, c.Y, 0.35, 0.6 + Math.floor(u) * 0.1, 0);
                let g = ghosts.get(proj.whoAmI);
                if (!g) { g = []; ghosts.set(proj.whoAmI, g); }
                const m = this.tipPos(proj, 0);
                g.push({ rot: proj.rotation, x: m.X, y: m.Y, t: now() });
                if (g.length > 4) g.shift();
            }
        }
        if (state === StickState.Stab && this.crossed(prevT, t, 0.3) && this.once(proj, 'phase')) {
            const m = Main.MouseWorld;
            const n = nearestTo(m.X, m.Y, 200);
            if (n && Math.hypot(n.Center.X - c.X, n.Center.Y - c.Y) < 500) {
                let dmg = this.shareDamage(proj, state, this.PhaseShare);
                if (hasMark(proj.owner, n, MARK.Unstable)) { dmg *= this.UnstableBonus; clearMark(proj.owner, n, MARK.Unstable); sound(SoundID.Item117, n.Center.X, n.Center.Y, 0.7, 0.4, 0); }
                const from = Math.atan2(n.Center.Y - c.Y, n.Center.X - c.X) + Rand.NextFloat(-0.6, 0.6);
                this.riftStab(proj, n.Center.X, n.Center.Y, from, 80 + Math.max(n.width, n.height) * 0.4, dmg);
            } else {
                const d = Math.min(480, Math.hypot(m.X - c.X, m.Y - c.Y));
                this.riftStab(proj, c.X + Math.cos(aim) * d, c.Y + Math.sin(aim) * d, aim, 60, this.shareDamage(proj, state, this.PhaseShare));
            }
        }
        if (state === StickState.HeavySwing) {
            if (this.crossed(prevT, t, 0.36)) {
                const L = this.StickLength * this.SizeScale;
                const p = { x: c.X + Math.cos(aim) * (L * 0.75), y: c.Y + Math.sin(aim) * (L * 0.75), a: aim };
                plunge.set(proj.whoAmI, p);
                this.portal(proj, p.x, p.y, 1.2);
                sound(SoundID.Item8, p.x, p.y, 1, -0.5, 0);
            }
            if (this.crossed(prevT, t, 0.5) && this.once(proj, 'barrage')) {
                const m = aimTarget(proj, player, 640), dmg = this.shareDamage(proj, state, this.BarrageShare);
                const size = m.npc ? Math.max(m.npc.width, m.npc.height) * 0.5 : 0, base = Rand.NextFloat(0, Math.PI * 2);
                sound(SoundID.Item117, m.X, m.Y, 1, -0.2, 0);
                for (let i = 0; i < 6; i++) this.riftStab(proj, m.X, m.Y, base + i * Math.PI / 3 * (i % 2 ? 1 : -1) + i * 0.4, 95 + size, dmg, i * 4);
            }
            if (this.crossed(prevT, t, 0.86)) { const p = plunge.get(proj.whoAmI); if (p) sound(SoundID.Item8, p.x, p.y, 0.7, 0.3, 0); }
        }
        if (Rand.Next(0, 3) === 0 && state !== StickState.HeavySwing) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? VORTEX : TEAL, 0, 0, 1);
        }
    }

    // Transposition: you and the first enemy cut trade places
    transpose(proj, player, npc) {
        const pc = { X: player.Center.X, Y: player.Center.Y }, nc = { X: npc.Center.X, Y: npc.Center.Y };
        let dest = nc;
        if (!movable(npc)) {
            // bosses: come out on the far side of it
            const a = Math.atan2(nc.Y - pc.Y, nc.X - pc.X), d = Math.max(npc.width, npc.height) * 0.5 + 40;
            dest = { X: nc.X + Math.cos(a) * d, Y: nc.Y + Math.sin(a) * d };
        }
        const px = dest.X - player.width / 2, py = dest.Y - player.height / 2;
        if (solidAt(px, py, player.width, player.height)) return false;
        this.portal(proj, pc.X, pc.Y, 1);
        this.portal(proj, dest.X, dest.Y, 1);
        player.position = Vector2.new(px, py);
        player.velocity = Vector2.new(0, Math.min(0, player.velocity.Y));
        player.fallStart = Math.floor(player.position.Y / 16);
        try { player.immune = true; player.immuneTime = Math.max(player.immuneTime, 24); } catch (e) { }
        if (movable(npc)) {
            npc.position = Vector2.new(pc.X - npc.width / 2, pc.Y - npc.height / 2);
            npc.velocity = Vector2.new(0, 0);
            npc.netUpdate = true;
        }
        player.ChangeDir(nc.X >= dest.X ? 1 : -1);
        sound(SoundID.Item8, dest.X, dest.Y, 1, -0.4, 0);
        sound(SoundID.Item117, pc.X, pc.Y, 0.6, 0.3, 0);
        return true;
    }

    // Gyre: the buzzsaw follows the cursor and swallows hostile projectiles it touches
    OnSpinTick(proj, player, ticks) {
        this.updateAim(proj, player);
        const m = this.tipPos(proj, 0);
        if (ticks % 2 === 0) {
            const a = ticks * 0.55;
            this.dustAt(m.X + Math.cos(a) * 30, m.Y + Math.sin(a) * 30, VORTEX, -Math.sin(a) * 2, Math.cos(a) * 2, 1.1);
        }
        this.light(m.X, m.Y, 0.1, 0.5, 0.45);
        if (proj.owner !== Main.myPlayer) return;
        const R = 44 * proj.scale;
        for (const i of hostileProjectiles(4)) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile || p.damage <= 0) continue;
            const x = p.Center.X, y = p.Center.Y;
            if (Math.hypot(x - m.X, y - m.Y) > R) continue;
            try { p.active = false; } catch (e) { continue; }
            sound(SoundID.Item8, x, y, 0.7, 0.4, 0.1);
            for (let k = 0; k < 8; k++) this.dustAt(x, y, VORTEX, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1.2);
            const c = player.MountedCenter, n = nearestTo(c.X, c.Y, 640);
            if (n && this.once(proj, 'displace' + Math.floor(ticks / 6))) {
                this.riftStab(proj, n.Center.X, n.Center.Y, Rand.NextFloat(0, Math.PI * 2), 85 + Math.max(n.width, n.height) * 0.4,
                    this.shareDamage(proj, StickState.Spin, this.DisplaceShare), 4);
            }
        }
    }
    spinSound(player) { sound(SoundID.Item22, player.Center.X, player.Center.Y, 0.35, 0.6, 0); }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        if (state === StickState.Swing && this.variant() === V.Back) addMark(proj, npc, MARK.Unstable, 1, 0);
        if (state === StickState.WideSwing && this.once(proj, 'swap')) this.transpose(proj, player, npc);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? VORTEX : TEAL, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    cleanup(proj) { plunge.delete(proj.whoAmI); ghosts.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        // inside the rift
        if (this.stateOf(proj) === StickState.HeavySwing) {
            const t = this.progress(proj);
            if (t > 0.5 && t < 0.86) { this._proj = proj; this.drawRift(proj); return false; }
        }
        return super.PreDraw(proj, lightColor);
    }
    drawRift(proj) {
        const p = plunge.get(proj.whoAmI), sw = fxTexture('Swirl');
        if (!p) return;
        const tick = Number(Main.GameUpdateCount);
        drawGlow(p.x, p.y, 26, glow(30, 160, 150, 0.5));
        if (sw) drawFX(sw, p.x, p.y, glow(80, 240, 210, 0.85), tick * 0.2, sw.Width / 2, sw.Height / 2, 0.55, 0.55);
    }
    drawBehind(proj, player, state, lightColor) {
        // Shear afterimages where the stick blinked from
        const g = ghosts.get(proj.whoAmI);
        if (g && state === StickState.Swing) {
            const type = this.Type, tex = Terraria.GameContent.TextureAssets.Projectile[type].Value;
            for (const e of g) {
                const k = Math.max(0, 1 - (now() - e.t) / 14);
                if (k <= 0 || !tex) continue;
                drawFX(tex, e.x, e.y, glow(80, 240, 210, 0.45 * k), e.rot + Math.PI / 4, tex.Width / 2, tex.Height / 2, proj.scale, proj.scale);
            }
        }
        if (state === StickState.HeavySwing) this.drawRift(proj);
    }
    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), eye = this.tipPos(proj, 0.4), pulse = 0.85 + 0.15 * Math.sin(tick * 0.2);
        drawGlow(eye.X, eye.Y, 7 * pulse * proj.scale / this.SizeScale, glow(60, 255, 210, 0.55));
        drawGlow(eye.X, eye.Y, 2.5, glow(230, 255, 250, 0.9));
        if (state === StickState.Spin) {
            const m = this.tipPos(proj, 0), ring = fxTexture('Ring');
            if (ring) drawFX(ring, m.X, m.Y, glow(60, 230, 200, 0.4), -tick * 0.3, 64, 64, 0.38 * proj.scale, 0.38 * proj.scale);
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigArc = 0.18;           // vortex lightning on a hit (x that hit)
    SigShear = 0.22;         // the lightning left at each Shear blink (x Shear hit)
    Signature(proj, player, state, t, prevT) {
        const v = this.variant(proj);
        if (state === StickState.Swing && v === V.Shear) {
            const u = Math.floor(seg(t, 0, 0.85) * 4), pu = Math.floor(seg(prevT, 0, 0.85) * 4);
            if (u !== pu || prevT <= 0) { const h = this.tipPos(proj, 0.4); this.fx(proj, 'VortexArcFX', h.X, h.Y, Rand.NextFloat(0, 6.28), 0.8, this.shareDamage(proj, state, this.SigShear)); }
        }
        if (state === StickState.HeavySwing && prevT < 0.5 && t >= 0.5) {
            const m = this.targetOf(proj, player, 640);
            this.fx(proj, 'VortexRiftFX', m.X, m.Y, Rand.NextFloat(0, 6.28), 1.5, this.shareDamage(proj, state, 0.35));
            this.fx(proj, 'VortexArcFX', m.X, m.Y, 0, 1.4, this.shareDamage(proj, state, 0.45));
            shake(proj, 4, 12);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 9 !== 0) return;
        const m = this.tipPos(proj, 0);
        this.fx(proj, 'VortexArcFX', m.X + Rand.NextFloat(-24, 24), m.Y + Rand.NextFloat(-24, 24), Rand.NextFloat(0, 6.28), 0.8, this.shareDamage(proj, StickState.Spin, 0.3));
    }
    SignatureHit(proj, player, state, npc, point) {
        if (state === StickState.Spin || !this.once(proj, 'arc' + npc.whoAmI)) return;
        this.fx(proj, 'VortexArcFX', npc.Center.X, npc.Center.Y, Rand.NextFloat(0, 6.28), 0.9, this.shareDamage(proj, state, this.SigArc), false, npc);
    }
}
