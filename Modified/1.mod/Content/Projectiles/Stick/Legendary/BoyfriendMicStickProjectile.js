import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState, NewProjectileRaw } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, Meter, sound, dust, light, buff, strikeCircle, now } from './../../../Sticks/StickKit.js';
import { drawGlow, drawFX, fxTexture, glow, sparkle, shake } from './../../../Sticks/StickFX.js';
import { nearestTo, hostileProjectiles } from './../../../Sticks/StickTarget.js';

const { Main } = Terraria;
const { Color, Vector2 } = Modules;
const { SoundID } = Terraria.ID;

// 4 neon beat lane palettes (Left=violet, Down=cyan, Up=mint, Right=coral)
const NOTE_RGB = [
    [212, 132, 255],
    [82, 240, 255],
    [104, 255, 168],
    [255, 108, 138],
];
const NOTE_DUST = [242, 172, 107, 60];

const feverMeter = new Meter(16, 220, 35); // Builds Fever -> up to +40% dmg & empowered Bass Drops
const beatCounter = new Map();             // player.whoAmI -> beat index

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

export class BoyfriendMicStickProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    TapDPS = 200;
    BaseKnockback = 5.5;
    SizeScale = 1.08;
    Bend = 0;
    StabTime = 12;
    SwingTime = 15;
    WideTime = 24;
    HeavyTime = 38;
    StabRecovery = 5;
    SwingRecovery = 6;
    WideRecovery = 9;
    HeavyRecovery = 12;
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.9;
    SpinDPSMult = 1.1;
    HeavyHitFrom = 0.38;
    Colors = [[50, 225, 255], [215, 110, 255], [255, 108, 138]];

    damageBonus(player) {
        return 1 + feverMeter.frac(player) * 0.40;
    }

    // Mic-Drop pose during Heavy: hold mic overhead on wind-up, then slam straight down on the Bass Drop!
    attackPose(proj, player, state, t, aim, dir) {
        if (state !== StickState.HeavySwing) return null;
        if (t < 0.38) {
            const k = t / 0.38;
            const raise = -Math.PI * 0.5 - dir * 0.35 * (1 - k);
            return { a: raise, d: 6 + k * 14, s: 1.08 + k * 0.14 };
        }
        const k = Math.min(1, (t - 0.38) / 0.22);
        const slam = -Math.PI * 0.5 + dir * (Math.PI * 0.92) * (k * k);
        return { a: slam, d: 18 - k * 8, s: 1.22 };
    }

    SignatureHit(proj, player) {
        feverMeter.add(player, 1);
    }

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj), c = player.Center;
        const pid = player.whoAmI;

        // Tap combo: 4-Beat Cadence! Beats 1-3 fire crisp melodic notes; Beat 4 unleashes a piercing Sub-Bass Pulse!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prev, t, 0.36) && this.once(proj, 'tapNote')) {
            const beat = (beatCounter.get(pid) || 0) + 1;
            beatCounter.set(pid, beat);
            const lane = (beat - 1) & 3;
            const pitch = [-0.22, -0.05, 0.14, 0.32][lane];
            const isFourth = (beat % 4) === 0;
            feverMeter.add(player, isFourth ? 2 : 1);

            if (isFourth) {
                // 4th Beat Drop: giant piercing Sub-Bass Equalizer Ring (mode 3)!
                shootRaw(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(aim) * 13.5, Math.sin(aim) * 13.5,
                    this.shareDamage(proj, state, 0.72), 5.5, lane, 3, 0);
                sound(SoundID.Item14, tip.X, tip.Y, 0.55, 0.28);
                sound(SoundID.Item26, tip.X, tip.Y, 0.8, 0.35);
                shake(proj, 3.5, 8, aim);
            } else {
                shootRaw(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(aim) * 12.2, Math.sin(aim) * 12.2,
                    this.shareDamage(proj, state, 0.44), 2.8, lane, 0, 0);
                sound(SoundID.Item26, tip.X, tip.Y, 0.62, pitch);
            }
        }

        // Wide swing: Stereo Soundwave Wall — wide sweeping acoustic barrier that knocks back foes AND shatters hostile projectiles!
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.40) && this.once(proj, 'soundWall')) {
            feverMeter.add(player, 2);
            shootRaw(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(aim) * 10.5, Math.sin(aim) * 10.5,
                this.shareDamage(proj, state, 0.85), 7.5, (beatCounter.get(pid) || 0) & 3, 1, aim);
            // Stereo flanking harmonics
            for (const side of [-1, 1]) {
                const a = aim + side * 0.26;
                shootRaw(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(a) * 11.5, Math.sin(a) * 11.5,
                    this.shareDamage(proj, state, 0.32), 3, side < 0 ? 0 : 3, 0, 0);
            }
            sound(SoundID.Item26, tip.X, tip.Y, 0.85, 0.15);
            sound(SoundID.Item4, tip.X, tip.Y, 0.6, 0.22);
            shake(proj, 4.0, 9, aim);
        }

        // Heavy swing: MIC DROP — massive real AoE Bass Drop Shockwave + 4 Bouncing Resonance Bass Orbs!
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.46) && this.once(proj, 'bassDrop')) {
            const feverFrac = feverMeter.frac(player);
            const dropX = c.X + Math.cos(aim) * 42;
            const dropY = c.Y + Math.sin(aim) * 32;
            const radius = 190 + feverFrac * 70;
            // Real AoE Bass Drop impact!
            strikeCircle(proj, dropX, dropY, radius, this.shareDamage(proj, state, 0.95 + feverFrac * 0.35), 8.5,
                null, (npc) => buff(npc, 31, 180), 0, true);
            // Shatter hostile projectiles in the bass drop shockwave
            for (const hi of hostileProjectiles(0)) {
                const hp = Main.projectile[hi];
                if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                const d = Math.hypot(hp.Center.X - dropX, hp.Center.Y - dropY);
                if (d <= radius && hp.damage < 140) {
                    hp.Kill();
                    sparkle(hp.Center.X, hp.Center.Y, Color.new(82, 240, 255, 0), 0.9, 0, 0, 12);
                }
            }
            // Launch 4 bouncing Beat-Drop Chord Orbs (mode 2) that pulse AoE rings every 16 ticks!
            const orbs = feverFrac >= 0.75 ? 6 : 4;
            for (let i = 0; i < orbs; i++) {
                const a = aim + ((i - (orbs - 1) * 0.5) * 0.42);
                shootRaw(proj, 'FnfSoundNote', dropX, dropY, Math.cos(a) * 9.5, Math.sin(a) * 9.5 - 2.5,
                    this.shareDamage(proj, state, 0.40), 4.5, i & 3, 2, 0);
            }
            for (let i = 0; i < 24; i++) {
                const a = (i * Math.PI * 2) / 24;
                dust(dropX, dropY, NOTE_DUST[i & 3], Math.cos(a) * 7.2, Math.sin(a) * 7.2, 1.45, true);
            }
            shake(proj, 9.0, 18, Math.PI * 0.5);
            sound(SoundID.Item14, dropX, dropY, 0.95, -0.25);
            sound(SoundID.Item26, dropX, dropY, 0.95, 0.32);
            light(dropX, dropY, 0.35, 0.95, 1.0);
        }
    }

    SignatureSpin(proj, player, ticks) {
        // Twirl: Turntable Scratch Aura — 15-tick BPM radial beat pulse damaging foes & clearing bullets!
        const c = player.Center;
        if (ticks > 0 && ticks % 15 === 0) {
            const lane = (Math.floor(ticks / 15)) & 3;
            const [r, g, b] = NOTE_RGB[lane];
            feverMeter.add(player, 1);
            // Beat shockwave ring around player
            strikeCircle(proj, c.X, c.Y, 148, this.shareDamage(proj, StickState.Spin, 0.48), 5, null, null, 0, true);
            for (const hi of hostileProjectiles(0)) {
                const hp = Main.projectile[hi];
                if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                if (Math.hypot(hp.Center.X - c.X, hp.Center.Y - c.Y) <= 130 && hp.damage < 120) {
                    hp.Kill();
                    sparkle(hp.Center.X, hp.Center.Y, Color.new(r, g, b, 0), 0.85, 0, 0, 10);
                }
            }
            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2;
                dust(c.X + Math.cos(a) * 90, c.Y + Math.sin(a) * 90, NOTE_DUST[lane], Math.cos(a) * 3.2, Math.sin(a) * 3.2, 1.15, true);
            }
            // Off-beat syncopated note at nearest foe
            const target = nearestTo(c.X, c.Y, 560);
            if (target) {
                const a = Math.atan2(target.Center.Y - c.Y, target.Center.X - c.X);
                shootRaw(proj, 'FnfSoundNote', c.X + Math.cos(a) * 30, c.Y + Math.sin(a) * 30,
                    Math.cos(a) * 12, Math.sin(a) * 12, this.shareDamage(proj, StickState.Spin, 0.34), 2.5, lane, 0, 0);
            }
            sound(SoundID.Item26, c.X, c.Y, 0.5, [-0.15, 0.0, 0.15, 0.3][lane]);
        }
    }

    drawFront(proj, player, state) {
        try {
            const c = player.Center;
            const frac = feverMeter.frac(player);
            const ring = fxTexture('Ring');
            const beatPulse = 1 - ((now() % 15) / 15);
            // Turntable pulse ring while spinning
            if (state === StickState.Spin && ring) {
                const lane = Math.floor(now() / 15) & 3;
                const [r, g, b] = NOTE_RGB[lane];
                const sc = (0.28 + (1 - beatPulse) * 0.92);
                drawFX(ring, c.X, c.Y, glow(r, g, b, 0.55 * beatPulse), now() * 0.06, ring.Width / 2, ring.Height / 2, sc, sc);
            }
            // Subtle 4-bar Rhythm Fever glow orbs arcing over the player's head
            if (frac > 0.05) {
                for (let i = 0; i < 4; i++) {
                    const active = frac >= (i + 1) * 0.25 - 0.18;
                    if (!active) continue;
                    const [r, g, b] = NOTE_RGB[i];
                    const ox = c.X + (i - 1.5) * 14;
                    const oy = c.Y - 40 - beatPulse * (3 + (i % 2) * 3);
                    drawGlow(ox, oy, 9 + frac * 5, glow(r, g, b, 0.65));
                }
            }
        } catch (_) { }
    }
}

