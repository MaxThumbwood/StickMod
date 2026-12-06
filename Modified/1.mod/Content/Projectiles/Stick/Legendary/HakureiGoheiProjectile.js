import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, Meter, sound, dust, light, alive, strikeCircle, now } from './../../../Sticks/StickKit.js';
import { drawGlow, drawFX, fxTexture, glow, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo, hostileProjectiles } from './../../../Sticks/StickTarget.js';

const { Main } = Terraria;
const { Vector2, Color } = Modules;
const { SoundID } = Terraria.ID;

const PRISM_RGB = [
    [255, 68, 92],
    [255, 162, 68],
    [255, 236, 98],
    [102, 245, 152],
    [86, 212, 255],
    [152, 120, 255],
    [255, 118, 224],
];

const grazeMeter = new Meter(12, 260, 40); // Absorbing / grazing bullets boosts damage up to +42%!
const pinnedSeals = new Map();             // proj.whoAmI -> { npcId, npcType, ox, oy, owner }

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

export class HakureiGoheiProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/HakureiGoheiProjectile'; }
    TapDPS = 195; BaseKnockback = 4.5; SizeScale = 1.05; Bend = 0;
    StabTime = 13; SwingTime = 16; WideTime = 24; HeavyTime = 40;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    WideDPSMult = 1.3; HeavyDPSMult = 1.9; SpinDPSMult = 1.1;
    Colors = [[185, 25, 48], [255, 68, 92], [255, 244, 220]];

    damageBonus(player) {
        return 1 + grazeMeter.frac(player) * 0.42;
    }

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj), c = player.Center;

        // Stab -> 3 high-velocity piercing Purification Needles!
        if (state === StickState.Stab && this.crossed(prev, t, 0.34) && this.once(proj, 'needles')) {
            for (const offA of [-0.08, 0, 0.08]) {
                const a = aim + offA;
                shootRaw(proj, 'ReimuOfuda', tip.X, tip.Y, Math.cos(a) * 16.5, Math.sin(a) * 16.5,
                    this.shareDamage(proj, state, 0.32), 2.2, 1, 0, 0);
            }
            sound(SoundID.Item9, tip.X, tip.Y, 0.48, 0.4);
        }

        // Swing -> 2 curving Talisman Ofuda that PIN onto enemies as explosive seals!
        if (state === StickState.Swing && this.crossed(prev, t, 0.38) && this.once(proj, 'ofuda')) {
            for (const offA of [-0.22, 0.22]) {
                const a = aim + offA;
                shootRaw(proj, 'ReimuOfuda', tip.X, tip.Y, Math.cos(a) * 10.5, Math.sin(a) * 10.5,
                    this.shareDamage(proj, state, 0.42), 2.5, 0, 0, 0);
            }
            sound(SoundID.Item9, tip.X, tip.Y, 0.52, 0.15);
        }

        // Wide Swing -> Sacred Sealing Boundary (1 active, destroys hostile bullets & grants Graze!)
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.40) && this.once(proj, 'seal')) {
            const bType = ModProjectile.getTypeByName('ReimuBarrier');
            for (let i = 0; i < Main.maxProjectiles; i++) {
                const q = Main.projectile[i];
                if (q && q.active && q.owner === proj.owner && q.type === bType) q.Kill();
            }
            shootRaw(proj, 'ReimuBarrier', c.X, c.Y, 0, 0, this.shareDamage(proj, state, 0.36), 4.5, 0, 0, 0);
            sound(SoundID.Item4, c.X, c.Y, 0.72, 0.12);
        }

        // Heavy Swing -> Prismatic Seal Detonation! Blows up all pinned Ofuda seals + launches 7-color starburst orbs!
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.38) && this.once(proj, 'fantasy')) {
            let detonated = 0;
            const detDmg = this.shareDamage(proj, state, 0.72);
            for (const [id, pin] of Array.from(pinnedSeals.entries())) {
                if (pin.owner !== proj.owner) continue;
                const q = Main.projectile[id];
                if (q && q.active) {
                    const qc = q.Center;
                    strikeCircle(proj, qc.X, qc.Y, 96, detDmg, 6, null, null, 0, true);
                    for (let k = 0; k < 12; k++) {
                        const ka = (k / 12) * Math.PI * 2;
                        dust(qc.X, qc.Y, k % 2 === 0 ? 60 : 228, Math.cos(ka) * 5.2, Math.sin(ka) * 5.2, 1.3, true);
                    }
                    sparkle(qc.X, qc.Y, Color.new(255, 86, 108, 0), 1.4, 0, 0, 18);
                    q.Kill();
                    detonated++;
                }
                pinnedSeals.delete(id);
            }
            if (detonated > 0) {
                sound(SoundID.Item14, c.X, c.Y, 0.78, 0.25);
                shake(proj, 5 + Math.min(5, detonated), 12, aim);
            }
            const orbCount = 7;
            const bonus = 1 + grazeMeter.frac(player) * 0.35;
            for (let i = 0; i < orbCount; i++) {
                const a = aim + (i * Math.PI * 2) / orbCount;
                shootRaw(proj, 'ReimuFantasyOrb', c.X + Math.cos(a) * 38, c.Y + Math.sin(a) * 38,
                    Math.cos(a) * 6.5, Math.sin(a) * 6.5, Math.round(this.shareDamage(proj, state, 0.30) * bonus), 4, i, 0, 0);
            }
            sound(SoundID.Item4, c.X, c.Y, 0.92, -0.18);
        }
    }

    SignatureSpin(proj, player, ticks) {
        // Twirl -> Launches Bouncing Yin-Yang Ricochet Spheres (not another generic fixed orbit!)
        if (ticks === 1 || (ticks > 0 && ticks % 42 === 0)) {
            const c = player.Center;
            const target = nearestTo(c.X, c.Y, 640);
            const baseA = target ? Math.atan2(target.Center.Y - c.Y, target.Center.X - c.X) : this.aimOf(proj);
            for (let i = 0; i < 2; i++) {
                const a = baseA + (i === 0 ? -0.34 : 0.34);
                shootRaw(proj, 'ReimuYinYang', c.X + Math.cos(a) * 26, c.Y + Math.sin(a) * 26,
                    Math.cos(a) * 11.5, Math.sin(a) * 11.5, this.shareDamage(proj, StickState.Spin, 0.62), 4.5, i, 0, 0);
            }
            sound(SoundID.Item9, c.X, c.Y, 0.62, -0.1);
        }
    }

    drawFront(proj, player) {
        try {
            const g = grazeMeter.get(player);
            if (g <= 0) return;
            const c = player.Center;
            const ring = fxTexture('Ring');
            if (ring) {
                const frac = g / 12;
                const pulse = 1 + Math.sin(now() * 0.2) * 0.08;
                drawFX(ring, c.X, c.Y, glow(255, 92, 118, 0.32 * frac), now() * 0.04, ring.Width / 2, ring.Height / 2, 0.42 * pulse, 0.42 * pulse);
            }
        } catch (_) { }
    }
}

