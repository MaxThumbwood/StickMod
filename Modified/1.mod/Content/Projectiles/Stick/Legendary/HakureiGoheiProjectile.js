import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light, strikeCircle } from './../../../Sticks/StickKit.js';
import { drawGlow, glow, sparkle } from './../../../Sticks/StickFX.js';
import { nearestTo } from './../../../Sticks/StickTarget.js';

const { Main } = Terraria;
const { Vector2, Color } = Modules;
const { SoundID } = Terraria.ID;

export class HakureiGoheiProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/HakureiGoheiProjectile'; }
    TapDPS = 110; BaseKnockback = 4; SizeScale = 1; Bend = 0;
    StabTime = 14; SwingTime = 18; WideTime = 28; HeavyTime = 42;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    WideDPSMult = 1.2; HeavyDPSMult = 1.6;
    Colors = [[160, 25, 45], [245, 65, 85], [255, 240, 215]];

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj), c = player.Center;
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prev, t, 0.4) && this.once(proj, 'ofuda')) {
            for (const offset of [-0.15, 0.15]) {
                const a = aim + offset;
                this.shoot(proj, 'ReimuOfuda', tip.X, tip.Y, Math.cos(a) * 9, Math.sin(a) * 9, this.shareDamage(proj, state, 0.23), 2);
            }
            sound(SoundID.Item9, tip.X, tip.Y, 0.45, 0.25);
        }
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.45) && this.once(proj, 'seal')) {
            this.shoot(proj, 'ReimuBarrier', c.X, c.Y, 0, 0, this.shareDamage(proj, state, 0.18), 2);
            sound(SoundID.Item4, c.X, c.Y, 0.6, 0.1);
        }
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.4) && this.once(proj, 'fantasy')) {
            for (let i = 0; i < 6; i++) {
                const a = aim + i * Math.PI * 2 / 6;
                this.shoot(proj, 'ReimuFantasyOrb', c.X + Math.cos(a) * 36, c.Y + Math.sin(a) * 36,
                    Math.cos(a) * 5, Math.sin(a) * 5, this.shareDamage(proj, state, 0.14), 3);
            }
            sound(SoundID.Item4, c.X, c.Y, 0.9, -0.2);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (!this.once(proj, 'yin-yang')) return;
        const c = player.Center;
        for (let i = 0; i < 2; i++)
            this.shoot(proj, 'ReimuYinYang', c.X, c.Y, 0, 0, this.shareDamage(proj, StickState.Spin, 0.6), 2, proj.whoAmI, i);
        sound(SoundID.Item9, c.X, c.Y, 0.6, -0.1);
    }
}

export class ReimuOfuda extends KitProj {
    Size = 14; Pierce = 1; Life = 100;
    Tick(proj, age) {
        const c = proj.Center, target = nearestTo(c.X, c.Y, 600);
        if (target) this.homeOn(proj, target, 10, 0.08);
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X) + Math.PI / 2;
        light(c.X, c.Y, 0.65, 0.2, 0.25);
        if (age % 3 === 0) {
            dust(c.X, c.Y, age % 6 === 0 ? 60 : 228, -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 0.8);
            sparkle(c.X, c.Y, Color.new(255, 130, 130, 0), 0.55, -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, 14);
        }
    }
    PreDraw(proj) {
        try {
            drawGlow(proj.Center.X, proj.Center.Y, 13, glow(255, 85, 95, 0.35));
            this.drawSelf(proj, Color.new(255, 255, 255, 255));
        } catch (e) { }
        return false;
    }
}

const barrierHits = new Map();
export class ReimuBarrier extends KitProj {
    Size = 8; Friendly = false; Life = 120;
    Init(proj) { barrierHits.set(proj.whoAmI, new Map()); }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const c = player.Center;
        this.moveTo(proj, c.X, c.Y);
        this.setVel(proj, 0, 0);
        if (proj.owner === Main.myPlayer) strikeCircle(proj, c.X, c.Y, 72, proj.damage, 2, barrierHits.get(proj.whoAmI), null, 30, false);
        proj.rotation = age * 0.012;
        if (age % 5 === 0) {
            const a = Math.random() * Math.PI * 2;
            dust(c.X + Math.cos(a) * 70, c.Y + Math.sin(a) * 70, 60, -Math.sin(a) * 1.2, Math.cos(a) * 1.2, 0.85);
        }
    }
    OnKill(proj) { barrierHits.delete(proj.whoAmI); }
    PreDraw(proj) { try { this.drawSelf(proj, Color.new(255, 255, 255, 220), proj.rotation, 1.12); } catch (e) { } return false; }
}

export class ReimuYinYang extends KitProj {
    Size = 25; Pierce = -1; Life = 180; Cooldown = 20;
    Tick(proj, age, index) {
        const player = this.owner(proj), sourceIndex = Math.round(proj.ai.get_Item(0));
        const source = sourceIndex >= 0 && sourceIndex < Main.maxProjectiles ? Main.projectile[sourceIndex] : null;
        if (!player || !player.active || player.dead || !source || !source.active || source.owner !== proj.owner ||
            source.type !== ModProjectile.getTypeByName('HakureiGoheiProjectile') || source.ai.get_Item(0) !== StickState.Spin) {
            proj.Kill(); return;
        }
        const c = player.Center, a = age * 0.09 + index * Math.PI;
        this.moveTo(proj, c.X + Math.cos(a) * 60, c.Y + Math.sin(a) * 45);
        this.setVel(proj, 0, 0);
        proj.rotation = age * 0.06;
        proj.timeLeft = 2;
        if (age % 3 === 0) dust(proj.Center.X, proj.Center.Y, index ? 63 : 60, 0, 0, 0.85);
    }
    PreDraw(proj) {
        try {
            drawGlow(proj.Center.X, proj.Center.Y, 16, glow(255, 130, 140, 0.35));
            this.drawSelf(proj, Color.new(255, 255, 255, 255));
        } catch (e) { }
        return false;
    }
}

export class ReimuFantasyOrb extends KitProj {
    Size = 20; Pierce = 1; Life = 150;
    Tick(proj, age) {
        const c = proj.Center, target = nearestTo(c.X, c.Y, 720);
        if (target && age > 6) this.homeOn(proj, target, 11, 0.08);
        proj.rotation = age * 0.08;
        light(c.X, c.Y, 0.85, 0.55, 0.75);
        if (age % 2 === 0) {
            dust(c.X, c.Y, age % 4 === 0 ? 242 : 228, -proj.velocity.X * 0.15, -proj.velocity.Y * 0.15, 1.0);
            sparkle(c.X, c.Y, Color.new(255, 210, 155, 0), 0.75, -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 18);
        }
    }
    PreDraw(proj) {
        try {
            drawGlow(proj.Center.X, proj.Center.Y, 22, glow(255, 175, 215, 0.52));
            this.drawSelf(proj, Color.new(255, 255, 255, 255));
        } catch (e) { }
        return false;
    }
}
