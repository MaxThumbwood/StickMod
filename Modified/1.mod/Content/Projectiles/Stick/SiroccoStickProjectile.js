import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { aimTarget, shootSolo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addAbrasion, abrasionOf, abrasionFlat, abrasionMult, abradedNPCs, ABRASION_MAX } from './Abrasion.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SAND = 32, AMBER = 138;

const events = new Set();
const devils = new Map(); // player -> tick a dust devil was last released
const V = { Gust: 0, Scour: 1, Lash: 2 };

// Sirocco Stick - dropped by the Sand Elemental (25%). A sandstone staff with an amber eye in a wind-carved crescent.
//  ABRASION: every staff hit grinds sand into the enemy (max 6 stacks, one wears off every 1.5s).
//         Each stack: Sirocco hits ignore 4 of its defense and deal +3% - it rewards staying on one target.
//  Tap combo: Gust (thrust) -> Scour (swing) -> Lash (a low backhand that drags grit along the ground).
//  Wide "Sandblast": the swing ends in a cone of scouring sand that grinds everything in front (+abrasion).
//  Twirl "Dust Devil": spinning draws sand into a whirlwind around you; after a second it breaks off as a
//         dust devil that wanders after your cursor, grinding and dragging small enemies.
//  Heavy "Quicksand": the staff is driven into the ground and a sinkhole opens under the cursor: enemies
//         in it are dragged down and ground away, then swallowed - the swallow scours away all abrasion
//         for +18% per stack.
export class SiroccoStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 136;
    WideDPSMult = 1.1;       // + sandblast
    HeavyDPSMult = 1.65;      // + quicksand
    SpinDPSMult = 1.1;       // + dust devil
    BaseKnockback = 4;
    SizeScale = 1.1;
    Bend = 0.55;
    WideScale = 1.2;
    HeavyScale = 1.2;

    Moves = [
        { s: StickState.Stab, v: V.Gust },
        { s: StickState.Swing, v: V.Scour },
        { s: StickState.Swing, v: V.Lash },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 14; StabReach = 34;
    SwingTime = 17; SwingArc = 2.5;
    WideTime = 26; WideArc = 4.0;
    HeavyTime = 40; HeavyArc = 3;
    SpinSpeed = 0.36;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.3;

    BlastShare = 0.22;       // sandblast: every 6 ticks for 30 ticks (x wide hit)
    DevilShare = 0.55;       // dust devil: every 12 ticks for 4s (x twirl hit)
    PitShare = 0.30;         // quicksand grind, on opening then every 15 ticks for 2.5s (x heavy hit)
    SwallowShare = 0.8;      // + 18% per abrasion stack scoured
    Colors = [[150, 100, 40], [230, 190, 110], [255, 240, 200]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    damageBonus(player, state, npc) { return npc ? abrasionMult(npc) : 1; }
    hitFlat(player, state, npc) { return npc ? abrasionFlat(npc) : 0; }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Lash; }
    swingAngleOffset(state, t) {
        // Lash skims low along the ground
        return state === StickState.Swing && this.variant() === V.Lash ? 0.35 * Math.sin(Math.PI * t) : 0;
    }
    swingEase(state, t) {
        if (state === StickState.WideSwing) return 1 - Math.pow(1 - t, 2.2);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.3) return 1 - Math.pow(1 - t / 0.3, 3);
        if (t < 0.5) return 1;
        return 1 - easeInOut((t - 0.5) / 0.5);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        const tip = this.tipPos(proj);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, SAND, Rand.NextFloat(-1, 1), -0.5, 0.9);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.3, 0.7); }

    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const dir = player.direction;
        this.animateBody(proj, player, t < 0.3 ? -dir * 0.1 : dir * 0.22);
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.DD2_BetsyWindAttack, player.Center.X, player.Center.Y, 1, 0.1, 0.7); // a desert gust, not a blade
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.5, 0.35, 0.1);
        if (Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.dustAt(p.X, p.Y, SAND, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 0.9, false);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'blast')) {
            const a = this.aimOf(proj), c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item34, c.X, c.Y, 1, -0.2, 0.7);
            if (proj.owner === Main.myPlayer) this.shoot(proj, 'SandBlast', c.X, c.Y, 0, 0, this.shareDamage(proj, state, this.BlastShare), 0, a, 0, 0);
        }
        if (state === StickState.HeavySwing) this.quicksand(proj, player, t, prevT);
    }

    quicksand(proj, player, t, prevT) {
        const dir = player.direction, g = player.gravDir, aim = this.aimOf(proj);
        const up = -Math.PI / 2 * g, down = Math.PI / 2 * g;
        if (t < 0.3) {
            // raise it overhead
            const e = easeInOut(t / 0.3), delta = Math.atan2(Math.sin(up - aim), Math.cos(up - aim));
            this.place(proj, player, aim + delta * e, -6, 1);
            return;
        }
        // drive it point-first into the sand in front of you
        const e = Math.min(1, Math.pow((t - 0.3) / 0.1, 2));
        this.place(proj, player, up + (down + dir * 0.25 - up) * e, -2 + 4 * e, 1.1, dir * 18 * e, -6 * (1 - e) * g);
        player.itemRotation = 0;
        if (this.crossed(prevT, t, 0.4) && this.once(proj, 'pit')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item14, c.X, c.Y, 1, -0.8, 0.5);
            for (let i = 0; i < 14; i++) this.dustAt(c.X + dir * 22 + Rand.NextFloat(-10, 10), c.Y + 18, SAND, Rand.NextFloat(-3, 3), -Rand.NextFloat(1, 4), 1.2, false);
            if (proj.owner === Main.myPlayer) {
                const m = aimTarget(proj, player, 420);
                let x = m.X, y = m.npc ? m.npc.position.Y + m.npc.height - 8 : m.Y;
                // open on the ground under the cursor if there is any within 10 tiles
                if (!m.npc || !m.npc.noGravity) for (let k = 0; k < 10; k++) { if (solidAt(x - 8, y + k * 16, 16, 16)) { y = y + k * 16 - 6; break; } }
                shootSolo(this, proj, 'Quicksand', x, y, 0, 0, this.shareDamage(proj, StickState.HeavySwing, this.PitShare), 0, this.shareDamage(proj, StickState.HeavySwing, this.SwallowShare), 0, 0, false);
            }
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        // sand spirals in toward you
        const ang = ticks * 0.5, r = 90 - (ticks % 30) * 2;
        this.dustAt(c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r * 0.6, SAND, -Math.sin(ang) * 3, Math.cos(ang) * 2, 1.1);
        if (ticks === 60 && proj.owner === Main.myPlayer) {
            const now = Number(Main.GameUpdateCount), last = devils.get(player.whoAmI) ?? -999;
            if (now - last > 120 || now < last) {
                devils.set(player.whoAmI, now);
                Effects.PlaySound(SoundID.Item45, c.X, c.Y, 1, -0.4, 0.7);
                this.shoot(proj, 'DustDevil', c.X, c.Y + 8, 0, 0, this.shareDamage(proj, StickState.Spin, this.DevilShare), 2, 0, 0, 0);
            }
        }
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        const n = addAbrasion(npc, state === StickState.WideSwing || state === StickState.HeavySwing ? 2 : 1);
        for (let i = 0; i < 3 + n; i++) this.dustAt(point.X, point.Y, i % 3 ? SAND : AMBER, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1, false);
        if (n === ABRASION_MAX) Effects.PlaySound(SoundID.Item34, point.X, point.Y, 1, 0.6, 0.35);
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
        try { drawStickSmear(proj, player, state, this.Colors, 0.45, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 7, glow(255, 170, 60, 0.45));
            // grit on abraded enemies: a little orbit of sand grains per stack
            const puff = fxTexture('SandPuff'), now = Number(Main.GameUpdateCount);
            if (puff) for (const n of abradedNPCs()) {
                const k = abrasionOf(n), R = Math.max(n.width, n.height) * 0.55 + 6;
                for (let i = 0; i < k; i++) {
                    const a = now * 0.08 + i * Math.PI * 2 / k;
                    drawFX(puff, n.Center.X + Math.cos(a) * R, n.Center.Y + Math.sin(a) * R * 0.5, glow(230, 180, 90, 0.55), a, puff.Width / 2, puff.Height / 2, 0.3, 0.3);
                }
            }
        } catch (e) { }
        return res;
    }
}