// Multi-mode Rhythm Projectile:
// mode 0 = Melodic Homing Note | mode 1 = Stereo Soundwave Wall (destroys projectiles!) |
// mode 2 = Bouncing Bass-Drop Chord Orb (AoE pulse every 16t!) | mode 3 = 4th-Beat Sub-Bass Ring!
export class FnfSoundNote extends KitProj {
    Size = 22;
    Pierce = 3;
    Life = 115;
    Cooldown = 10;

    Init(proj) {
        const mode = Math.round(proj.ai.get_Item(1));
        if (mode === 1) {
            proj.penetrate = 8;
            proj.timeLeft = 65;
            proj.tileCollide = false;
            proj.width = proj.height = 56;
        } else if (mode === 2) {
            proj.penetrate = 5;
            proj.timeLeft = 105;
            proj.tileCollide = true;
            proj.width = proj.height = 28;
        } else if (mode === 3) {
            proj.penetrate = 6;
            proj.timeLeft = 58;
            proj.tileCollide = false;
            proj.width = proj.height = 42;
        } else {
            proj.penetrate = 2;
        }
    }

    OnTileCollide(proj, oldVel) {
        const mode = Math.round(proj.ai.get_Item(1));
        if (mode === 2) {
            // Bouncing Bass-Drop Orb rebounds cleanly off floor/walls!
            const vx = proj.velocity.X !== oldVel.X ? -oldVel.X * 0.92 : proj.velocity.X;
            const vy = proj.velocity.Y !== oldVel.Y ? -oldVel.Y * 0.88 : proj.velocity.Y;
            this.setVel(proj, vx, vy);
            sound(SoundID.Item26, proj.Center.X, proj.Center.Y, 0.45, 0.25);
            return false;
        }
        return true;
    }

