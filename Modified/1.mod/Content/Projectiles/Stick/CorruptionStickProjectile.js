import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, ProjectileID } = Terraria.ID;

// Each player's swing direction flips every swing: whoAmI -> boolean
const flip = new Map();

// Corruption Stick - "Bane Staff" (stick alternative to Light's Bane).
//  - Fast, slashing and shadowy: swings alternate direction (down, then up, then down...).
//  - Leaves a dark trail of corruption.
//  - Stab / swing / wide hits tear open a Light's Bane shadow slash on the enemy.
//  - Twirl: shadow slashes keep tearing open in a ring AROUND THE PLAYER (not on enemies).
//  - Heavy swing: 15-20 slashes burst open all at once at random spots in a wide area around you.
export class CorruptionStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 42;             // + a slash per hit
    SpinDPSMult = 0.55;      // the twirl's damage mostly comes from the slash ring
    HeavyDPSMult = 1.6;      // + the slash storm
    BaseKnockback = 4;
    SizeScale = 1.1;
    Bend = 0.8;
    WideScale = 1.35;
    HeavyScale = 1.4;

    // Fast
    StabTime = 11;
    SwingTime = 14; SwingArc = 2.6;
    WideTime = 20; WideArc = 4.4;
    HeavyTime = 24; HeavyArc = 5.4;
    SpinSpeed = 0.4;
    StabRecovery = 4; SwingRecovery = 5; WideRecovery = 9; HeavyRecovery = 13;
    BodyLean = 0.9; LungeSpeed = 4;
    Combo = [StickState.Swing, StickState.Swing, StickState.Stab]; // slash, back-slash, thrust

    SlashDamageMultiplier = 0.5;   // slash on hit = 50% of that hit
    RingEvery = 9;                 // twirl: a ring slash every 9 ticks
    RingSlashDPSShare = 0.25;      // each ring slash = 25% of TapDPS
    StormCount = [15, 20];
    StormRadius = [40, 260];
    StormDamageMultiplier = 0.3;   // each storm slash = 30% of the heavy hit
    StormAt = 0.45;

    // Held low and forward, coiled to strike
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim + player.direction * (0.5 + pull * 0.6), -10 + pull * 4, 1);
    }

    swingEase(state, t) { return 1 - Math.pow(1 - t, 4); } // snap fast, settle

    swingReversed(state) {
        if (state === StickState.Stab) return false;
        return flip.get(this._owner) === true;
    }

    OnAttackStart(proj, player, state) {
        if (state === StickState.Swing) flip.set(player.whoAmI, !(flip.get(player.whoAmI) === true));
        else flip.set(player.whoAmI, false);
    }

    AI(proj) {
        this._owner = proj.owner;
        super.AI(proj);
    }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.3, 1);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        if (Rand.Next(0, 2) === 0) this.dustAt(tip.X, tip.Y, DustID.Shadowflame, 0, 0, 1.1);
        if (Rand.Next(0, 3) === 0) {
            const mid = this.tipPos(proj, Rand.NextFloat(-0.3, 0.4));
            this.dustAt(mid.X, mid.Y, DustID.Corruption, 0, 0, 0.9);
        }
        this.light(tip.X, tip.Y, 0.25, 0.05, 0.35);
        this.slashStorm(proj, player, state, t, prevT);
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (Rand.Next(0, 2) === 0) this.dustAt(a.X, a.Y, DustID.Shadowflame, 0, 0, 1);
        if (Rand.Next(0, 2) === 0) this.dustAt(b.X, b.Y, DustID.Shadowflame, 0, 0, 1);
        if (proj.owner === Main.myPlayer && ticks % this.RingEvery === 1) {
            const mult = new ProjAI(proj, true)[1] || 1;
            const dmg = Math.max(1, Math.round(this.TapDPS * this.RingSlashDPSShare * mult));
            const c = player.MountedCenter;
            const ang = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(30, 80);
            this.slash(proj, c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r, dmg, Rand.NextFloat(0.9, 1.2));
        }
    }

    // Heavy swing: the slash storm
    slashStorm(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing || !(prevT < this.StormAt && t >= this.StormAt)) return;
        Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y);
        if (proj.owner !== Main.myPlayer) return;
        const mult = new ProjAI(proj, true)[1] || 1;
        const heavy = this.damageValueFor(StickState.HeavySwing) * mult;
        const dmg = Math.max(1, Math.round(heavy * this.StormDamageMultiplier));
        const c = player.MountedCenter;
        const n = Rand.Next(this.StormCount[0], this.StormCount[1] + 1);
        for (let i = 0; i < n; i++) {
            const ang = Rand.NextFloat(0, Math.PI * 2);
            const r = Rand.NextFloat(this.StormRadius[0], this.StormRadius[1]);
            this.slash(proj, c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r * 0.7, dmg, Rand.NextFloat(0.9, 1.4));
        }
    }

    // Vanilla Light's Bane shadow slash: rotation follows velocity, ai0 = size
    slash(proj, x, y, dmg, size) {
        const a = Rand.NextFloat(0, Math.PI * 2);
        try {
            NewProjectile(
                proj.GetProjectileSource_FromThis(), Vector2.new(x, y),
                Vector2.new(Math.cos(a) * 0.01, Math.sin(a) * 0.01),
                ProjectileID.LightsBane, dmg, 1, proj.owner,
                size, 0, 0, null
            );
        } catch (e) {
            tl.log('[Stick] Corruption slash failed: ' + e);
        }
        for (let i = 0; i < 3; i++) this.dustAt(x, y, DustID.Shadowflame, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1.1);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DustID.Shadowflame, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        // twirl / heavy make their own slashes
        if (state === StickState.Spin || state === StickState.HeavySwing) return;
        this.slash(proj, npc.Center.X, npc.Center.Y, Math.max(1, Math.round(proj.damage * this.SlashDamageMultiplier)), 1.2);
    }
}
