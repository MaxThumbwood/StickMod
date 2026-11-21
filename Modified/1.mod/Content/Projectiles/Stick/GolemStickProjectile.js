import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState, easeInOut } from './../../Sticks/StickProjectile.js';
import { KitStick, now, buff, sound } from './../../Sticks/StickKit.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow, spawnFlash } from './../../Sticks/StickFX.js';
import { FIST, fistOut, setFistAnchor } from './GolemFist.js';

const { Rand } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const LIHZ = 148, FIRE = 6, SOLAR = 259;
const V = { Smash: 0, Ram: 1, Crush: 2 };

// ---- Stoneskin: the twirl turns you to temple stone (read by the item's HoldItem) ----
const spinning = new Map(); // player -> last twirl tick
export const STONESKIN_DEF = 25;
export function stoneskin(player) { const t = spinning.get(player.whoAmI); return t !== undefined && now() - t <= 2 && now() >= t; }

// Sunstone Stick - dropped by Golem (25%). A heavy lihzahrd totem stick with a sun stone set in the
// shaft and Golem's stone fist clenched on the head, socketed on a coiled lihzahrd chain.
//  Slow, heavy and long - everything about it is the fist on the chain.
//  Tap combo: Smash -> Rocket Punch -> Crush.
//    Rocket Punch: the stab fires the fist off the head on its chain - it punches the first enemy up
//    to ~15 tiles away and the chain winds it back into the socket.
//    Crush: an overhead that ignores the enemy's defense and leaves it Broken Armor.
//  Wide "Chain Flail": the fist leaves the head and is swung around you on the full chain (~13 tiles),
//        battering everything in a huge arc (Broken Armor).
//  Twirl "Stoneskin": while it spins you are temple stone - +25 defense and no knockback.
//  Heavy "Grapple Slam": the fist is shot at the target, grabs it (or a wall) and the chain reels YOU in -
//        you arrive with a crushing slam on everything around it (Broken Armor), then bounce off.
export class GolemStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 330;
    SwingSoundPitch = -0.45;  // a stone pillar
    WideDPSMult = 0.9;       // + chain flail
    HeavyDPSMult = 1.2;      // + grapple slam
    SpinDPSMult = 0.9;       // + stoneskin
    BaseKnockback = 8;
    SizeScale = 1.35;
    Bend = 0.2;              // stone doesn't bend
    WideScale = 1.15;
    HeavyScale = 1.25;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Smash },
        { s: StickState.Stab, v: V.Ram },
        { s: StickState.Swing, v: V.Crush },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 60;
    StabTime = 16; StabReach = 34;
    SwingTime = 21; SwingArc = 2.6;
    WideTime = 30; WideArc = 3.4;
    HeavyTime = 30; HeavyArc = 3.6;
    SpinSpeed = 0.3;
    StabRecovery = 8; SwingRecovery = 9; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1.3; LungeSpeed = 2.5; HeavyHop = 2;
    HeavyHitFrom = 0.35;

    PunchShare = 0.9;        // rocket punch (x stab hit)
    PunchSpeed = 21;
    FlailShare = 0.85;       // chain flail, once per enemy (x wide hit)
    GrabShare = 0.25;        // the grapple biting in (x heavy hit)
    SlamShare = 1.0;         // the slam on the grabbed enemy; 60% around it (x heavy hit)
    GrappleSpeed = 24;
    Colors = [[200, 90, 20], [255, 170, 50], [255, 245, 200]];
    SmearK = 0.5;

    hitFlat(player, state, npc) {
        // Crush: straight through the armour (NPC defense removes half its value)
        if (npc && state === StickState.Swing && this.variant() === V.Crush) return Math.min(60, Number(npc.defense)) * 0.5;
        return 0;
    }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Crush; }
    swingEase(state, t) {
        // heavy: a short wind-up then the throwing arm whips forward
        if (state === StickState.HeavySwing) return t < 0.35 ? -0.15 * easeInOut(t / 0.35) : -0.15 + 1.15 * Math.pow((t - 0.35) / 0.65, 0.5);
        if (state === StickState.Swing) return t < 0.25 ? 0.15 * easeInOut(t / 0.25) : 0.15 + 0.85 * easeInOut((t - 0.25) / 0.75);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.35) return 1 - Math.pow(1 - t / 0.35, 2);
        if (t < 0.55) return 1;
        return 1 - easeInOut((t - 0.55) / 0.45);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.6 + 0.3 * pull, 0.4, 0.1);
        if (Rand.Next(0, 4) === 0) this.dustAt(tip.X, tip.Y, FIRE, 0, -0.8, 1);
    }
    spinSound(player) { sound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.6, 0.6); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) sound(SoundID.Item37, player.Center.X, player.Center.Y, 1, -0.6, 0.8);
        if (state === StickState.WideSwing) sound(SoundID.Item52, player.Center.X, player.Center.Y, 1, -0.5, 0.3);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? FIRE : SOLAR, 0, -0.6, 1.1);
        }
        const aim = this.aimOf(proj), head = this.tipPos(proj, 0.42);
        // Rocket Punch
        if (state === StickState.Stab && this.crossed(prevT, t, 0.25) && this.once(proj, 'punch') && !fistOut(proj.owner)) {
            sound(SoundID.Item61, head.X, head.Y, 1, -0.3, 0.6);
            this.shoot(proj, 'GolemFist', head.X, head.Y, Math.cos(aim) * this.PunchSpeed, Math.sin(aim) * this.PunchSpeed,
                this.shareDamage(proj, state, this.PunchShare), 7, 0, 0, FIST.Punch);
            for (let i = 0; i < 6; i++) this.dustAt(head.X, head.Y, i % 2 ? 31 : FIRE, -Math.cos(aim) * 3 + Rand.NextFloat(-1, 1), -Math.sin(aim) * 3 + Rand.NextFloat(-1, 1), 1.3);
        }
        // Chain Flail: the arc starts behind the aim and sweeps across it the way the stick swings
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.12) && this.once(proj, 'flail') && !fistOut(proj.owner)) {
            const dir = player.direction, a0 = aim - dir * 1.5;
            this.shoot(proj, 'GolemFist', head.X, head.Y, 0, 0, this.shareDamage(proj, state, this.FlailShare), 9, a0, dir, FIST.Flail);
        }
        // Grapple Slam
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'grapple') && !fistOut(proj.owner, FIST.Grapple)) {
            const m = aimTarget(proj, player, 560, 0.5);
            const a = Math.atan2(m.Y - head.Y, m.X - head.X);
            sound(SoundID.Item61, head.X, head.Y, 1, -0.5, 0.3);
            spawnFlash(proj, head.X, head.Y, 40, 2, 13);
            this.shoot(proj, 'GolemFist', head.X, head.Y, Math.cos(a) * this.GrappleSpeed, Math.sin(a) * this.GrappleSpeed,
                this.shareDamage(proj, state, this.GrabShare), 4, this.shareDamage(proj, state, this.SlamShare), 0, FIST.Grapple);
        }
    }

    OnSpinTick(proj, player, ticks) {
        spinning.set(player.whoAmI, now());
        const c = player.MountedCenter;
        if (ticks % 3 === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2);
            this.dustAt(c.X + Math.cos(a) * 14, c.Y + Math.sin(a) * 22, LIHZ, 0, -0.4, 1.1);
        }
        const tip = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(tip.X, tip.Y, FIRE, 0, -0.5, 1.1);
        this.light(c.X, c.Y, 0.5, 0.35, 0.15);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj);
        if (state === StickState.Swing && this.variant() === V.Crush) {
            buff(npc, BuffID.BrokenArmor, 480);
            sound(SoundID.Item70, point.X, point.Y, 0.7, -0.4, 0.2);
            spawnFlash(proj, point.X, point.Y, 40, 2, 13);
        }
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, i % 3 === 0 ? LIHZ : FIRE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.2);
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.Stab) return;
        sound(SoundID.Item70, point.X, point.Y, 0.8, -0.4, 0.4);
        for (let i = 0; i < 8; i++) this.dustAt(point.X, point.Y, i % 2 ? LIHZ : 31, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, -1), 1.3, false);
    }

    KitAI(proj, player, state) {
        const head = this.tipPos(proj, 0.42);
        setFistAnchor(proj.owner, head.X, head.Y);
    }

    // ---------- drawing ----------
    drawFront(proj, player, state, lightColor) {
        // the stone fist on the head (unless it's out on its chain)
        if (!fistOut(proj.owner)) {
            const fist = fxTexture('GolemFistHead'), a = this.tipPos(proj, 0.3), b = this.tipPos(proj, 0.42);
            if (fist) drawFX(fist, b.X, b.Y, lightColor, Math.atan2(b.Y - a.Y, b.X - a.X), 3, fist.Height / 2, proj.scale, proj.scale, player.direction < 0);
        }
        const tip = this.tipPos(proj, 0.28), stone = stoneskin(player) ? 1 : 0;
        const pulse = 0.85 + 0.15 * Math.sin(Number(Main.GameUpdateCount) * 0.12);
        drawGlow(tip.X, tip.Y, (10 + 6 * stone) * pulse, glow(255, 140, 30, 0.4 + 0.3 * stone));
    }
}