// ai0 = 0 -> Curving Binding Ofuda Seal (pins onto struck enemy, pulses dmg, detonated by Heavy!)
// ai0 = 1 -> High-Velocity Piercing Purification Needle!
export class ReimuOfuda extends KitProj {
    Size = 14; Pierce = 3; Life = 150; Cooldown = 12;
    Init(proj) {
        const isNeedle = Math.round(proj.ai.get_Item(0)) === 1;
        proj.penetrate = isNeedle ? 3 : 2;
        proj.timeLeft = isNeedle ? 55 : 190;
    }
    Tick(proj, age) {
        const isNeedle = Math.round(proj.ai.get_Item(0)) === 1;
        const pin = pinnedSeals.get(proj.whoAmI);
        if (pin) {
            const npc = Main.npc[pin.npcId];
            if (!alive(npc) || npc.type !== pin.npcType) {
                pinnedSeals.delete(proj.whoAmI);
                proj.Kill();
                return;
            }
            const x = npc.Center.X + pin.ox, y = npc.Center.Y + pin.oy;
            this.moveTo(proj, x, y);
            this.setVel(proj, 0, 0);
            proj.friendly = false;
            proj.rotation = Math.sin(age * 0.25) * 0.18;
            light(x, y, 0.85, 0.25, 0.32);
            // Pinned seal pulses radiant sealing burns every 26 ticks!
            if (age % 26 === 0 && proj.owner === Main.myPlayer) {
                strikeCircle(proj, x, y, 36, Math.round(proj.damage * 0.42), 0.5, null, null, 0, true);
                sparkle(x, y, Color.new(255, 96, 118, 0), 0.85, 0, -1, 14);
            }
            return;
        }
        const c = proj.Center;
        if (!isNeedle) {
            const target = nearestTo(c.X, c.Y, 640);
            if (target && age > 4) this.homeOn(proj, target, 12.2, 0.105);
        }
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X) + Math.PI / 2;
        light(c.X, c.Y, isNeedle ? 0.95 : 0.72, 0.22, 0.28);
        if (age % 3 === 0) {
            dust(c.X, c.Y, age % 6 === 0 ? 60 : 228, -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, isNeedle ? 0.95 : 0.8, true);
            sparkle(c.X, c.Y, Color.new(255, 130, 130, 0), 0.55, -proj.velocity.X * 0.08, -proj.velocity.Y * 0.08, 12);
        }
    }
    OnHitNPC(proj, npc) {
        const isNeedle = Math.round(proj.ai.get_Item(0)) === 1;
        if (!isNeedle && !pinnedSeals.has(proj.whoAmI) && alive(npc)) {
            // Pin this Talisman Seal onto the target (cap 8 per owner)
            let count = 0;
            for (const p of pinnedSeals.values()) if (p.owner === proj.owner) count++;
            if (count < 8) {
                pinnedSeals.set(proj.whoAmI, {
                    npcId: npc.whoAmI,
                    npcType: npc.type,
                    ox: Math.max(-npc.width * 0.4, Math.min(npc.width * 0.4, proj.Center.X - npc.Center.X)),
                    oy: Math.max(-npc.height * 0.4, Math.min(npc.height * 0.4, proj.Center.Y - npc.Center.Y)),
                    owner: proj.owner,
                });
                proj.penetrate = 99;
                proj.friendly = false;
                proj.timeLeft = 180;
                this.setVel(proj, 0, 0);
            }
        }
    }
    OnKill(proj) { pinnedSeals.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const isNeedle = Math.round(proj.ai.get_Item(0)) === 1;
            const pinned = pinnedSeals.has(proj.whoAmI);
            const c = proj.Center;
            if (isNeedle) {
                drawGlow(c.X, c.Y, 15, glow(255, 58, 86, 0.52));
                const ray = fxTexture('Ray');
                if (ray) {
                    const ang = Math.atan2(proj.velocity.Y, proj.velocity.X);
                    drawFX(ray, c.X, c.Y, glow(255, 76, 98, 0.9), ang, ray.Width * 0.5, ray.Height * 0.5, 0.65, 0.22);
                    drawFX(ray, c.X, c.Y, glow(255, 245, 240, 0.95), ang, ray.Width * 0.5, ray.Height * 0.5, 0.48, 0.11);
                }
            } else {
                const pulse = pinned ? (1.1 + Math.sin(now() * 0.35) * 0.14) : 1.0;
                drawGlow(c.X, c.Y, pinned ? 20 : 14, glow(255, pinned ? 54 : 90, 98, pinned ? 0.6 : 0.38));
                this.drawSelf(proj, Color.new(255, 255, 255, 255), proj.rotation, pulse);
            }
        } catch (_) { }
        return false;
    }
}

