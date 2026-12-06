import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnBlast, spawnBurst } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const ORICHALCUM = 145, PINK = 242, PETAL = 166;

const petalCd = new Map();  // player -> tick of the last petal call
const bloomed = new Set();

// Orichalcum Blossom - a flowering staff (like Orichalcum armor's petals).
//  - Hits call ORICHALCUM PETALS that flutter in from the side and cut through the target (0.25s cooldown).
//    A wide swing calls 2.
//  - Heavy swing "Full Bloom": a giant flower opens where it lands and sheds a spiral of petals.
export class OrichalcumStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 114;             // + petals
    HeavyDPSMult = 1.7;      // + bloom
    BaseKnockback = 4.5;
    SizeScale = 1.2;
    Bend = 0.95;             // a supple flower stem
    WideBend = 1.8;
    WideScale = 1.4;
    HeavyScale = 1.4;

    StabTime = 12;
    SwingTime = 15; SwingArc = 2.6;
    WideTime = 21; WideArc = 4.4;
    HeavyTime = 25; HeavyArc = 5.2;
    SpinSpeed = 0.34;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    PetalShare = 0.36;       // each petal = 28% of the attack that called it
    WidePetalShare = 0.2;    // wide swing: 2 petals at 20%
    PetalCooldown = 15;
    BloomShare = 0.55;       // bloom blast
    BloomPetalShare = 0.2;   // each of the 8 spiral petals
    Colors = [[200, 50, 170], [255, 130, 220], [255, 235, 250]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, PETAL, Rand.NextFloat(-1, 1), 0.5, 0.9, false); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item24, player.Center.X, player.Center.Y, 1, 0.3, 0.5); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.7, 0.25, 0.6);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? PINK : PETAL, 0, 0.3, 1, Rand.Next(0, 3) !== 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, PETAL, 0, 0.5, 1, false);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, PINK, 0, 0, 0.9);
    }

    // A petal enters from the side the player isn't facing, high or low, and flies through the target.
    callPetal(proj, player, tx, ty, dmg) {
        const side = -player.direction, a = Rand.NextFloat(-0.7, 0.7);
        const dist = Rand.NextFloat(240, 300);
        const sx = tx + side * Math.cos(a) * dist, sy = ty + Math.sin(a) * dist - 40;
        const dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy) || 1, sp = 13;
        this.shoot(proj, 'OrichalcumPetal', sx, sy, dx / d * sp, dy / d * sp, dmg, 2, Rand.NextFloat(0, 6.28));
    }

    bloom(proj, player, x, y) {
        if (bloomed.has(proj.whoAmI)) return;
        bloomed.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item29, x, y, 1, -0.4, 0.6);
        Effects.PlaySound(SoundID.Grass, x, y, 1, 0.2, 1);
        spawnBurst(proj, x, y, 170, 4);
        spawnBlast(proj, x, y, 120, this.shareDamage(proj, StickState.HeavySwing, this.BloomShare), 4, 9);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.BloomPetalShare), base = Rand.NextFloat(0, 6.28);
        for (let i = 0; i < 8; i++) {
            const a = base + i / 8 * Math.PI * 2, sp = 7;
            // ai1 = 1: spiral petal (curls as it flies)
            this.shoot(proj, 'OrichalcumPetal', x + Math.cos(a) * 20, y + Math.sin(a) * 20, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 2, a, 1);
        }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? ORICHALCUM : PINK, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1, i % 2 === 0);
        if (state === StickState.HeavySwing) { this.bloom(proj, player, point.X, point.Y); return; }
        if (npc.lifeMax <= 5) return;
        const now = Number(Main.GameUpdateCount);
        if (now - (petalCd.get(player.whoAmI) ?? -999) < this.PetalCooldown) return;
        petalCd.set(player.whoAmI, now);
        const wide = state === StickState.WideSwing;
        const count = wide ? 2 : 1;
        const dmg = this.shareDamage(proj, state, wide ? this.WidePetalShare : this.PetalShare);
        for (let i = 0; i < count; i++) this.callPetal(proj, player, npc.Center.X, npc.Center.Y, dmg);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.bloom(proj, player, point.X, point.Y - 16);
    }

    OnSpawn(proj) { bloomed.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { bloomed.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 9, glow(255, 100, 210, 0.35));
            drawGlow(tip.X, tip.Y, 3, glow(255, 230, 140, 0.6));
        } catch (e) { }
        return res;
    }
}
