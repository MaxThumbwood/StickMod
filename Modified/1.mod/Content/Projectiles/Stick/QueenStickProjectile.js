import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnBlast } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GEL = 243, BLUE = 68, PINK = 69;

const slimeCd = new Map();  // player -> tick of the last slimeling
const pogoCd = new Map();   // player -> tick of the last pogo bounce
const slams = new Map();    // proj -> { diving, landed, startTick }

function noFallDamage(player) {
    try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
}
function grounded(player) { return Math.abs(player.velocity.Y) < 0.01; }

// Queen Quarter Stick - dropped by Queen Slime (25%). A bouncy, gel-coated royal staff.
//  - Hits shake off CRYSTAL SLIMELINGS that hop after enemies (max 3, 0.66s cooldown).
//  - Bouncy: hitting an enemy while falling bounces you back up, like a pogo.
//  - Twirling in the air slows your fall.
//  - Wide swing "Crystal Volley": tosses 5 crystal spikes into the air that rain down ahead of you.
//  - Heavy swing "Royal Slam": leap up and crash down - two waves of gel roll out along the ground.
export class QueenStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 122;             // + slimelings
    HeavyDPSMult = 1.85;      // + slam & gel waves
    BaseKnockback = 6;
    SizeScale = 1.2;
    Bend = 1.1;              // gel-coated and wobbly
    WideBend = 1.8;
    WideScale = 1.35;
    HeavyScale = 1.4;

    StabTime = 13;
    SwingTime = 16; SwingArc = 2.6;
    WideTime = 21; WideArc = 4.3;
    HeavyTime = 28; HeavyArc = 4.6;
    SpinSpeed = 0.33;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;   // the slam does its own jump

    SlimeShare = 0.36;       // each slimeling touch
    SlimeCooldown = 40;
    SpikeShare = 0.24;
    SpikeRelease = 0.5;
    SlamShare = 0.62;
    WaveShare = 0.52;
    Colors = [[150, 90, 230], [255, 140, 230], [190, 235, 255]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, GEL, 0, 1, 0.9, false); }
    }

    // the slam is a big overhead crash
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.85 : 0.5; }

    spinSound(player) { Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, 0.3, 0.4); }

    OnAttackStart(proj, player, state) {
        if (state !== StickState.HeavySwing) return;
        slams.set(proj.whoAmI, { diving: false, landed: false, airborne: !grounded(player) });
        if (grounded(player)) {
            player.velocity = Vector2.new(player.velocity.X, -9);
            Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, -0.2, 0.8);
            for (let i = 0; i < 8; i++) this.dustAt(player.Center.X, player.position.Y + player.height, GEL, Rand.NextFloat(-3, 3), Rand.NextFloat(-2, 0), 1.2, false);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.6, 0.4, 0.8);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? GEL : (Rand.Next(0, 2) ? BLUE : PINK), 0, 0.5, 1, false);
        }
        if (state === StickState.WideSwing && prevT < this.SpikeRelease && t >= this.SpikeRelease) this.volley(proj, player);
    }

    volley(proj, player) {
        Effects.PlaySound(SoundID.Item101, player.Center.X, player.Center.Y, 1, 0.4, 0.7);
        const c = player.MountedCenter, dir = new ProjAI(proj, true)[2] || player.direction;
        const dmg = this.shareDamage(proj, StickState.WideSwing, this.SpikeShare);
        for (let i = 0; i < 5; i++) {
            const vx = dir * (2.5 + i * 1.6) + Rand.NextFloat(-0.4, 0.4), vy = -9 - Rand.NextFloat(0, 1.5);
            this.shoot(proj, 'QueenSpike', c.X, c.Y - 10, vx, vy, dmg, 3);
        }
    }

    slam(proj, player) {
        const s = slams.get(proj.whoAmI);
        if (!s || s.landed) return;
        s.landed = true;
        noFallDamage(player);
        const x = player.Center.X, y = player.position.Y + player.height;
        Effects.PlaySound(SoundID.Item14, x, y, 1, -0.2, 1);
        Effects.PlaySound(SoundID.NPCHit1, x, y, 1, -0.6, 1);
        spawnBlast(proj, x, y - 10, 110, this.shareDamage(proj, StickState.HeavySwing, this.SlamShare), 8, 11);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.WaveShare);
        this.shoot(proj, 'GelWave', x, y - 2, 0, 0, dmg, 6, 1);
        this.shoot(proj, 'GelWave', x, y - 2, 0, 0, dmg, 6, -1);
    }

    // keeps the leap / dive going (also through the recovery)
    slamTick(proj, player, state) {
        const s = slams.get(proj.whoAmI);
        if (!s || s.landed) return;
        const dive = state !== StickState.HeavySwing || this.heavyProgress(proj) >= 0.4;
        if (dive) {
            s.diving = true;
            if (player.velocity.Y < 13) player.velocity = Vector2.new(player.velocity.X * 0.9, Math.max(player.velocity.Y + 2, 6));
        }
        noFallDamage(player);
        if (s.diving && grounded(player)) this.slam(proj, player);
    }

    heavyProgress(proj) {
        const dur = Math.max(1, Math.round(this.HeavyTime * this.effTimeMult(proj)));
        return proj.ai.get_Item(1) / dur;
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, GEL, 0, 0.5, 1, false);
        // floaty gel twirl
        if (!grounded(player) && player.velocity.Y > 1.5) { player.velocity = Vector2.new(player.velocity.X, 1.5); noFallDamage(player); }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 3 ? GEL : (i % 2 ? BLUE : PINK), Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.1, i % 3 === 0);
        const now = Number(Main.GameUpdateCount);
        // pogo bounce
        if (state !== StickState.HeavySwing && state !== StickState.Spin && !grounded(player) && player.velocity.Y > 0.5
            && now - (pogoCd.get(player.whoAmI) ?? -999) >= 15) {
            pogoCd.set(player.whoAmI, now);
            player.velocity = Vector2.new(player.velocity.X, -8);
            noFallDamage(player);
            Effects.PlaySound(SoundID.NPCHit1, player.Center.X, player.Center.Y, 1, 0.4, 0.8);
        }
        if (state === StickState.HeavySwing || npc.lifeMax <= 5) return;
        if (now - (slimeCd.get(player.whoAmI) ?? -999) < this.SlimeCooldown) return;
        slimeCd.set(player.whoAmI, now);
        const dir = point.X >= player.Center.X ? 1 : -1;
        this.shoot(proj, 'CrystalSlimeling', point.X, point.Y - 10, -dir * Rand.NextFloat(1, 3), -5, this.shareDamage(proj, StickState.Swing, this.SlimeShare), 2, 0, Rand.Next(0, 3));
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && grounded(player)) this.slam(proj, player);
        else if (state !== StickState.Stab) for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, GEL, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, false);
    }

    OnSpawn(proj) { slams.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) {
        const s = slams.get(proj.whoAmI);
        if (s && !s.landed) noFallDamage(Main.player[proj.owner]);
        slams.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft);
    }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner], state = new ProjAI(proj)[0];
        recordSmear(this, proj, player, state);
        if (proj.owner === Main.myPlayer) this.slamTick(proj, player, state);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.7); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.42), tk = Number(Main.GameUpdateCount);
            drawGlow(tip.X, tip.Y, 10 + Math.sin(tk * 0.2), glow(160, 200, 255, 0.4));
            drawGlow(tip.X, tip.Y, 4, glow(255, 180, 240, 0.6));
        } catch (e) { }
        return res;
    }
}
