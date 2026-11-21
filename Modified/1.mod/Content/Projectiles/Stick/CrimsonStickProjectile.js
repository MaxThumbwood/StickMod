import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID, ProjectileID } = Terraria.ID;

// Crimson Stick - "Butcher's Staff" (stick alternative to the Blood Butcherer).
//  - Brutal chopping: every swing starts high and CHOPS down hard, spraying blood.
//  - Stab rips: drives in, twists, then yanks back.
//  - Heavy swing: a huge two-handed overhead chop with a big blood burst.
//  - Hits stick Blood Butcherer "butcher" marks in the enemy (same as the vanilla sword):
//    each mark makes it bleed, up to 5 marks per enemy.
// npc index -> [projectile indices of our butcher marks]
const marks = new Map();
// player -> tick of the last life steal heal
const healTick = new Map();

export class CrimsonStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 45;             // + bleeding butcher marks
    BaseKnockback = 6;
    SizeScale = 1.15;
    Bend = 0.7;
    WideScale = 1.4;
    HeavyScale = 1.45;

    StabTime = 16;
    SwingTime = 20; SwingArc = 2.6;
    WideTime = 26; WideArc = 4.0;
    HeavyTime = 30; HeavyArc = 4.0;
    SpinSpeed = 0.3;
    StabRecovery = 8; SwingRecovery = 10; WideRecovery = 14; HeavyRecovery = 20;
    BodyLean = 1.35; LungeSpeed = 2.5; HeavyHop = 3;

    MaxMarks = 5;
    MarkTime = 600; // 10s

    // Staff raised high behind the head, ready to chop
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.9 + pull * 1.3), -6, 1);
    }

    // Chops start high (above/behind) and finish low
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.85 : 0.7; }
    // Slow lift, then a fast brutal drop
    swingEase(state, t) { return t < 0.35 ? 0.15 * easeInOut(t / 0.35) : 0.15 + 0.85 * Math.pow((t - 0.35) / 0.65, 0.55); }

    stabMotion(t) {
        if (t < 0.3) return easeInOut(t / 0.3);
        if (t < 0.55) return 1 - Math.sin((t - 0.3) / 0.25 * Math.PI) * 0.12; // twist
        return 1 - easeInOut((t - 0.55) / 0.45);
    }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.4, 1);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        if (state !== StickState.Stab && t > 0.4 && Rand.Next(0, 2) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Blood, Rand.NextFloat(-1, 1), Rand.NextFloat(0, 2), 1.2, false);
        }
    }

    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, DustID.Blood, 0, 1, 1, false);
        }
    }

    // Blood splash where the chop lands
    splash(x, y, big) {
        for (let i = 0; i < (big ? 18 : 6); i++) {
            this.dustAt(x, y, DustID.Blood, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 1), big ? 1.5 : 1.1, false);
        }
        if (big) Effects.PlaySound(SoundID.NPCHit1, x, y);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing || state === StickState.WideSwing) this.splash(point.X, point.Y, state === StickState.HeavySwing);
    }

    LifeSteal = 0.06;        // wide / heavy hits heal 6% of their damage
    LifeStealMax = 8;        // per hit
    LifeStealCooldown = 30;  // ticks

    lifeSteal(proj, player) {
        const now = Number(Main.GameUpdateCount);
        const last = healTick.get(proj.owner);
        if (last !== undefined && now - last < this.LifeStealCooldown && now >= last) return;
        const amount = Math.min(this.LifeStealMax, Math.max(1, Math.round(proj.damage * this.LifeSteal)));
        if (player.statLife >= player.statLifeMax2) return;
        healTick.set(proj.owner, now);
        try { player.Heal(amount); } catch (e) { tl.log('[Stick] Crimson heal failed: ' + e); }
    }

    OnStickHit(proj, npc, point) {
        const st = proj.ai.get_Item(0);
        if (st === StickState.HeavySwing || st === StickState.WideSwing) this.lifeSteal(proj, Main.player[proj.owner]);
        this.splash(point.X, point.Y, st === StickState.HeavySwing);
        for (let i = 0; i < 8; i++) {
            this.dustAt(npc.Center.X, npc.Center.Y, DustID.Blood, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 2), 1.3, false);
        }
        if (proj.owner !== Main.myPlayer) return;
        try {
            // Same mark as the vanilla Blood Butcherer: projectile 975 stuck in the enemy (ai0 = 1, ai1 = npc).
            const player = Main.player[proj.owner];
            const c = player.MountedCenter;
            const dx = npc.Center.X - c.X, dy = npc.Center.Y - c.Y;
            const l = Math.sqrt(dx * dx + dy * dy) || 1;
            const list = this.limitMarks(npc);
            const idx = NewProjectile(
                proj.GetProjectileSource_FromThis(),
                Vector2.new(npc.Center.X - dx / l * 8, npc.Center.Y - dy / l * 8),
                Vector2.new(dx / l * 0.8, dy / l * 0.8),
                ProjectileID.BloodButcherer, Math.max(1, Math.round(this.damageValueFor(StickState.Swing) * (proj.localAI.get_Item(1) || 1) * 0.25)), 0, proj.owner,
                1, npc.whoAmI, 0, null
            );
            const mark = Main.projectile[idx];
            if (mark) mark.timeLeft = this.MarkTime;
            if (idx >= 0) list.push(idx);
            npc.AddBuff(BuffID.BloodButcherer, this.MarkTime, false);
        } catch (e) {
            tl.log('[Stick] Crimson mark failed: ' + e);
        }
    }

    // Keep at most MaxMarks marks on one enemy (removes the oldest). Tracks the marks it made
    // instead of scanning every projectile in the world.
    limitMarks(npc) {
        const list = (marks.get(npc.whoAmI) ?? []).filter(i => {
            const p = Main.projectile[i];
            return p && p.active && p.type === ProjectileID.BloodButcherer && p.ai.get_Item(1) === npc.whoAmI;
        });
        while (list.length >= this.MaxMarks) {
            const i = list.shift();
            try { Main.projectile[i].Kill(); } catch (e) { }
        }
        marks.set(npc.whoAmI, list);
        return list;
    }
}
