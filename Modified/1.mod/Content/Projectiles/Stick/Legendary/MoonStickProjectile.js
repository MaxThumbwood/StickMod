import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, buff, strikeLine, strikeCircle, cursorOf, now } from './../../../Sticks/StickKit.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo } from './../../../Sticks/StickTarget.js';
import { seg, smooth, easeOut, lerp, off } from './../../../Sticks/StickMoves.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const PINK = [255, 140, 200], GOLD = [255, 215, 90], WHITE = [255, 245, 250];
const RAISE = 0.34, POINT = 0.42;
// Crescent.png convex belly faces +2.712 rad (+155.4 deg); subtracting 2.712 points its leading arc forward!
const CRESCENT_ROT_OFFSET = -2.712;
const pinkC = (a = 0) => Color.new(255, 150, 210, a);

function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}
function lerpAngle(a, b, t) {
    return wrapAngle(a + wrapAngle(b - a) * t);
}

function shootRaw(proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0) {
    if (proj.owner !== Main.myPlayer) return -1;
    try {
        const type = ModProjectile.getTypeByName(name);
        if (!type) return -1;
        return NewProjectileRaw(
            proj.GetProjectileSource_FromThis(),
            Vector2.new(x, y),
            Vector2.new(vx, vy),
            type,
            Math.max(1, Math.round(dmg)),
            kb,
            proj.owner,
            a0, a1, a2, null
        );
    } catch (_) { return -1; }
}

const moonAim = new Map(); // proj.whoAmI -> live sweeping beam angle during Heavy

