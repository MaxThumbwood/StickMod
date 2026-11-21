import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, alive } from './../../Sticks/StickKit.js';
import { aimTarget, nearestTo } from './../../Sticks/StickTarget.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, spawnFlash, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, rel, jitter } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';
import { gravesOf, GRAVE_MAX } from './GraveRite.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const BONE = 26, SOUL = 59, ECTO = 180, DIRT = 0;
const V = { Bash: 0, Rattle: 1, Crack: 2 };
const plunge = new Map(); // proj -> { x, y } (Raise the Dead ground point)

// Gravecaller Stick - Femur Club + Ectoplasm + Beetle Husks. A long dark bone stick with a horned skull
// on top, ghost-fire in its eyes.
//  GRAVESTONES: every enemy the stick kills leaves a gravestone where it fell (up to 5, 10s).
//  Tap combo:
//    Bash        - a sideways swipe that finishes with a skull headbutt.
//    Rattle      - the stick shakes like a rattle as it rises, hitting three times (Shadowflame).
//    Skull Crack - a straight overhead chop; +50% damage to enemies below 30% life.
//  Wide "Bone Row": you sweep the skull down into the ground and a row of bone spikes erupts forward.
//  Twirl "Dread Baton": held by the skull, the long bone end spins like a baton; enemies it hits flee in
//        FEAR for 1.5s (not bosses).
//  Heavy "Raise the Dead": reverse grip, skull down, you plunge the stick into the earth. Bone hands burst out
//        under the 3 nearest enemies - and under the enemy nearest to EVERY gravestone (consuming them).
export class GravecallerStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 370;
    WideDPSMult = 1.3;       // mostly the spikes
    HeavyDPSMult = 1.5;      // + hands
    SpinDPSMult = 1.1;       // + fear
    BaseKnockback = 6;
    SizeScale = 1.3;
    Bend = 0.3;
    HitThickness = 8;

    Moves = [
        { s: StickState.Swing, v: V.Bash },
        { s: StickState.Swing, v: V.Rattle },
        { s: StickState.Swing, v: V.Crack },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    SwingTime = 20; StabTime = 14;
    WideTime = 32;
    HeavyTime = 48;
    StabRecovery = 7; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 15;
    BodyLean = 1.1; LungeSpeed = 2.5;
    HeavyHitFrom = 0.35;
    SmearK = 0.5;

    SpikeShare = 0.6;       // each spike of the row (x wide hit)
    HandShare = 0.32;        // each hand squeeze, every 15 ticks for 1.5s (x heavy hit)
    Colors = [[60, 90, 140], [140, 200, 255], [235, 250, 255]];
    FlashPalette = 23;

    damageBonus(player, state, npc) {
        if (state === StickState.WideSwing) return 0.75;
        if (state === StickState.Swing && this.variant() === V.Rattle) return 0.55;
        if (state === StickState.Swing && this.variant() === V.Crack && npc && npc.life < npc.lifeMax * 0.3) return 1.5;
        return 1;
    }
    smearK(proj, player, state) {
        if (state === StickState.Swing && this.variant(proj) === V.Rattle) return 0;
        if (state === StickState.Spin) return 0;
        return this.SmearK;
    }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        // the skull held up beside the face, staring at the enemy
        this.place(proj, player, rel(player.direction, -1.2 - pull * 0.3), -10, 1);
        const h = this.tipPos(proj, 0.42);
        this.light(h.X, h.Y, 0.15, 0.35 + 0.2 * pull, 0.6);
        if (Rand.Next(0, 5) === 0) this.dustAt(h.X, h.Y, SOUL, 0, -0.8, 1.1);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter, v = this.variant(), feet = player.position.Y + player.height;
        if (state === StickState.Swing && v === V.Bash) {
            // swipe across, then the skull butts forward
            const a = keys(t, [[0, -1.3], [0.5, 0.25], [0.65, 0.05], [1, 0.1]], (x) => easeOut(x, 2));
            const d = keys(t, [[0, -4], [0.5, -2], [0.66, 14], [0.8, 10], [1, 2]]);
            return { a: off(aim, dir, a), d, s: 1 };
        }
        if (state === StickState.Swing && v === V.Rattle) {
            // rising from low to high while shaking hard
            const a = lerp(1.2, -1.3, smooth(t)) + jitter(t * 20, 9, 0.16);
            return { a: off(aim, dir, a), d: -2 + jitter(t * 20, 13, 3), s: 1 };
        }
        if (state === StickState.Swing && v === V.Crack) {
            // straight overhead: up behind the head, down hard in front
            const r = keys(t, [[0, -0.6], [0.3, -Math.PI / 2 - 0.55], [0.38, -Math.PI / 2 - 0.6], [0.7, 0.9], [1, 0.95]], (x) => easeIn(x, 2));
            return { a: rel(dir, r), d: -4, s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // a big downward sweep that drives the skull into the ground in front
            const r = keys(t, [[0, -1.6], [0.3, -2.0], [0.55, 0.95], [1, 0.95]], (x) => easeIn(x, 2.2));
            return { a: rel(dir, r), d: keys(t, [[0, -4], [0.55, 6], [1, 4]]), s: 1.12 };
        }
        if (state === StickState.HeavySwing) {
            const p = plunge.get(proj.whoAmI) ?? { x: c.X + dir * 24, y: feet };
            if (t < 0.3) {
                // reverse grip: raised high, skull down
                const u = smooth(seg(t, 0, 0.3));
                return { x: c.X + dir * lerp(6, 18, u), y: c.Y - lerp(0, 46, u), a: Math.PI / 2, s: 1, along: lerp(-0.3, -0.45, u) };
            }
            if (t < 0.4) {
                const u = easeIn(seg(t, 0.3, 0.4), 3);
                return { x: lerp(c.X + dir * 18, p.x, u), y: lerp(c.Y - 46 + 60, p.y + 6, u), a: Math.PI / 2, s: 1, along: 0.5 };
            }
            if (t < 0.88) return { x: p.x + jitter(t, 80, 0.8), y: p.y + 6, a: Math.PI / 2, s: 1, along: 0.5 };
            const u = smooth(seg(t, 0.88, 1));
            return { x: lerp(p.x, c.X + dir * 8, u), y: lerp(p.y + 6, c.Y + 30, u), a: Math.PI / 2 - dir * u * 0.5, s: 1, along: 0.5 };
        }
        return null;
    }
    armPose(proj, player) {
        const state = this.stateOf(proj), t = this.progress(proj), d = player.direction;
        if (state === StickState.HeavySwing && t >= 0.3 && t < 0.88) {
            const top = this.tipPos(proj, -0.5), c = player.MountedCenter;
            const a = Math.atan2(top.Y - c.Y, top.X - c.X) - Math.PI / 2;
            return { front: a, back: a - d * 0.2 }; // both hands pushing down on the butt
        }
        return null;
    }
    staffHits(proj, state) {
        if (state === StickState.HeavySwing) { const t = this.progress(proj); return t > 0.3 && t < 0.42; }
        return true;
    }
    bodyRotation(proj, player, state, t) {
        const dir = player.direction, v = this.variant(proj);
        if (state === StickState.Swing && v === V.Bash) return dir * keys(t, [[0, -0.05], [0.5, 0.05], [0.66, 0.3], [1, 0.05]]);
        if (state === StickState.Swing && v === V.Crack) return dir * keys(t, [[0, 0], [0.35, -0.2], [0.7, 0.35], [1, 0.1]]);
        if (state === StickState.HeavySwing) return dir * keys(t, [[0, 0], [0.3, -0.15], [0.4, 0.4], [0.88, 0.35], [1, 0]]);
        return null;
    }
    ghostTrail(proj, state) { return state === StickState.WideSwing; }

    // Dread Baton: held near the skull, the long end swings round in front of you
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter;
        return { x: c.X + dir * 10, y: c.Y + 2, a: -Math.PI / 2 + dir * ticks * 0.3, s: 1, along: 0.36, back: false };
    }
    spinSound(player) { sound(SoundID.Item7, player.Center.X, player.Center.Y, 0.6, -0.5, 0); }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        plunge.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.Swing && v === V.Rattle) sound(SoundID.NPCHit2, c.X, c.Y, 0.6, 0.4, 0);
        if (state === StickState.HeavySwing) {
            let x = c.X + player.direction * 24, y = player.position.Y + player.height;
            for (let k = 0; k < 6 && !solidAt(x - 2, y + 1, 4, 4); k++) y += 8;
            plunge.set(proj.whoAmI, { x, y });
            sound(SoundID.NPCDeath6, c.X, c.Y, 0.6, -0.4, 0);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const v = this.variant();
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.3, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? SOUL : BONE, 0, -0.4, 1);
        }
        if (state === StickState.Swing && v === V.Rattle) {
            for (const x of [1 / 3, 2 / 3]) if (this.crossed(prevT, t, x)) this.resetHits(proj);
            if (Math.round(proj.ai.get_Item(1)) % 3 === 0) { const s = this.tipPos(proj, 0.42); sound(SoundID.NPCHit2, s.X, s.Y, 0.25, 0.6, 0.2); }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.42) && this.once(proj, 'raise')) this.raise(proj, player);
        // the skull didn't reach the ground (in the air): the row still erupts from the floor below
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.62)) {
            const tip = this.tipPos(proj, 0.5);
            let y = tip.Y;
            for (let k = 0; k < 14 && !solidAt(tip.X - 2, y, 4, 4); k++) y += 8;
            if (solidAt(tip.X - 2, y, 4, 4)) this.OnGroundHit(proj, player, state, { X: tip.X, Y: y });
        }
    }

    OnGroundHit(proj, player, state, point) {
        if (state === StickState.WideSwing && this.once(proj, 'row')) {
            const dir = player.direction;
            sound(SoundID.Item70, point.X, point.Y, 0.8, -0.4, 0);
            sound(SoundID.NPCDeath2, point.X, point.Y, 0.5, -0.3, 0);
            for (let i = 0; i < 10; i++) this.dustAt(point.X, point.Y, i % 2 ? BONE : DIRT, Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1), 1.2, false);
            this.shoot(proj, 'GraveRite', point.X + dir * 20, point.Y, 0, 0, this.shareDamage(proj, StickState.WideSwing, this.SpikeShare / 0.5), 5, dir, 1, 0);
        }
        if (state === StickState.Swing && this.variant() === V.Crack) {
            sound(SoundID.Dig, point.X, point.Y, 0.7, -0.3, 0);
            for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, DIRT, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, -1), 1, false);
        }
    }

    raise(proj, player) {
        const p = plunge.get(proj.whoAmI) ?? { x: player.Center.X, y: player.Center.Y };
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.HandShare);
        const m = aimTarget(proj, player, 560), skip = new Set(), targets = [];
        // each gravestone calls up a hand under the enemy nearest to it
        for (const g of gravesOf(proj.owner)) {
            const n = nearestTo(g.Center.X, g.Center.Y, 320, skip);
            if (n) { skip.add(n.whoAmI); targets.push(n); }
            for (let i = 0; i < 10; i++) this.dustAt(g.Center.X, g.Center.Y, SOUL, Rand.NextFloat(-2, 2), Rand.NextFloat(-4, 0), 1.3);
            g.Kill();
        }
        for (let i = 0; i < 3; i++) {
            const n = nearestTo(m.X, m.Y, 520, skip);
            if (!n) break;
            skip.add(n.whoAmI); targets.push(n);
        }
        sound(SoundID.NPCDeath6, m.X, m.Y, 1, -0.5, 0);
        sound(SoundID.Item103, p.x, p.y, 0.8, -0.3, 0);
        spawnFlash(proj, p.x, p.y, 50, 1, 23);
        for (let i = 0; i < 16; i++) this.dustAt(p.x, p.y, i % 2 ? SOUL : DIRT, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, -1), 1.3, i % 2 === 1);
        if (targets.length === 0) { this.shoot(proj, 'GraveHand', m.X, m.Y, 0, 0, dmg, 0, -1, 0, 0); return; }
        targets.forEach((t, i) => this.shoot(proj, 'GraveHand', t.Center.X, t.Center.Y, 0, 0, dmg, 0, t.whoAmI, i, 0));
    }

    OnSpinTick(proj, player, ticks) {
        const end = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) this.dustAt(end.X, end.Y, SOUL, 0, -0.5, 1.1);
        const c = player.MountedCenter;
        this.light(c.X, c.Y, 0.15, 0.3, 0.6);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant();
        if (state === StickState.Swing && v === V.Rattle) buff(npc, BuffID.ShadowFlame, 180);
        if (state === StickState.Spin) addMark(proj, npc, MARK.Fear, 1, 0);
        if (state === StickState.Swing && v === V.Crack) sound(SoundID.NPCHit2, point.X, point.Y, 0.9, -0.4, 0);
        if (!alive(npc) && npc.lifeMax > 5) this.gravestone(proj, npc);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, i % 2 ? BONE : ECTO, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
    }

    gravestone(proj, npc) {
        let x = npc.Center.X, y = npc.position.Y + npc.height - 4;
        for (let k = 0; k < 40 && !solidAt(x - 4, y, 8, 8); k++) y += 8;
        for (let k = 0; k < 8 && solidAt(x - 4, y - 8, 8, 8); k++) y -= 8;
        const mine = gravesOf(proj.owner);
        while (mine.length >= GRAVE_MAX) mine.shift().Kill();
        sound(SoundID.Dig, x, y, 0.6, -0.6, 0);
        this.shoot(proj, 'GraveRite', x, y - 12, 0, 0, 0, 0, 0, 0, 0);
    }

    cleanup(proj) { plunge.delete(proj.whoAmI); }

    drawFront(proj, player, state, lightColor) {
        const tick = Number(Main.GameUpdateCount), skull = this.tipPos(proj, 0.42);
        // ghost-fire eyes
        const fear = state === StickState.Spin ? 0.25 : 0;
        drawGlow(skull.X, skull.Y, 6 + 2 * Math.sin(tick * 0.15), glow(110, 200, 255, 0.45 + fear));
        if (state === StickState.HeavySwing) {
            const t = this.progress(proj), p = plunge.get(proj.whoAmI);
            if (p && t > 0.4 && t < 0.9) {
                const k = 1 - seg(t, 0.4, 0.9);
                drawGlow(p.x, p.y, 40 * k + 10, glow(90, 170, 255, 0.35 * k));
            }
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigBone = 0.3;           // bone splinters (x that attack's hit)
    SigSoul = 0.18;          // a soul flame (x that attack's hit)
    soul(proj, x, y, a, spd, dmg, scale = 1) {
        const k = this.fx(proj, 'SoulFlameFX', x, y, 0, scale, dmg);
        if (k >= 0) Main.projectile[k].velocity = Vector2.new(Math.cos(a) * spd, Math.sin(a) * spd);
    }
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), c = player.MountedCenter, aim = this.aimOf(proj);
        if (state === StickState.Swing && v === V.Bash && cross(0.66)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'BoneShardFX', h.X, h.Y, 0, 1, this.shareDamage(proj, state, this.SigBone)); }
        if (state === StickState.Swing && v === V.Rattle) for (const x of [0.2, 0.5, 0.8]) if (cross(x)) {
            const h = this.tipPos(proj, 0.45); this.soul(proj, h.X, h.Y, aim + Rand.NextFloat(-0.5, 0.5), 4, this.shareDamage(proj, state, this.SigSoul), 0.9);
        }
        if (state === StickState.WideSwing && cross(0.56)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'BoneShardFX', h.X, h.Y, 0, 1.4, this.shareDamage(proj, state, 0.3)); shake(proj, 3, 10); }
        if (state === StickState.HeavySwing && cross(0.4) && this.once(proj, 'plunge')) {
            const h = this.tipPos(proj, 0.5);
            this.fx(proj, 'BoneShardFX', h.X, h.Y - 10, 0, 1.7);
            for (let i = 0; i < 6; i++) this.soul(proj, h.X, h.Y - 16, -Math.PI / 2 + (i - 2.5) * 0.45, 4.5, this.shareDamage(proj, state, 0.15), 1.1);
            shake(proj, 6, 14);
        }
    }
    SignatureGround(proj, player, state, point) {
        if (state === StickState.Swing && this.variant(proj) === V.Crack) {
            this.fx(proj, 'BoneShardFX', point.X, point.Y - 8, 0, 1.2, this.shareDamage(proj, state, this.SigBone));
            this.soul(proj, point.X, point.Y - 12, -Math.PI / 2, 3, this.shareDamage(proj, state, this.SigSoul), 1.2);
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 22 !== 11) return;
        const c = player.MountedCenter, n = this.nearest(c.X, c.Y, 500), a = n ? Math.atan2(n.Center.Y - c.Y, n.Center.X - c.X) : Rand.NextFloat(0, 6.28);
        this.vanilla(proj, ProjectileID.LostSoulFriendly, c.X, c.Y - 10, Math.cos(a) * 8, Math.sin(a) * 8, this.shareDamage(proj, StickState.Spin, 0.5), 2);
        this.soul(proj, c.X, c.Y - 10, a, 2, 0, 0.8);
    }
}
