import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const TITANIUM = 146, SILVER = 279, SHARD_DR = 0.02;

// Titanium shards per player: { n, last, dmg }. They fade one by one after 10s without a hit.
const shards = new Map();
export const MAX_SHARDS = 6;
const KEEP = 600, FADE = 60, GAIN_CD = 12;
export function shardCount(player) {
    const s = shards.get(player.whoAmI);
    if (!s) return 0;
    const idle = Number(Main.GameUpdateCount) - s.last;
    if (idle < KEEP) return s.n;
    return Math.max(0, s.n - 1 - Math.floor((idle - KEEP) / FADE));
}
export function shardDamage(player) { return shards.get(player.whoAmI)?.dmg ?? 10; }
function setShards(player, n, dmg) {
    const old = shards.get(player.whoAmI);
    shards.set(player.whoAmI, { n, last: Number(Main.GameUpdateCount), dmg: dmg ?? old?.dmg ?? 10, gain: old?.gain ?? -999 });
}
// Wide swing "Shard Sweep": the barrier flares outward for the swing. player -> { start, end }
const flares = new Map();
export function barrierRadius(player, base) {
    const f = flares.get(player.whoAmI);
    if (!f) return base;
    const now = Number(Main.GameUpdateCount);
    const k = Math.max(0, Math.min(1, (now - f.start) / 6, (f.end - now) / 10));
    return base + 30 * k * (2 - k);
}
export const barrierOf = new Map(); // player -> index of their TitaniumBarrier projectile

// Held every tick (from the item): shard damage reduction, buff, keeps the barrier projectile alive.
export function titaniumHoldTick(player, item) {
    const n = shardCount(player);
    if (n <= 0) return;
    try { player.endurance = player.endurance + SHARD_DR * n; } catch (e) { }
    try {
        const t = ModBuff.getTypeByName('TitaniumWard');
        if (t > 0) player.AddBuff(t, 2, true);
    } catch (e) { }
    if (player.whoAmI !== Main.myPlayer) return;
    const type = ModProjectile.getTypeByName('TitaniumBarrier');
    const idx = barrierOf.get(player.whoAmI);
    if (idx !== undefined && idx >= 0) {
        const p = Main.projectile[idx];
        if (p && p.active && p.type === type && p.owner === player.whoAmI) return;
    }
    let src = null;
    try { src = player.GetProjectileSource_Item(item); } catch (e) { try { src = Terraria.Projectile.GetNoneSource(); } catch (e2) { } }
    try {
        barrierOf.set(player.whoAmI, NewProjectile(src, player.Center, Vector2.new(0, 0), type, 0, 0, player.whoAmI, 0, 0, 0, null));
    } catch (e) { barrierOf.set(player.whoAmI, -1); }
}

const fired = new Set();

// Titanium Trident-Staff - defensive (like Titanium armor's shard barrier).
//  - Hits grow a TITANIUM BARRIER: up to 6 shards orbit you. Each shard gives 2% damage reduction
//    and cuts enemies it passes through. Shards last 10s after your last hit.
//  - Wide swing "Shard Sweep": the barrier flares out wide for the swing, its shards cutting a big ring,
//    and wide-swing hits grow 2 shards instead of 1.
//  - Heavy swing "Shard Storm": every shard is launched at the cursor as a titanium blade.
export class TitaniumStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 108;            // + orbiting shards, damage reduction
    SwingSoundPitch = -0.15;
    HeavyDPSMult = 1.65;     // + shard storm
    BaseKnockback = 6;
    SizeScale = 1.25;
    Bend = 0.3;
    WideScale = 1.35;
    HeavyScale = 1.45;

    StabTime = 14;
    SwingTime = 17; SwingArc = 2.5;
    WideTime = 22; WideArc = 4.3;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.32;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 3; HeavyHop = 3;

    OrbitShare = 0.22;       // a shard cutting an enemy = 22% of a combo swing
    BladeShare = 0.25;       // each launched blade = 25% of the heavy swing
    Colors = [[110, 120, 150], [190, 205, 230], [250, 252, 255]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 5) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, SILVER, 0, 0, 0.8); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.1, 0.9); }

    OnAttackStart(proj, player, state) {
        if (state !== StickState.WideSwing) return;
        const now = Number(Main.GameUpdateCount);
        flares.set(player.whoAmI, { start: now, end: now + Math.round(this.WideTime * this.effTimeMult(proj)) + 10 });
        if (shardCount(player) > 0) Effects.PlaySound(SoundID.Item37, player.Center.X, player.Center.Y, 1, -0.3, 0.6);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.45, 0.5, 0.6);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, SILVER, 0, 0, 0.8);
        }
        if (state === StickState.HeavySwing && prevT < 0.4 && t >= 0.4 && !fired.has(proj.whoAmI)) {
            fired.add(proj.whoAmI);
            this.shardStorm(proj, player);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, SILVER, 0, 0, 0.9);
    }

    shardStorm(proj, player) {
        const n = shardCount(player);
        if (n <= 0) return;
        setShards(player, 0);
        Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, 0.4, 0.9);
        const c = player.MountedCenter, aim = proj.ai.get_Item(2);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.BladeShare);
        const tk = Number(Main.GameUpdateCount);
        for (let i = 0; i < n; i++) {
            // leave from each shard's place in the orbit, converging on the cursor
            const o = tk * 0.07 + i / n * Math.PI * 2;
            const sx = c.X + Math.cos(o) * 44, sy = c.Y + Math.sin(o) * 44;
            const a = aim + (i / Math.max(1, n - 1) - 0.5) * 0.25;
            this.shoot(proj, 'TitaniumBlade', sx, sy, Math.cos(a) * 15, Math.sin(a) * 15, dmg, 3);
        }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? TITANIUM : SILVER, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1, i % 2 === 0);
        if (state === StickState.HeavySwing || npc.lifeMax <= 5) return;
        const now = Number(Main.GameUpdateCount);
        const s = shards.get(player.whoAmI);
        const n = shardCount(player);
        const dmg = this.shareDamage(proj, StickState.Swing, this.OrbitShare);
        if (s && now - s.gain < GAIN_CD) { setShards(player, n, dmg); return; }
        if (n < MAX_SHARDS) Effects.PlaySound(SoundID.Item37, point.X, point.Y, 1, 0.2 + n * 0.1, 0.5);
        setShards(player, Math.min(MAX_SHARDS, n + (state === StickState.WideSwing ? 2 : 1)), dmg);
        shards.get(player.whoAmI).gain = now;
    }

    OnSpawn(proj) { fired.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { fired.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.6); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.42);
            drawGlow(tip.X, tip.Y, 6, glow(120, 200, 255, 0.5));
        } catch (e) { }
        return res;
    }
}