// Crescent Prism Wand — Lunar Boomerangs, Refracting Prism Halos, & Sweeping Starlight Escalation!
//  Tap: Boomerang Silver Star-Arc that curves forward and boomerangs back through enemies!
//  Wide: Places a hovering Lunar Prism Halo (cap 2) that refracts incoming Tap arcs into 3 homing Starlight Shards!
//  Heavy: Sweeping cursor-tracked Starlight Escalation beam synced to HeavyTime — heals caster & detonates any Prism Halos it sweeps through!
export class MoonStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 48;
    SwingSoundPitch = 0.35; SwingSoundVolume = 0.8;
    WideDPSMult = 1.4;
    HeavyDPSMult = 1.95;
    BaseKnockback = 4;
    SizeScale = 1.04;
    Bend = 0.14;
    StabTime = 12; SwingTime = 15; WideTime = 22; HeavyTime = 58;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 10;
    SmearK = 0.5;
    Colors = [PINK, GOLD, WHITE];
    CutsTiles = false;
    LungeSpeed = 0;

    SetDefaults() {
        super.SetDefaults();
        this.Projectile.melee = false;
        this.Projectile.magic = true;
    }
    attackSound() { }
    canBufferTap() { return false; }
    canTwirl() { return false; }
    CanDamage() { return false; }
    AI(proj) { super.AI(proj); proj.friendly = false; }
    cleanup(proj) { moonAim.delete(proj.whoAmI); }
    chargePose(proj, player, aim, pull) { this.place(proj, player, aim - player.direction * 0.18 * pull, -4, 1); }

    crystal(proj) { return this.tipPos(proj, 0.42); }

    // Fixed shortest-arc angle lerp + smooth live cursor sweep during Starlight Escalation!
    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) {
            const cast = Math.sin(Math.PI * Math.min(1, t));
            return { a: aim - dir * 0.14 * (1 - cast), d: -3 + cast * 6, s: 1 };
        }
        if (t < RAISE) {
            moonAim.set(proj.whoAmI, aim);
            const u = smooth(seg(t, 0, 0.24));
            const up = -Math.PI / 2 + Math.sin(t * 42) * 0.04 * u;
            return { a: lerpAngle(off(aim, dir, 0.55), up, u), d: lerp(-4, 5, u), s: 1.06 };
        }
        if (t < POINT) {
            const u = easeOut(seg(t, RAISE, POINT), 2.4);
            return { a: lerpAngle(-Math.PI / 2, aim, u), d: lerp(5, 2, u), s: 1.06 };
        }
        // Smooth cursor sweep synced with MoonHealingBeam!
        const cur = cursorOf(proj, player, 640);
        const c = player.MountedCenter;
        const want = Math.atan2(cur.Y - c.Y, cur.X - c.X);
        const prev = moonAim.get(proj.whoAmI) ?? aim;
        const next = wrapAngle(prev + Math.max(-0.075, Math.min(0.075, wrapAngle(want - prev) * 0.22)));
        moonAim.set(proj.whoAmI, next);
        player.ChangeDir(Math.cos(next) >= 0 ? 1 : -1);
        return { a: next, d: 3, s: 1.06 };
    }
    armPose(proj, player) {
        const st = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (st === StickState.HeavySwing && t > 0.1 && t < RAISE) return { front: -d * Math.PI * 0.95, back: d * Math.PI * 0.8 };
        return null;
    }
    staffHits() { return false; }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    OnMoveStart(proj, player, state) {
        const c = player.Center;
        if (state === StickState.Stab || state === StickState.Swing) sound(SoundID.Item9, c.X, c.Y, 0.4, 0.5, 0.1);
        if (state === StickState.WideSwing) sound(SoundID.Item8, c.X, c.Y, 0.8, 0.35, 0);
        if (state === StickState.HeavySwing) sound(SoundID.Item29, c.X, c.Y, 0.75, 0.4, 0);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const p = this.crystal(proj);
        light(p.X, p.Y, 0.65, 0.38, 0.55);
        if (state !== StickState.HeavySwing && Rand.Next(0, 3) === 0) sparkle(p.X, p.Y, pinkC(), 0.75, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 22);
        if (state === StickState.HeavySwing && t < RAISE) {
            if (Rand.Next(0, 2) === 0) {
                const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(26, 56);
                dust(p.X + Math.cos(a) * r, p.Y + Math.sin(a) * r, 204, -Math.cos(a) * 3, -Math.sin(a) * 3, 1.1);
            }
            light(p.X, p.Y, 1.0, 0.8, 0.9);
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, RAISE - 0.03)) {
            sound(SoundID.Item4, p.X, p.Y, 0.85, 0.4, 0);
            for (let i = 0; i < 6; i++) sparkle(p.X, p.Y, Color.new(255, 230, 120, 0), 1.35, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 26);
        }
    }

    Signature(proj, player, state, t, prevT) {
        const p = this.crystal(proj), aim = this.aimOf(proj);

        // Tap -> Silver Star-Arc Boomerang! (ai0 = 1)
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.34) && this.once(proj, 'tapMoon')) {
            shootRaw(proj, 'MoonCrescent', p.X, p.Y, Math.cos(aim) * 13.5, Math.sin(aim) * 13.5,
                this.shareDamage(proj, state, 0.92), 2.5, 1, 0, 0);
        }

        // Wide -> Places a Lunar Prism Halo at cursor (ai0 = 2, cap 2 active per player)!
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.42) && this.once(proj, 'prismHalo')) {
            const mType = ModProjectile.getTypeByName('MoonCrescent');
            const existing = [];
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (q && q.active && q.owner === proj.owner && q.type === mType && Math.round(q.ai.get_Item(0)) === 2) existing.push(q);
            }
            if (existing.length >= 2) existing[0].Kill();
            const cur = cursorOf(proj, player, 360);
            shootRaw(proj, 'MoonCrescent', cur.X, cur.Y, 0, 0, this.shareDamage(proj, state, 0.72), 3, 2, 0, 0);
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                sparkle(cur.X + Math.cos(a) * 26, cur.Y + Math.sin(a) * 26, pinkC(), 1.1, Math.cos(a) * 2, Math.sin(a) * 2, 22);
            }
            sound(SoundID.Item4, cur.X, cur.Y, 0.75, 0.45, 0);
        }

        // Heavy -> Cursor-Sweeping Starlight Escalation Beam (duration synced to HeavyTime!)
        if (state === StickState.HeavySwing && this.crossed(prevT, t, POINT) && this.once(proj, 'beam')) {
            const a = moonAim.get(proj.whoAmI) ?? aim;
            shootRaw(proj, 'MoonHealingBeam', p.X, p.Y, 0, 0, this.shareDamage(proj, state, 0.42), 2, a, proj.whoAmI, 0);
            sound(SoundID.Item72, p.X, p.Y, 1, 0.25, 0);
        }
    }

    SignatureHit(proj, player, state, npc, point) {
        for (let i = 0; i < 3; i++) sparkle(point.X, point.Y, pinkC(), 1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 24);
    }
    drawFront(proj, player, state) {
        const p = this.crystal(proj), t = this.progress(proj);
        const charge = state === StickState.HeavySwing && t < POINT ? smooth(seg(t, 0, RAISE)) : 0;
        drawGlow(p.X, p.Y, 8 + 26 * charge, glow(255, 150, 200, 0.38 + 0.42 * charge));
        if (charge > 0.2) drawFlare(p.X, p.Y, 0.65 + charge, glow(255, 240, 200, charge), Number(Main.GameUpdateCount) * 0.06);
    }
}