    Tick(proj, age) {
        const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
        const mode = Math.round(proj.ai.get_Item(1));
        const c = proj.Center;
        const [r, g, b] = NOTE_RGB[lane];

        if (mode === 0) {
            // Crisp melodic note with smart homing
            const target = nearestTo(c.X, c.Y, 540);
            if (target && age > 4) this.homeOn(proj, target, 12.2, 0.095);
            proj.rotation = Math.sin(age * 0.24) * 0.28;
        } else if (mode === 1) {
            // Stereo Soundwave Wall: destroys hostile projectiles in its path & hits broad cone!
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            if (proj.owner === Main.myPlayer && age % 2 === 0) {
                for (const hi of hostileProjectiles(0)) {
                    const hp = Main.projectile[hi];
                    if (!hp || !hp.active || !hp.hostile || hp.friendly) continue;
                    if (Math.hypot(hp.Center.X - c.X, hp.Center.Y - c.Y) <= 58 && hp.damage < 140) {
                        hp.Kill();
                        sparkle(hp.Center.X, hp.Center.Y, Color.new(r, g, b, 0), 0.95, 0, 0, 12);
                    }
                }
            }
            if (age % 3 === 0) {
                const perp = proj.rotation + Math.PI * 0.5;
                const off = (Math.random() - 0.5) * 68;
                dust(c.X + Math.cos(perp) * off, c.Y + Math.sin(perp) * off, NOTE_DUST[(lane + age) & 3], 0, 0, 1.15, true);
            }
        } else if (mode === 2) {
            // Bouncing Bass-Drop Chord Orb: light gravity + periodic rhythmic AoE pulse every 16 ticks!
            this.setVel(proj, proj.velocity.X * 0.992, Math.min(12, proj.velocity.Y + 0.26));
            proj.rotation = age * 0.14;
            if (age > 0 && age % 16 === 0 && proj.owner === Main.myPlayer) {
                strikeCircle(proj, c.X, c.Y, 86, Math.round(proj.damage * 0.65), 4, null, null, 0, true);
                sound(SoundID.Item26, c.X, c.Y, 0.42, [-0.15, 0.0, 0.18, 0.34][lane]);
                for (let i = 0; i < 8; i++) {
                    const a = (i / 8) * Math.PI * 2;
                    dust(c.X, c.Y, NOTE_DUST[lane], Math.cos(a) * 4.2, Math.sin(a) * 4.2, 1.05, true);
                }
            }
        } else if (mode === 3) {
            // 4th-Beat Sub-Bass Piercing Wave: accelerates slightly & emits sonic rings!
            this.setVel(proj, proj.velocity.X * 1.012, proj.velocity.Y * 1.012);
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        }

        light(c.X, c.Y, r / 255 * 0.9, g / 255 * 0.9, b / 255 * 0.9);
        if (age % 3 === 0) {
            dust(c.X, c.Y, NOTE_DUST[lane], -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, 0.95, true);
            sparkle(c.X, c.Y, Color.new(r, g, b, 0), 0.7, -proj.velocity.X * 0.06, -proj.velocity.Y * 0.06, 12);
        }
    }

