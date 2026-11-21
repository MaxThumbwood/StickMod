import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickProjectile, StickState, NewProjectile } from './../../Sticks/StickProjectile.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, glow, sparkle, spawnFlash, Palette } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SPIRIT = 180, SPARK = 15; // dust: dungeon spirit, blue sparkle

// Recorded swings replayed by PhantomEcho: id -> { frames: [[{X,Y} relative to player]], done }
export const echoRecords = new Map();
let nextEcho = 1;
const echoOf = new Map();     // proj -> echo id
const souls = new Map();      // player -> souls gathered while twirling
const soulCd = new Map();     // proj -> tick of the last soul torn out

// Ghost Stick - a cursed spectral staff (Cursed Skulls, 10%).
//  - Phases through walls: hits enemies behind blocks.
//  - Hits tear out Lost Souls that hunt down nearby enemies.
//  - Wide swing "Phantom Echo": 3 ghost copies of the stick repeat your swing one after another,
//    each fanned slightly and dealing 30% less than the real swing.
//  - Twirl: gathers up to 5 souls that circle you.
//  - Heavy "Soul Rend": two phantom echoes repeat the slam (3 hits in all) + every gathered soul is unleashed.
export class GhostStickProjectile extends StickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 50;
    WideDPSMult = 0.75;      // + 3 echoes at 70% each
    HeavyDPSMult = 1.35;     // + echo + souls
    BaseKnockback = 3.5;
    SizeScale = 1.15;
    Bend = 0.9;
    WideScale = 1.4;
    HeavyScale = 1.5;
    PhaseThroughWalls = true;

    StabTime = 13;
    SwingTime = 17; SwingArc = 2.6;
    WideTime = 22; WideArc = 4.4;
    HeavyTime = 26; HeavyArc = 5.2;
    SpinSpeed = 0.34;
    StabRecovery = 5; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 2;

    EchoDelay = 9;
    WideEchoes = 3;
    WideEchoShare = 0.7;     // each copy is 30% weaker than the swing
    EchoFan = 0.3;           // radians between the copies
    HeavyEchoes = 2;         // heavy = the real slam + 2 echoes = 3 hits
    HeavyEchoShare = 0.35;   // each heavy echo
    SoulShare = 0.3;         // tap / wide soul = 30% of that attack
    HeavySoulShare = 0.12;   // each gathered soul on the heavy
    MaxSouls = 5;
    SoulEvery = 18;          // twirl ticks per gathered soul

    Colors = [[40, 120, 230], [120, 220, 255], [230, 250, 255]];

    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, SPIRIT, 0, -0.6, 0.9); }
    }

    spinSound(player) { Effects.PlaySound(SoundID.Item8, player.Center.X, player.Center.Y, 1, 0.3, 0.4); }

    value(proj, state, k) {
        const mult = proj.localAI.get_Item(1) || 1;
        return Math.max(1, Math.round(this.damageValueFor(state) * mult * k));
    }

    OnAttackStart(proj, player, state) {
        if (state !== StickState.WideSwing && state !== StickState.HeavySwing) return;
        const id = nextEcho++;
        const wide = state === StickState.WideSwing;
        const count = wide ? this.WideEchoes : this.HeavyEchoes;
        echoRecords.set(id, { frames: [], done: false, users: count });
        echoOf.set(proj.whoAmI, id);
        const dmg = this.value(proj, state, wide ? this.WideEchoShare : this.HeavyEchoShare);
        const fans = [0, 1, -1];
        for (let i = 0; i < count; i++) {
            NewProjectile(proj.GetProjectileSource_FromThis(), player.MountedCenter, Vector2.new(0, 0),
                ModProjectile.getTypeByName('PhantomEcho'), dmg, this.knockbackFor(state) * 0.6, proj.owner,
                id, Math.round(this.EchoDelay * (i + 1) * (wide ? 0.8 : 1)), fans[i] * this.EchoFan * player.direction, null);
        }
        if (state === StickState.HeavySwing) this.releaseSouls(proj, player);
    }

    releaseSouls(proj, player) {
        const n = souls.get(player.whoAmI) ?? 0;
        souls.delete(player.whoAmI);
        if (n <= 0) return;
        Effects.PlaySound(SoundID.NPCDeath6, player.Center.X, player.Center.Y, 1, 0.2, 0.7);
        const dmg = this.value(proj, StickState.HeavySwing, this.HeavySoulShare);
        for (let i = 0; i < n; i++) {
            const a = i / n * Math.PI * 2;
            this.soul(proj, player.MountedCenter.X + Math.cos(a) * 40, player.MountedCenter.Y + Math.sin(a) * 30, Math.cos(a) * 5, Math.sin(a) * 5, dmg);
        }
    }

    soul(proj, x, y, vx, vy, dmg) {
        if (proj.owner !== Main.myPlayer) return;
        NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy),
            ModProjectile.getTypeByName('SoulWisp'), dmg, 2, proj.owner, 12, 0, 0, null);
    }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        const state = new ProjAI(proj)[0];
        recordSmear(this, proj, player, state);
        const id = echoOf.get(proj.whoAmI);
        if (id !== undefined) {
            const rec = echoRecords.get(id);
            if (rec && !rec.done) {
                if (state === StickState.WideSwing || state === StickState.HeavySwing) {
                    const c = player.MountedCenter;
                    rec.frames.push(this.shapePoints(proj).map(p => ({ X: p.X - c.X, Y: p.Y - c.Y })));
                } else if (state === StickState.Recover) rec.done = true;
            }
        }
        if (state !== StickState.Spin && state !== StickState.HeavySwing && souls.has(player.whoAmI) && state !== StickState.Recover) souls.delete(player.whoAmI);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.15, 0.4, 0.7);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(-0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? SPARK : SPIRIT, 0, -0.4, 1);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 3 === 0) this.dustAt(a.X, a.Y, SPIRIT, 0, 0, 1);
        if (ticks % this.SoulEvery === 0) {
            const n = souls.get(player.whoAmI) ?? 0;
            if (n < this.MaxSouls) {
                souls.set(player.whoAmI, n + 1);
                Effects.PlaySound(SoundID.Item8, player.Center.X, player.Center.Y, 1, 0.5 + n * 0.1, 0.5);
                sparkle(player.Center.X, player.Center.Y - 30, Color.new(120, 220, 255, 0), 1.2);
            }
        }
        this.light(player.Center.X, player.Center.Y, 0.1, 0.3, 0.5);
    }

    OnStickHit(proj, npc, point) {
        const state = proj.ai.get_Item(0);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, SPIRIT, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
        sparkle(point.X, point.Y, Color.new(130, 220, 255, 0), 1.3);
        spawnFlash(proj, point.X, point.Y, 26, 0, Palette.Ghost);
        if (state === StickState.Spin || state === StickState.HeavySwing) return;
        const now = Number(Main.GameUpdateCount);
        if (now - (soulCd.get(proj.whoAmI) ?? -99) < 10) return;
        soulCd.set(proj.whoAmI, now);
        const a = Rand.NextFloat(0, Math.PI * 2);
        this.soul(proj, npc.Center.X, npc.Center.Y, Math.cos(a) * 4, Math.sin(a) * 4 - 2, this.value(proj, state, this.SoulShare));
    }

    OnGroundHit(proj, player, state, point) { } // it's a ghost - passes through the ground

    OnSpawn(proj) { echoOf.delete(proj.whoAmI); soulCd.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) {
        const id = echoOf.get(proj.whoAmI);
        if (id !== undefined && echoRecords.get(id)) echoRecords.get(id).done = true;
        echoOf.delete(proj.whoAmI); forgetSmear(proj);
        super.OnKill(proj, timeLeft);
    }

    PreDraw(proj, lightColor) {
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.9); } catch (e) { }
        // translucent, unlit spectral staff
        const pulse = 0.8 + 0.2 * Math.sin(Number(Main.GameUpdateCount) * 0.15);
        const a = Math.round(170 * pulse);
        const res = super.PreDraw(proj, Color.new(Math.round(a * 0.8), Math.round(a * 0.95), a, a));
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 13 * pulse, glow(60, 160, 255, 0.55));
            // gathered souls orbit the player
            const n = souls.get(player.whoAmI) ?? 0;
            const c = player.MountedCenter, tk = Number(Main.GameUpdateCount);
            for (let i = 0; i < n; i++) {
                const ang = tk * 0.08 + i / Math.max(1, n) * Math.PI * 2;
                const x = c.X + Math.cos(ang) * 42, y = c.Y + Math.sin(ang) * 26;
                drawGlow(x, y, 11, glow(60, 150, 255, 0.7));
                drawGlow(x, y, 4, glow(230, 250, 255, 0.9));
            }
        } catch (e) { }
        return res;
    }
}