// Multi-mode Lunar Projectile:
// ai0 = 1 -> Boomerang Silver Star-Arc (curves back to owner + refracts through Prism Halos!)
// ai0 = 2 -> Lunar Prism Halo (hovering prism glyph: refracts Tap boomerangs into 3 homing starlight bolts & detonates when hit by Heavy Beam!)
// ai0 = 3 -> Refracted Homing Starlight Shard!
const refractedBy = new Map(); // proj.whoAmI -> Set(haloId)
export class MoonCrescent extends KitProj {
    Size = 26; Pierce = 4; Life = 64; Cooldown = 14; Tiles = false;
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    Init(proj) {
        const kind = Math.round(proj.ai.get_Item(0));
        if (kind === 1) {
            this.resize(proj, 20);
            proj.penetrate = 4;
            proj.timeLeft = 58;
            refractedBy.set(proj.whoAmI, new Set());
        } else if (kind === 2) {
            this.resize(proj, 48);
            proj.penetrate = -1;
            proj.timeLeft = 270;
            proj.friendly = false;
        } else if (kind === 3) {
            this.resize(proj, 14);
            proj.penetrate = 1;
            proj.timeLeft = 75;
        }
    }
    Tick(proj, age) {
        const kind = Math.round(proj.ai.get_Item(0));
        const c = proj.Center;
        if (kind === 1) {
            // Boomerang Silver Star-Arc! Outward deceleration -> smooth return to player!
            const owner = this.owner(proj);
            if (age < 20) {
                this.setVel(proj, proj.velocity.X * 0.94, proj.velocity.Y * 0.94);
            } else if (owner && owner.active) {
                const dx = owner.Center.X - c.X, dy = owner.Center.Y - c.Y, d = Math.hypot(dx, dy) || 1;
                if (d < 28 && age > 26) { proj.Kill(); return; }
                this.setVel(proj, lerp(proj.velocity.X, (dx / d) * 14.5, 0.16), lerp(proj.velocity.Y, (dy / d) * 14.5, 0.16));
            }
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            // Check refraction through any active Lunar Prism Halo!
            if (proj.owner === Main.myPlayer) {
                const used = refractedBy.get(proj.whoAmI);
                for (let i = 0; i < Main.maxProjectiles; i++) {
                    const q = Main.projectile[i];
                    if (!q || !q.active || q.owner !== proj.owner || q.type !== proj.type || Math.round(q.ai.get_Item(0)) !== 2) continue;
                    if (used && used.has(i)) continue;
                    if (Math.hypot(q.Center.X - c.X, q.Center.Y - c.Y) <= 72) {
                        if (used) used.add(i);
                        const baseA = Math.atan2(proj.velocity.Y, proj.velocity.X);
                        for (const offA of [-0.36, 0, 0.36]) {
                            const a = baseA + offA;
                            shootRaw(proj, 'MoonCrescent', q.Center.X, q.Center.Y, Math.cos(a) * 11.5, Math.sin(a) * 11.5,
                                Math.round(proj.damage * 0.62), 2, 3, 0, 0);
                        }
                        sound(SoundID.Item29, q.Center.X, q.Center.Y, 0.52, 0.45);
                        sparkle(q.Center.X, q.Center.Y, Color.new(255, 232, 130, 0), 1.35, 0, 0, 16);
                    }
                }
            }
            light(c.X, c.Y, 0.85, 0.68, 0.35);
            if (age % 2 === 0) sparkle(c.X, c.Y, age % 4 ? pinkC() : Color.new(255, 225, 120, 0), 0.72, 0, 0, 18);
        } else if (kind === 2) {
            // Lunar Prism Halo: gently orbits/pulses, slows nearby enemies, deals gentle shimmer dmg!
            this.setVel(proj, 0, 0);
            proj.rotation = age * 0.045;
            light(c.X, c.Y, 0.9, 0.55, 0.82);
            if (age % 24 === 0 && proj.owner === Main.myPlayer) {
                strikeCircle(proj, c.X, c.Y, 64, Math.round(proj.damage * 0.42), 1, null, (n) => buff(n, BuffID.Confused, 60), 0, true);
            }
            if (age % 5 === 0) {
                const a = Math.random() * Math.PI * 2;
                sparkle(c.X + Math.cos(a) * 32, c.Y + Math.sin(a) * 32, pinkC(), 0.75, 0, -0.5, 20);
            }
        } else if (kind === 3) {
            // Refracted Homing Starlight Shard!
            const target = nearestTo(c.X, c.Y, 580);
            if (target && age > 3) this.homeOn(proj, target, 13.5, 0.13);
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            light(c.X, c.Y, 1.0, 0.82, 0.95);
            if (age % 2 === 0) sparkle(c.X, c.Y, Color.new(255, 228, 135, 0), 0.65, 0, 0, 14);
        } else {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            light(c.X, c.Y, 0.8, 0.65, 0.3);
        }
    }
    OnHitNPC(proj, npc) { for (let i = 0; i < 4; i++) dust(npc.Center.X, npc.Center.Y, 204, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1); }
    OnKill(proj) {
        refractedBy.delete(proj.whoAmI);
        for (let i = 0; i < 6; i++) sparkle(proj.Center.X, proj.Center.Y, pinkC(), 1, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 20);
    }
    PreDraw(proj) {
        try {
            const t = fxTexture('Crescent'), ring = fxTexture('Ring');
            if (!t) return true;
            const kind = Math.round(proj.ai.get_Item(0));
            const x = proj.Center.X, y = proj.Center.Y, f = this.fade(proj), age = this.age(proj);
            if (kind === 2) {
                // Hovering Lunar Prism Halo!
                const pulse = 1 + Math.sin(age * 0.16) * 0.1;
                drawGlow(x, y, 42 * pulse, glow(255, 145, 208, 0.38 * f));
                if (ring) {
                    drawFX(ring, x, y, glow(255, 175, 220, 0.72 * f), age * 0.04, ring.Width / 2, ring.Height / 2, 0.42 * pulse, 0.42 * pulse);
                    drawFX(ring, x, y, glow(255, 230, 125, 0.55 * f), -age * 0.06, ring.Width / 2, ring.Height / 2, 0.28 * pulse, 0.28 * pulse);
                }
                drawFX(t, x, y, glow(255, 225, 115, 0.9 * f), proj.rotation, t.Width / 2, t.Height / 2, 0.65 * pulse, 0.65 * pulse);
                drawFlare(x, y, 0.85 * pulse, glow(255, 250, 240, 0.85 * f), -age * 0.08);
                return false;
            }
            const drawRot = proj.rotation + CRESCENT_ROT_OFFSET;
            const sc = kind === 3 ? 0.52 : 0.78;
            const pulse = sc * (1 + Math.sin(age * 0.5) * 0.08);
            for (let i = 3; i >= 1; i--) {
                drawFX(t, x - proj.velocity.X * i * 0.6, y - proj.velocity.Y * i * 0.6,
                    glow(255, 140, 200, 0.2 * f * (4 - i)), drawRot, t.Width / 2, t.Height / 2, pulse, pulse);
            }
            drawGlow(x, y, kind === 3 ? 16 : 24, glow(255, 145, 205, 0.45 * f));
            drawFX(t, x, y, glow(255, 225, 115, f), drawRot, t.Width / 2, t.Height / 2, pulse * 0.95, pulse * 0.95);
            drawFX(t, x, y, glow(255, 250, 235, 0.68 * f), drawRot, t.Width / 2, t.Height / 2, pulse * 0.68, pulse * 0.68);
        } catch (_) { return true; }
        return false;
    }
}

