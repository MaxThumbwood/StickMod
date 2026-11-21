import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { DustID, SoundID } = Terraria.ID;

// Metal Stick - "Iron Staff": heavy and deliberate.
//  - Swings wind up (pull back a little) then crash through fast.
//  - Stab drives forward and HOLDS at full extension before pulling back.
//  - Heavy swing is an overhead SLAM that ends near the ground with sparks + a clang.
//  - Twirl is slower and clangs instead of whooshing. Hits throw iron sparks.
// projectiles whose heavy slam already made its shockwave
const shocked = new Set();

export class MetalStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 24;
    HeavyDPSMult = 1.9;      // + the shockwave
    BaseKnockback = 6.5;     // heavy iron: big knockback
    SizeScale = 1.05;
    Bend = 0.25;             // iron barely bends
    WideScale = 1.25;
    HeavyScale = 1.35;

    // Heavier timing
    StabTime = 18;  StabReach = 34;
    SwingTime = 22;
    WideTime = 28;
    HeavyTime = 32; HeavyArc = 3.8;
    SpinSpeed = 0.26;
    BodyLean = 1.25; LungeSpeed = 2; HeavyHop = 5; // heavy body: big lean, hop into the slam
    StabRecovery = 10; SwingRecovery = 12; WideRecovery = 16; HeavyRecovery = 22; // heavier = longer use time

    // Lower, braced charge pose (staff dragged behind, tip down)
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim + player.direction * (0.5 + pull * 0.9), -8, 1);
    }

    stabMotion(t) {
        if (t < 0.3) return easeInOut(t / 0.3);
        if (t < 0.6) return 1;                       // hold the thrust
        return 1 - easeInOut((t - 0.6) / 0.4);
    }

    // Back-in curve: dips below 0 (wind-up) then accelerates hard into the hit
    swingEase(state, t) {
        const c = 1.6;
        return t * t * ((c + 1) * t - c);
    }

    // Heavy slam starts high above/behind the head and finishes low in front
    swingStartBias(state) {
        return state === StickState.HeavySwing ? 0.8 : 0.5;
    }

    // turn 35: a heavy iron bar - lower whoosh, a solid thud + clang on impact (was a pickaxe "tink" / reforge "ding")
    SwingSoundPitch = -0.2;
    spinSound(player) {
        Effects.PlaySound(SoundID.DD2_MonkStaffSwing, player.Center.X, player.Center.Y, 1, -0.1, 0.45);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        // Sparks trail from the tip during the fast part of every swing
        if (state !== StickState.Stab && t > 0.5 && Rand.Next(0, 2) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Iron, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.9);
        }
    }

    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 5) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, DustID.Iron, 0, 0, 0.8);
        }
    }

    // Sparks fly from exactly where iron meets ground / enemy
    impact(x, y, big) {
        const n = big ? 16 : 6;
        for (let i = 0; i < n; i++) {
            this.dustAt(x, y, DustID.Iron, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 0), big ? 1.2 : 0.9, false);
            if (big && i % 2 === 0) this.dustAt(x, y, DustID.Smoke, Rand.NextFloat(-3, 3), Rand.NextFloat(-2, 0), 1.3);
        }
        if (big) {
            Effects.PlaySound(SoundID.DD2_MonkStaffGroundImpact, x, y, 1, -0.3, 1);
            Effects.PlaySound(SoundID.NPCHit4, x, y, 1, -0.5, 0.5);
        } else Effects.PlaySound(SoundID.NPCHit4, x, y, 1, 0.1, 0.35);
    }

    ShockwaveSize = 110;
    ShockwaveDamageMultiplier = 0.45; // of the heavy hit

    // Heavy slam: a shockwave bursts out from where it lands (once per slam)
    shockwave(proj, x, y) {
        if (shocked.has(proj.whoAmI)) return;
        shocked.add(proj.whoAmI);
        const mult = proj.localAI.get_Item(1) || 1;
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('MagmaBlast'),
            Math.max(1, Math.round(this.damageValueFor(StickState.HeavySwing) * mult * this.ShockwaveDamageMultiplier)),
            this.BaseKnockback * 1.5, proj.owner, this.ShockwaveSize, 1, 0, null
        );
    }

    OnSpawn(proj) { shocked.delete(proj.whoAmI); super.OnSpawn(proj); }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        const heavy = state === StickState.HeavySwing;
        this.impact(point.X, point.Y, heavy);
        if (heavy) this.shockwave(proj, point.X, point.Y);
    }

    OnStickHit(proj, npc, point) {
        const heavy = new ProjAI(proj)[0] === StickState.HeavySwing;
        this.impact(point.X, point.Y, heavy);
        if (heavy) this.shockwave(proj, point.X, point.Y);
    }
}
