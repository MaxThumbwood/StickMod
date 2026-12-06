import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, hostileNPCs } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, spawnBlast, spawnBurst } from './../../Sticks/StickFX.js';

const { Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const MYTHRIL = 49, GREEN = 61, EMERALD = 89;

// Resonance marks: npc index -> { n, last, mark (MythrilMark projectile index) }
export const resonance = new Map();
export const MARK_LIFE = 240;
export function marksOn(idx) {
    const m = resonance.get(idx);
    if (!m) return 0;
    if (Number(Main.GameUpdateCount) - m.last > MARK_LIFE) { resonance.delete(idx); return 0; }
    return m.n;
}

// Mythril Glaive - a crystal staff that resonates.
//  - Hits RESONATE enemies: each hit carves a glowing rune ring around them (lasts 4s).
//  - The 3rd ring SHATTERS: a crystal burst damages the enemy and those near it, flinging mythril shards.
//  - Wide swing "Sympathetic Resonance": each enemy it hits passes a rune on to up to 3 enemies
//    near it through glowing crystal links.
//  - Twirling carves up to 2 runes without shattering.
//  - Heavy swing "Resonant Break": every resonating enemy within 25 tiles shatters at once.
export class MythrilStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 114;             // + shatters
    HeavyDPSMult = 1.75;
    BaseKnockback = 5;
    SizeScale = 1.2;
    Bend = 0.45;
    WideScale = 1.35;
    HeavyScale = 1.4;

    StabTime = 13;
    SwingTime = 16; SwingArc = 2.5;
    WideTime = 21; WideArc = 4.3;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.33;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 3;

    ShatterShare = 0.72;     // shatter blast = 55% of a combo swing
    ShardShare = 0.22;       // each of the 4 shards
    BreakRange = 400;
    SpreadRange = 170;
    SpreadCount = 3;
    Colors = [[30, 150, 110], [110, 235, 180], [230, 255, 240]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, EMERALD, 0, 0, 0.8); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, 0.5, 0.25); }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.2, 0.75, 0.5);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.25, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? GREEN : EMERALD, 0, 0, 0.9);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, EMERALD, 0, 0, 1);
    }

    OnAttackStart(proj, player, state) {
        if (state !== StickState.HeavySwing) return;
        // Resonant Break: shatter every marked enemy nearby (damage scales with its rings)
        const c = player.Center;
        let any = false;
        for (const idx of hostileNPCs()) {
            const n = marksOn(idx), npc = Main.npc[idx];
            if (n <= 0 || !npc || !npc.active) continue;
            if (Math.hypot(npc.Center.X - c.X, npc.Center.Y - c.Y) > this.BreakRange) continue;
            this.shatter(proj, npc, n / 3 * 1.5);
            any = true;
        }
        if (any) Effects.PlaySound(SoundID.Item29, c.X, c.Y, 1, -0.3, 0.8);
    }

    shatter(proj, npc, k) {
        resonance.delete(npc.whoAmI);
        const x = npc.Center.X, y = npc.Center.Y;
        Effects.PlaySound(SoundID.Item27, x, y, 1, 0.1, 0.9);
        spawnBurst(proj, x, y, Math.max(90, npc.width * 1.6), 5);
        spawnBlast(proj, x, y, Math.max(80, npc.width + 50), this.shareDamage(proj, StickState.Swing, this.ShatterShare * k), 4, 8);
        const dmg = this.shareDamage(proj, StickState.Swing, this.ShardShare * k);
        const base = Rand.NextFloat(0, Math.PI * 2);
        for (let i = 0; i < 4; i++) {
            const a = base + i / 4 * Math.PI * 2, sp = Rand.NextFloat(7, 9);
            this.shoot(proj, 'MythrilShard', x + Math.cos(a) * (npc.width / 2 + 10), y + Math.sin(a) * (npc.height / 2 + 10), Math.cos(a) * sp, Math.sin(a) * sp, dmg, 2);
        }
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? MYTHRIL : EMERALD, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1, i % 2 === 0);
        if (npc.lifeMax <= 5) return;
        if (state === StickState.WideSwing) this.spread(proj, npc);
        this.addRune(proj, npc, state, point);
    }

    // wide swing: pass a rune on to the closest enemies around the one that was hit
    spread(proj, src) {
        const near = [];
        for (const idx of hostileNPCs()) {
            const n = Main.npc[idx];
            if (!n || !n.active || idx === src.whoAmI || n.lifeMax <= 5 || n.dontTakeDamage || n.life <= 0) continue;
            const d = Math.hypot(n.Center.X - src.Center.X, n.Center.Y - src.Center.Y);
            if (d <= this.SpreadRange) near.push([d, n]);
        }
        near.sort((a, b) => a[0] - b[0]);
        for (const [, n] of near.slice(0, this.SpreadCount)) {
            this.shoot(proj, 'MythrilLink', src.Center.X, src.Center.Y, 0, 0, 0, 0, src.whoAmI, n.whoAmI);
            this.addRune(proj, n, StickState.Swing, n.Center);
        }
    }

    addRune(proj, npc, state, point) {
        const idx = npc.whoAmI;
        let n = marksOn(idx) + (state === StickState.HeavySwing ? 2 : 1);
        // twirling only builds runes (up to 2) - release the heavy swing to break them
        if (state === StickState.Spin) n = Math.min(2, n);
        if (n >= 3) { this.shatter(proj, npc, 1); return; }
        const now = Number(Main.GameUpdateCount);
        const m = resonance.get(idx);
        resonance.set(idx, { n, last: now });
        Effects.PlaySound(SoundID.Item29, point.X, point.Y, 1, 0.3 + n * 0.25, 0.35);
        // one rune projectile per enemy draws its rings
        if (!m) this.shoot(proj, 'MythrilMark', npc.Center.X, npc.Center.Y, 0, 0, 0, 0, idx);
    }

    OnSpawn(proj) { forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
            const tip = this.tipPos(proj, 0.48), tk = Number(Main.GameUpdateCount);
            drawGlow(tip.X, tip.Y, 9 + 2 * Math.sin(tk * 0.25), glow(80, 255, 180, 0.45));
        } catch (e) { }
        return res;
    }
}