// Sweeping Cursor-Tracked Starlight Escalation Beam (synced to HeavyTime = 34 ticks)!
const BEAM_LEN = 580, BEAM_LIFE = 34;
const beamHits = new Map(), healed = new Map();
export class MoonHealingBeam extends KitProj {
    Size = 10; Life = BEAM_LIFE; Friendly = false;
    SetDefaults() { super.SetDefaults(); this.Projectile.melee = false; this.Projectile.magic = true; }
    liveAngle(proj) {
        const hostIdx = Math.round(proj.ai.get_Item(1));
        if (moonAim.has(hostIdx)) return moonAim.get(hostIdx);
        return Number(proj.ai.get_Item(0)) || 0;
    }
    origin(proj) {
        const owner = this.owner(proj);
        const c = owner.MountedCenter, a = this.liveAngle(proj);
        return { X: c.X + Math.cos(a) * 50, Y: c.Y + Math.sin(a) * 50 };
    }
    len(proj) { return BEAM_LEN * easeOut(Math.min(1, this.age(proj) / 6), 2); }
    Init(proj) { beamHits.set(proj.whoAmI, new Map()); healed.set(proj.whoAmI, 0); }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const a = this.liveAngle(proj);
        proj.ai.set_Item(0, a);
        const o = this.origin(proj), L = this.len(proj);
        this.moveTo(proj, o.X, o.Y);
        proj.velocity = Vector2.new(0, 0);
        const ex = o.X + Math.cos(a) * L, ey = o.Y + Math.sin(a) * L;
        for (let i = 0; i < 5; i++) { const f = i / 4; light(o.X + (ex - o.X) * f, o.Y + (ey - o.Y) * f, 0.92, 0.72, 0.88); }
        if (Main.netMode !== 2 && age % 2 === 0) {
            const f = Rand.NextFloat(0, 1), w = Rand.NextFloat(-16, 16);
            sparkle(o.X + (ex - o.X) * f - Math.sin(a) * w, o.Y + (ey - o.Y) * f + Math.cos(a) * w, Rand.Next(0, 2) ? pinkC() : Color.new(255, 230, 140, 0), 1, Math.cos(a) * 3.5, Math.sin(a) * 3.5, 22);
        }
        if (age > BEAM_LIFE - 8) proj.alpha = Math.min(255, proj.alpha + 32);
        if (proj.owner !== Main.myPlayer || age < 2) return;

