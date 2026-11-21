import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow } from './../../Sticks/StickFX.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { carries } from './../../Sticks/StickInventory.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const SHADOW = 27, DARK = 62; // shadowflame, purple torch

const sealed = new Map();     // npc -> tick a Yin Seal was placed (one at a time per enemy)
const horizons = new Set();

// Shared by Yin & Yang: heavy swing "Harmony" (carrying the other stick summons a spinning Taijitu)
export function harmony(stick, proj, x, y, otherName) {
    const player = Main.player[proj.owner];
    if (!carries(player, otherName)) return;
    Effects.PlaySound(SoundID.Item4, x, y, 1, -0.2, 0.7);
    stick.shoot(proj, 'Taijitu', x, y, 0, 0, stick.shareDamage(proj, StickState.HeavySwing, stick.HarmonyShare), 3);
}

// Yin Stick - the dark half: draws everything in.
//  - Hits drag enemies toward you and inflict Slow.
//  - Wide swing "Yin Seal": enemies it hits get a dark seal that implodes after a moment,
//    damaging and pulling together everything around it.
//  - Heavy swing "Event Horizon": opens a small black hole where it lands that sucks enemies in for 2s.
//  - Harmony: with the Yang Stick in your inventory, the heavy swing also summons a spinning Taijitu.
export class YinStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 94;
    HeavyDPSMult = 1.55;     // + black hole (+ taijitu)
    BaseKnockback = 1;       // it pulls instead of pushing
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

    Pull = 4.5;
    SealShare = 0.5;         // implosion = 50% of the wide swing (to everything near it)
    HoleShare = 0.13;        // black hole bite (every 15 ticks inside its core)
    HarmonyShare = 0.13;     // taijitu bite (every 15 ticks)
    Colors = [[60, 20, 110], [150, 80, 230], [235, 215, 255]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) {
            // dust spirals inward to the head
            const tip = this.tipPos(proj), a = Rand.NextFloat(0, 6.28);
            this.dustAt(tip.X + Math.cos(a) * 24, tip.Y + Math.sin(a) * 24, SHADOW, -Math.cos(a) * 2.5, -Math.sin(a) * 2.5, 1);
        }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item103, player.Center.X, player.Center.Y, 1, -0.3, 0.35); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.35, 0.1, 0.6);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? SHADOW : DARK, 0, 0, 1);
        }
        if (state === StickState.HeavySwing && prevT < 0.75 && t >= 0.75) { const p = this.tipPos(proj, 0.5); this.horizon(proj, p.X, p.Y); }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, SHADOW, 0, 0, 1.1);
    }

    horizon(proj, x, y) {
        if (horizons.has(proj.whoAmI)) return;
        horizons.add(proj.whoAmI);
        Effects.PlaySound(SoundID.Item113, x, y, 1, -0.5, 0.8);
        this.shoot(proj, 'BlackHole', x, y, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.HoleShare), 0);
        harmony(this, proj, x, y, 'YangStick');
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) {
            const a = Rand.NextFloat(0, 6.28);
            this.dustAt(point.X + Math.cos(a) * 18, point.Y + Math.sin(a) * 18, SHADOW, -Math.cos(a) * 2, -Math.sin(a) * 2, 1.1);
        }
        try { npc.AddBuff(BuffID.Slow, 120, false); } catch (e) { }
        if (movable(npc)) {
            const dx = player.Center.X - npc.Center.X, dy = player.Center.Y - npc.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (d > 40) {
                const k = this.Pull * Math.min(1, npc.knockBackResist) * (state === StickState.HeavySwing ? 1.6 : 1);
                npc.velocity = Vector2.new(npc.velocity.X * 0.3 + dx / d * k, npc.velocity.Y * 0.3 + dy / d * k * 0.7 - 1);
                npc.netUpdate = true;
            }
        }
        if (state === StickState.HeavySwing) { this.horizon(proj, point.X, point.Y); return; }
        if (state === StickState.WideSwing && npc.lifeMax > 5) {
            const now = Number(Main.GameUpdateCount), s = sealed.get(npc.whoAmI);
            if (s !== undefined && now - s < 60 && now >= s) return;
            sealed.set(npc.whoAmI, now);
            this.shoot(proj, 'YinSeal', npc.Center.X, npc.Center.Y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.SealShare), 0, npc.whoAmI);
        }
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing) this.horizon(proj, point.X, point.Y - 30);
    }

    OnSpawn(proj) { horizons.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { horizons.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
        try { const tip = this.tipPos(proj, 0.45); drawGlow(tip.X, tip.Y, 12, glow(120, 50, 220, 0.35)); } catch (e) { }
        return res;
    }
}
