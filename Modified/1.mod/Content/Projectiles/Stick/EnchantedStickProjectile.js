import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const BLUE = 15, GOLD = 57, PINK = 58;   // Magic Mirror sparkle, Enchanted gold / pink dust

// Glimmer Stick (EnchantedStick) - stick alternative to the Enchanted Sword.
// Plain and vanilla-like, the way the Enchanted Sword is:
//  - Every swing (combo swings, wide and heavy) fires one Enchanted Beam toward your aim, like the sword.
//    The wide swing fires 2, the heavy swing a fan of 3.
//  - The thrust doesn't shoot; it's quick and pokes a little further.
//  - Twirl: every 0.4s a beam flies off the spinning tip.
//  - Blue / gold sparkles trail from the tip.
export class EnchantedStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 30;             // + beams
    SpinDPSMult = 0.8;       // + twirl beams
    HeavyDPSMult = 1.6;      // + the beam fan
    BaseKnockback = 4;
    SizeScale = 1.1;
    Bend = 0.6;
    WideScale = 1.3;
    HeavyScale = 1.35;

    StabTime = 12; StabReach = 34;
    SwingTime = 17;
    WideTime = 23;
    HeavyTime = 26;
    SpinSpeed = 0.36;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 0.8; LungeSpeed = 3.5;
    Combo = [StickState.Swing, StickState.Swing, StickState.Stab];

    BeamShare = 0.5;         // each beam = 50% of that swing's hit
    SpinBeamEvery = 24;
    SpinBeamShare = 0.35;    // twirl beam = 35% of TapDPS
    BeamSpeed = 10;
    BeamAt = 0.4;

    swingEase(state, t) { return 1 - Math.pow(1 - t, 3); }

    spinSound(player) { Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.15, 1); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.2, 0.35, 0.6);
        if (Rand.Next(0, 2) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 3) ? BLUE : (Rand.Next(0, 2) ? GOLD : PINK), 0, 0, 1);
        if (state === StickState.Stab || !(prevT < this.BeamAt && t >= this.BeamAt)) return;
        const n = state === StickState.HeavySwing ? 3 : state === StickState.WideSwing ? 2 : 1;
        Effects.PlaySound(SoundID.Item60, player.Center.X, player.Center.Y, 1, 0.1, 0.6);
        if (proj.owner !== Main.myPlayer) return;
        const mult = new ProjAI(proj, true)[1] || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(state) * mult * this.BeamShare));
        const aim = proj.ai.get_Item(2), c = player.MountedCenter;
        for (let i = 0; i < n; i++) {
            const a = aim + (i - (n - 1) / 2) * 0.14;
            this.beam(proj, c.X + Math.cos(a) * 16, c.Y + Math.sin(a) * 16, a, dmg);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (Rand.Next(0, 3) === 0) this.dustAt(a.X, a.Y, BLUE, 0, 0, 1);
        if (Rand.Next(0, 3) === 0) this.dustAt(b.X, b.Y, BLUE, 0, 0, 0.9);
        this.light(a.X, a.Y, 0.15, 0.3, 0.5);
        if (ticks % this.SpinBeamEvery !== 12 || proj.owner !== Main.myPlayer) return;
        const mult = new ProjAI(proj, true)[1] || 1, c = player.MountedCenter;
        const ang = Math.atan2(a.Y - c.Y, a.X - c.X);
        this.beam(proj, a.X, a.Y, ang, Math.max(1, Math.round(this.TapDPS * this.SpinBeamShare * mult)));
        Effects.PlaySound(SoundID.Item60, a.X, a.Y, 1, 0.2, 0.4);
    }

    // Vanilla Enchanted Sword beam
    beam(proj, x, y, a, dmg) {
        try {
            NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y),
                Vector2.new(Math.cos(a) * this.BeamSpeed, Math.sin(a) * this.BeamSpeed),
                ProjectileID.EnchantedBeam, dmg, 2, proj.owner, 0, 0, 0, null);
        } catch (e) { tl.log('[Stick] Enchanted beam failed: ' + e); }
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 3 ? BLUE : GOLD, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
    }
}
