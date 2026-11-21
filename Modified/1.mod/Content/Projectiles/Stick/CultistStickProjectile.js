import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, buff, sound, drawCentered } from './../../Sticks/StickKit.js';
import { aimTarget } from './../../Sticks/StickTarget.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, smooth, easeIn, easeOut, lerp, off, drawBolt, drawLine } from './../../Sticks/StickMoves.js';
import { addMark, hasMark, clearMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const V = { Fire: 0, Frost: 1, Bolt: 2 };
const EL_COLOR = [[255, 130, 40], [110, 220, 255], [200, 210, 255]];
const EL_DUST = [6, 135, 226];
const LEV_EL = 20;                 // Levitation: ticks per element
const tipHist = new Map();         // proj -> [{X,Y}] (Lightning Cut bolt path)
const rite = new Map();            // proj -> { x, y } (Lunar Rite ground point)

// Lunar Rite Stick - dropped by the Lunatic Cultist (33%). A pale ritual stick crowned with the cultists'
// sigil - a blue ring around a lunar eye.
//  Tap combo - one element per move:
//    Fire Jab       - a jab that ends in a flick of flame (Hellfire).
//    Frost Cut      - a slow, smooth crescent that leaves rime in the air (Frostbite + Slow).
//    Lightning Cut  - a zig-zag cut that kinks like a bolt and brands a LUNAR SIGIL on what it hits.
//  SIGIL: the next stick hit on a sigil-branded enemy is a Shock: +40% damage and Electrified (consumes it).
//  Wide "Phantasm Sigil": the tip draws a sigil circle in the air, then a phantasm dragon bursts out of it
//        and lunges through everything in a line (brands each one).
//  Twirl "Levitation": you float in place (drift with left / right / up / down) while the stick circles you,
//        cycling Fire -> Frost -> Lightning.
//  Heavy "Lunar Rite": you plant the stick and raise your arms. At the target a rite plays out: a pillar of
//        fire, a spike of ice, then three ancient lights strike from above.
export class CultistStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 420;
    Colors = [[60, 70, 200], [130, 160, 255], [240, 240, 255]];
    FlashPalette = 18;
    WideDPSMult = 1.3;       // mostly the phantasm
    HeavyDPSMult = 1.6;     // all of it is the rite
    SpinDPSMult = 1.05;
    BaseKnockback = 5;
    SizeScale = 1.25;
    Bend = 0.35;
    HitThickness = 7;

    Moves = [
        { s: StickState.Stab, v: V.Fire },
        { s: StickState.Swing, v: V.Frost },
        { s: StickState.Swing, v: V.Bolt },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 15; StabReach = 30;
    SwingTime = 20;
    WideTime = 40;
    HeavyTime = 56;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 10; HeavyRecovery = 14;
    BodyLean = 0.8; LungeSpeed = 2;

    ShockBonus = 0.4;
    PhantasmShare = 1.0;    // the dragon (x wide hit)
    RiteShare = 0.5;        // each of the 5 rite strikes (x heavy hit)

    element(proj) {
        const state = this.stateOf(proj);
        if (state === StickState.Spin) return Math.floor(proj.ai.get_Item(1) / LEV_EL) % 3;
        if (state === StickState.WideSwing) return 2;
        const v = this.variant(proj);
        return v >= 0 ? v : 1;
    }
    smearColors(proj) { const c = EL_COLOR[this.element(proj)]; return [c.map(v => v * 0.7), c, [255, 255, 255]]; }
    smearK(proj, player, state) {
        if (state === StickState.Swing && this.variant(proj) === V.Frost) return 0.9;
        return 0; // the bolt draws its own path; the others are not slashes
    }
    damageBonus(player, state, npc) {
        let k = state === StickState.WideSwing ? 0.7 : 1;
        if (npc && !(state === StickState.Swing && this.variant() === V.Bolt) && hasMark(player.whoAmI, npc, MARK.Sigil)) k *= 1 + this.ShockBonus;
        return k;
    }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        // raised slowly overhead, like the start of a rite
        this.place(proj, player, -Math.PI / 2 + player.direction * (0.7 - pull * 0.55), -4, 1);
        const head = this.tipPos(proj, 0.45), c = EL_COLOR[Math.floor(Number(Main.GameUpdateCount) / 20) % 3];
        this.light(head.X, head.Y, c[0] / 300, c[1] / 300, c[2] / 300);
        if (Rand.Next(0, 4) === 0) this.dustAt(head.X, head.Y, 226, 0, -0.6, 0.8);
    }

    attackPose(proj, player, state, t, aim, dir) {
        const c = player.MountedCenter, v = this.variant();
        if (state === StickState.Stab) {
            // thrust, then the head flicks up as the flame leaves it
            return { a: off(aim, dir, keys(t, [[0, 0.3], [0.38, 0.02], [0.55, -0.35], [1, -0.25]])), d: keys(t, [[0, -12], [0.38, 24], [0.6, 20], [1, 6]], easeOut), s: 1 };
        }
        if (state === StickState.Swing && v === V.Frost) {
            // one long, even crescent with a slow settle - the cold doesn't hurry
            return { a: off(aim, dir, keys(t, [[0, -1.7], [0.15, -1.75], [0.85, 1.35], [1, 1.45]], (x) => smooth(x))), d: -3, s: 1.08 };
        }
        if (state === StickState.Swing && v === V.Bolt) {
            // a lightning zig-zag: snaps between kinks with no easing
            const lin = (x) => x;
            return { a: off(aim, dir, keys(t, [[0, -1.8], [0.12, -1.85], [0.24, -0.4], [0.34, -0.9], [0.5, 0.35], [0.6, -0.05], [0.78, 1.4], [1, 1.35]], lin)), d: keys(t, [[0, -4], [0.24, 2], [0.34, -3], [0.5, 3], [0.6, -2], [0.78, 4], [1, 0]], lin), s: 1.05 };
        }
        if (state === StickState.WideSwing) {
            // the tip draws a circle in front of you, then thrusts through its middle
            const u = seg(t, 0.08, 0.62), ang = u * Math.PI * 2 * dir;
            if (t < 0.62) return { a: aim + Math.cos(ang - Math.PI / 2) * 0.42 * (t < 0.08 ? t / 0.08 : 1), d: 4 + Math.sin(ang - Math.PI / 2) * 8, s: 1 };
            return { a: aim, d: keys(t, [[0.62, -6], [0.72, 22], [1, 10]], easeOut), s: 1.05 };
        }
        if (state === StickState.HeavySwing) {
            const r = rite.get(proj.whoAmI) ?? { x: c.X + dir * 30, y: c.Y + 24 };
            const gx = c.X + dir * 26, gy = player.position.Y + player.height + 2;
            if (t < 0.22) return { a: keys(t, [[0, off(aim, dir, 0.4)], [0.22, -Math.PI / 2 - dir * 0.15]]), d: keys(t, [[0, -4], [0.22, 4]]), s: 1 };
            if (t < 0.32) {
                // drive it down into the ground in front of you
                const u = easeIn(seg(t, 0.22, 0.32), 2);
                return { x: lerp(c.X + dir * 14, gx, u), y: lerp(c.Y - 40, gy, u), a: -Math.PI / 2, s: 1, along: -0.5 };
            }
            if (t < 0.9) return { x: gx, y: gy + Math.sin(t * 60) * 0.6, a: -Math.PI / 2, s: 1, along: -0.5 };
            const u = smooth(seg(t, 0.9, 1));
            return { x: lerp(gx, c.X + dir * 8, u), y: lerp(gy, c.Y + 14, u), a: -Math.PI / 2 + dir * u * 0.6, s: 1, along: -0.5 + u * 0.2 };
        }
        return null;
    }
    armPose(proj, player) {
        const state = this.stateOf(proj), d = player.direction;
        if (state === StickState.HeavySwing && this.progress(proj) >= 0.32 && this.progress(proj) < 0.9) {
            const w = Math.sin(Number(Main.GameUpdateCount) * 0.15) * 0.12;
            return { front: -d * (Math.PI * 0.8 + w), back: d * (Math.PI * 0.8 - w) }; // both arms raised to the sky
        }
        if (state === StickState.Spin) {
            const w = Math.sin(proj.ai.get_Item(1) * 0.1) * 0.15;
            return { front: -d * (Math.PI * 0.62 + w), back: d * (Math.PI * 0.62 + w) }; // arms spread, palms up
        }
        return null;
    }
    staffHits(proj, state) {
        if (state === StickState.HeavySwing) return false;
        if (state === StickState.WideSwing) return this.progress(proj) >= 0.62;
        return true;
    }
    ghostTrail(proj, state) { return false; }

    // Levitation: the stick orbits you on a tilted ring while spinning on itself
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, th = ticks * 0.13 * dir, R = 34;
        const x = c.X + Math.cos(th) * R, y = c.Y - 6 + Math.sin(th) * R * 0.38;
        return { x, y, a: ticks * 0.32 * dir, s: 0.85, along: 0, back: Math.sin(th) < 0 };
    }
    bodyRotation(proj, player, state, t) {
        if (state === StickState.Spin) return Math.sin(proj.ai.get_Item(1) * 0.07) * 0.06;
        return null;
    }
    spinSound(player) { }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        tipHist.delete(proj.whoAmI);
        rite.delete(proj.whoAmI);
        const c = player.Center;
        if (state === StickState.Stab) sound(SoundID.Item20, c.X, c.Y, 0.6, 0.2, 0);
        if (state === StickState.Swing && v === V.Frost) sound(SoundID.Item28, c.X, c.Y, 0.6, -0.2, 0);
        if (state === StickState.Swing && v === V.Bolt) sound(SoundID.Item94, c.X, c.Y, 0.5, 0.4, 0);
        if (state === StickState.WideSwing) sound(SoundID.Item8, c.X, c.Y, 0.8, -0.3, 0);
        if (state === StickState.HeavySwing) {
            const m = aimTarget(proj, player, 560);
            let x = m.X, y = m.npc ? m.npc.position.Y + m.npc.height : m.Y;
            for (let k = 0; k < 30 && !solidAt(x - 2, y + 2, 4, 4); k++) y += 8;
            for (let k = 0; k < 12 && solidAt(x - 2, y - 2, 4, 4); k++) y -= 8;
            rite.set(proj.whoAmI, { x, y: y + 4 });
        }
    }

    KitAI(proj, player, state) {
        if (state === StickState.Swing && this.variant(proj) === V.Bolt) {
            const h = tipHist.get(proj.whoAmI) ?? [];
            const p = this.tipPos(proj, 0.5);
            h.push({ X: p.X, Y: p.Y });
            while (h.length > 9) h.shift();
            tipHist.set(proj.whoAmI, h);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const el = this.element(proj), v = this.variant(), aim = this.aimOf(proj);
        if (state === StickState.Stab && this.crossed(prevT, t, 0.42)) {
            const tip = this.tipPos(proj, 0.5);
            for (let i = 0; i < 10; i++) this.dustAt(tip.X, tip.Y, 6, Math.cos(aim) * Rand.NextFloat(2, 6) + Rand.NextFloat(-1, 1), Math.sin(aim) * Rand.NextFloat(2, 6) - Rand.NextFloat(0.5, 2.5), 1.5);
        }
        if (state === StickState.Swing && v === V.Frost && Rand.Next(0, 2) === 0) {
            // rime hangs in the air where the stick passed
            const p = this.tipPos(proj, Rand.NextFloat(0.1, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? 135 : 76, 0, 0.15, 1.1);
        }
        if (state === StickState.Swing && v === V.Bolt && Rand.Next(0, 2) === 0) {
            const p = this.tipPos(proj, 0.5);
            this.dustAt(p.X, p.Y, 226, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.9);
        }
        if (state === StickState.WideSwing) {
            if (t < 0.62 && Rand.Next(0, 2) === 0) { const p = this.tipPos(proj, 0.5); this.dustAt(p.X, p.Y, 229, 0, 0, 1); }
            if (this.crossed(prevT, t, 0.66) && this.once(proj, 'phantasm')) {
                const tip = this.tipPos(proj, 0.5);
                sound(SoundID.Item117, tip.X, tip.Y, 1, -0.2, 0);
                sound(SoundID.Item119, tip.X, tip.Y, 0.5, 0.3, 0);
                this.shoot(proj, 'LunarSigil', tip.X, tip.Y, Math.cos(aim) * 15, Math.sin(aim) * 15, this.shareDamage(proj, state, this.PhantasmShare / 0.4), 3, 0, 0, 0);
            }
        }
        if (state === StickState.HeavySwing) {
            const r = rite.get(proj.whoAmI);
            if (this.crossed(prevT, t, 0.32) && this.once(proj, 'plant') && r) {
                const g = this.tipPos(proj, -0.5);
                sound(SoundID.Item70, g.X, g.Y, 0.8, -0.2, 0);
                for (let i = 0; i < 10; i++) this.dustAt(g.X, g.Y, i % 2 ? 229 : 0, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, -0.5), 1.1, false);
                this.shoot(proj, 'LunarSigil', r.x, r.y, 0, 0, this.shareDamage(proj, state, this.RiteShare), 4, 0, 1, 0);
            }
            if (t > 0.32 && t < 0.9) {
                const top = this.tipPos(proj, 0.48);
                this.light(top.X, top.Y, 0.3, 0.5, 0.7);
                if (Rand.Next(0, 3) === 0) this.dustAt(top.X, top.Y, EL_DUST[Math.floor(t * 12) % 3], 0, -1, 1);
            }
        }
    }

    // Levitation: float where you are; the stick circles and cycles the elements
    OnSpinTick(proj, player, ticks) {
        const el = Math.floor(ticks / LEV_EL) % 3, a = this.tipPos(proj, 0.5), b = this.tipPos(proj, -0.5);
        if (ticks % 2 === 0) { this.dustAt(a.X, a.Y, EL_DUST[el], 0, 0, 1.1); this.dustAt(b.X, b.Y, EL_DUST[el], 0, 0, 0.8); }
        if (ticks % LEV_EL === 1) sound(SoundID.Item8, player.Center.X, player.Center.Y, 0.4, -0.2 + el * 0.25, 0);
        const c = player.MountedCenter, col = EL_COLOR[el];
        this.light(c.X, c.Y, col[0] / 400, col[1] / 400, col[2] / 400);
        if (ticks % 4 === 0) this.dustAt(c.X + Rand.NextFloat(-10, 10), player.position.Y + player.height + 2, 229, 0, 0.6, 0.8);
        if (proj.owner !== Main.myPlayer) return;
        const ix = (player.controlRight ? 1 : 0) - (player.controlLeft ? 1 : 0);
        const iy = (player.controlDown ? 1 : 0) - (player.controlUp ? 1 : 0);
        const vx = player.velocity.X, g = player.gravity ?? 0.4;
        const ease = Math.min(1, ticks / 12);
        const vy = lerp(player.velocity.Y, iy * 1.8 + Math.sin(ticks * 0.08) * 0.35, 0.25 * ease) - g * player.gravDir * ease;
        player.velocity = Vector2.new(lerp(vx, ix * 2.2, 0.15), vy);
        player.fallStart = Math.floor(player.position.Y / 16);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant(), el = this.element(proj);
        if (!(state === StickState.Swing && v === V.Bolt) && hasMark(proj.owner, npc, MARK.Sigil)) {
            clearMark(proj.owner, npc, MARK.Sigil);
            buff(npc, BuffID.Electrified, 180);
            sound(SoundID.Item94, point.X, point.Y, 0.7, 0.2, 0);
            for (let i = 0; i < 12; i++) this.dustAt(npc.Center.X, npc.Center.Y, 226, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), 1.3);
        }
        if (el === 0) buff(npc, BuffID.OnFire3, 240);
        if (el === 1) { buff(npc, BuffID.Frostburn2, 240); buff(npc, BuffID.Slow, 120); }
        if (state === StickState.Swing && v === V.Bolt) addMark(proj, npc, MARK.Sigil, 1, 0);
        if (state === StickState.Spin && el === 2) buff(npc, BuffID.Electrified, 90);
        for (let i = 0; i < 6; i++) this.dustAt(point.X, point.Y, EL_DUST[el], Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    cleanup(proj) { tipHist.delete(proj.whoAmI); rite.delete(proj.whoAmI); }

    drawBehind(proj, player, state, lightColor) {
        if (state === StickState.WideSwing) {
            // the sigil being drawn in the air
            const t = this.progress(proj), c = player.MountedCenter, aim = this.aimOf(proj);
            const L = this.StickLength * this.SizeScale;
            const x = c.X + Math.cos(aim) * (L * 0.75), y = c.Y + Math.sin(aim) * (L * 0.75);
            const grow = seg(t, 0.05, 0.62), fade = t < 0.66 ? 1 : 1 - seg(t, 0.66, 1);
            drawCentered('Ring', x, y, glow(90, 200, 255, 0.5 * fade), 0, 0.42 * grow);
            drawCentered('Rune', x, y, glow(120, 220, 255, 0.55 * fade), -t * 4, 0.75 * grow);
            drawGlow(x, y, 26 * grow, glow(60, 160, 255, 0.3 * fade));
        }
    }
    drawFront(proj, player, state, lightColor) {
        const el = this.element(proj), c = EL_COLOR[el], tick = Number(Main.GameUpdateCount);
        const head = this.tipPos(proj, 0.43), pulse = 0.85 + 0.15 * Math.sin(tick * 0.2);
        drawGlow(head.X, head.Y, 10 * pulse, glow(c[0], c[1], c[2], 0.5));
        drawCentered('Sigil', head.X, head.Y, glow(c[0], c[1], c[2], 0.7), tick * 0.05, proj.scale * 0.8);
        if (state === StickState.Stab) {
            const t = this.progress(proj);
            if (t > 0.35 && t < 0.8) {
                const k = 1 - seg(t, 0.35, 0.8), tip = this.tipPos(proj, 0.55);
                drawGlow(tip.X, tip.Y, 22 * k + 6, glow(255, 120, 30, 0.55 * k));
                drawGlow(tip.X, tip.Y, 10 * k + 3, glow(255, 230, 160, 0.7 * k));
            }
        }
        if (state === StickState.Swing && this.variant(proj) === V.Bolt) {
            const h = tipHist.get(proj.whoAmI);
            if (h && h.length > 1) for (let i = 1; i < h.length; i++) {
                const k = i / h.length, seed = Math.floor(tick / 3) + i;
                drawBolt(h[i - 1].X, h[i - 1].Y, h[i].X, h[i].Y, glow(170, 190, 255, 0.8 * k), 0.3 * k + 0.1, 3, 6, seed);
                drawBolt(h[i - 1].X, h[i - 1].Y, h[i].X, h[i].Y, glow(255, 255, 255, 0.7 * k), 0.12, 2, 3, seed + 7);
            }
        }
        if (state === StickState.Spin) {
            // the element the circling stick carries, as a ring around you
            const p = player.MountedCenter, k = (proj.ai.get_Item(1) % LEV_EL) / LEV_EL;
            drawCentered('Ring', p.X, p.Y + 4, glow(c[0], c[1], c[2], 0.22 * (1 - k * 0.5)), 0, 0.5);
        }
        if (state === StickState.HeavySwing) {
            const r = rite.get(proj.whoAmI), t = this.progress(proj);
            if (r && t > 0.32 && t < 0.9) {
                // a thread of moonlight from the planted stick to the rite
                const top = this.tipPos(proj, 0.45);
                drawLine(top.X, top.Y, r.x, r.y - 20, glow(110, 200, 255, 0.25 + 0.1 * Math.sin(tick * 0.3)), 0.2);
            }
        }
    }

    // ======== signature effects (frame-by-frame FX + procs), turn 11 ========
    SigFlame = 0.4;          // ancient flame (x that attack's hit)
    SigCircle = 0.5;         // a rite circle (x that attack's hit)
    Signature(proj, player, state, t, prevT) {
        const cross = (x) => prevT < x && t >= x, v = this.variant(proj), aim = this.aimOf(proj);
        if (state === StickState.Stab && cross(0.45)) {
            const h = this.tipPos(proj, 0.5), k = this.fx(proj, 'AncientFlameFX', h.X, h.Y, aim, 1, this.shareDamage(proj, state, this.SigFlame));
            if (k >= 0) { Main.projectile[k].velocity = Vector2.new(Math.cos(aim) * 7, Math.sin(aim) * 7); }
        }
        if (state === StickState.Swing && v === V.Frost) for (const x of [0.35, 0.55, 0.75]) if (cross(x)) { const h = this.tipPos(proj, 0.45); this.fx(proj, 'AncientFlameFX', h.X, h.Y, 0, 0.7, this.shareDamage(proj, state, 0.15)); }
        if (state === StickState.Swing && v === V.Bolt) for (const x of [0.24, 0.5, 0.78]) if (cross(x)) { const h = this.tipPos(proj, 0.5); this.fx(proj, 'AncientFlameFX', h.X, h.Y, 0, 0.5); }
        if (state === StickState.WideSwing && cross(0.08)) {
            const c = player.MountedCenter;
            this.fx(proj, 'RiteCircleFX', c.X + Math.cos(aim) * 46, c.Y + Math.sin(aim) * 46, 0, 0.8, this.shareDamage(proj, state, this.SigCircle));
        }
        if (state === StickState.HeavySwing) {
            if (cross(0.32) && this.once(proj, 'rite')) {
                const m = this.targetOf(proj, player, 640);
                this.fx(proj, 'RiteCircleFX', m.X, m.Y, 0, 1.4, this.shareDamage(proj, state, 0.35));
                shake(proj, 3, 10);
            }
            if (cross(0.62) && this.once(proj, 'riteflames')) {
                const m = this.targetOf(proj, player, 640);
                for (let i = 0; i < 3; i++) this.fx(proj, 'AncientFlameFX', m.X + Rand.NextFloat(-40, 40), m.Y + Rand.NextFloat(-30, 30), 0, 1.3, this.shareDamage(proj, state, 0.15));
            }
        }
    }
    SignatureSpin(proj, player, ticks) {
        if (ticks % 24 !== 12) return;
        const c = player.MountedCenter;
        this.fx(proj, 'RiteCircleFX', c.X, c.Y, 0, 0.75, this.shareDamage(proj, StickState.Spin, 0.5));
    }
}
