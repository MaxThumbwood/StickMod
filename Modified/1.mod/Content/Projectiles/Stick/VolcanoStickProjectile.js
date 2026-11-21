import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickProjectile, StickState, NewProjectile, easeInOut } from './../../Sticks/StickProjectile.js';
import { heatArc, rippleBurst } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID } = Terraria.ID;

// Volcano Stick - "Magma Staff" (stick alternative to the Volcano / Fiery Greatsword).
//  - Big, slow and heavy, trailing fire and embers. Every hit sets enemies On Fire!
//  - Wide swing: flings 3 molten rocks forward that burst into small explosions.
//  - Heavy swing: overhead slam that ERUPTS - a big fiery explosion at the staff tip.
//  - Twirl: a ring of flames around you.
// projectiles whose heavy slam already erupted
const erupted = new Set();

export class VolcanoStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 78;             // + burning, rocks and eruption
    SwingSoundPitch = -0.25;
    SpinDPSMult = 0.85;      // the twirl was far too strong
    HeavyDPSMult = 1.8;      // + the eruption
    BaseKnockback = 7.5;     // huge magma staff
    SizeScale = 1.25;
    Bend = 0.4;
    WideScale = 1.5;
    HeavyScale = 1.5;

    StabTime = 18;
    SwingTime = 22; SwingArc = 2.6;
    WideTime = 28; WideArc = 4.2;
    HeavyTime = 32; HeavyArc = 4.2;
    SpinSpeed = 0.28;
    StabRecovery = 8; SwingRecovery = 11; WideRecovery = 15; HeavyRecovery = 22;
    BodyLean = 1.3; LungeSpeed = 2; HeavyHop = 4;

    RockCount = 3;
    RockDamageMultiplier = 0.4;
    RockRelease = 0.5;
    
    EruptDamageMultiplier = 0.6; // eruption = 60% of the slam, where the slam lands (ground or enemy)

    // seconds of On Fire! per attack
    burnSeconds(state) { return { 1: 3, 2: 4, 3: 5, 4: 4, 5: 7 }[state] ?? 4; }

    // Staff raised high and heavy, embers dripping while charging
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.6 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Torch, 0, -1, 1.2);
        }
    }

    // Heavy slam starts high overhead and accelerates down
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.85 : 0.55; }
    swingEase(state, t) {
        if (state !== StickState.HeavySwing) return easeInOut(t);
        return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.6);
    }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item20, player.Center.X, player.Center.Y);
    }

    fireTrail(proj, chance, scale) {
        if (Rand.Next(0, chance) !== 0) return;
        const tip = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
        this.dustAt(tip.X, tip.Y, Rand.Next(0, 3) === 0 ? DustID.Lava : DustID.Torch, Rand.NextFloat(-1, 1), Rand.NextFloat(-2, 0), scale);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 1, 0.45, 0.1);
        this.fireTrail(proj, state === StickState.Stab ? 3 : 1, 1.4);
        // the magma staff is hot enough to bend the air around the swing
        heatArc(this, proj, player, state, { 1: 0.55, 2: 0.9, 3: 1.2, 5: 1.5 }[state] ?? 0.9);
        if (state === StickState.WideSwing && prevT < this.RockRelease && t >= this.RockRelease) {
            Effects.PlaySound(SoundID.Item20, player.Center.X, player.Center.Y);
            if (proj.owner === Main.myPlayer) this.flingRocks(proj, player);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const tip = this.tipPos(proj, 0.5), back = this.tipPos(proj, -0.5);
        this.light(tip.X, tip.Y, 0.9, 0.4, 0.1);
        heatArc(this, proj, player, StickState.Spin, 1);
        this.dustAt(tip.X, tip.Y, DustID.Torch, 0, -0.5, 1.5);
        if (Rand.Next(0, 2) === 0) this.dustAt(back.X, back.Y, DustID.Torch, 0, -0.5, 1.3);
    }

    flingRocks(proj, player) {
        const aim = proj.ai.get_Item(2);
        const c = player.MountedCenter;
        const dmg = Math.max(1, Math.round(this.damageValueFor(StickState.WideSwing) * (proj.localAI.get_Item(1) || 1) * this.RockDamageMultiplier));
        for (let i = 0; i < this.RockCount; i++) {
            const a = aim - 0.25 + 0.25 * i + Rand.NextFloat(-0.05, 0.05);
            const speed = Rand.NextFloat(8, 10.5);
            NewProjectile(
                proj.GetProjectileSource_FromThis(), Vector2.new(c.X, c.Y - 6),
                Vector2.new(Math.cos(a) * speed, Math.sin(a) * speed - 2),
                ModProjectile.getTypeByName('MoltenRock'), dmg, 3, proj.owner,
                0, 0, 0, null
            );
        }
    }

    blast(proj, x, y, size, mult) {
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('MagmaBlast'), Math.max(1, Math.round(this.damageValueFor(StickState.HeavySwing) * (proj.localAI.get_Item(1) || 1) * mult)), 7, proj.owner,
            size, 0, 0, null
        );
    }

    // The heavy slam erupts exactly where it lands - on the ground or on the first enemy it hits
    erupt(proj, x, y) {
        if (erupted.has(proj.whoAmI)) return;
        erupted.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item14, x, y);
        rippleBurst(x, y, 6, 160);
        for (let i = 0; i < 20; i++) this.dustAt(x, y, DustID.Torch, Rand.NextFloat(-6, 6), Rand.NextFloat(-7, 2), 2);
        for (let i = 0; i < 8; i++) this.dustAt(x, y, DustID.Smoke, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 0), 1.5);
        this.blast(proj, x, y, 120, this.EruptDamageMultiplier);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.erupt(proj, point.X, point.Y);
        else if (state !== StickState.Stab) {
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DustID.Torch, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.4);
        }
    }

    OnSpawn(proj) { erupted.delete(proj.whoAmI); super.OnSpawn(proj); }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        if (state === StickState.HeavySwing) this.erupt(proj, point.X, point.Y);
        try { npc.AddBuff(BuffID.OnFire, this.burnSeconds(state) * 60, false); } catch (e) { tl.log('[Stick] burn failed: ' + e); }
        for (let i = 0; i < 6; i++) this.dustAt(npc.Center.X, npc.Center.Y, DustID.Torch, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.5);
    }
}
