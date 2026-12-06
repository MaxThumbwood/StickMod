import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, sound, dust, light, strikeCircle, strikeLine, now } from './../../../Sticks/StickKit.js';
import { solidAt } from './../../../Sticks/StickPhysics.js';
import { hostileProjectiles } from './../../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow, drawGlow, drawStickSmear, sparkle, shake } from './../../../Sticks/StickFX.js';
import { keys, seg, smooth, easeOut } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GOLD_DUST = 159, CLOUD = 16;
const MAX_REACH = 900;
const reachMem = new Map();     // proj -> { reach, hitWall, vaulted }
const vaultWindow = new Map();  // player.whoAmI -> expiry tick (enables airborne Meteor Vault Slam!)
const V = { Poke: 0, Sweep: 1, DashThrust: 2 };

// Sky-Reach Pole — Acrobatic Martial-Arts Momentum & Kinetic Vault Staff.
//  Tap combo: Extending Poke -> Sweeping Lash -> Afterimage Dash-Thrust finisher (forward martial-arts burst + cone shockwave!).
//  Wide swing: Stretches 2x length; if executed while airborne after a Pole Vault, unleashes a Meteor Vault Slam crater!
//  Twirl: Whirlwind Deflect helicopter spin — destroys incoming projectiles & grants slow-fall hover!
//  Heavy: Super Sonic Extension — rockets out up to 56 tiles, hitting 3 times (Extend / Hold / Snap-back) with Mach shock rings & realistic vaulting!
export class PowerPoleStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 155;
    SwingSoundPitch = -0.1;
    WideDPSMult = 1.45;
    HeavyDPSMult = 2.05;
    SpinDPSMult = 1.15;
    BaseKnockback = 6.5;
    SizeScale = 1.26;
    Bend = 0; WideBend = 0;
    WideScale = 1; HeavyScale = 1;
    HitThickness = 7;
    StabTime = 12; SwingTime = 16; WideTime = 24; HeavyTime = 42;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 12;
    SpinSpeed = 0.45;
    SmearK = 0.5;
    Colors = [[215, 42, 32], [255, 205, 65], [255, 248, 210]];
    Moves = [
        { s: StickState.Stab, v: V.Poke },
        { s: StickState.Swing, v: V.Sweep },
        { s: StickState.Stab, v: V.DashThrust },
    ];
    Combo = this.Moves.map(m => m.s);

    damageBonus(player, state) {
        // Meteor Vault Slam bonus when performing Wide Swing airborne after a Pole Vault!
        if (state === StickState.WideSwing && (vaultWindow.get(player.whoAmI) || 0) > now() && player.velocity.Y !== 0) {
            return 1.65;
        }
        return 1;
    }

    // ---------- the extension (extra px beyond the real tip) ----------
    baseLen(proj) { const a = this.tipPos(proj, -0.5), b = this.tipPos(proj, 0.5); return Math.hypot(b.X - a.X, b.Y - a.Y) || 1; }
    extPx(proj) {
        const st = this.stateOf(proj);
        if (st === StickState.Spin) return this.baseLen(proj) * 0.35;
        if (st !== StickState.Stab && st !== StickState.Swing && st !== StickState.WideSwing && st !== StickState.HeavySwing) return 0;
        const t = this.progress(proj), L = this.baseLen(proj);
        if (st === StickState.Stab) {
            const mult = this.variant(proj) === V.DashThrust ? 0.95 : 0.55;
            return L * mult * Math.sin(Math.PI * seg(t, 0.12, 0.88));
        }
        if (st === StickState.Swing) return L * 0.40 * Math.sin(Math.PI * seg(t, 0.15, 0.85));
        if (st === StickState.WideSwing) return L * 1.15 * Math.sin(Math.PI * seg(t, 0.08, 0.92));
        const m = reachMem.get(proj.whoAmI);
        const reach = m ? m.reach : 0;
        return reach * keys(t, [[0, 0], [0.18, 0], [0.32, 1], [0.64, 1], [0.88, 0], [1, 0]], (x) => easeOut(x, 2));
    }
    extTip(proj) {
        const a = this.tipPos(proj, -0.5), b = this.tipPos(proj, 0.5), L = Math.hypot(b.X - a.X, b.Y - a.Y) || 1, e = this.extPx(proj);
        return { X: b.X + (b.X - a.X) / L * e, Y: b.Y + (b.Y - a.Y) / L * e };
    }
    extraHitShapes(proj, state) {
        if (this.extPx(proj) < 4) return null;
        return [{ pts: [this.tipPos(proj, 0.5), this.extTip(proj)], r: this.HitThickness * proj.scale + 3 }];
    }

    // ---------- smooth animation (fixes Heavy pose angle snap!) ----------
    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.HeavySwing) {
            const d = keys(t, [[0, -6], [0.16, -18], [0.30, 8], [0.80, 8], [1, -2]]);
            const aOff = -dir * keys(t, [[0, 0], [0.16, 0.16], [0.28, 0], [1, 0]], smooth);
            return { a: aim + aOff, d, s: 1 };
        }
        return null;
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.HeavySwing) return player.direction * keys(t, [[0, 0], [0.16, -0.14], [0.30, 0.18], [0.80, 0.12], [1, 0]]);
        return null;
    }
    ghostTrail(proj, state) { return state === StickState.WideSwing || (state === StickState.Stab && this.variant(proj) === V.DashThrust); }
    spinSound(player) { sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.7, 0.25, 0); }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        reachMem.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.WideSwing) sound(SoundID.Item1, c.X, c.Y, 1, -0.25, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item1, c.X, c.Y, 1, -0.45, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const aim = this.aimOf(proj);

        // Tap combo Step 3: Afterimage Dash-Thrust!
        if (state === StickState.Stab && this.variant(proj) === V.DashThrust && this.crossed(prevT, t, 0.26) && this.once(proj, 'dashThrust')) {
            const ux = Math.cos(aim), uy = Math.sin(aim);
            if (proj.owner === Main.myPlayer) {
                const vx = player.velocity.X * 0.45 + ux * 10.5;
                const vy = player.velocity.Y * 0.55 + uy * 5.0;
                player.velocity = Vector2.new(Math.max(-14, Math.min(14, vx)), Math.max(-10, Math.min(10, vy)));
                const tip = this.extTip(proj);
                strikeLine(proj, [tip, { X: tip.X + ux * 150, Y: tip.Y + uy * 150 }], 24,
                    this.shareDamage(proj, state, 0.65), 6.5, new Set(), null, 0, true);
            }
            const c = player.Center;
            for (let i = 0; i < 12; i++) {
                dust(c.X, c.Y, i % 2 === 0 ? GOLD_DUST : CLOUD, -ux * Rand.NextFloat(2, 6) + Rand.NextFloat(-1.5, 1.5),
                    -uy * Rand.NextFloat(2, 6) + Rand.NextFloat(-1.5, 1.5), 1.2, true);
            }
            sound(SoundID.Item74, c.X, c.Y, 0.6, 0.35, 0);
            shake(proj, 3.0, 7, aim);
        }

        // Wide Swing: Meteor Vault Slam if airborne after a vault, else sweeping wind gust!
        if (state === StickState.WideSwing) {
            if (Rand.Next(0, 2) === 0) {
                const p = this.extTip(proj);
                this.dustAt(p.X, p.Y, GOLD_DUST, 0, 0, 0.95);
            }
            if (this.crossed(prevT, t, 0.48) && this.once(proj, 'wideImpact')) {
                const p = this.extTip(proj);
                const isMeteor = (vaultWindow.get(player.whoAmI) || 0) > now() && player.velocity.Y !== 0;
                if (isMeteor) {
                    vaultWindow.delete(player.whoAmI);
                    if (proj.owner === Main.myPlayer) {
                        strikeCircle(proj, p.X, p.Y, 155, this.shareDamage(proj, state, 0.95), 9, null, null, 0, true);
                    }
                    for (let i = 0; i < 20; i++) {
                        const a = (i / 20) * Math.PI * 2;
                        dust(p.X, p.Y, i % 2 === 0 ? GOLD_DUST : CLOUD, Math.cos(a) * 6.5, Math.sin(a) * 6.5, 1.4, true);
                    }
                    sparkle(p.X, p.Y, Color.new(255, 220, 88, 0), 1.6, 0, 0, 20);
                    sound(SoundID.Item14, p.X, p.Y, 0.9, -0.15);
                    shake(proj, 7.5, 14, aim);
                } else if (proj.owner === Main.myPlayer) {
                    strikeCircle(proj, p.X, p.Y, 76, this.shareDamage(proj, state, 0.38), 6, null, null, 0, true);
                    sparkle(p.X, p.Y, Color.new(255, 224, 112, 0), 1.1, 0, 0, 14);
                }
            }
        }

        if (state !== StickState.HeavySwing) return;

        // Heavy: "Super Sonic Extension!" — raycast along aim & fire 3-hit Mach tunnel!
        if (this.crossed(prevT, t, 0.18)) {
            const tip = this.tipPos(proj, 0.5), ux = Math.cos(aim), uy = Math.sin(aim);
            let reach = MAX_REACH, hitWall = false;
            for (let d = 8; d <= MAX_REACH; d += 8) {
                if (solidAt(tip.X + ux * d - 3, tip.Y + uy * d - 3, 6, 6)) { reach = d; hitWall = true; break; }
            }
            reachMem.set(proj.whoAmI, { reach, hitWall, vaulted: false });
            sound(SoundID.Item74, tip.X, tip.Y, 0.62, 0.55, 0);
            sound(SoundID.Item1, tip.X, tip.Y, 1, 0.35, 0);
            for (let i = 0; i < 10; i++) this.dustAt(tip.X, tip.Y, GOLD_DUST, ux * Rand.NextFloat(3, 9), uy * Rand.NextFloat(3, 9), 1.15);
        }

        const m = reachMem.get(proj.whoAmI);
        // Hit 2 (Mach Shock at max extension) + realistic Vault check (only within 280px solid ground!)
        if (m && this.crossed(prevT, t, 0.33)) {
            this.resetHits(proj);
            const p = this.extTip(proj);
            if (proj.owner === Main.myPlayer) {
                strikeCircle(proj, p.X, p.Y, 82, this.shareDamage(proj, state, 0.42), 7, null, null, 0, true);
            }
            if (m.hitWall) {
                sound(SoundID.Item10, p.X, p.Y, 1, -0.3, 0);
                for (let i = 0; i < 14; i++) this.dustAt(p.X, p.Y, i % 2 ? CLOUD : GOLD_DUST, Rand.NextFloat(-4.5, 4.5), Rand.NextFloat(-4.5, 4.5), 1.25);
                shake(proj, 4, 10, aim);
                if (proj.owner === Main.myPlayer && Math.sin(aim) > 0.48 && m.reach <= 280 && !m.vaulted) {
                    m.vaulted = true;
                    const push = Math.min(16.5, 10.5 + (280 - m.reach) / 55);
                    player.velocity = Vector2.new(-Math.cos(aim) * push * 0.55, -Math.sin(aim) * push);
                    player.fallStart = Math.floor(player.position.Y / 16);
                    try { player.fallStart2 = player.fallStart; } catch (_) { }
                    vaultWindow.set(player.whoAmI, now() + 140); // 2.3s window for airborne Meteor Vault Slam!
                    sound(SoundID.Item24, player.Center.X, player.Center.Y, 1, 0.1, 0);
                }
            }
        }
        // Hit 3 (Snap-back kinetic whip!)
        if (m && this.crossed(prevT, t, 0.66)) {
            this.resetHits(proj);
            sound(SoundID.Item1, player.Center.X, player.Center.Y, 0.8, 0.5, 0);
        }
        if (m && t > 0.18 && t < 0.88) {
            const p = this.extTip(proj);
            light(p.X, p.Y, 0.7, 0.52, 0.15);
            if (Rand.Next(0, 2) === 0) this.dustAt(p.X, p.Y, GOLD_DUST, 0, 0, 0.85);
        }
    }

    // Whirlwind Deflect + Helicopter Cloud Hover!
    OnSpinTick(proj, player, ticks) {
        const c = player.Center;
        if (proj.owner === Main.myPlayer) {
            // Slow-fall helicopter glide while spinning in midair!
            if (player.velocity.Y > 0.85) {
                player.velocity = Vector2.new(player.velocity.X, 0.85);
                player.fallStart = Math.floor(player.position.Y / 16);
            }
            // Deflect/destroy hostile projectiles within helicopter whirl radius!
            if (ticks % 2 === 0) {
                for (const hi of hostileProjectiles(0)) {
                    const hp = Main.projectile[hi];
                    if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                    if (Math.hypot(hp.Center.X - c.X, hp.Center.Y - c.Y) <= 88 && hp.damage < 150) {
                        hp.Kill();
                        sparkle(hp.Center.X, hp.Center.Y, Color.new(255, 224, 96, 0), 1.0, 0, 0, 12);
                        sound(SoundID.Item10, hp.Center.X, hp.Center.Y, 0.45, 0.4);
                    }
                }
            }
        }
        if (Rand.Next(0, 2) === 0) {
            const p = this.extTip(proj);
            this.dustAt(p.X, p.Y, ticks % 4 === 0 ? GOLD_DUST : CLOUD, 0, 0, 0.9);
        }
    }
    cleanup(proj) { reachMem.delete(proj.whoAmI); }

    // ---------- drawing: procedural pole + golden Mach shock rings! ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const player = Main.player[proj.owner], state = this.stateOf(proj);
        try { drawStickSmear(proj, player, state, this.smearColors(proj), this.smearK(proj, player, state), this.SmearWidth); } catch (_) { }
        const shaft = fxTexture('PoleShaft'), cap = fxTexture('PoleCap');
        if (!shaft || !cap) return super.PreDraw(proj, lightColor);
        try {
            const a = this.tipPos(proj, -0.5), e = this.extTip(proj);
            const rot = Math.atan2(e.Y - a.Y, e.X - a.X), len = Math.hypot(e.X - a.X, e.Y - a.Y);
            const k = proj.scale, sy = 0.65 * k;
            const back = state === StickState.Spin && proj.drawLayer === 0;
            const col = back ? Color.Multiply(lightColor, 0.7) : lightColor;
            const capLen = 7 * k, ux = Math.cos(rot), uy = Math.sin(rot);
            drawFX(shaft, a.X, a.Y, col, rot, 0, shaft.Height / 2, len / shaft.Width, sy);
            drawFX(cap, a.X, a.Y, col, rot, 0, cap.Height / 2, capLen / cap.Width, sy);
            drawFX(cap, e.X, e.Y, col, rot + Math.PI, 0, cap.Height / 2, capLen / cap.Width, sy);

            const ext = this.extPx(proj);
            const ring = fxTexture('Ring');
            if (ext > 36) {
                const tick = Number(Main.GameUpdateCount);
                drawGlow(e.X, e.Y, 18 * k, glow(255, 210, 80, 0.65));
                // Supersonic Mach shock rings racing down the extended pole!
                if (ring) {
                    const rings = ext > 220 ? 4 : 2;
                    for (let i = 0; i < rings; i++) {
                        const f = ((tick * 0.08 + i / rings) % 1);
                        const rx = a.X + ux * len * f, ry = a.Y + uy * len * f;
                        drawFX(ring, rx, ry, glow(255, 224, 110, 0.65 * (1 - f * 0.5)), rot,
                            ring.Width / 2, ring.Height / 2, 0.14 * k, (0.38 + f * 0.22) * k);
                    }
                }
            }
            // Golden vault-ready halo while Meteor Vault Slam is primed!
            if ((vaultWindow.get(player.whoAmI) || 0) > now() && ring) {
                drawFX(ring, player.Center.X, player.Center.Y, glow(255, 218, 86, 0.45), now() * 0.08, ring.Width / 2, ring.Height / 2, 0.45, 0.45);
            }
        } catch (_) { return super.PreDraw(proj, lightColor); }
        return false;
    }
}
