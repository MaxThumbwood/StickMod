import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnBlast, spawnBurst } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const PALLADIUM = 144, EMBER = 64, ICHOR = 169; // dust: palladium ore, yellow torch, ichor torch

const sparkCd = new Map();   // player -> tick of the last life spark
const sunned = new Set();    // heavy swings that already released their sunburst

// Palladium Pike - a warm, healing staff (like Palladium armor's Rapid Healing).
//  - Hits shake loose LIFE SPARKS that drift back to you and heal 3 HP (one every 0.66s).
//  - Wide swing "Sun Mote": a little sun is flung from the end of the swing and hovers for 3s,
//    scorching enemies near it; when it sets it leaves 2 life sparks. (one mote at a time)
//  - Heavy swing "Sunburst": where it lands, a small sun flares, burning everything nearby,
//    releasing 3 life sparks and giving you Rapid Healing for 5s.
export class PalladiumStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 116;
    HeavyDPSMult = 1.75;     // + sunburst
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 0.6;
    WideScale = 1.35;
    HeavyScale = 1.4;

    StabTime = 13;
    SwingTime = 16; SwingArc = 2.5;
    WideTime = 21; WideArc = 4.3;
    HeavyTime = 25; HeavyArc = 5.2;
    SpinSpeed = 0.33;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    SparkHeal = 3;
    SparkCooldown = 40;
    MoteShare = 0.26;        // each mote pulse (every 0.5s)
    MoteRelease = 0.55;
    SunShare = 0.72;          // sunburst = 50% of the heavy swing
    Colors = [[230, 90, 30], [255, 170, 60], [255, 245, 200]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, EMBER, 0, -0.8, 1); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item34, player.Center.X, player.Center.Y, 1, 0.4, 0.4); }

    OnAttackTick(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing && prevT < this.MoteRelease && t >= this.MoteRelease) {
            const tip = this.tipPos(proj, 0.5), c = player.MountedCenter;
            const dx = tip.X - c.X, dy = tip.Y - c.Y, d = Math.hypot(dx, dy) || 1;
            Effects.PlaySound(SoundID.Item20, tip.X, tip.Y, 1, 0.5, 0.5);
            // ai0 = heal of its sparks
            this.shoot(proj, 'PalladiumMote', tip.X, tip.Y, dx / d * 5, dy / d * 5 - 1, this.shareDamage(proj, StickState.WideSwing, this.MoteShare), 1, this.SparkHeal);
        }
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.9, 0.55, 0.2);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? EMBER : ICHOR, 0, -0.5, 1);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        this.light(a.X, a.Y, 0.8, 0.5, 0.15);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, EMBER, 0, -0.5, 1.1);
    }

    lifeSpark(proj, x, y) {
        const a = Rand.NextFloat(0, Math.PI * 2), sp = Rand.NextFloat(2, 4);
        this.shoot(proj, 'PalladiumSpark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 2, 0, 0, this.SparkHeal);
    }

    sunburst(proj, player, x, y) {
        if (sunned.has(proj.whoAmI)) return;
        sunned.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item74, x, y, 1, 0.3, 0.8);
        spawnBurst(proj, x, y, 150, 3);
        spawnBlast(proj, x, y, 130, this.shareDamage(proj, StickState.HeavySwing, this.SunShare), 6, 7);
        for (let i = 0; i < 3; i++) this.lifeSpark(proj, x, y);
        if (proj.owner === Main.myPlayer) try { player.AddBuff(BuffID.RapidHealing, 300, true); } catch (e) { }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? PALLADIUM : EMBER, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1, i % 2 === 0);
        if (state === StickState.HeavySwing) { this.sunburst(proj, player, point.X, point.Y); return; }
        const now = Number(Main.GameUpdateCount);
        if (now - (sparkCd.get(player.whoAmI) ?? -999) < this.SparkCooldown) return;
        if (npc.lifeMax <= 5 || npc.friendly) return; // no healing off critters / dummies-only spam
        sparkCd.set(player.whoAmI, now);
        this.lifeSpark(proj, point.X, point.Y);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.sunburst(proj, player, point.X, point.Y);
        else if (state !== StickState.Stab) for (let i = 0; i < 4; i++) this.dustAt(point.X, point.Y, PALLADIUM, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, false);
    }

    OnSpawn(proj) { sunned.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { sunned.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.7); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            // the sun disc on the head glows, brighter while charging the heavy
            const tip = this.tipPos(proj, 0.5), tk = Number(Main.GameUpdateCount);
            const k = state === StickState.Spin || state === StickState.HeavySwing ? 1 : 0.6;
            drawGlow(tip.X, tip.Y, (10 + 2 * Math.sin(tk * 0.2)) * k + 4, glow(255, 150, 40, 0.5 * k));
            drawGlow(tip.X, tip.Y, 4, glow(255, 240, 200, 0.8 * k));
        } catch (e) { }
        return res;
    }
}
