import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFlare, glow, sparkle, spawnFlash, spawnBlast, spawnBurst, Palette } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, SoundID } = Terraria.ID;

const dashes = new Map();     // proj -> { ticks, dir, hit }
const dashReady = new Map();  // player -> tick when the wide dash is ready again
const slammed = new Set();    // heavy swings that already did their big hit
const readyShown = new Map(); // player -> cooldown end already announced

// Called every tick while the item is held: the eye glints when the dash is ready again.
export function eyeHoldTick(player) {
    const ready = dashReady.get(player.whoAmI);
    if (ready === undefined || Number(Main.GameUpdateCount) < ready || readyShown.get(player.whoAmI) === ready) return;
    readyShown.set(player.whoAmI, ready);
    Effects.PlaySound(SoundID.Item4, player.Center.X, player.Center.Y, 1, 0.6, 0.5);
    for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        const d = Terraria.Dust.NewDustPerfect(Vector2.new(player.Center.X, player.Center.Y - 6), DustID.Blood, Vector2.new(Math.cos(a) * 2.5, Math.sin(a) * 2.5), 0, Color.White, 1.2);
        d.noGravity = true;
    }
    sparkle(player.Center.X, player.Center.Y - 30, Color.new(255, 80, 70, 0), 1.5);
}

// Eye of Cthulhu Stick - drops from the Eye of Cthulhu (4%).
//  Wide swing  "Cthulhu Dash": dashes forward like the Shield of Cthulhu while slashing,
//                              bouncing off the first enemy it hits. 3 second cooldown
//                              (without the dash it's a normal wide swing).
//  Heavy swing "Cthulhu Slam": dashes in (shares the 3s dash cooldown - on cooldown it slams
//                              in place); when the slash connects, the Eye slams down with a
//                              huge, heavy-hitting shockwave where a giant eye glares open.
//  Twirl: the eye glares - blood trails from the staff.
export class EyeStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 34;
    HeavyDPSMult = 1.45;     // + the slam shockwave
    BaseKnockback = 5.5;
    SizeScale = 1.12;
    Bend = 0.5;
    WideScale = 1.3;
    HeavyScale = 1.4;

    StabTime = 14;
    SwingTime = 18; SwingArc = 2.5;
    WideTime = 22; WideArc = 3.6;
    HeavyTime = 30; HeavyArc = 4.4;
    SpinSpeed = 0.33;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 1.2; LungeSpeed = 3; HeavyHop = 0;

    DashSpeed = 13;          // Shield of Cthulhu-like burst
    DashTicks = 11;
    DashCooldown = 180;      // wide dash: 3 seconds
    SlamShare = 0.65;        // slam shockwave = 65% of the heavy swing
    SlamSize = 160;

    Colors = [[170, 15, 20], [255, 80, 60], [255, 225, 210]];

    // the heavy is dash first, then an overhead slam
    swingStartBias(state) { return state === StickState.HeavySwing ? 0.6 : 0.5; }
    swingEase(state, t) {
        if (state === StickState.HeavySwing) {
            if (t < 0.3) return -0.1 * easeInOut(t / 0.3);
            if (t < 0.55) { const u = (t - 0.3) / 0.25; return -0.1 + 1.1 * u * u; }
            return 1;
        }
        return easeInOut(t);
    }

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (pull > 0.3 && Rand.Next(0, 4) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, DustID.Blood, 0, 0.5, 1, false);
        }
    }

    dashIsReady(player) { return Number(Main.GameUpdateCount) >= (dashReady.get(player.whoAmI) ?? 0); }

    OnAttackStart(proj, player, state) {
        let dash = false;
        if ((state === StickState.WideSwing || state === StickState.HeavySwing) && this.dashIsReady(player)) {
            dash = true;
            dashReady.set(player.whoAmI, Number(Main.GameUpdateCount) + this.DashCooldown);
            try {
                const cd = ModBuff.getTypeByName('GazeCooldown');
                if (cd > 0) player.AddBuff(cd, this.DashCooldown, true);
            } catch (e) { }
        }
        if (!dash) return;
        dashes.set(proj.whoAmI, { ticks: this.DashTicks, dir: player.direction, hit: false });
        Effects.PlaySound(SoundID.Roar, player.Center.X, player.Center.Y, 0, 0.3, 0.5);
        for (let i = 0; i < 12; i++) this.dustAt(player.Center.X, player.Center.Y + Rand.NextFloat(-16, 16), DustID.Blood, -player.direction * Rand.NextFloat(2, 5), Rand.NextFloat(-2, 1), 1.4, false);
    }

    endDash(player, d) {
        d.ticks = 0;
        try { player.eocDash = 0; player.armorEffectDrawShadowEOCShield = false; } catch (e) { }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5, 0.1, 0.1);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, DustID.Blood, 0, 0, 1.1, false);
        }
        const d = dashes.get(proj.whoAmI);
        if (d && d.ticks > 0) {
            d.ticks--;
            if (proj.owner === Main.myPlayer) {
                const slow = d.ticks < 3 ? 0.6 : 1;
                player.velocity = Vector2.new(d.dir * this.DashSpeed * slow, Math.min(player.velocity.Y, 2));
            }
            try { player.eocDash = 15; player.armorEffectDrawShadowEOCShield = true; } catch (e) { }
            for (let i = 0; i < 2; i++) this.dustAt(player.Center.X - d.dir * 10, player.Center.Y + Rand.NextFloat(-14, 14), DustID.Blood, -d.dir * 2, 0, 1.3);
            if (d.ticks === 0) this.endDash(player, d);
        }
        if (state === StickState.HeavySwing && proj.owner === Main.myPlayer && prevT < 0.62 && t >= 0.62 && !slammed.has(proj.whoAmI)) {
            this.slam(proj, player, this.tipPos(proj, 0.4));
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, DustID.Blood, 0, 0, 1.2, false);
        this.light(a.X, a.Y, 0.5, 0.1, 0.1);
    }

    // the big hit
    slam(proj, player, point) {
        if (slammed.has(proj.whoAmI)) return;
        slammed.add(proj.whoAmI);
        const mult = proj.localAI.get_Item(1) || 1;
        const dmg = Math.max(1, Math.round(this.damageValueFor(StickState.HeavySwing) * mult * this.SlamShare));
        spawnBlast(proj, point.X, point.Y, this.SlamSize, dmg, 9, 3);
        spawnBurst(proj, point.X, point.Y, this.SlamSize, 0);
        Effects.PlaySound(SoundID.Item14, point.X, point.Y, 1, -0.3, 1);
        Effects.PlaySound(SoundID.NPCDeath1, point.X, point.Y, 1, -0.2, 0.8);
        for (let i = 0; i < 16; i++) this.dustAt(point.X, point.Y, DustID.Blood, Rand.NextFloat(-6, 6), Rand.NextFloat(-7, 1), 1.6, false);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DustID.Blood, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.3, false);
        sparkle(point.X, point.Y, Color.new(255, 90, 70, 0), 1.2);
        const d = dashes.get(proj.whoAmI);
        let bounced = false;
        if (d && d.ticks > 0 && !d.hit) {
            bounced = true;
            // Shield of Cthulhu bounce
            d.hit = true;
            this.endDash(player, d);
            player.velocity = Vector2.new(-d.dir * 6, -4.5 * player.gravDir);
            player.immune = true;
            player.immuneTime = Math.max(player.immuneTime, 15);
            Effects.PlaySound(SoundID.NPCHit1, point.X, point.Y);
        }
        if (state === StickState.HeavySwing && (bounced || proj.ai.get_Item(1) / this.HeavyTime > 0.3)) this.slam(proj, player, point);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.HeavySwing && proj.ai.get_Item(1) / this.HeavyTime > 0.35) { this.slam(proj, player, point); return; }
        if (state === StickState.Stab) return;
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, DustID.Blood, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.2, false);
    }

    AI(proj) {
        super.AI(proj);
        if (proj.active) recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    OnSpawn(proj) {
        dashes.delete(proj.whoAmI); slammed.delete(proj.whoAmI); forgetSmear(proj);
        super.OnSpawn(proj);
    }
    OnKill(proj, timeLeft) {
        const d = dashes.get(proj.whoAmI);
        if (d && d.ticks > 0) this.endDash(Main.player[proj.owner], d);
        dashes.delete(proj.whoAmI); forgetSmear(proj);
        super.OnKill(proj, timeLeft);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.9); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.47);
            const pulse = 0.85 + 0.15 * Math.sin(Number(Main.GameUpdateCount) * 0.25);
            drawGlow(tip.X, tip.Y, 12 * pulse, glow(200, 20, 20, state === StickState.Recover ? 0.3 : 0.55));
            if (dashes.get(proj.whoAmI)?.ticks > 0) drawFlare(tip.X, tip.Y, 1, glow(255, 120, 100, 0.8));
        } catch (e) { }
        return res;
    }
}
