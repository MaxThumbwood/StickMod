import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, sparkle } from './../../Sticks/StickFX.js';
import { harmony } from './YinStickProjectile.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const GOLD = 228, WHITE = 63; // gold flame, white torch

const pillars = new Set();

// Yang Stick - the light half: drives everything away.
//  - Hits strike with radiant force (big knockback) and may dazzle (Confused, 25%).
//  - Wide swing "Yang Disc": throws a spinning disc of light that flies out and returns, piercing.
//  - Heavy swing "Daybreak": a pillar of light crashes down where it lands, launching enemies into the air.
//  - Harmony: with the Yin Stick in your inventory, the heavy swing also summons a spinning Taijitu.
export class YangStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 118;
    HeavyDPSMult = 1.8;     // + pillar (+ taijitu)
    BaseKnockback = 7;
    SizeScale = 1.2;
    Bend = 0.6;
    WideScale = 1.35;
    HeavyScale = 1.4;

    StabTime = 13;
    SwingTime = 16; SwingArc = 2.5;
    WideTime = 21; WideArc = 4.3;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.33;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    DiscShare = 0.42;         // each disc hit
    DiscRelease = 0.45;
    PillarShare = 0.85;
    HarmonyShare = 0.26;
    Colors = [[230, 170, 40], [255, 230, 140], [255, 255, 250]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) {
            // light radiates outward from the head
            const tip = this.tipPos(proj), a = Rand.NextFloat(0, 6.28);
            this.dustAt(tip.X, tip.Y, GOLD, Math.cos(a) * 2, Math.sin(a) * 2, 1);
        }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item25, player.Center.X, player.Center.Y, 1, 0.3, 0.3); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.9, 0.8, 0.5);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? GOLD : WHITE, 0, 0, 1);
        }
        if (state === StickState.WideSwing && prevT < this.DiscRelease && t >= this.DiscRelease) this.throwDisc(proj, player);
        if (state === StickState.HeavySwing && prevT < 0.75 && t >= 0.75) { const p = this.tipPos(proj, 0.5); this.daybreak(proj, p.X, p.Y); }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, GOLD, 0, 0, 1.1);
        this.light(player.Center.X, player.Center.Y, 0.5, 0.45, 0.3);
    }

    throwDisc(proj, player) {
        const now = Number(Main.GameUpdateCount);
        const c = player.MountedCenter, aim = proj.ai.get_Item(2);
        Effects.PlaySound(SoundID.Item1, c.X, c.Y, 1, 0.5, 1);
        this.shoot(proj, 'YangDisc', c.X + Math.cos(aim) * 20, c.Y + Math.sin(aim) * 20, Math.cos(aim) * 14, Math.sin(aim) * 14, this.shareDamage(proj, StickState.WideSwing, this.DiscShare), 5);
    }

    daybreak(proj, x, y) {
        if (pillars.has(proj.whoAmI)) return;
        pillars.add(proj.whoAmI);
        this.shoot(proj, 'LightPillar', x, y, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.PillarShare), 6);
        harmony(this, proj, x, y - 20, 'YinStick');
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) {
            const a = Rand.NextFloat(0, 6.28);
            this.dustAt(point.X, point.Y, i % 2 ? GOLD : WHITE, Math.cos(a) * 3, Math.sin(a) * 3, 1.1);
        }
        sparkle(point.X, point.Y, Color.new(255, 240, 180, 0), 1);
        if (Rand.Next(0, 4) === 0) try { npc.AddBuff(BuffID.Confused, 120, false); } catch (e) { }
        if (state === StickState.HeavySwing) this.daybreak(proj, point.X, point.Y);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.daybreak(proj, point.X, point.Y);
    }

    OnSpawn(proj) { pillars.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { pillars.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.75); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try { const tip = this.tipPos(proj, 0.45); drawGlow(tip.X, tip.Y, 13, glow(255, 220, 130, 0.4)); } catch (e) { }
        return res;
    }
}
