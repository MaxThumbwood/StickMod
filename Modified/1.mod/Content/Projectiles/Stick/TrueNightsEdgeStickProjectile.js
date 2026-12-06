import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { nearestNPC, solidAt } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { getQuarry, setQuarry } from './QuarryMark.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const TERRA = 107, SHADOW = 27;

const events = new Set();
const ambush = new Set();        // proj: this wide swing came out of a shadowstep
const shroud = new Map();        // player -> { ticks, last } time spent shrouded (twirling)
const V = { Cleave: 0, Return: 1, Void: 2, Nightfall: 3 };

// The True Shade Stick (True Night's Edge) - a nightstalker's staff, reforged with the souls of the mechanical bosses.
//  Tap combo: Dusk Cleave -> Terra Return (backhand) -> Void Thrust -> Nightfall (a full 360 spin cut).
//  QUARRY: the last enemy you hit is hunted (a dark crescent marks it for 8s).
//  BACKSTAB: hitting an enemy from behind (the side it isn't facing) strikes again for +50%.
//  Wide "Shadowstep": you melt into the dark and reappear BEHIND your Quarry (or the enemy nearest the
//             cursor), cutting as you arrive - every hit of that swing is a backstab. You leave a
//             crumbling shadow of yourself behind.
//  Twirl "Shroud": you fade from sight while twirling; the longer you stay shrouded, the farther your
//             next Iaido reaches (15 -> 40 tiles).
//  Heavy "Nightfall Iaido": the staff is held sheathed behind you... then drawn in one blinding cut. A
//             line of night splits the world along your aim - every enemy on it gets a slit that SNAPS
//             shut a moment later for heavy damage (+50% on the Quarry or from behind).
export class TrueNightsEdgeStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 205;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    SpinDPSMult = 1.05;
    WideDPSMult = 1.35;       // + guaranteed backstabs after a shadowstep
    HeavyDPSMult = 1.75;      // the draw-cut itself; the slits snap for much more along the whole line
    BaseKnockback = 6;
    SizeScale = 1.35;
    Bend = 0.65;
    WideScale = 1.35;
    HeavyScale = 1.5;

    Moves = [
        { s: StickState.Swing, v: V.Cleave },
        { s: StickState.Swing, v: V.Return },
        { s: StickState.Stab, v: V.Void },
        { s: StickState.Swing, v: V.Nightfall },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;
    StabTime = 15; StabReach = 46;
    SwingTime = 17; SwingArc = 2.6;
    WideTime = 24; WideArc = 4.2;
    HeavyTime = 44; HeavyArc = 4.8;
    SpinSpeed = 0.36;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 16;
    BodyLean = 1.15; LungeSpeed = 4.5; HeavyHop = 0;

    BackstabShare = 0.6;
    SeverShare = 0.9;        // per enemy on the line
    HeavyHitFrom = 0.5;      // nothing hits while sheathed
    StepRange = 720;
    IaidoMin = 240; IaidoMax = 640;
    Colors = [[60, 20, 120], [70, 235, 120], [230, 255, 235]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    shroudTicks(player) {
        const s = shroud.get(player.whoAmI);
        if (!s || Number(Main.GameUpdateCount) - s.last > 90) return 0;
        return s.ticks;
    }
    iaidoReach(player) { return this.IaidoMin + (this.IaidoMax - this.IaidoMin) * Math.min(1, this.shroudTicks(player) / 120); }
    behind(player, npc) { return npc.direction !== 0 && Math.sign(player.Center.X - npc.Center.X) === -npc.direction; }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Return; }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            const v = this.variant();
            if (v === V.Nightfall) return 2.4 * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
            if (v === V.Return) return 1 - Math.pow(1 - t, 2.6);
            if (t < 0.2) return -0.1 * easeInOut(t / 0.2);
            return -0.1 + 1.1 * (1 - Math.pow(1 - (t - 0.2) / 0.8, 3));
        }
        if (state === StickState.WideSwing) return 1 - Math.pow(1 - t, 3); // arrives already cutting
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.25) return -0.3 * easeInOut(t / 0.25);
        if (t < 0.38) return -0.3 + 1.3 * (1 - Math.pow(1 - (t - 0.25) / 0.13, 3));
        if (t < 0.7) return 1;
        return 1 - easeInOut((t - 0.7) / 0.3);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.5), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.2 + 0.15 * pull, 0.35 + 0.35 * pull, 0.3);
        if (Rand.Next(0, 3) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 2) ? TERRA : SHADOW, 0, -0.5, 1.1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.3, 0.6); }

    // the Iaido and the shadowstep move the body themselves
    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const dir = player.direction;
        this.animateBody(proj, player, t < 0.5 ? dir * 0.12 : dir * 0.28 * (1 - (t - 0.5)));
    }

    OnMoveStart(proj, player, state, v) {
        if (v === V.Nightfall) Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, 0.3, 0.7);
        if (state === StickState.WideSwing) this.shadowstep(proj, player);
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item103, player.Center.X, player.Center.Y, 1, -0.5, 0.5);
    }

    // ---------- wide: Shadowstep ----------
    shadowstep(proj, player) {
        if (proj.owner !== Main.myPlayer) return;
        const c = player.Center;
        let target = getQuarry(player);
        if (!target || Math.hypot(target.Center.X - c.X, target.Center.Y - c.Y) > this.StepRange) {
            const m = Main.MouseWorld;
            target = nearestNPC(m.X, m.Y, 260);
            if (target && Math.hypot(target.Center.X - c.X, target.Center.Y - c.Y) > this.StepRange) target = null;
        }
        if (!target) return;
        const w = player.width, h = player.height;
        let dest = null;
        for (const side of [-(target.direction || 1), (target.direction || 1)]) {
            const x = target.Center.X + side * (target.width / 2 + w / 2 + 14);
            const y = target.position.Y + target.height - h; // feet level with the target's
            for (const dy of [0, -16, -32]) {
                if (!solidAt(x - w / 2, y + dy, w, h)) { dest = { X: x, Y: y + dy + h / 2 }; break; }
            }
            if (dest) break;
        }
        if (!dest) return;
        const from = { X: c.X, Y: c.Y };
        player.position = Vector2.new(dest.X - w / 2, dest.Y - h / 2);
        player.velocity = Vector2.new(0, 0);
        try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
        player.immune = true;
        player.immuneTime = Math.max(player.immuneTime, 30);
        const aim = Math.atan2(target.Center.Y - dest.Y, target.Center.X - dest.X), dir = Math.cos(aim) >= 0 ? 1 : -1;
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        ai[2] = aim; lai[2] = dir; proj.rotation = aim; proj.netUpdate = true;
        player.ChangeDir(dir);
        ambush.add(proj.whoAmI);
        this.shoot(proj, 'ShadowAfterimage', from.X, from.Y, 0, 0, 0, 0, dest.X, dest.Y, -dir);
        Effects.PlaySound(SoundID.Item103, from.X, from.Y, 1, 0.2, 0.6);
        Effects.PlaySound(SoundID.Item71, dest.X, dest.Y, 1, 0.6, 0.6);
        for (let i = 0; i < 14; i++) this.dustAt(dest.X + Rand.NextFloat(-12, 12), dest.Y + Rand.NextFloat(-20, 20), i % 3 ? SHADOW : TERRA, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1.3);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.25, 0.6, 0.35);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) === 0 ? TERRA : SHADOW, 0, 0, 1.1);
        }
        if (state === StickState.HeavySwing) this.iaido(proj, player, t, prevT);
    }

    // ---------- heavy: Nightfall Iaido ----------
    iaido(proj, player, t, prevT) {
        const dir = player.direction, aim = this.aimOf(proj), c = player.MountedCenter;
        const sheath = dir > 0 ? Math.PI - 0.55 : 0.55;
        const DRAW = 0.5, CUT = 0.6;
        if (t < DRAW) {
            // sheathed low behind you; the night gathers into the hilt
            this.place(proj, player, sheath + Math.sin(t * 30) * 0.01, -8, 1, -dir * 4, 4);
            if (Rand.Next(0, 2) === 0) {
                const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(50, 90);
                this.dustAt(c.X + Math.cos(a) * r, c.Y + Math.sin(a) * r, Rand.Next(0, 3) ? SHADOW : TERRA, -Math.cos(a) * r / 14, -Math.sin(a) * r / 14, 1.1);
            }
            return;
        }
        const to = aim + dir * 0.9;
        const from = sheath, delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
        const u = Math.min(1, (t - DRAW) / (CUT - DRAW));
        this.place(proj, player, from + delta * (1 - Math.pow(1 - u, 4)), -4, t < CUT ? this.HeavyScale : 1.15);
        if (this.crossed(prevT, t, DRAW + 0.01) || (prevT < DRAW && t >= DRAW)) this.horizon(proj, player);
    }

    horizon(proj, player) {
        if (!this.once(proj, 'horizon')) return;
        const c = player.MountedCenter, a = this.aimOf(proj), L = this.iaidoReach(player);
        Effects.PlaySound(SoundID.Item71, c.X, c.Y, 1, 0.9, 0.9);
        Effects.PlaySound(SoundID.Item37, c.X, c.Y, 1, -0.2, 0.5);
        shroud.delete(player.whoAmI);
        if (proj.owner !== Main.myPlayer) return;
        this.shoot(proj, 'Severance', c.X, c.Y, 0, 0, 0, 0, L, 1, a);
        const line = [{ X: c.X, Y: c.Y }, { X: c.X + Math.cos(a) * L, Y: c.Y + Math.sin(a) * L }];
        const q = getQuarry(player);
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || n.lifeMax <= 5) continue;
            if (!polylineHitsRect(line, 22, n.position.X, n.position.Y, n.width, n.height)) continue;
            const bonus = (q && q.whoAmI === i) || this.behind(player, n) ? 1.5 : 1;
            this.shoot(proj, 'Severance', n.Center.X, n.Center.Y, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.SeverShare * bonus), 0, i, 0, a + Rand.NextFloat(-0.12, 0.12));
        }
    }

    // ---------- twirl: Shroud ----------
    OnSpinTick(proj, player, ticks) {
        player.invis = true;
        const now = Number(Main.GameUpdateCount);
        let s = shroud.get(player.whoAmI);
        if (!s || now - s.last > 90) s = { ticks: 0, last: now };
        s.ticks++; s.last = now;
        shroud.set(player.whoAmI, s);
        const a = this.tipPos(proj, 0.5), c = player.MountedCenter;
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, SHADOW, 0, 0, 1);
        if (ticks % 3 === 0) {
            const ang = Rand.NextFloat(0, Math.PI * 2), r = 70;
            this.dustAt(c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r, s.ticks >= 120 ? TERRA : SHADOW, -Math.cos(ang) * 4, -Math.sin(ang) * 4, 1);
        }
        if (s.ticks === 120) Effects.PlaySound(SoundID.Item103, c.X, c.Y, 1, 0.5, 0.5);
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner];
        const state = this.stateOf(proj);
        if (state !== StickState.HeavySwing) setQuarry(proj, player, npc);
        const stab = ambush.has(proj.whoAmI) || (state !== StickState.Spin && this.behind(player, npc));
        if (stab && proj.owner === Main.myPlayer && npc.active && npc.life > 0) {
            try { strikeNPC(player, npc, Math.max(1, Math.round(proj.damage * this.BackstabShare)), 2, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            Effects.PlaySound(SoundID.Item71, point.X, point.Y, 1, 0.8, 0.5);
            sparkle(point.X, point.Y, Color.new(140, 255, 170, 0), 1.6, 0, 0, 20);
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y - 10 + i * 4, TERRA, 0, 0, 1.3);
        }
        try { npc.AddBuff(BuffID.ShadowFlame, 180, false); } catch (e) { }
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? SHADOW : TERRA, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); ambush.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); ambush.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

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
        if (state !== StickState.HeavySwing || this.progress(proj) >= 0.5) { try { drawStickSmear(proj, player, state, this.Colors, 0.7, 1.15); } catch (e) { } }
        let res;
        if (state === StickState.Spin) {
            // shrouded: the staff is only a faint outline
            res = super.PreDraw(proj, Color.new(40, 30, 60, 120));
        } else res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 9, glow(70, 230, 120, 0.35));
            if (state === StickState.HeavySwing && this.progress(proj) < 0.5) {
                // aiming the Iaido: a faint dotted line shows how far it will reach
                const c = player.MountedCenter, a = this.aimOf(proj), L = this.iaidoReach(player), tk = Number(Main.GameUpdateCount);
                for (let d = 40; d < L; d += 28) {
                    const f = 0.15 + 0.15 * Math.sin(tk * 0.3 - d * 0.05);
                    drawGlow(c.X + Math.cos(a) * d, c.Y + Math.sin(a) * d, 2.5, glow(90, 240, 130, f));
                }
                const hilt = this.tipPos(proj, -0.3);
                drawGlow(hilt.X, hilt.Y, 10 + this.progress(proj) * 20, glow(60, 220, 110, 0.3 + this.progress(proj)));
            }
        } catch (e) { }
        return res;
    }
}
