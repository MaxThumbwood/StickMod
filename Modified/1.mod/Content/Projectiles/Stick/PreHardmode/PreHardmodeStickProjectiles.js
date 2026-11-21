import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { ProjAI } from './../../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile, hostileNPCs, strikeNPC } from './../../../Sticks/StickProjectile.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;

// ---------------------------------------------------------------------------------------------
// Early-game sticks (turn 27): the six pre-hardmode ore sticks, seven gem sticks, two fishing
// sticks and two Halloween (Goodie Bag) sticks. Shared helpers live in PreStick.
// ---------------------------------------------------------------------------------------------

const VANILLA = { AmethystBolt: 121, TopazBolt: 122, SapphireBolt: 123, EmeraldBolt: 124, RubyBolt: 125, DiamondBolt: 126,
    AmberBolt: 597, WaterBolt: 27, CandyCorn: 311, JackOLantern: 312 };
const BUFF = { OnFire: 24, Midas: 72, Wet: 103 };
const hitCount = new Map();   // `${player}:${stick}` -> hits / attacks counter
const onceSet = new Set();    // `${proj}:${tag}` - once-per-attack effects
const now = () => Number(Main.GameUpdateCount);

class PreStick extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }
    DustType = 1;
    DustScale = 0.9;
    Glow = null;              // [r, g, b] light at the tip
    TrailChance = 3;          // 1 in N ticks during the fast part of a swing

    count(player, tag = '') { const k = player.whoAmI + ':' + this.constructor.name + tag; const n = (hitCount.get(k) || 0) + 1; hitCount.set(k, n); return n; }
    once(proj, tag) { const k = proj.whoAmI + ':' + tag; if (onceSet.has(k)) return false; onceSet.add(k); return true; }
    OnSpawn(proj) { for (const t of ['shock', 'heavy', 'wide']) onceSet.delete(proj.whoAmI + ':' + t); super.OnSpawn(proj); }
    aimNow(proj, player) { try { return this.updateAim(proj, player); } catch (e) { return player.direction > 0 ? 0 : Math.PI; } }

    // a vanilla projectile (owner only)
    vanilla(proj, type, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0) {
        if (proj.owner !== Main.myPlayer) return -1;
        try { return NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy), type, dmg, kb, proj.owner, a0, a1, 0, null); }
        catch (e) { return -1; }
    }
    // the Metal Stick's damaging shockwave (MagmaBlast mode 1), once per attack
    shockwave(proj, x, y, size, k) {
        if (!this.once(proj, 'shock')) return;
        this.shoot(proj, 'MagmaBlast', x, y, 0, 0, this.shareDamage(proj, StickState.HeavySwing, k), this.BaseKnockback * 1.3, size, 1);
        for (let i = 0; i < 12; i++) this.dustAt(x, y, this.DustType, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 0), 1.2, false);
        Effects.PlaySound(SoundID.Item14, x, y);
    }
    OnAttackTick(proj, player, state, t, prevT) {
        if (t > 0.35 && Rand.Next(0, this.TrailChance) === 0) {
            const tip = this.tipPos(proj);
            this.dustAt(tip.X, tip.Y, this.DustType, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), this.DustScale);
        }
        if (this.Glow) { const tip = this.tipPos(proj); this.light(tip.X, tip.Y, this.Glow[0], this.Glow[1], this.Glow[2]); }
    }
    OnSpinTick(proj, player, ticks) {
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj, Rand.Next(0, 2) ? 0.5 : -0.5); this.dustAt(tip.X, tip.Y, this.DustType, 0, 0, this.DustScale); }
        if (this.Glow) { const tip = this.tipPos(proj); this.light(tip.X, tip.Y, this.Glow[0], this.Glow[1], this.Glow[2]); }
    }
    hitDust(point, n = 6) {
        for (let i = 0; i < n; i++) this.dustAt(point.X, point.Y, this.DustType, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), this.DustScale + 0.2);
    }
}

// ============================== ore sticks ==============================

