import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const BLUE = 68, PINK = 69, PURPLE = 70;
const CRYSTAL = [BLUE, PINK, PURPLE];

const fragCd = new Map();   // player -> tick of the last refraction
const prismed = new Set();

// Crystallized Stick - a Hallow crystal staff.
//  - Hits REFRACT: a crystal fragment splits off and ricochets between enemies (3 hits, 0.5s cooldown).
//  - Wide swing "Crystal Storm": sprays a fan of crystal shards that bounce off walls.
//  - Heavy swing "Prism": a giant prism grows where it lands and fires rotating rainbow beams.
export class CrystalStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 108;             // + ricochets
    HeavyDPSMult = 1.85;      // + prism beams
    BaseKnockback = 4.5;
    SizeScale = 1.15;
    Bend = 0.4;
    WideScale = 1.35;
    HeavyScale = 1.4;

    StabTime = 12;
    SwingTime = 15; SwingArc = 2.5;
    WideTime = 20; WideArc = 4.3;
    HeavyTime = 25; HeavyArc = 5.2;
    SpinSpeed = 0.34;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    FragShare = 0.26;        // each ricochet hit
    FragBounces = 3;
    FragCooldown = 30;
    StormShards = 5;
    StormShare = 0.25;
    StormRelease = 0.5;
    BeamShare = 0.24;        // each prism beam hit (an enemy is hit every 10 ticks while in a beam)
    Colors = [[90, 160, 255], [255, 140, 230], [240, 250, 255]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, CRYSTAL[Rand.Next(0, 3)], 0, 0, 0.8); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item9, player.Center.X, player.Center.Y, 1, 0.6, 0.4); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        const hue = (Number(Main.GameUpdateCount) % 60) / 60;
        this.light(tip.X, tip.Y, 0.4 + 0.3 * Math.sin(hue * 6.28), 0.4, 0.8);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, CRYSTAL[Rand.Next(0, 3)], 0, 0, 0.9);
        }
        if (state === StickState.WideSwing && prevT < this.StormRelease && t >= this.StormRelease) this.storm(proj, player);
        if (state === StickState.HeavySwing && prevT < 0.75 && t >= 0.75) {
            const p = this.tipPos(proj, 0.5);
            this.prism(proj, p.X, p.Y);   // nothing hit by now: grow it at the staff's head
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 3 === 0) { this.dustAt(a.X, a.Y, CRYSTAL[ticks % 3], 0, 0, 1); this.dustAt(b.X, b.Y, CRYSTAL[(ticks + 1) % 3], 0, 0, 0.9); }
    }

    storm(proj, player) {
        Effects.PlaySound(SoundID.Item101, player.Center.X, player.Center.Y, 1, 0.2, 0.7);
        const c = player.MountedCenter, aim = proj.ai.get_Item(2);
        const dmg = this.shareDamage(proj, StickState.WideSwing, this.StormShare);
        for (let i = 0; i < this.StormShards; i++) {
            const a = aim + (i / (this.StormShards - 1) - 0.5) * 0.7 + Rand.NextFloat(-0.05, 0.05), sp = Rand.NextFloat(10, 12.5);
            // ai0 = 1: storm shard (bounces off walls)
            this.shoot(proj, 'CrystalFragment', c.X + Math.cos(a) * 24, c.Y + Math.sin(a) * 24, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 2, 1, 2, i % 3);
        }
    }

    prism(proj, x, y) {
        if (prismed.has(proj.whoAmI)) return;
        prismed.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item29, x, y, 1, 0.5, 0.8);
        for (let i = 0; i < 16; i++) this.dustAt(x, y, CRYSTAL[i % 3], Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.3);
        this.shoot(proj, 'CrystalPrism', x, y - 10, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.BeamShare), 3);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, CRYSTAL[i % 3], Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        sparkle(point.X, point.Y, Color.new(180, 220, 255, 0), 0.9);
        if (state === StickState.HeavySwing) { this.prism(proj, point.X, point.Y); return; }
        if (npc.lifeMax <= 5) return;
        const now = Number(Main.GameUpdateCount);
        if (now - (fragCd.get(player.whoAmI) ?? -999) < this.FragCooldown) return;
        fragCd.set(player.whoAmI, now);
        Effects.PlaySound(SoundID.Item27, point.X, point.Y, 1, 0.5, 0.4);
        const a = Rand.NextFloat(0, Math.PI * 2);
        // ai0 = 0: ricochet, ai1 = hits left, ai2 = the enemy it split off from
        this.shoot(proj, 'CrystalFragment', point.X, point.Y, Math.cos(a) * 6, Math.sin(a) * 6, this.shareDamage(proj, state, this.FragShare), 1, 0, this.FragBounces, npc.whoAmI);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.prism(proj, point.X, point.Y - 20);
    }

    OnSpawn(proj) { prismed.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { prismed.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
            const tip = this.tipPos(proj, 0.45), tk = Number(Main.GameUpdateCount);
            const h = tk * 0.05;
            drawGlow(tip.X, tip.Y, 10, glow(150 + 100 * Math.sin(h), 150 + 100 * Math.sin(h + 2.1), 255, 0.4));
        } catch (e) { }
        return res;
    }
}