    OnKill(proj) {
        const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
        const c = proj.Center;
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI * 2) / 8;
            dust(c.X, c.Y, NOTE_DUST[lane], Math.cos(a) * 3.2, Math.sin(a) * 3.2, 1.1, true);
        }
    }

    PreDraw(proj) {
        try {
            const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
            const mode = Math.round(proj.ai.get_Item(1));
            const [r, g, b] = NOTE_RGB[lane];
            const c = proj.Center;
            const ring = fxTexture('Ring');
            const slash = fxTexture('VfxSlash');

            if (mode === 1) {
                // Stereo Soundwave Wall: sweeping neon crescent arc + 4 colored equalizer pulses!
                drawGlow(c.X, c.Y, 36, glow(r, g, b, 0.55));
                if (slash) {
                    const sRot = proj.rotation + Math.PI * 0.5;
                    drawFX(slash, c.X, c.Y, glow(82, 240, 255, 0.85), sRot, slash.Width / 2, slash.Height / 2, 0.56, 0.56);
                    drawFX(slash, c.X, c.Y, glow(212, 132, 255, 0.75), sRot, slash.Width / 2, slash.Height / 2, 0.44, 0.44);
                }
                this.drawSelf(proj, Color.new(255, 255, 255, 255), 0, 1.25);
            } else if (mode === 2) {
                // Bouncing Bass-Drop Chord Orb: pulsing bass speaker ring!
                const beat = 1 - ((Number(proj.timeLeft) % 16) / 16);
                drawGlow(c.X, c.Y, 26 + beat * 12, glow(r, g, b, 0.65));
                if (ring) {
                    const sc = 0.22 + beat * 0.55;
                    drawFX(ring, c.X, c.Y, glow(r, g, b, 0.7 * (1 - beat * 0.5)), proj.timeLeft * 0.12, ring.Width / 2, ring.Height / 2, sc, sc);
                }
                this.drawSelf(proj, Color.new(r, g, b, 255), proj.rotation, 1.22);
            } else if (mode === 3) {
                // 4th-Beat Sub-Bass Piercing Ring!
                drawGlow(c.X, c.Y, 30, glow(r, g, b, 0.65));
                if (ring) {
                    drawFX(ring, c.X, c.Y, glow(r, g, b, 0.85), proj.rotation, ring.Width / 2, ring.Height / 2, 0.22, 0.52);
                    drawFX(ring, c.X, c.Y, glow(255, 255, 255, 0.6), proj.rotation, ring.Width / 2, ring.Height / 2, 0.14, 0.36);
                }
                this.drawSelf(proj, Color.new(255, 248, 255, 255), 0, 1.18);
            } else {
                drawGlow(c.X, c.Y, 20, glow(r, g, b, 0.55));
                if (ring) {
                    drawFX(ring, c.X, c.Y, glow(r, g, b, 0.35), proj.timeLeft * 0.1, ring.Width / 2, ring.Height / 2, 0.18, 0.18);
                }
                this.drawSelf(proj, Color.new(r, g, b, 255), proj.rotation, 1.05);
            }
        } catch (_) { }
        return false;
    }
}
