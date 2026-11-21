import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile, hostileNPCs } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, sparkle, spawnFlash, spawnBlast, spawnBurst, Palette } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID, BuffID, ProjectileID } = Terraria.ID;
const HONEY = 152, HONEY2 = 147;

const smashed = new Set();
const beeCd = new Map(); // proj -> tick of last bee from a hit

// Spawns one bee (uses the player's bee type / damage, so Hive Pack makes them stronger).
export function spawnBee(src, player, x, y, vx, vy, dmg) {
    let type = ProjectileID.Bee, d = dmg, kb = 0;
    try { type = player.beeType(); d = player.beeDamage(dmg); kb = player.beeKB(0); } catch (e) { }
    NewProjectile(src, Vector2.new(x, y), Vector2.new(vx, vy), type, Math.max(1, d), kb, player.whoAmI, 0, 0, 0, null);
}

// Bee Stick - a honeycomb staff dropped by the Queen Bee (33%).
//  - Combo hits shake bees out of the hive (Hive Pack makes them giant bees).
//  - Wide swing "Honey Fling": flings 3 honey globs that splash into bees.
//  - Twirl "Swarm": bees circle you, you get Honey (regen) and bees fly out at enemies.
//  - Heavy "Hive Smash": the hive bursts - a poisonous honey splash and a swarm of 6 bees.
export class BeeStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 42;
    WideDPSMult = 1.15;      // + globs
    SpinDPSMult = 0.8;       // + bees
    HeavyDPSMult = 1.45;     // + honey splash + bees
    BaseKnockback = 4;
    SizeScale = 1.1;
    Bend = 1.0;
    WideScale = 1.3;
    HeavyScale = 1.4;

    StabTime = 13;
    SwingTime = 17; SwingArc = 2.5;
    WideTime = 22; WideArc = 4.2;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.36;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 16;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    HitBeeShare = 0.3;       // bee from a combo hit
    GlobShare = 0.2;         // each of the 3 globs (its bees: GlobBeeShare each)
    GlobBeeShare = 0.1;
    SpinBeeShare = 1.0;      // one twirl bee = one twirl hit
    SmashShare = 0.3;        // honey splash
    SmashBees = 6;
    SmashBeeShare = 0.1;

    Colors = [[200, 120, 0], [255, 200, 40], [255, 245, 190]];

    value(proj, state, k) {
        const mult = proj.localAI.get_Item(1) || 1;
        return Math.max(1, Math.round(this.damageValueFor(state) * mult * k));
    }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 5) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, HONEY, 0, 0.8, 0.9, false); }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.45, 0.32, 0.05);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, HONEY, 0, 0.5, 1, false);
        }
        const owner = proj.owner === Main.myPlayer;
        if (state === StickState.WideSwing && prevT < 0.45 && t >= 0.45) {
            Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.3, 1);
            if (owner) {
                const aim = proj.ai.get_Item(2);
                for (let i = -1; i <= 1; i++) {
                    const a = aim + i * 0.22, sp = Rand.NextFloat(8, 10);
                    NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(tip.X, tip.Y), Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp - 2),
                        ModProjectile.getTypeByName('HoneyGlob'), this.value(proj, state, this.GlobShare), 2, proj.owner,
                        this.value(proj, state, this.GlobBeeShare), 0, 0, null);
                }
            }
        }
        if (state === StickState.HeavySwing && owner && prevT < 0.7 && t >= 0.7 && !smashed.has(proj.whoAmI)) this.smash(proj, player, this.tipPos(proj, 0.4));
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, HONEY, 0, 0, 1, false);
        if (proj.owner !== Main.myPlayer) return;
        if (ticks % 30 === 1) { try { player.AddBuff(BuffID.Honey, 120, true); } catch (e) { } }
        if (ticks % 22 === 0 && hostileNPCs().length > 0) {
            const c = player.MountedCenter, ang = Rand.NextFloat(0, Math.PI * 2);
            spawnBee(proj.GetProjectileSource_FromThis(), player, c.X + Math.cos(ang) * 30, c.Y + Math.sin(ang) * 20,
                Math.cos(ang) * 4, Math.sin(ang) * 4, this.value(proj, StickState.Spin, this.SpinBeeShare));
        }
    }

    smash(proj, player, point) {
        if (smashed.has(proj.whoAmI)) return;
        smashed.add(proj.whoAmI);
        const st = StickState.HeavySwing;
        spawnBlast(proj, point.X, point.Y, 120, this.value(proj, st, this.SmashShare), 5, 4);
        spawnBurst(proj, point.X, point.Y, 125, 1);
        Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, 0.3, 0.7);
        Effects.PlaySound(SoundID.Item97, point.X, point.Y, 1, 0, 1);
        try { player.AddBuff(BuffID.Honey, 480, true); } catch (e) { }
        const src = proj.GetProjectileSource_FromThis(), dmg = this.value(proj, st, this.SmashBeeShare);
        for (let i = 0; i < this.SmashBees; i++) {
            const a = -Math.PI / 2 + Rand.NextFloat(-1.4, 1.4);
            spawnBee(src, player, point.X, point.Y, Math.cos(a) * 5, Math.sin(a) * 5, dmg);
        }
        for (let i = 0; i < 18; i++) this.dustAt(point.X, point.Y, i % 2 ? HONEY : HONEY2, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, 0), 1.4, false);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        const player = Main.player[proj.owner];
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, HONEY, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1, false);
        sparkle(point.X, point.Y, Color.new(255, 200, 60, 0), 1.1);
        if (state === StickState.HeavySwing) { this.smash(proj, player, point); return; }
        if (state !== StickState.Stab && state !== StickState.Swing) return;
        const now = Number(Main.GameUpdateCount);
        if (now - (beeCd.get(proj.whoAmI) ?? -99) < 8) return;
        if (state === StickState.Stab && Rand.Next(0, 2) === 0) return;
        beeCd.set(proj.whoAmI, now);
        spawnBee(proj.GetProjectileSource_FromThis(), player, point.X, point.Y, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), this.value(proj, state, this.HitBeeShare));
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && proj.ai.get_Item(1) / this.HeavyTime > 0.35) { this.smash(proj, player, point); return; }
        if (state === StickState.Stab) return;
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, HONEY, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.1, false);
    }

    AI(proj) {
        super.AI(proj);
        if (proj.active) recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }
    OnSpawn(proj) { smashed.delete(proj.whoAmI); beeCd.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { forgetSmear(proj); super.OnKill(proj, timeLeft); }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.75); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            if (state === StickState.Spin) {
                // the swarm circling the player
                const c = player.MountedCenter, tk = Number(Main.GameUpdateCount);
                for (let i = 0; i < 6; i++) {
                    const ang = tk * (0.13 + i * 0.01) + i * 1.05;
                    const r = 34 + 10 * Math.sin(tk * 0.2 + i * 2);
                    const x = c.X + Math.cos(ang) * r, y = c.Y + Math.sin(ang * 1.3) * r * 0.6;
                    drawGlow(x, y, 6, glow(255, 190, 30, 0.6));
                    drawGlow(x, y, 2.5, glow(255, 250, 200, 0.9));
                }
            }
        } catch (e) { }
        return res;
    }
}
