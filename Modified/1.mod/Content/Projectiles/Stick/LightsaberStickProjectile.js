import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';
import { Gem, throwPhaseblade } from './PhasebladeThrown.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID } = Terraria.ID;

// Lightsaber Stick - a double-bladed phasesaber.
//  - Stab / Swing: normal stick attacks, fast and glowing.
//  - Wide swing: fires a lightning bolt toward the cursor halfway through the swing.
//  - Heavy (hold to twirl, release): THROWS the saber. It spins through enemies and sticks
//    into the ground (still burning anything that touches it) until you press attack again
//    while holding the Lightsaber Stick - then it flies back to you.
export class LightsaberStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 44;             // + lightning, + the thrown saber (turn 30: 48 -> 34, optional side stick)
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    HeavyDPSMult = 1.65;      // the throw: one big hit per enemy on the way out (stuck/return hits extra)
    BaseKnockback = 3.5;
    SizeScale = 1.1;
    Bend = 0;                // energy blades don't bend
    WideScale = 1.35;

    StabTime = 12;
    SwingTime = 16; SwingArc = 2.6;
    WideTime = 22; WideArc = 4.4;
    SpinSpeed = 0.38;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11;
    BodyLean = 1.1; LungeSpeed = 2.5;

    LightningDamageMultiplier = 0.72;
    LightningRelease = 0.5;
    ThrowSpeed = 15;

    // r, g, b of the blade glow (blue phasesaber)
    Glow = [0.25, 0.55, 1.1];
    BladeDust = DustID.Electric;
    LightningColor = Gem.Sapphire;   // SaberLightning colour (gem index, 7 = rainbow)

    bladeDust() { return this.BladeDust; }

    spinSound(player) {
        Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y);
    }

    OnAttackStart(proj, player, state) {
        Effects.PlaySound(SoundID.Item15, player.Center.X, player.Center.Y);
    }

    glowColor() { return this.Glow; }
    glowBlades(proj) {
        const [r, g, b] = this.glowColor();
        for (const along of [-0.4, 0.4]) {
            const p = this.tipPos(proj, along);
            this.light(p.X, p.Y, r, g, b);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        this.glowBlades(proj);
        if (state !== StickState.Stab && Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, this.bladeDust(), 0, 0, 0.6);
        }
        if (state === StickState.WideSwing && prevT < this.LightningRelease && t >= this.LightningRelease) {
            Effects.PlaySound(SoundID.Item94, player.Center.X, player.Center.Y);
            if (proj.owner === Main.myPlayer) this.shootLightning(proj, player);
        }
    }

    OnSpinTick(proj, player, ticks) {
        this.glowBlades(proj);
        if (Rand.Next(0, 3) === 0) {
            const tip = this.tipPos(proj, Rand.Next(0, 2) === 0 ? 0.5 : -0.5);
            this.dustAt(tip.X, tip.Y, this.bladeDust(), Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.7);
        }
    }

    shootLightning(proj, player) {
        const aim = proj.ai.get_Item(2);
        const c = player.MountedCenter;
        const dmg = Math.max(1, Math.round(proj.damage * this.LightningDamageMultiplier));
        NewProjectile(
            proj.GetProjectileSource_FromThis(), Vector2.new(c.X + Math.cos(aim) * 20, c.Y + Math.sin(aim) * 20),
            Vector2.new(Math.cos(aim) * 9, Math.sin(aim) * 9),
            ModProjectile.getTypeByName('SaberLightning'), dmg, 2, proj.owner,
            aim, 1 + this.LightningColor, 0, null
        );
    }

    // The heavy attack is a throw instead of a swing (turn 29: every Phaseblade Stick throws differently,
    // see PhasebladeThrown.js - this blue one is the Sapphire stick: two smaller blades).
    heavyKind(player) { return Gem.Sapphire; }
    beginState(proj, player, state) {
        if (state !== StickState.HeavySwing) return super.beginState(proj, player, state);
        const aim = this.updateAim(proj, player);
        if (proj.owner !== Main.myPlayer) return;
        const lai = new ProjAI(proj, true);
        const mult = lai[1] > 0 ? lai[1] : 1;
        let bonus = 1; try { bonus = this.damageBonus(player, StickState.HeavySwing) || 1; } catch (e) { }
        const dmg = this.rollDamageValue(this.damageRangeFor(StickState.HeavySwing), mult * bonus);
        throwPhaseblade(proj, player, this.heavyKind(player), aim, dmg, this.knockbackFor(StickState.HeavySwing), this.Type);
        player.ChangeDir(Math.cos(aim) >= 0 ? 1 : -1);
        this.resetBody(player);
        proj.Kill();
    }

    // Blades glow: always drawn at full brightness like vanilla phasesabers
    PreDraw(proj, lightColor) {
        return super.PreDraw(proj, Color.White);
    }
}
