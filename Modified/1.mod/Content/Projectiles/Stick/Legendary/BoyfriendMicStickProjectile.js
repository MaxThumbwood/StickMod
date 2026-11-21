import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, KitProj, sound, dust, light } from './../../../Sticks/StickKit.js';
import { drawGlow, drawFX, fxTexture, glow, sparkle } from './../../../Sticks/StickFX.js';
import { nearestTo } from './../../../Sticks/StickTarget.js';

const { Color } = Modules;
const { SoundID } = Terraria.ID;

// 4 FNF note lane palettes (Left=violet, Down=cyan, Up=mint, Right=coral)
const NOTE_RGB = [
    [212, 132, 255],
    [82, 240, 255],
    [104, 255, 168],
    [255, 108, 138],
];
// Verified numeric dust IDs
const NOTE_DUST = [242, 172, 107, 60];

let noteCycle = 0;

export class BoyfriendMicStickProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    TapDPS = 185;
    BaseKnockback = 5;
    SizeScale = 1.05;
    Bend = 0;
    StabTime = 12;
    SwingTime = 15;
    WideTime = 24;
    HeavyTime = 36;
    StabRecovery = 5;
    SwingRecovery = 6;
    WideRecovery = 10;
    HeavyRecovery = 14;
    WideDPSMult = 1.25;
    HeavyDPSMult = 1.75;
    Colors = [[50, 225, 255], [215, 110, 255], [255, 245, 255]];

    Signature(proj, player, state, t, prev) {
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj), c = player.Center;

        // Tap combo: rhythmic Beep / Boop / Bap homing neon notes!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prev, t, 0.38) && this.once(proj, 'tapNote')) {
            const lane = (noteCycle++) & 3;
            const pitch = [-0.2, -0.05, 0.12, 0.28][lane];
            this.shoot(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(aim) * 11, Math.sin(aim) * 11,
                this.shareDamage(proj, state, 0.42), 2.5, lane, 0);
            sound(SoundID.Item26, tip.X, tip.Y, 0.65, pitch);
        }

        // Wide swing: Four-Note Chord fan (Left, Down, Up, Right simultaneously!)
        if (state === StickState.WideSwing && this.crossed(prev, t, 0.42) && this.once(proj, 'chord')) {
            for (let lane = 0; lane < 4; lane++) {
                const a = aim + (lane - 1.5) * 0.19;
                this.shoot(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(a) * 12, Math.sin(a) * 12,
                    this.shareDamage(proj, state, 0.28), 3.5, lane, 1);
            }
            sound(SoundID.Item26, tip.X, tip.Y, 0.85, 0.15);
            sound(SoundID.Item4, tip.X, tip.Y, 0.55, 0.3);
        }

        // Heavy swing: Drop the Mic — bass-drop shockwave + 8-note neon chorus burst!
        if (state === StickState.HeavySwing && this.crossed(prev, t, 0.45) && this.once(proj, 'bassDrop')) {
            for (let i = 0; i < 8; i++) {
                const a = aim + (i * Math.PI * 2) / 8;
                const lane = i & 3;
                this.shoot(proj, 'FnfSoundNote', tip.X, tip.Y, Math.cos(a) * 9.5, Math.sin(a) * 9.5,
                    this.shareDamage(proj, state, 0.26), 4.5, lane, 2);
            }
            for (let i = 0; i < 18; i++) {
                const a = (i * Math.PI * 2) / 18;
                dust(tip.X, tip.Y, NOTE_DUST[i & 3], Math.cos(a) * 5.2, Math.sin(a) * 5.2, 1.35, true);
            }
            sound(SoundID.Item14, tip.X, tip.Y, 0.85, -0.2);
            sound(SoundID.Item26, tip.X, tip.Y, 0.9, 0.35);
            light(c.X, c.Y, 0.3, 0.9, 1.0);
        }
    }

    SignatureSpin(proj, player, ticks) {
        // Twirl: Freestyle Solo — fires rhythmic notes every 10 ticks while spinning!
        if (ticks % 10 === 0) {
            const c = player.Center;
            const lane = (Math.floor(ticks / 10)) & 3;
            const target = nearestTo(c.X, c.Y, 540);
            const a = target ? Math.atan2(target.Center.Y - c.Y, target.Center.X - c.X) : (ticks * 0.25);
            this.shoot(proj, 'FnfSoundNote', c.X + Math.cos(a) * 28, c.Y + Math.sin(a) * 28,
                Math.cos(a) * 10.5, Math.sin(a) * 10.5, this.shareDamage(proj, StickState.Spin, 0.36), 2.5, lane, 0);
            sound(SoundID.Item26, c.X, c.Y, 0.45, [-0.15, 0.0, 0.15, 0.3][lane]);
        }
    }
}

export class FnfSoundNote extends KitProj {
    Size = 20;
    Pierce = 2;
    Life = 110;
    Cooldown = 12;

    Tick(proj, age) {
        const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
        const mode = Math.round(proj.ai.get_Item(1));
        const c = proj.Center;
        const target = nearestTo(c.X, c.Y, mode === 2 ? 680 : 520);
        if (target && age > (mode === 2 ? 8 : 4)) {
            this.homeOn(proj, target, mode === 2 ? 12.5 : 11, 0.085);
        }
        proj.rotation = Math.sin(age * 0.22) * 0.28;
        const [r, g, b] = NOTE_RGB[lane];
        light(c.X, c.Y, r / 255 * 0.85, g / 255 * 0.85, b / 255 * 0.85);
        if (age % 3 === 0) {
            dust(c.X, c.Y, NOTE_DUST[lane], -proj.velocity.X * 0.12, -proj.velocity.Y * 0.12, 0.95, true);
            sparkle(c.X, c.Y, Color.new(r, g, b, 0), 0.65, -proj.velocity.X * 0.08, -proj.velocity.Y * 0.08, 14);
        }
    }

    OnKill(proj) {
        const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
        const c = proj.Center;
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI * 2) / 8;
            dust(c.X, c.Y, NOTE_DUST[lane], Math.cos(a) * 3.0, Math.sin(a) * 3.0, 1.1, true);
        }
    }

    PreDraw(proj) {
        try {
            const lane = Math.max(0, Math.min(3, Math.round(proj.ai.get_Item(0))));
            const [r, g, b] = NOTE_RGB[lane];
            const c = proj.Center;
            drawGlow(c.X, c.Y, 20, glow(r, g, b, 0.55));
            const ring = fxTexture('Ring');
            if (ring) {
                drawFX(ring, c.X, c.Y, glow(r, g, b, 0.35), proj.timeLeft * 0.1, ring.Width / 2, ring.Height / 2, 0.18, 0.18);
            }
            this.drawSelf(proj, Color.new(r, g, b, 255), proj.rotation, 1.05);
        } catch (_) { }
        return false;
    }
}
