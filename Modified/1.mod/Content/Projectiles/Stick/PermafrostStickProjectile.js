import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { strikeCircle, buff } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow, sparkle, shake } from './../../Sticks/StickFX.js';
import { addChill, chillOf, frozenOf, shatter, chilledNPCs, CHILL_MAX } from './Frost.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const SNOW = 76, ICE = 80;

const events = new Set();
const walls = new Map(); // player -> rime wall index
const V = { Jab: 0, Hail: 1, Jab2: 2 };

// Permafrost Stick (Early HM, Ice Golem 25%) — Cryo-Lance & Glacial Shatter Powerhouse!
//  CHILL: Fast Chill buildup freezes mobs / inflicts Brittle Frostbite (+35% dmg) on bosses in 2-3 hits!
//  Tap combo: Piercing Cryo-Bolt Jab -> Ice Sickle Hail Cut -> Twin Cryo-Lance Thrust!
//  Wide "Rime Wall": Raises an uncached projectile-reflecting Cryo Wall that counters blocked shots with Frost Bolts!
//  Twirl "Whiteout Blizzard": Damaging 165px blizzard aura that rapidly freezes everything around you!
//  Heavy "Glacial Maul": Crisp 34-tick slam! Shattering a Frozen/Brittle target unleashes a massive 145px Glacial Shatter Nova + 6 radial Ice Shards!
export class PermafrostStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 150;
    WideDPSMult = 1.35;
    HeavyDPSMult = 2.15;
    SpinDPSMult = 1.2;
    BaseKnockback = 5.5;
    SizeScale = 1.16;
    Bend = 0.32;
    WideScale = 1.22;
    HeavyScale = 1.3;

    Moves = [
        { s: StickState.Stab, v: V.Jab },
        { s: StickState.Swing, v: V.Hail },
        { s: StickState.Stab, v: V.Jab2 },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 13; StabReach = 38;
    SwingTime = 16; SwingArc = 2.5;
    WideTime = 24; WideArc = 3.8;
    HeavyTime = 34; HeavyArc = 3.3;
    SpinSpeed = 0.38;
    StabRecovery = 5; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 10;
    BodyLean = 1; LungeSpeed = 3.2; HeavyHop = 0;
    HeavyHitFrom = 0.34;

    WallShare = 0.45;
    ShatterShare = 1.45;
    FrozenBonus = 1.35;
    Chill = { [StickState.Stab]: 34, [StickState.Swing]: 38, [StickState.WideSwing]: 52, [StickState.Spin]: 22, [StickState.HeavySwing]: 72 };
    Colors = [[60, 130, 215], [155, 222, 255], [240, 252, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    damageBonus(player, state, npc) { return npc && frozenOf(npc) ? this.FrozenBonus : 1; }

    swingReversed() { return false; }
    swingEase(state, t) {
        if (state === StickState.WideSwing) return 1 - Math.pow(1 - t, 2);
        if (state === StickState.HeavySwing) return t < 0.34 ? 0.14 * easeInOut(t / 0.34) : 0.14 + 0.86 * Math.pow((t - 0.34) / 0.66, 0.58);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.28) return 1 - Math.pow(1 - t / 0.28, 3);
        if (t < 0.48) return 1;
        return 1 - easeInOut((t - 0.48) / 0.52);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X, tip.Y, ICE, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.85);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.45, 0.7); }

    OnMoveStart(proj, player, state) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item30, player.Center.X, player.Center.Y, 1, -0.45, 0.75);
        if (state === StickState.WideSwing) Effects.PlaySound(SoundID.Item28, player.Center.X, player.Center.Y, 1, -0.2, 0.55);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj);
        if (Rand.Next(0, 2) === 0) this.light(tip.X, tip.Y, 0.22, 0.5, 0.78);
        if (Rand.Next(0, 4) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? SNOW : ICE, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.85);
        }

        // Tap combo ranged Cryo-Lances & Ice Sickles!
        if (proj.owner === Main.myPlayer && (state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.36) && this.once(proj, 'cryoShot')) {
            const v = this.variant();
            if (v === V.Hail) {
                NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(tip.X, tip.Y),
                    Vector2.new(Math.cos(aim) * 11, Math.sin(aim) * 11), ProjectileID.IceSickle,
                    this.shareDamage(proj, state, 0.55), 3.5, proj.owner, 0, 0, 0, null);
            } else if (v === V.Jab2) {
                for (const offA of [-0.09, 0.09]) {
                    const a = aim + offA;
                    NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(tip.X, tip.Y),
                        Vector2.new(Math.cos(a) * 13.5, Math.sin(a) * 13.5), ProjectileID.FrostBoltSword,
                        this.shareDamage(proj, state, 0.42), 2.5, proj.owner, 0, 0, 0, null);
                }
            } else {
                NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(tip.X, tip.Y),
                    Vector2.new(Math.cos(aim) * 13, Math.sin(aim) * 13), ProjectileID.FrostBoltSword,
                    this.shareDamage(proj, state, 0.52), 2.5, proj.owner, 0, 0, 0, null);
            }
            Effects.PlaySound(SoundID.Item28, tip.X, tip.Y, 1, 0.25, 0.45);
        }

        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.52) && this.once(proj, 'wall')) this.raiseWall(proj, player);

        // Heavy Glacial Maul shock burst at slam peak!
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.58) && this.once(proj, 'maulSlam')) {
            if (proj.owner === Main.myPlayer) {
                strikeCircle(proj, tip.X, tip.Y, 105, this.shareDamage(proj, state, 0.55), 7, null, (npc) => {
                    buff(npc, BuffID.Frostburn2, 240);
                    if (addChill(npc, 45)) this.freeze(proj, npc);
                }, 0, true);
            }
            sparkle(tip.X, tip.Y, Color.new(160, 232, 255, 0), 1.45, 0, 0, 16);
            shake(proj, 5, 10, aim);
        }
        if (state === StickState.HeavySwing && t > 0.34 && Rand.Next(0, 3) === 0) {
            this.dustAt(tip.X + Rand.NextFloat(-12, 12), tip.Y + Rand.NextFloat(-12, 12), ICE, 0, 0, 1.25);
        }
    }

    groundBelow(x, y) {
        let row = Math.floor(y / 16);
        const solid = r => solidAt(x - 6, r * 16 + 2, 12, 12);
        if (solid(row)) {
            for (let k = 0; k < 6 && solid(row); k++) row--;
            return solid(row) ? null : (row + 1) * 16;
        }
        for (let k = 0; k < 20; k++, row++) if (solid(row + 1)) return (row + 1) * 16;
        return null;
    }

    raiseWall(proj, player) {
        const a = this.aimOf(proj), c = player.MountedCenter, dir = Math.cos(a) >= 0 ? 1 : -1;
        Effects.PlaySound(SoundID.Item30, c.X, c.Y, 1, 0.2, 0.75);
        if (proj.owner !== Main.myPlayer) return;
        let x = c.X + dir * 68, y = c.Y + Math.sin(a) * 68;
        const ground = this.groundBelow(x, c.Y - 16);
        if (ground !== null) y = ground - 48 + 2;
        else x = c.X + Math.cos(a) * 72;
        for (let i = 0; i < 8; i++) this.dustAt(x + Rand.NextFloat(-14, 14), y + 44, SNOW, Rand.NextFloat(-1.5, 1.5), -Rand.NextFloat(1.5, 4.5), 1.15, false);
        const old = walls.get(proj.owner), type = ModProjectile.getTypeByName('RimeWall');
        if (old !== undefined) { const p = Main.projectile[old]; if (p && p.active && p.type === type && p.owner === proj.owner) p.Kill(); }
        const idx = this.shoot(proj, 'RimeWall', x, y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.WallShare), 3, dir, 0, 0);
        if (idx >= 0) walls.set(proj.owner, idx);
    }

    // Whiteout Blizzard: fast Chill buildup (+22 every 8t) + damaging blizzard frostbite ticks (165px)!
    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        if (ticks % 2 === 0) {
            const ang = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(32, 165);
            this.dustAt(c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r * 0.75, ticks % 4 ? SNOW : ICE, -Math.sin(ang) * 4.5, Math.cos(ang) * 2.5, 1.05);
        }
        if (ticks % 4 === 0) this.light(c.X, c.Y, 0.2, 0.42, 0.65);
        if (proj.owner !== Main.myPlayer) return;
        if (ticks % 8 === 0) {
            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || !n.active || n.life <= 0) continue;
                const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y;
                if (dx * dx + dy * dy > 168 * 168) continue;
                if (addChill(n, this.Chill[StickState.Spin])) this.freeze(proj, n);
            }
        }
        if (ticks > 0 && ticks % 14 === 0) {
            strikeCircle(proj, c.X, c.Y, 165, this.shareDamage(proj, StickState.Spin, 0.46), 3, null,
                (npc) => buff(npc, BuffID.Frostburn2, 150), 0, true);
        }
    }

    freeze(proj, npc) {
        Effects.PlaySound(SoundID.Item28, npc.Center.X, npc.Center.Y, 1, -0.3, 0.65);
        for (let i = 0; i < 8; i++) this.dustAt(npc.Center.X, npc.Center.Y, ICE, Rand.NextFloat(-3.5, 3.5), Rand.NextFloat(-3.5, 3.5), 1.25);
        this.shoot(proj, 'FrostMark', npc.Center.X, npc.Center.Y, 0, 0, 0, 0, npc.whoAmI, 0, 0);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        buff(npc, BuffID.Frostburn2, 180);
        if (state === StickState.HeavySwing && shatter(npc)) {
            // MASSIVE Glacial Shatter Nova + 6 radial Ice Shards!
            const nc = npc.Center;
            Effects.PlaySound(SoundID.Item27, nc.X, nc.Y, 1, -0.35, 1.25);
            for (let i = 0; i < 18; i++) this.dustAt(nc.X, nc.Y, i % 2 ? ICE : SNOW, Rand.NextFloat(-7, 7), Rand.NextFloat(-7, 3), 1.45, false);
            sparkle(nc.X, nc.Y, Color.new(185, 245, 255, 0), 1.8, 0, 0, 22);
            shake(proj, 7, 14, this.aimOf(proj));
            if (proj.owner === Main.myPlayer && npc.active && npc.life > 0) {
                const shatterDmg = this.shareDamage(proj, state, this.ShatterShare);
                try { strikeNPC(player, npc, shatterDmg, 8, nc.X >= player.Center.X ? 1 : -1, true); } catch (_) { }
                strikeCircle(proj, nc.X, nc.Y, 145, Math.round(shatterDmg * 0.65), 6, new Set([npc.whoAmI]), (other) => {
                    buff(other, BuffID.Frostburn2, 240);
                    if (addChill(other, 55)) this.freeze(proj, other);
                }, 0, true);
                for (let k = 0; k < 6; k++) {
                    const a = (k / 6) * Math.PI * 2;
                    NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(nc.X, nc.Y),
                        Vector2.new(Math.cos(a) * 11, Math.sin(a) * 11), ProjectileID.IceBolt,
                        Math.round(shatterDmg * 0.42), 2.5, proj.owner, 0, 0, 0, null);
                }
            }
            return;
        }
        if (addChill(npc, this.Chill[state] ?? 24)) this.freeze(proj, npc);
        for (let i = 0; i < 3; i++) this.dustAt(point.X, point.Y, ICE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 0.95);
    }

    OnSpawn(proj) { this.clearEvents(proj); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.45, 1.15); } catch (_) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 10, glow(145, 220, 255, 0.48));
            const block = fxTexture('IceBlock');
            if (block && state === StickState.HeavySwing) {
                const t = this.progress(proj);
                const g = Math.min(1, Math.max(0.2, t / 0.34));
                const rot = proj.rotation;
                drawFX(block, tip.X, tip.Y, Color.new(220, 244, 255, 225), rot, block.Width / 2, block.Height / 2, 0.82 * g, 0.82 * g);
                drawFX(block, tip.X, tip.Y, glow(125, 200, 255, 0.35), rot, block.Width / 2, block.Height / 2, 0.92 * g, 0.92 * g);
            }
            const flake = fxTexture('SnowFlake');
            if (flake) for (const n of chilledNPCs()) {
                if (frozenOf(n)) continue;
                const k = chillOf(n) / CHILL_MAX, R = Math.max(n.width, n.height) * 0.55 + 6, cnt = Math.ceil(k * 6);
                for (let i = 0; i < cnt; i++) {
                    const a = -Math.PI / 2 + i * Math.PI * 2 / 6;
                    drawFX(flake, n.Center.X + Math.cos(a) * R, n.Center.Y + Math.sin(a) * R, glow(180, 235, 255, 0.68), a, flake.Width / 2, flake.Height / 2, 0.38, 0.38);
                }
            }
        } catch (_) { }
        return res;
    }
}
