import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addChill, chillOf, frozenOf, shatter, chilledNPCs, CHILL_MAX } from './Frost.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SNOW = 76, ICE = 80;

const events = new Set();
const walls = new Map(); // player -> rime wall index
const V = { Jab: 0, Hail: 1, Jab2: 2 };

// Permafrost Stick - dropped by the Ice Golem (25%). A pale ice staff crowned with a jagged crystal.
//  CHILL: staff hits chill enemies (0-100). At 100 they FREEZE for 3s: small enemies are locked in ice,
//         bosses are slowed. Frozen enemies take +20% from the staff. A thawed enemy can't re-chill for 1s.
//  Tap combo: Frost Jab -> Hail Cut -> Frost Jab.
//  Wide "Rime Wall": the swing raises a wall of ice in front of you for 4s that eats enemy projectiles,
//         pushes enemies back and chills / cuts anything pressed against it.
//  Twirl "Whiteout": a blizzard around you chills everything within ~9 tiles.
//  Heavy "Glacial Maul": ice cakes onto the head into a huge block and comes down hard (+34 chill).
//         Hitting a FROZEN enemy shatters the ice for a big extra hit.
export class PermafrostStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 115;
    WideDPSMult = 1.1;       // + rime wall
    HeavyDPSMult = 2.0;      // + shatter
    SpinDPSMult = 1.1;
    BaseKnockback = 5;
    SizeScale = 1.1;
    Bend = 0.35;
    WideScale = 1.2;
    HeavyScale = 1.25;

    Moves = [
        { s: StickState.Stab, v: V.Jab },
        { s: StickState.Swing, v: V.Hail },
        { s: StickState.Stab, v: V.Jab2 },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 36;
    SwingTime = 18; SwingArc = 2.4;
    WideTime = 26; WideArc = 3.8;
    HeavyTime = 46; HeavyArc = 3.2;
    SpinSpeed = 0.34;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.45;

    WallShare = 0.25;        // rime wall: every 20 ticks while pressed against it (x wide hit)
    ShatterShare = 0.9;      // shatter (x heavy hit)
    FrozenBonus = 1.2;
    Chill = { [StickState.Stab]: 14, [StickState.Swing]: 14, [StickState.WideSwing]: 22, [StickState.Spin]: 6, [StickState.HeavySwing]: 34 };
    Colors = [[60, 120, 200], [150, 210, 255], [235, 250, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    damageBonus(player, state, npc) { return npc && frozenOf(npc) ? this.FrozenBonus : 1; }

    // ---------- animation ----------
    swingReversed(state) { return false; }
    swingEase(state, t) {
        if (state === StickState.WideSwing) return 1 - Math.pow(1 - t, 2);
        if (state === StickState.HeavySwing) return t < 0.45 ? 0.15 * easeInOut(t / 0.45) : 0.15 + 0.85 * Math.pow((t - 0.45) / 0.55, 0.6);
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
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X, tip.Y, ICE, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.8);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.5, 0.7); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item30, player.Center.X, player.Center.Y, 1, -0.5, 0.7);
        if (state === StickState.WideSwing) Effects.PlaySound(SoundID.Item28, player.Center.X, player.Center.Y, 1, -0.2, 0.5);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        if (Rand.Next(0, 2) === 0) this.light(tip.X, tip.Y, 0.2, 0.45, 0.7);
        if (Rand.Next(0, 4) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? SNOW : ICE, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.8);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.6) && this.once(proj, 'wall')) this.raiseWall(proj, player);
        if (state === StickState.HeavySwing && t > 0.4 && Rand.Next(0, 4) === 0) {
            const p = this.tipPos(proj, 0.5);
            this.dustAt(p.X + Rand.NextFloat(-12, 12), p.Y + Rand.NextFloat(-12, 12), ICE, 0, 0, 1.2);
        }
    }

    // Top of the first solid ground at column x, scanning down 20 tiles from y (or up out of a hill). null = none.
    groundBelow(x, y) {
        let row = Math.floor(y / 16);
        const solid = r => solidAt(x - 6, r * 16 + 2, 12, 12);   // inset so a tile edge never counts as the next tile
        if (solid(row)) {
            for (let k = 0; k < 6 && solid(row); k++) row--;
            return solid(row) ? null : (row + 1) * 16;
        }
        for (let k = 0; k < 20; k++, row++) if (solid(row + 1)) return (row + 1) * 16;
        return null;
    }

    raiseWall(proj, player) {
        const a = this.aimOf(proj), c = player.MountedCenter, dir = Math.cos(a) >= 0 ? 1 : -1;
        Effects.PlaySound(SoundID.Item30, c.X, c.Y, 1, 0.2, 0.7);
        if (proj.owner !== Main.myPlayer) return;
        let x = c.X + dir * 64, y = c.Y + Math.sin(a) * 70;
        const ground = this.groundBelow(x, c.Y - 16);
        if (ground !== null) y = ground - 38 + 2;   // stand it on the ground (sunk in by 2px)
        else x = c.X + Math.cos(a) * 70;            // nothing below (flying): just put it where you aim
        for (let i = 0; i < 6; i++) this.dustAt(x + Rand.NextFloat(-11, 11), y + 38, SNOW, Rand.NextFloat(-1, 1), -Rand.NextFloat(1, 4), 1.1, false);
        // one wall at a time
        const old = walls.get(proj.owner), type = ModProjectile.getTypeByName('RimeWall');
        if (old !== undefined) { const p = Main.projectile[old]; if (p && p.active && p.type === type && p.owner === proj.owner) p.Kill(); }
        const idx = this.shoot(proj, 'RimeWall', x, y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.WallShare), 4, dir, 0, 0);
        if (idx >= 0) walls.set(proj.owner, idx);
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        if (ticks % 2 === 0) {
            const ang = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(30, 140);
            this.dustAt(c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r * 0.7, ticks % 4 ? SNOW : ICE, -Math.sin(ang) * 4, Math.cos(ang) * 2, 1);
        }
        if (ticks % 4 === 0) this.light(c.X, c.Y, 0.15, 0.3, 0.5);
        if (ticks % 10 === 0 && proj.owner === Main.myPlayer) {
            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || !n.active || n.life <= 0) continue;
                const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y;
                if (dx * dx + dy * dy > 140 * 140) continue;
                if (addChill(n, 7)) this.freeze(proj, n);
            }
        }
    }

    freeze(proj, npc) {
        Effects.PlaySound(SoundID.Item28, npc.Center.X, npc.Center.Y, 1, -0.3, 0.6);
        for (let i = 0; i < 6; i++) this.dustAt(npc.Center.X, npc.Center.Y, ICE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        this.shoot(proj, 'FrostMark', npc.Center.X, npc.Center.Y, 0, 0, 0, 0, npc.whoAmI, 0, 0);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        if (state === StickState.HeavySwing && shatter(npc)) {
            Effects.PlaySound(SoundID.Item27, point.X, point.Y, 1, -0.4, 1.2);
            for (let i = 0; i < 12; i++) this.dustAt(npc.Center.X, npc.Center.Y, i % 2 ? ICE : SNOW, Rand.NextFloat(-6, 6), Rand.NextFloat(-6, 3), 1.4, false);
            if (proj.owner === Main.myPlayer && npc.active && npc.life > 0) {
                try { strikeNPC(player, npc, this.shareDamage(proj, state, this.ShatterShare), 8, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            }
            return; // the shatter spends the ice; no fresh chill this hit
        }
        if (addChill(npc, this.Chill[state] ?? 10)) this.freeze(proj, npc);
        for (let i = 0; i < 2; i++) this.dustAt(point.X, point.Y, ICE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 0.9);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); forgetSmear(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.4, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 8, glow(140, 210, 255, 0.4));
            // Glacial Maul: the ice block caking onto the head
            const block = fxTexture('IceBlock');
            if (block && state === StickState.HeavySwing) {
                const t = this.progress(proj);
                const g = Math.min(1, Math.max(0.15, t / 0.45));
                const rot = proj.rotation;
                drawFX(block, tip.X, tip.Y, Color.new(220, 240, 255, 220), rot, block.Width / 2, block.Height / 2, 0.75 * g, 0.75 * g);
                drawFX(block, tip.X, tip.Y, glow(120, 190, 255, 0.3), rot, block.Width / 2, block.Height / 2, 0.85 * g, 0.85 * g);
            }
            // chill gauges: a frosty ring that fills on chilled enemies
            const flake = fxTexture('SnowFlake');
            if (flake) for (const n of chilledNPCs()) {
                if (frozenOf(n)) continue;
                const k = chillOf(n) / CHILL_MAX, R = Math.max(n.width, n.height) * 0.55 + 6, cnt = Math.ceil(k * 6);
                for (let i = 0; i < cnt; i++) {
                    const a = -Math.PI / 2 + i * Math.PI * 2 / 6;
                    drawFX(flake, n.Center.X + Math.cos(a) * R, n.Center.Y + Math.sin(a) * R, glow(180, 230, 255, 0.6), a, flake.Width / 2, flake.Height / 2, 0.35, 0.35);
                }
            }
        } catch (e) { }
        return res;
    }
}
