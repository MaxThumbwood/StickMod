import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnBlast } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const ADAMANTITE = 50, RED = 60;

const quaked = new Set();

// Adamantite Maul-Staff - huge, heavy and slow; it barely bends.
//  - Every hit lands like a hammer: big knockback and a crimson rock spray.
//  - Wide swing that touches the ground: 3 adamantite spikes burst up in front of you.
//  - Heavy swing "Fault Line": the slam splits the ground - a fissure races forward
//    raising a line of growing adamantite spikes (from the ground under the target if it hit one).
export class AdamantiteStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 124;            // + spikes
    SwingSoundPitch = -0.2;
    HeavyDPSMult = 1.7;      // + fault line
    BaseKnockback = 8;
    SizeScale = 1.35;
    HitThickness = 7;
    Bend = 0.12;
    WideScale = 1.4;
    HeavyScale = 1.5;

    StabTime = 18;
    SwingTime = 22; SwingArc = 2.6;
    WideTime = 28; WideArc = 4.2;
    HeavyTime = 32; HeavyArc = 4.4;
    SpinSpeed = 0.27;
    StabRecovery = 8; SwingRecovery = 11; WideRecovery = 15; HeavyRecovery = 21;
    BodyLean = 1.3; LungeSpeed = 2; HeavyHop = 4;

    SpikeShare = 0.32;        // heavy fissure spikes, each
    WideSpikeShare = 0.3;
    FissureSteps = 8;
    Colors = [[150, 10, 30], [235, 50, 70], [255, 200, 200]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.6 + pull * 1.5), -6, 1);
        if (Rand.Next(0, 5) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, RED, 0, -0.5, 1); }
    }

    // the slam is raised high, then crashes down
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.85 : 0.55; }
    swingEase(state, t) {
        if (state !== StickState.HeavySwing) return easeInOut(t);
        return t < 0.35 ? 0.1 * easeInOut(t / 0.35) : 0.1 + 0.9 * Math.pow((t - 0.35) / 0.65, 0.55);
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.5, 0.9); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.8, 0.15, 0.2);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, RED, 0, 0, 1);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, RED, 0, 0, 1.1);
    }

    // AdamantiteFissure: ai0 = direction, ai1 = spikes, ai2 = growth per step
    faultLine(proj, player, x, y, heavy) {
        if (quaked.has(proj.whoAmI)) return;
        quaked.add(proj.whoAmI);
        const dir = proj.localAI.get_Item(2) || player.direction;
        Effects.PlaySound(heavy ? SoundID.Item14 : SoundID.Item70, x, y, 1, heavy ? -0.4 : 0, 1);
        for (let i = 0; i < (heavy ? 18 : 8); i++) this.dustAt(x, y, i % 2 ? ADAMANTITE : 31, Rand.NextFloat(-5, 5), Rand.NextFloat(-6, -1), 1.4, false);
        const state = heavy ? StickState.HeavySwing : StickState.WideSwing;
        const dmg = this.shareDamage(proj, state, heavy ? this.SpikeShare : this.WideSpikeShare);
        if (heavy) spawnBlast(proj, x, y, 90, this.shareDamage(proj, state, 0.25), 8, 10);
        this.shoot(proj, 'AdamantiteFissure', x, y, 0, 0, dmg, 6, dir, heavy ? this.FissureSteps : 3, heavy ? 0.07 : 0);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? ADAMANTITE : RED, Rand.NextFloat(-3.5, 3.5), Rand.NextFloat(-4, 1), 1.2, i % 2 === 0);
        if (state === StickState.HeavySwing) this.faultLine(proj, Main.player[proj.owner], npc.Center.X, npc.position.Y + npc.height, true);
        else if (state !== StickState.Stab) Effects.PlaySound(SoundID.Item70, point.X, point.Y, 1, 0.3, 0.35);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.faultLine(proj, player, point.X, point.Y, true);
        else if (state === StickState.WideSwing) this.faultLine(proj, player, point.X, point.Y, false);
        else if (state !== StickState.Stab) for (let i = 0; i < 4; i++) this.dustAt(point.X, point.Y, ADAMANTITE, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, false);
    }

    OnSpawn(proj) { quaked.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { quaked.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.6, 1.5); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            if (state === StickState.Spin || state === StickState.HeavySwing) {
                const tip = this.tipPos(proj, 0.45);
                drawGlow(tip.X, tip.Y, 14, glow(255, 40, 60, 0.35));
            }
        } catch (e) { }
        return res;
    }
}