// Sacred Sealing Boundary — 1 active per player, absorbs/destroys hostile projectiles & awards Graze!
const barrierHits = new Map();
export class ReimuBarrier extends KitProj {
    Size = 8; Friendly = false; Life = 180;
    Init(proj) { barrierHits.set(proj.whoAmI, new Map()); }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const c = player.Center;
        this.moveTo(proj, c.X, c.Y);
        this.setVel(proj, 0, 0);
        if (proj.owner === Main.myPlayer) {
            strikeCircle(proj, c.X, c.Y, 96, proj.damage, 4.5, barrierHits.get(proj.whoAmI), null, 18, true);
            // Actively purify/destroy incoming hostile projectiles and grant Graze stacks!
            for (const hi of hostileProjectiles(0)) {
                const hp = Main.projectile[hi];
                if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                const d = Math.hypot(hp.Center.X - c.X, hp.Center.Y - c.Y);
                if (d <= 98 && hp.damage < 180) {
                    grazeMeter.add(player, 2);
                    sparkle(hp.Center.X, hp.Center.Y, Color.new(255, 224, 150, 0), 1.15, 0, 0, 14);
                    sound(SoundID.Item29, hp.Center.X, hp.Center.Y, 0.35, 0.55);
                    hp.Kill();
                }
            }
        }
        proj.rotation = age * 0.018;
        if (age % 4 === 0) {
            const a = Math.random() * Math.PI * 2;
            dust(c.X + Math.cos(a) * 92, c.Y + Math.sin(a) * 92, 60, -Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0.95, true);
        }
    }
    OnKill(proj) { barrierHits.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const f = Math.min(1, Number(proj.timeLeft) / 20);
            const c = proj.Center;
            drawGlow(c.X, c.Y, 96, glow(255, 76, 98, 0.16 * f));
            this.drawSelf(proj, Color.new(255, 255, 255, Math.round(230 * f)), proj.rotation, 1.38);
        } catch (_) { }
        return false;
    }
}