// Copper - light and quick. Every 4th hit arcs a static spark to another enemy nearby.
export class CopperStickProjectile extends PreStick {
    TapDPS = 20; SizeScale = 1.12; Bend = 0.55; BaseKnockback = 4;
    StabTime = 12; SwingTime = 16; StabRecovery = 4; SwingRecovery = 6;
    DustType = 9; LungeSpeed = 3.5;
    OnStickHit(proj, npc, point) {
        this.hitDust(point, 4);
        const player = Main.player[proj.owner];
        if (this.count(player) % 4 !== 0) return;
        let best = null, bd = 220 * 220;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || n.whoAmI === npc.whoAmI || n.life <= 0 || n.dontTakeDamage) continue;
            const dx = n.Center.X - npc.Center.X, dy = n.Center.Y - npc.Center.Y, d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = n; }
        }
        const target = best || npc;
        const dmg = this.shareDamage(proj, StickState.Stab, 0.6);
        strikeNPC(player, target, dmg, 1, target.Center.X > player.Center.X ? 1 : -1);
        const steps = 10;
        for (let s = 0; s <= steps; s++) {
            const x = npc.Center.X + (target.Center.X - npc.Center.X) * s / steps + Rand.NextFloat(-4, 4);
            const y = npc.Center.Y + (target.Center.Y - npc.Center.Y) * s / steps + Rand.NextFloat(-4, 4);
            this.dustAt(x, y, 226, 0, 0, 0.6);
        }
        Effects.PlaySound(SoundID.Item93, target.Center.X, target.Center.Y);
    }
}

// Tin - longer reach. The heavy slam rings out a shockwave.
export class TinStickProjectile extends PreStick {
    TapDPS = 21; SizeScale = 1.22; Bend = 0.4; BaseKnockback = 5;
    DustType = 81; HeavyHop = 3;
    OnGroundHit(proj, player, state, point) { if (state === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 90, 0.5); }
    OnStickHit(proj, npc, point) {
        this.hitDust(point, 4);
        if (new ProjAI(proj)[0] === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 90, 0.5);
    }
}

// Silver - a duelist's stick: +40% damage against enemies that are still (nearly) unhurt.
export class SilverStickProjectile extends PreStick {
    TapDPS = 27; SizeScale = 1.18; Bend = 0.45; BaseKnockback = 4.5;
    DustType = 11; Glow = [0.2, 0.2, 0.25];
    damageBonus(player, state, npc) { return npc && npc.life >= npc.lifeMax * 0.9 ? 1.4 : 1; }
    OnStickHit(proj, npc, point) { this.hitDust(point, npc.life >= npc.lifeMax * 0.9 ? 10 : 4); }
}

// Tungsten - long, heavy and slow; huge knockback and a big shockwave on the heavy slam.
export class TungstenStickProjectile extends PreStick {
    TapDPS = 29; SizeScale = 1.32; Bend = 0.2; BaseKnockback = 7.5; HeavyScale = 1.4;
    DustType = 83; BodyLean = 1.3; HeavyHop = 5; LungeSpeed = 2;
    StabRecovery = 9; SwingRecovery = 11; WideRecovery = 15; HeavyRecovery = 20;
    timeMult(proj) { return 1.12; }
    OnGroundHit(proj, player, state, point) { if (state === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 125, 0.55); }
    OnStickHit(proj, npc, point) {
        this.hitDust(point, 6);
        if (new ProjAI(proj)[0] === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 125, 0.55);
    }
}

// Gold - hits gild enemies (Midas: more coins). Heavy slams burst into a golden shockwave.
export class GoldStickProjectile extends PreStick {
    TapDPS = 33; SizeScale = 1.22; Bend = 0.4; BaseKnockback = 5.5;
    DustType = 10; Glow = [0.35, 0.3, 0.05];
    OnGroundHit(proj, player, state, point) { if (state === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 110, 0.5); }
    OnStickHit(proj, npc, point) {
        try { npc.AddBuff(BUFF.Midas, 300, false); } catch (e) { }
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, 246, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1, false);
        if (new ProjAI(proj)[0] === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 110, 0.5);
    }
}

// Platinum - a fast, keen twirl (+25% twirl damage, faster spin) and a ringing heavy slam.
export class PlatinumStickProjectile extends PreStick {
    TapDPS = 35; SizeScale = 1.26; Bend = 0.35; BaseKnockback = 5;
    DustType = 84; Glow = [0.25, 0.28, 0.35];
    SpinSpeed = 0.42; SpinHitCooldown = 12;
    damageBonus(player, state, npc) { return state === StickState.Spin ? 1.25 : 1; }
    OnGroundHit(proj, player, state, point) { if (state === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 110, 0.5); }
    OnStickHit(proj, npc, point) {
        this.hitDust(point, 5);
        if (new ProjAI(proj)[0] === StickState.HeavySwing) this.shockwave(proj, point.X, point.Y, 110, 0.5);
    }
}

// ============================== fishing ==============================

