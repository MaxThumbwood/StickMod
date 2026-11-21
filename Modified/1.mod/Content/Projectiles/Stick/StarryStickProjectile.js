import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID } = Terraria.ID;

// Last time each player called down a star: whoAmI -> GameUpdateCount
const starCooldown = new Map();

// Starry Stick - "Celestial Staff": light, fast and graceful.
//  - Swings sweep UPWARD (low -> high, "calling to the sky") with a fast start and a soft finish.
//  - The tip leaves a trail of star dust and glows.
//  - Stab ends in a little star sparkle.
//  - Heavy swing is a huge upward arc that ends pointing at the sky with a star burst.
//  - Twirl is faster and glows. Hitting an enemy calls down a falling star (1s cooldown).
// projectiles whose heavy swing already called its star rain
const rained = new Set();

export class StarryStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 32;             // + falling stars
    HeavyDPSMult = 1.7;      // + the star rain
    BaseKnockback = 4.5;
    SizeScale = 1.1;
    Bend = 0.6;
    WideScale = 1.3;
    HeavyScale = 1.35;

    // Lighter, quicker timing
    StabTime = 12;
    SwingTime = 16;
    WideTime = 22;
    HeavyTime = 26; HeavyArc = 5.6;
    SpinSpeed = 0.38;
    BodyLean = 0.8; LungeSpeed = 3.5; // light on its feet: quick steps, smaller lean
    StabRecovery = 4; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 14; // light = shorter use time

    StarCooldownTicks = 60;  // 1 second
    StarSpeed = 16;

    // Staff raised up toward the sky while charging
    chargePose(proj, player, aim, pull) {
        // rotate from the aim toward straight up (shortest way round)
        let delta = -Math.PI / 2 - aim;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        const angle = aim + delta * (0.3 + pull * 0.5);
        this.place(proj, player, angle, -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.3 + pull * 0.5, 0.3 + pull * 0.4, 0.1);
    }

    swingReversed(state) { return state !== StickState.Stab; }
    swingEase(state, t) { return 1 - Math.pow(1 - t, 3); } // ease-out cubic
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.35 : 0.5; }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item9, player.Center.X, player.Center.Y, 1, 0.3, 0.4);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.6, 0.55, 0.15);
        if (Rand.Next(0, 2) === 0) {
            this.dustAt(tip.X, tip.Y, DustID.YellowStarDust, 0, 0, 1);
        }
        if (state === StickState.Stab && prevT < 0.45 && t >= 0.45) {
            for (let i = 0; i < 6; i++) this.dustAt(tip.X, tip.Y, DustID.YellowStarDust, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1.2);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        this.light(a.X, a.Y, 0.5, 0.45, 0.1);
        if (Rand.Next(0, 3) === 0) this.dustAt(a.X, a.Y, DustID.YellowStarDust, 0, 0, 0.9);
        if (Rand.Next(0, 3) === 0) this.dustAt(b.X, b.Y, DustID.YellowStarDust, 0, 0, 0.9);
    }

    // Star burst exactly where the staff lands (ground or enemy)
    starBurst(x, y, big) {
        const n = big ? 18 : 8;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            const s = big ? 4.5 : 2.5;
            this.dustAt(x, y, DustID.YellowStarDust, Math.cos(a) * s, Math.sin(a) * s, big ? 1.4 : 1);
        }
        this.light(x, y, 0.8, 0.75, 0.3);
        Effects.PlaySound(SoundID.Item9, x, y);
    }

    StarRainCount = 3;
    StarRainDamageMultiplier = 0.3; // each star = 30% of the heavy hit

    // Heavy swing: calls a rain of stars down onto where it lands (once per swing)
    starRain(proj, x, y) {
        if (rained.has(proj.whoAmI)) return;
        rained.add(proj.whoAmI);
        const mult = proj.localAI.get_Item(1) || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(StickState.HeavySwing) * mult * this.StarRainDamageMultiplier));
        for (let i = 0; i < this.StarRainCount; i++) {
            const tx = x + (i - 1) * 40 + Rand.NextFloat(-10, 10);
            this.fallingStar(proj, tx, y, dmg, Rand.NextFloat(-80, 80), 600 + i * 60);
        }
    }

    fallingStar(proj, tx, ty, dmg, offsetX, height) {
        const sx = tx + offsetX, sy = ty - height;
        const dx = tx - sx, dy = ty - sy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        // Vanilla Starfury star: ai[1] = the Y where it starts colliding with tiles
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(sx, sy),
            Vector2.new(dx / len * this.StarSpeed, dy / len * this.StarSpeed),
            Terraria.ID.ProjectileID.Starfury, dmg, 2, proj.owner,
            0, ty, 0, null
        );
    }

    OnSpawn(proj) { rained.delete(proj.whoAmI); super.OnSpawn(proj); }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        this.starBurst(point.X, point.Y, state === StickState.HeavySwing || state === StickState.WideSwing);
        if (state === StickState.HeavySwing) this.starRain(proj, point.X, point.Y);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        this.starBurst(point.X, point.Y, state === StickState.HeavySwing);
        if (state === StickState.HeavySwing) this.starRain(proj, npc.Center.X, npc.Center.Y);
        const now = Number(Main.GameUpdateCount);
        const last = starCooldown.get(proj.owner);
        if (last !== undefined && now - last < this.StarCooldownTicks) return;
        starCooldown.set(proj.owner, now);

        const tx = npc.Center.X, ty = npc.Center.Y;
        const sx = tx + Rand.NextFloat(-120, 120), sy = ty - 600;
        const dx = tx - sx, dy = ty - sy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        // Vanilla Starfury star: ai[1] = the Y where it starts colliding with tiles,
        // so it falls through ceilings until it reaches the target.
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(sx, sy),
            Vector2.new(dx / len * this.StarSpeed, dy / len * this.StarSpeed),
            Terraria.ID.ProjectileID.Starfury, Math.max(1, Math.round(proj.damage * 0.6)), 2, proj.owner,
            0, ty, 0, null
        );
        Effects.PlaySound(SoundID.Item9, sx, ty);
    }
}