// Bouncing Yin-Yang Ricochet Spheres (Spin) — rebounds off tiles AND snaps between nearby enemies!
export class ReimuYinYang extends KitProj {
    Size = 26; Pierce = 6; Life = 180; Cooldown = 14; Tiles = true;
    OnTileCollide(proj, oldVel) {
        const vx = proj.velocity.X !== oldVel.X ? -oldVel.X * 1.02 : proj.velocity.X;
        const vy = proj.velocity.Y !== oldVel.Y ? -oldVel.Y * 1.02 : proj.velocity.Y;
        const sp = Math.hypot(vx, vy) || 1;
        const clamp = Math.min(14.5, Math.max(8.5, sp));
        this.setVel(proj, (vx / sp) * clamp, (vy / sp) * clamp);
        sound(SoundID.Item10, proj.Center.X, proj.Center.Y, 0.45, 0.3);
        sparkle(proj.Center.X, proj.Center.Y, Color.new(255, 110, 125, 0), 1.0, 0, 0, 14);
        return false;
    }
    OnHitNPC(proj, npc) {
        // Bounce toward next nearest enemy for pinball danmaku ricochets!
        const next = nearestTo(npc.Center.X, npc.Center.Y, 440, new Set([npc.whoAmI]));
        if (next) {
            const a = Math.atan2(next.Center.Y - proj.Center.Y, next.Center.X - proj.Center.X);
            this.setVel(proj, Math.cos(a) * 12.5, Math.sin(a) * 12.5);
        } else {
            this.setVel(proj, -proj.velocity.X * 0.9, -proj.velocity.Y * 0.9);
        }
        sparkle(npc.Center.X, npc.Center.Y, Color.new(255, 235, 220, 0), 1.15, 0, 0, 14);
    }
    Tick(proj, age) {
        const idx = Math.round(proj.ai.get_Item(0)) & 1;
        this.setVel(proj, proj.velocity.X * 0.996, Math.min(13, proj.velocity.Y + 0.14));
        proj.rotation += idx ? -0.22 : 0.22;
        light(proj.Center.X, proj.Center.Y, 0.8, 0.35, 0.45);
        if (age % 3 === 0) dust(proj.Center.X, proj.Center.Y, idx ? 63 : 60, 0, 0, 0.95, true);
    }
    PreDraw(proj) {
        try {
            drawGlow(proj.Center.X, proj.Center.Y, 20, glow(255, 130, 140, 0.42));
            this.drawSelf(proj, Color.new(255, 255, 255, 255), proj.rotation, 1.08);
        } catch (_) { }
        return false;
    }
}

// 7-Color Prismatic Starburst Orbs (Heavy) — spiral outward then converge & explode with AoE!
export class ReimuFantasyOrb extends KitProj {
    Size = 22; Pierce = 1; Life = 150;
    Tick(proj, age) {
        const c = proj.Center;
        const ci = Math.abs(Math.round(proj.ai.get_Item(0))) % PRISM_RGB.length;
        const [r, g, b] = PRISM_RGB[ci];
        if (age <= 14) {
            // Brief graceful spiral bloom before locking onto targets
            const a = Math.atan2(proj.velocity.Y, proj.velocity.X) + 0.11;
            const sp = Math.hypot(proj.velocity.X, proj.velocity.Y) * 1.02;
            this.setVel(proj, Math.cos(a) * sp, Math.sin(a) * sp);
        } else {
            const target = nearestTo(c.X, c.Y, 820);
            if (target) this.homeOn(proj, target, 14.5, 0.12);
        }
        proj.rotation = age * 0.12;
        light(c.X, c.Y, r / 255 * 0.9, g / 255 * 0.9, b / 255 * 0.9);
        if (age % 2 === 0) {
            dust(c.X, c.Y, age % 4 === 0 ? 242 : 228, -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 1.05, true);
            sparkle(c.X, c.Y, Color.new(r, g, b, 0), 0.82, -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, 16);
        }
    }
    OnKill(proj) {
        const c = proj.Center;
        const ci = Math.abs(Math.round(proj.ai.get_Item(0))) % PRISM_RGB.length;
        const [r, g, b] = PRISM_RGB[ci];
        if (proj.owner === Main.myPlayer) {
            strikeCircle(proj, c.X, c.Y, 72, Math.round(proj.damage * 0.55), 3, null, null, 0, true);
        }
        sparkle(c.X, c.Y, Color.new(r, g, b, 0), 1.35, 0, 0, 18);
    }
    PreDraw(proj) {
        try {
            const ci = Math.abs(Math.round(proj.ai.get_Item(0))) % PRISM_RGB.length;
            const [r, g, b] = PRISM_RGB[ci];
            const c = proj.Center;
            drawGlow(c.X, c.Y, 26, glow(r, g, b, 0.62));
            this.drawSelf(proj, Color.new(Math.min(255, r + 60), Math.min(255, g + 60), Math.min(255, b + 60), 255), proj.rotation, 1.12);
        } catch (_) { }
        return false;
    }
}
