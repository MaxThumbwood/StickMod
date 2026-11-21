import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID } = Terraria.ID;

// projectiles whose heavy slam already burst its bone fountain
const burst = new Set();

// Femur Stick - a giant dungeon thigh bone used as a club (stick alternative to the Muramasa tier).
//  - Heavy, bone-crunching blows: every hit gives Broken Armor (enemy defense halved).
//  - Wide swing: flings 3 spinning bones toward the cursor.
//  - Heavy slam: where it lands (ground or enemy) a fountain of 6 bones bursts out.
export class FemurStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 44;             // + broken armor, bones
    SwingSoundPitch = -0.3;   // a heavy bone club
    HeavyDPSMult = 1.7;      // + the bone fountain
    BaseKnockback = 7;       // a club
    SizeScale = 1.15;
    Bend = 0.2;              // bone is stiff
    WideScale = 1.35;
    HeavyScale = 1.45;

    StabTime = 16;
    SwingTime = 20; SwingArc = 2.6;
    WideTime = 26; WideArc = 4.2;
    HeavyTime = 30; HeavyArc = 4.4;
    SpinSpeed = 0.3;
    StabRecovery = 7; SwingRecovery = 10; WideRecovery = 14; HeavyRecovery = 20;
    BodyLean = 1.3; LungeSpeed = 2.5; HeavyHop = 4;

    BoneCount = 3;
    BoneShare = 0.45;        // all wide-swing bones together = 45% of the wide swing
    FountainCount = 6;
    FountainShare = 0.5;     // all fountain bones together = 50% of the heavy slam

    armorSeconds(state) { return { 1: 3, 2: 3, 3: 5, 4: 3, 5: 8 }[state] ?? 3; }

    // Club raised over the shoulder
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.7 + pull * 1.3), -6, 1);
        if (Rand.Next(0, 6) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Bone, 0, 0.5, 0.9, false);
        }
    }

    // Heavy club: slow lift, fast drop
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.85 : 0.55; }
    swingEase(state, t) {
        if (state === StickState.Stab) return easeInOut(t);
        return t < 0.3 ? 0.12 * easeInOut(t / 0.3) : 0.12 + 0.88 * Math.pow((t - 0.3) / 0.7, 0.65);
    }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.3, 1);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (state !== StickState.Stab && t > 0.4 && Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Bone, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.9, false);
        }
        if (state === StickState.WideSwing && prevT < 0.5 && t >= 0.5) {
            Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y);
            if (proj.owner === Main.myPlayer) this.flingBones(proj, player);
        }
    }

    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 4) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, DustID.Bone, 0, 0, 0.8, false);
        }
    }

    bone(proj, x, y, vx, vy, dmg) {
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy),
            ModProjectile.getTypeByName('FemurBone'), dmg, 3, proj.owner, 0, 0, 0, null
        );
    }

    flingBones(proj, player) {
        const aim = proj.ai.get_Item(2);
        const mult = proj.localAI.get_Item(1) || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(StickState.WideSwing) * mult * this.BoneShare / this.BoneCount));
        const c = player.MountedCenter;
        for (let i = 0; i < this.BoneCount; i++) {
            const a = aim + (i - (this.BoneCount - 1) / 2) * 0.22;
            const sp = Rand.NextFloat(9, 11);
            this.bone(proj, c.X, c.Y - 6, Math.cos(a) * sp, Math.sin(a) * sp - 2.5, dmg);
        }
    }

    // Heavy slam: bone fountain where it lands
    fountain(proj, x, y) {
        if (burst.has(proj.whoAmI)) return;
        burst.add(proj.whoAmI);
        Effects.PlaySound(SoundID.NPCHit2, x, y);
        for (let i = 0; i < 14; i++) this.dustAt(x, y, DustID.Bone, Rand.NextFloat(-4, 4), Rand.NextFloat(-6, -1), 1.3, false);
        const mult = proj.localAI.get_Item(1) || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(StickState.HeavySwing) * mult * this.FountainShare / this.FountainCount));
        for (let i = 0; i < this.FountainCount; i++) {
            const a = -Math.PI / 2 + (i - (this.FountainCount - 1) / 2) * 0.28 + Rand.NextFloat(-0.08, 0.08);
            const sp = Rand.NextFloat(7, 10);
            this.bone(proj, x, y - 8, Math.cos(a) * sp, Math.sin(a) * sp, dmg);
        }
    }

    OnSpawn(proj) { burst.delete(proj.whoAmI); super.OnSpawn(proj); }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.fountain(proj, point.X, point.Y);
        else if (state === StickState.WideSwing) {
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DustID.Bone, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.1, false);
        }
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        try { npc.AddBuff(BuffID.BrokenArmor, this.armorSeconds(state) * 60, false); } catch (e) { tl.log('[Stick] broken armor failed: ' + e); }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DustID.Bone, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1, false);
        Effects.PlaySound(SoundID.NPCHit2, point.X, point.Y);
        if (state === StickState.HeavySwing) this.fountain(proj, point.X, point.Y);
    }
}
