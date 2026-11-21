import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID } = Terraria.ID;

// Grass Stick - "Jungle Staff": flowing and whippy, like a reed in the wind.
//  - Swings sway (the staff "flows" a little past and back) and shed grass.
//  - At the middle of each swing it releases leaf blades straight toward the cursor:
//      Swing: 1 blade   Wide swing: 2-3 blades   Heavy swing: 4-5 blades (fanned out)
//  - Twirl sheds a swirl of leaves.
export class GrassStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 38;             // + leaf blades + poison
    BaseKnockback = 3.5;     // light and whippy
    SizeScale = 1.15;
    Bend = 1.6;              // a reed: bends the most
    WideScale = 1.3;
    HeavyScale = 1.35;

    SwingArc = 2.7; WideArc = 4.4;
    BodyLean = 1.1; LungeSpeed = 2.5;
    SwingTime = 20; WideTime = 26; HeavyTime = 30;
    StabRecovery = 6; SwingRecovery = 9; WideRecovery = 13; HeavyRecovery = 18;

    LeafShare = 0.45;           // all leaf blades of one attack together = 45% of that attack
    LeafSpeed = 11;
    LeafRelease = 0.5;          // point in the swing where blades are released

    // Staff held low and loose, swaying while charging
    chargePose(proj, player, aim, pull) {
        const sway = Math.sin(Number(Main.GameUpdateCount) * 0.2) * 0.12;
        this.place(proj, player, aim - player.direction * (0.3 + pull * 1.2) + sway, -6, 1);
    }

    // Flowing sway: overshoots a little then settles back
    swingAngleOffset(state, t) {
        if (state === StickState.Stab) return 0;
        return Math.sin(t * Math.PI * 2) * 0.18 * (1 - t);
    }

    spinSound(player) {
        Effects.PlaySound(SoundID.Grass, player.Center.X, player.Center.Y);
    }

    bladeCount(state) {
        if (state === StickState.Swing) return 1;
        if (state === StickState.WideSwing) return Rand.Next(2, 4);  // 2-3
        if (state === StickState.HeavySwing) return Rand.Next(4, 6); // 4-5
        return 0;
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (state !== StickState.Stab && Rand.Next(0, 2) === 0) {
            const tip = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.dustAt(tip.X, tip.Y, DustID.GrassBlades, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1);
        }
        if (prevT < this.LeafRelease && t >= this.LeafRelease) {
            const count = this.bladeCount(state);
            if (count > 0) {
                Effects.PlaySound(SoundID.Grass, player.Center.X, player.Center.Y);
                if (proj.owner === Main.myPlayer) this.releaseBlades(proj, player, count, state);
            }
        }
    }

    releaseBlades(proj, player, count, state) {
        const ai2 = proj.ai.get_Item(2); // aim angle toward the cursor
        const spread = state === StickState.HeavySwing ? 0.16 : 0.12;
        const c = player.MountedCenter;
        // All blades together share LeafShare of this attack's damage (5 blades on the heavy
        // used to each do 35% -> one heavy could deal ~300).
        const mult = proj.localAI.get_Item(1) || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(state) * mult * this.LeafShare / count));
        for (let i = 0; i < count; i++) {
            const a = ai2 + spread * (i - (count - 1) / 2);
            const speed = this.LeafSpeed * Rand.NextFloat(0.92, 1.08);
            NewProjectile(
                proj.GetProjectileSource_FromThis(), Vector2.new(c.X, c.Y),
                Vector2.new(Math.cos(a) * speed, Math.sin(a) * speed),
                ModProjectile.getTypeByName('GrassLeafBlade'), dmg, 2, proj.owner,
                0, 0, 0, null
            );
        }
    }

    // Poison: stabs 3s, swings 4s, wide 5s, twirl / heavy 6s
    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        const secs = { 1: 3, 2: 4, 3: 5, 4: 6, 5: 6 }[state] ?? 4;
        try { npc.AddBuff(BuffID.Poisoned, secs * 60, false); } catch (e) { tl.log('[Stick] poison failed: ' + e); }
    }

    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, DustID.GrassBlades, Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 1.5), 1);
        }
    }
}
