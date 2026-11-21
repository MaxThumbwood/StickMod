import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, sound } from './../../../Sticks/StickKit.js';
import { solidAt } from './../../../Sticks/StickPhysics.js';
import { drawFX, fxTexture, glow, drawGlow, drawStickSmear, shake } from './../../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut, lerp, off } from './../../../Sticks/StickMoves.js';

const { Color, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GOLD_DUST = 159, CLOUD = 16;
const MAX_REACH = 900;               // px the heavy "Extend!" can shoot out
const reachMem = new Map();          // proj -> { reach, hitWall, vaulted }

// Power Pole (Dragon Ball - Goku's Nyoibo). A red pole with gold caps that grows on command.
//  Taps: Goku's staff combo - every stab pokes the pole out a little further than it really is.
//  Wide swing: the pole stretches to almost double length mid-sweep.
//  Twirl: the helicopter spin (slightly extended).
//  Heavy "Extend, Power Pole!": a straight thrust and the pole SHOOTS out (up to ~56 tiles) until it hits a wall,
//        piercing everything on the line, then snaps back. Aimed at the ground, it launches you up into
//        the air (like Goku riding the pole up Korin's tower).
export class PowerPoleStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 100;
    SwingSoundPitch = -0.1;
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.9;
    BaseKnockback = 6;
    SizeScale = 1.25;
    Bend = 0; WideBend = 0;            // a rigid magic pole
    WideScale = 1; HeavyScale = 1;
    HitThickness = 6;
    StabTime = 13; SwingTime = 17; WideTime = 26; HeavyTime = 44;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 14;
    SpinSpeed = 0.42;
    SmearK = 0.45;
    Colors = [[200, 40, 30], [255, 200, 60], [255, 245, 200]];

    // ---------- the extension (extra px beyond the real tip) ----------
    baseLen(proj) { const a = this.tipPos(proj, -0.5), b = this.tipPos(proj, 0.5); return Math.hypot(b.X - a.X, b.Y - a.Y) || 1; }
    extPx(proj) {
        const st = this.stateOf(proj);
        if (st === StickState.Spin) return this.baseLen(proj) * 0.25;
        if (st !== StickState.Stab && st !== StickState.WideSwing && st !== StickState.HeavySwing) return 0;
        const t = this.progress(proj), L = this.baseLen(proj);
        if (st === StickState.Stab) return L * 0.45 * Math.sin(Math.PI * seg(t, 0.15, 0.85));
        if (st === StickState.WideSwing) return L * 0.95 * Math.sin(Math.PI * seg(t, 0.1, 0.9));
        const m = reachMem.get(proj.whoAmI);
        const reach = m ? m.reach : 0;
        return reach * keys(t, [[0, 0], [0.2, 0], [0.34, 1], [0.62, 1], [0.86, 0], [1, 0]], (x) => easeOut(x, 2));
    }
    extTip(proj) {
        const a = this.tipPos(proj, -0.5), b = this.tipPos(proj, 0.5), L = Math.hypot(b.X - a.X, b.Y - a.Y) || 1, e = this.extPx(proj);
        return { X: b.X + (b.X - a.X) / L * e, Y: b.Y + (b.Y - a.Y) / L * e };
    }
    extraHitShapes(proj, state) {
        if (this.extPx(proj) < 4) return null;
        return [{ pts: [this.tipPos(proj, 0.5), this.extTip(proj)], r: this.HitThickness * proj.scale + 2 }];
    }

    // ---------- animation ----------
    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.HeavySwing) {
            // pull back, then a straight two-handed thrust that holds while the pole is out
            const d = keys(t, [[0, -6], [0.18, -16], [0.3, 6], [0.8, 6], [1, -2]]);
            return { a: aim + (t < 0.2 ? -dir * 0.15 * smooth(t / 0.2) : 0), d, s: 1 };
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.HeavySwing) return player.direction * keys(t, [[0, 0], [0.18, -0.12], [0.32, 0.18], [0.8, 0.12], [1, 0]]);
        return null;
    }
    ghostTrail(proj, state) { return false; }
    spinSound(player) { sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.7, 0.2, 0); }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        reachMem.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.WideSwing) sound(SoundID.Item1, c.X, c.Y, 1, -0.3, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item1, c.X, c.Y, 1, -0.5, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing && Rand.Next(0, 2) === 0) {
            const p = this.extTip(proj);
            this.dustAt(p.X, p.Y, GOLD_DUST, 0, 0, 0.9);
        }
        if (state !== StickState.HeavySwing) return;
        if (this.crossed(prevT, t, 0.2)) {
            // "Extend!" - find how far it can go before it hits a wall
            const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj), ux = Math.cos(aim), uy = Math.sin(aim);
            let reach = MAX_REACH, hitWall = false;
            for (let d = 8; d <= MAX_REACH; d += 8) {
                if (solidAt(tip.X + ux * d - 3, tip.Y + uy * d - 3, 6, 6)) { reach = d; hitWall = true; break; }
            }
            reachMem.set(proj.whoAmI, { reach, hitWall, vaulted: false });
            sound(SoundID.Item74, tip.X, tip.Y, 0.5, 0.6, 0);
            sound(SoundID.Item1, tip.X, tip.Y, 1, 0.4, 0);
            for (let i = 0; i < 8; i++) this.dustAt(tip.X, tip.Y, GOLD_DUST, ux * Rand.NextFloat(2, 8), uy * Rand.NextFloat(2, 8), 1.1);
        }
        const m = reachMem.get(proj.whoAmI);
        if (m && this.crossed(prevT, t, 0.34)) {
            const p = this.extTip(proj);
            if (m.hitWall) {
                sound(SoundID.Item10, p.X, p.Y, 1, -0.3, 0);
                for (let i = 0; i < 14; i++) this.dustAt(p.X, p.Y, i % 2 ? CLOUD : GOLD_DUST, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.2);
                shake(proj, 3, 8, this.aimOf(proj));
                // aimed at the ground: the pole pushes you up into the air
                const aim = this.aimOf(proj);
                if (proj.owner === Main.myPlayer && Math.sin(aim) > 0.55 && !m.vaulted) {
                    m.vaulted = true;
                    const push = Math.min(19, 9 + m.reach / 40);
                    player.velocity = Modules.Vector2.new(-Math.cos(aim) * push * 0.6, -Math.sin(aim) * push);
                    player.fallStart = Math.floor(player.position.Y / 16);
                    try { player.fallStart2 = player.fallStart; } catch (e) { }
                    sound(SoundID.Item24, player.Center.X, player.Center.Y, 1, 0, 0);
                }
            }
        }
        if (m && t > 0.2 && t < 0.86) {
            const p = this.extTip(proj);
            this.light(p.X, p.Y, 0.6, 0.45, 0.1);
            if (Rand.Next(0, 2) === 0) this.dustAt(p.X, p.Y, GOLD_DUST, 0, 0, 0.8);
        }
    }
    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.extTip(proj);
            this.dustAt(p.X, p.Y, CLOUD, 0, 0, 0.8);
        }
    }
    cleanup(proj) { reachMem.delete(proj.whoAmI); }

    // ---------- drawing: the pole is drawn procedurally so it can be any length ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const player = Main.player[proj.owner], state = this.stateOf(proj);
        try { drawStickSmear(proj, player, state, this.smearColors(proj), this.smearK(proj, player, state), this.SmearWidth); } catch (e) { }
        const shaft = fxTexture('PoleShaft'), cap = fxTexture('PoleCap');
        if (!shaft || !cap) return super.PreDraw(proj, lightColor);
        try {
            const a = this.tipPos(proj, -0.5), e = this.extTip(proj);
            const rot = Math.atan2(e.Y - a.Y, e.X - a.X), len = Math.hypot(e.X - a.X, e.Y - a.Y);
            const k = proj.scale, sy = 0.62 * k;
            const back = state === StickState.Spin && proj.drawLayer === 0;
            const col = back ? Color.Multiply(lightColor, 0.7) : lightColor;
            const capLen = 7 * k, ux = Math.cos(rot), uy = Math.sin(rot);
            // red body
            drawFX(shaft, a.X, a.Y, col, rot, 0, shaft.Height / 2, len / shaft.Width, sy);
            // gold caps at both ends (the far one rides on the extended tip)
            drawFX(cap, a.X, a.Y, col, rot, 0, cap.Height / 2, capLen / cap.Width, sy);
            drawFX(cap, e.X, e.Y, col, rot + Math.PI, 0, cap.Height / 2, capLen / cap.Width, sy);
            const ext = this.extPx(proj);
            if (ext > 40) {
                // a golden shimmer runs along the growing pole
                const f = (Number(Main.GameUpdateCount) % 12) / 12;
                drawGlow(e.X, e.Y, 14 * k, glow(255, 210, 80, 0.5));
                const sx = a.X + ux * len * f, syy = a.Y + uy * len * f;
                drawGlow(sx, syy, 9 * k, glow(255, 230, 140, 0.35));
            }
        } catch (err) { return super.PreDraw(proj, lightColor); }
        return false;
    }
}