// Coral - wide and heavy swings throw bouncing water bolts; hits make enemies Wet.
export class CoralStickProjectile extends PreStick {
    TapDPS = 28; SizeScale = 1.22; Bend = 0.6; BaseKnockback = 4.5;
    DustType = 33; Glow = [0.05, 0.2, 0.35];
    OnAttackStart(proj, player, state) {
        if (state !== StickState.WideSwing && state !== StickState.HeavySwing) return;
        const n = state === StickState.HeavySwing ? 3 : 1, aim = this.aimNow(proj, player);
        for (let i = 0; i < n; i++) {
            const a = aim + (n > 1 ? (i - 1) * 0.25 : 0);
            this.vanilla(proj, VANILLA.WaterBolt, player.Center.X, player.Center.Y, Math.cos(a) * 8, Math.sin(a) * 8, this.shareDamage(proj, state, 0.45), 3);
        }
        Effects.PlaySound(SoundID.Item21, player.Center.X, player.Center.Y);
    }
    OnStickHit(proj, npc, point) {
        try { npc.AddBuff(BUFF.Wet, 300, false); } catch (e) { }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, 33, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0), 1.1, false);
    }
}

// Bobber - a long fishing pole: the longest early reach. Hits reel (pull) enemies toward you;
// the heavy swing hooks them for +25% damage.
export class BobberStickProjectile extends PreStick {
    TapDPS = 32; SizeScale = 1.38; Bend = 1.0; WideBend = 1.9; BaseKnockback = 2;
    DustType = 33;
    damageBonus(player, state, npc) { return state === StickState.HeavySwing ? 1.25 : 1; }
    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        try {
            if (!npc.boss && npc.knockBackResist > 0) {
                const dx = player.Center.X - npc.Center.X, dy = player.Center.Y - npc.Center.Y, d = Math.max(1, Math.hypot(dx, dy));
                const pull = (new ProjAI(proj)[0] === StickState.HeavySwing ? 9 : 5) * Math.min(1, npc.knockBackResist + 0.3);
                if (d > 40) npc.velocity = Vector2.new(dx / d * pull, dy / d * pull - 1.5);
                npc.netUpdate = true;
            }
        } catch (e) { }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, 33, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1, false);
    }
}

// ============================== Halloween (Goodie Bag) ==============================

// Candy Corn - every 2nd tap sprays candy corn; wide swings spray 4, heavy swings 7.
export class CandyCornStickProjectile extends PreStick {
    TapDPS = 30; SizeScale = 1.2; Bend = 0.5; BaseKnockback = 4;
    DustType = 64;
    spray(proj, player, state, n, k) {
        const aim = this.aimNow(proj, player);
        for (let i = 0; i < n; i++) {
            const a = aim + Rand.NextFloat(-0.22, 0.22), sp = Rand.NextFloat(9, 12);
            this.vanilla(proj, VANILLA.CandyCorn, player.Center.X, player.Center.Y - 4, Math.cos(a) * sp, Math.sin(a) * sp, this.shareDamage(proj, state, k), 1);
        }
        Effects.PlaySound(SoundID.Item11, player.Center.X, player.Center.Y);
    }
    OnAttackStart(proj, player, state) {
        if (state === StickState.HeavySwing) this.spray(proj, player, state, 7, 0.22);
        else if (state === StickState.WideSwing) this.spray(proj, player, state, 4, 0.22);
        else if (this.count(player, 'atk') % 2 === 0) this.spray(proj, player, state, 2, 0.3);
    }
    OnStickHit(proj, npc, point) { this.hitDust(point, 5); }
}

// Jack 'O - hits set enemies On Fire!; the heavy swing lobs an exploding Jack 'O Lantern.
export class JackStickProjectile extends PreStick {
    TapDPS = 33; SizeScale = 1.22; Bend = 0.45; BaseKnockback = 5;
    DustType = 6; Glow = [0.5, 0.25, 0.05];
    OnAttackStart(proj, player, state) {
        if (state !== StickState.HeavySwing) return;
        const aim = this.aimNow(proj, player);
        this.vanilla(proj, VANILLA.JackOLantern, player.Center.X, player.Center.Y - 6, Math.cos(aim) * 9, Math.sin(aim) * 9 - 2, this.shareDamage(proj, state, 0.8), 6);
        Effects.PlaySound(SoundID.Item61, player.Center.X, player.Center.Y);
    }
    OnStickHit(proj, npc, point) {
        try { npc.AddBuff(BUFF.OnFire, 180, false); } catch (e) { }
        this.hitDust(point, 6);
    }
}

export const PREHM_STICK_PROJECTILES = [
    CopperStickProjectile, TinStickProjectile, SilverStickProjectile, TungstenStickProjectile, GoldStickProjectile, PlatinumStickProjectile,
    CoralStickProjectile, BobberStickProjectile, CandyCornStickProjectile, JackStickProjectile,
];
