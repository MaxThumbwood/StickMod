import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState, easeInOut } from './../../../Sticks/StickProjectile.js';
import { KitStick, sound, dust } from './../../../Sticks/StickKit.js';
import { spawnFlash, spawnBlast, shake } from './../../../Sticks/StickFX.js';
import { smooth, seg } from './../../../Sticks/StickMoves.js';
import { monkeyMode, monkeySize, triggerMonkeySize } from './../../../MonkeyKing/MonkeyMode.js';
import { commandMonkeyHeavy, recallMonkeyClones, recordMonkeyLightPose } from './../../../MonkeyKing/MonkeyClones.js';
import { castMonkeyElement, tickMonkeyElementSpin } from './../../../MonkeyKing/MonkeyElements.js';

const { Main } = Terraria, { Rand } = Modules, { SoundID } = Terraria.ID;

// Ruyi Jingu Bang (Monkey King Staff) - Three distinct combat modes:
//   Mode 0 (Clone): Grounded player clones with synced combo, wide cleave, and heavy flank/jump-slam
//   Mode 1 (Size):  Dynamic Wukong mid-swing pillar elongation + Titan Pillar ground-slam shockwave
//   Mode 2 (Element): Water Drills, Charged Wind Cyclone, Shattering Frost Lances/Spikes, & Somersault Cloud/Lightning
export class MonkeyKingStaffProjectile extends KitStick {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }

    TapDPS = 220; BaseKnockback = 7; SizeScale = 1.15; Bend = 0; WideBend = 0;
    StabTime = 12; SwingTime = 17; WideTime = 29; HeavyTime = 34;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 13; HeavyRecovery = 18;
    WideDPSMult = 1.25; HeavyDPSMult = 1.55; WideArc = 3.8; HeavyArc = 4.4;
    WideScale = 1.08; HeavyScale = 1.12; SpinSpeed = 0.34;
    Colors = [[210, 150, 45], [255, 210, 95], [150, 35, 30]];

    sizeMult(proj) {
        return proj.owner === Main.myPlayer && monkeyMode() === 1 ? monkeySize() : 1;
    }

    timeMult(proj) {
        if (proj.owner !== Main.myPlayer || monkeyMode() !== 1) return 1;
        const state = proj.ai.get_Item(0);
        if (state === StickState.Stab || state === StickState.Swing) return 0.78; // nimble rapid combo flurry
        if (state === StickState.WideSwing) return 1.08;
        if (state === StickState.HeavySwing) return 1.25;
        return 1;
    }

    damageBonus(player, state) {
        if (player.whoAmI !== Main.myPlayer || monkeyMode() !== 1) return 1;
        const surge = monkeySize() > 1.1 ? 1.12 : 1.0;
        if (state === StickState.Stab || state === StickState.Swing) return 1.15 * surge;
        if (state === StickState.Spin) return 1.25 * surge;
        if (state === StickState.WideSwing) return 1.45 * surge;
        if (state === StickState.HeavySwing) return 1.85 * surge;
        return 1;
    }

    spinPose(proj, player, ticks, dir) {
        if (proj.owner !== Main.myPlayer || monkeyMode() !== 1) return null;
        const grow = 1.0 + 0.65 * Math.min(1, ticks / 36);
        const turnTicks = Math.round((Math.PI * 2) / this.SpinSpeed);
        const inFront = Math.floor((ticks - 1) / turnTicks) % 2 === 0;
        const phase = ticks * this.SpinSpeed;
        const ox = (inFront ? 1 : -1) * dir * this.TwirlDepthOffset;
        const oy = -Math.abs(Math.sin(phase / 2)) * this.TwirlBob;
        const angle = proj.rotation + dir * this.SpinSpeed;
        return {
            a: angle,
            d: (this.GripBack - this.StickLength * this.SpinPivot) * grow,
            s: grow,
            ox, oy,
            back: !inFront,
        };
    }

    attackPose(proj, player, state, t, aim, dir) {
        const isSizeMode = proj.owner === Main.myPlayer && monkeyMode() === 1;

        if (isSizeMode) {
            // Dynamic Wukong mid-swing growth!
            if (state === StickState.Stab) {
                const m = this.stabMotion(t);
                return { a: aim, d: -10 + m * 38, s: 0.78 + 0.47 * m };
            }
            if (state === StickState.Swing) {
                const e = easeInOut(t);
                const arc = this.SwingArc;
                const s = 0.85 + 0.37 * Math.sin(Math.PI * t);
                return { a: aim - dir * arc * 0.5 + dir * arc * e, d: -4, s };
            }
            if (state === StickState.WideSwing) {
                const e = easeInOut(t);
                const arc = this.WideArc;
                const grow = Math.sin(Math.PI * Math.min(1, t * 1.1));
                const s = 1.0 + 1.15 * grow; // elongates to 2.15x mid-sweep
                return { a: aim - dir * arc * 0.5 + dir * arc * e, d: -4 + grow * 6, s };
            }
            if (state === StickState.HeavySwing) {
                const arc = smooth(seg(t, 0.16, 0.74));
                const grow = smooth(seg(t, 0.12, 0.68));
                const s = 0.95 + 1.55 * grow; // elongates to 2.5x Giant Titan Pillar on slam!
                return { a: aim - dir * 1.7 + dir * 3.4 * arc, d: -6 + Math.sin(Math.PI * t) * 12, s };
            }
        }

        if (state !== StickState.HeavySwing) return null;
        const arc = smooth(seg(t, 0.2, 0.76));
        return { a: aim - dir * 1.65 + dir * 3.3 * arc, d: -6 + Math.sin(Math.PI * t) * 8, s: 1 };
    }

    OnMoveStart(proj, player, state) {
        const mode = monkeyMode();
        if (mode === 1 && (state === StickState.HeavySwing || state === StickState.WideSwing)) {
            triggerMonkeySize(player, state === StickState.HeavySwing);
        }
        if (mode === 0) {
            if (state === StickState.WideSwing) recallMonkeyClones(player, proj.damage);
            if (state === StickState.HeavySwing) {
                const target = this.targetOf(proj, player, 900).npc;
                commandMonkeyHeavy(player, target, proj.damage);
            }
        }
        const c = player.Center;
        if (state === StickState.HeavySwing || state === StickState.WideSwing) {
            const pitch = mode === 1 && state === StickState.HeavySwing ? -0.45 : -0.22;
            sound(SoundID.Item1, c.X, c.Y, 0.85, pitch, 0);
        }
    }

    OnAttackTick(proj, player, state, t, prev) {
        recordMonkeyLightPose(player, t, proj.rotation, state);
        if ((state === StickState.WideSwing || state === StickState.HeavySwing) && Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, 0.5);
            this.dustAt(p.X, p.Y, 159, 0, -1, monkeyMode() === 1 ? 1.25 : 0.95);
            this.light(p.X, p.Y, 0.45, 0.25, 0.05);
        }
    }

    SignatureSpin(proj, player, ticks) {
        if (monkeyMode() === 2) {
            tickMonkeyElementSpin(this, proj, player, ticks);
        } else if (monkeyMode() === 1 && ticks % 3 === 0) {
            const tip = this.tipPos(proj, 0.5);
            dust(tip.X, tip.Y, 159, 0, 0, 1.15, true);
        }
    }

    Signature(proj, player, state, t, prev) {
        const mode = monkeyMode();
        // Element Mode: trigger active element on both Wide Swing and Heavy Swing!
        if (mode === 2) {
            if (state === StickState.WideSwing && this.crossed(prev, t, 0.45) && this.once(proj, 'monkey-el-wide')) {
                castMonkeyElement(this, proj, player, state);
            } else if (state === StickState.HeavySwing && this.crossed(prev, t, 0.5) && this.once(proj, 'monkey-el-heavy')) {
                castMonkeyElement(this, proj, player, state);
            }
            return;
        }

        // Size Mode: Titan Pillar Heavy Slam shockwave at peak extension!
        if (mode === 1 && state === StickState.HeavySwing && this.crossed(prev, t, 0.62) && this.once(proj, 'monkey-titan-slam')) {
            const tip = this.tipPos(proj, 0.5);
            const mid = this.tipPos(proj, 0.15);
            const dmg = this.shareDamage(proj, state, 0.65);
            sound(SoundID.Item14, tip.X, tip.Y, 0.85, -0.3, 0.05);
            shake(proj, 6.5, 14, proj.rotation);
            spawnFlash(proj, tip.X, tip.Y, 78, 11, 3, proj.rotation);
            spawnBlast(proj, tip.X, tip.Y, 115, dmg, 8.5, 1);
            for (let i = 0; i < 18; i++) {
                const a = (Math.PI * 2 * i) / 18;
                dust(tip.X, tip.Y, 159, Math.cos(a) * 5.2, Math.sin(a) * 3.2 - 1.0, 1.35, true);
                if (i % 2 === 0) dust(mid.X, mid.Y, 159, Math.cos(a) * 3.0, Math.sin(a) * 2.0, 1.1, true);
            }
        }
    }

    SignatureGround(proj, player, state, point) {
        if (monkeyMode() === 1 && (state === StickState.HeavySwing || state === StickState.WideSwing)) {
            if (this.once(proj, 'monkey-titan-ground')) {
                shake(proj, state === StickState.HeavySwing ? 7 : 4, 12);
                spawnFlash(proj, point.X, point.Y, state === StickState.HeavySwing ? 72 : 52, 11, 3, -Math.PI * 0.5);
                for (let i = 0; i < 14; i++) {
                    const vx = (i - 6.5) * 0.85;
                    dust(point.X + vx * 4, point.Y - 2, 159, vx, -1.8 - Math.random() * 2.2, 1.25, true);
                }
            }
        }
    }
}