        // Sweep damage + player healing
        strikeLine(proj, [{ X: o.X, Y: o.Y }, { X: ex, Y: ey }], 26, proj.damage, 2, beamHits.get(proj.whoAmI), (npc) => {
            buff(npc, BuffID.Confused, 110);
            const h = healed.get(proj.whoAmI) ?? 0;
            if (h < 24) {
                const n = Math.min(3, 24 - h);
                healed.set(proj.whoAmI, h + n);
                player.statLife = Math.min(player.statLifeMax2, player.statLife + n);
                try { player.HealEffect(n, true); } catch (_) { }
            }
            for (let i = 0; i < 3; i++) sparkle(npc.Center.X, npc.Center.Y, pinkC(), 1.25, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 26);
        }, 7, true);

        // Detonate any placed Lunar Prism Halos touched by the sweeping beam!
        const mType = ModProjectile.getTypeByName('MoonCrescent');
        for (let i = 0; i < Main.maxProjectiles; i++) {
            const q = Main.projectile[i];
            if (!q || !q.active || q.owner !== proj.owner || q.type !== mType || Math.round(q.ai.get_Item(0)) !== 2) continue;
            // Point-to-segment distance check against beam
            const vx = ex - o.X, vy = ey - o.Y, l2 = vx * vx + vy * vy || 1;
            const projT = Math.max(0, Math.min(1, ((q.Center.X - o.X) * vx + (q.Center.Y - o.Y) * vy) / l2));
            const px = o.X + vx * projT, py = o.Y + vy * projT;
            if (Math.hypot(q.Center.X - px, q.Center.Y - py) <= 58) {
                const hx = q.Center.X, hy = q.Center.Y;
                strikeCircle(proj, hx, hy, 145, Math.round(proj.damage * 2.2), 5, null, null, 0, true);
                for (let s = 0; s < 6; s++) {
                    const sa = (s / 6) * Math.PI * 2;
                    shootRaw(proj, 'MoonCrescent', hx, hy, Math.cos(sa) * 11, Math.sin(sa) * 11, Math.round(proj.damage * 0.75), 2, 3, 0, 0);
                }
                shake(proj, 5.5, 12, a);
                sound(SoundID.Item4, hx, hy, 0.9, 0.25);
                q.Kill();
            }
        }
    }
    OnKill(proj) { beamHits.delete(proj.whoAmI); healed.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const body = fxTexture('BeamBody'), ring = fxTexture('Ring'), cres = fxTexture('Crescent');
            if (!body) return false;
            const o = this.origin(proj), a = this.liveAngle(proj), L = this.len(proj), f = this.fade(proj), age = this.age(proj);
            const breathe = 1 + Math.sin(age * 0.65) * 0.12;
            drawFX(body, o.X, o.Y, glow(255, 120, 190, 0.58 * f), a, 0, body.Height / 2, L / body.Width, 2.0 * breathe);
            drawFX(body, o.X, o.Y, glow(255, 200, 230, 0.64 * f), a, 0, body.Height / 2, L / body.Width, 1.05 * breathe);
            drawFX(body, o.X, o.Y, glow(255, 255, 255, 0.85 * f), a, 0, body.Height / 2, L / body.Width, 0.36);
            const ux = Math.cos(a), uy = Math.sin(a);
            if (ring) for (let i = 0; i < 6; i++) {
                const d = ((age * 11 + i * L / 6) % L);
                const s = 0.20 + 0.26 * (d / L);
                drawFX(ring, o.X + ux * d, o.Y + uy * d, glow(255, 170, 215, 0.6 * f * (1 - d / L * 0.5)), a, ring.Width / 2, ring.Height / 2, s * 0.25, s * breathe);
            }
            if (cres) for (let i = 0; i < 4; i++) {
                const d = ((age * 7 + i * L / 4) % L), sw = Math.sin(age * 0.28 + i * 1.6) * 18;
                drawFX(cres, o.X + ux * d - uy * sw, o.Y + uy * d + ux * sw, glow(255, 225, 115, 0.78 * f), a + CRESCENT_ROT_OFFSET + age * 0.12 + i, cres.Width / 2, cres.Height / 2, 0.36, 0.36);
            }
            drawGlow(o.X, o.Y, 36 * breathe, glow(255, 200, 230, 0.75 * f));
            drawFlare(o.X, o.Y, 1.45, glow(255, 255, 255, 0.85 * f), age * 0.1);
        } catch (_) { }
        return false;
    }
}
