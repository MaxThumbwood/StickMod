import { Terraria, Modules } from './../../../TL/ModImports.js';
import { StickState } from './../../Sticks/StickProjectile.js';
import { KitStick, now, sound, cursorOf } from './../../Sticks/StickKit.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, drawFrame, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { keys, seg, easeOut, backOut, lerp, off, rel, drawRibbon } from './../../Sticks/StickMoves.js';
import { cursedSwords, orderSwords } from './TerraSides.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const TERRA = 107, LEAF = 75, GOLD = 228, SHADE = 27;
const V = { Rise: 0, Fall: 1, Thrust: 2 };
const CHARGE_TICKS = 240;   // twirl ticks for a full sun / moon charge

// sun / moon energy gathered by the twirl (per player); locked in by the heavy that spends it
const charge = new Map();   // player -> { n, t }
function chargeOf(player) { const c = charge.get(player.whoAmI); return c && now() - c.t < 120 && now() >= c.t ? c.n : 0; }
const locked = new Map();   // proj -> charge 0..1 spent by this heavy
const ribbon = new Map();   // proj -> [{ a, b }]
const wideCall = new Set(); // proj: this wide swing is the sword summoning
const heavySwords = new Map(); // proj -> this heavy commands the Cursed Holy Swords
const isDay = () => !!Main.dayTime;

// Terra Stick - True Caliburn Stick + True Shade Stick + Broken Hero Sword. A staff crowned with the Terra Blade.
// It carries both of its parents and follows the sky:
//  DAY - CALIBURN SIDE (stronger in the day: +35% damage, but 25% slower swings)
//    Tap      - every swing summons a holy sword that hovers, then launches at the nearest enemy.
//               While the Cursed Holy Swords are out, a cursed sword makes the swing at the cursor instead.
//    Wide     - "Oath of the Fallen": five huge Cursed Holy Swords fall from the sky and guard you for 25 s.
//               While they are out, two of them swing through the cursor instead.
//    Twirl    - gathers sunlight into the blade (up to 4 s).
//    Heavy    - with swords: all five swing through the cursor one after another, then burst there.
//               without:   "Sunlight Beam" - a pillar of sunlight crashes onto the cursor; its size, damage and
//               duration grow with the sunlight gathered.
//  NIGHT - SHADE SIDE (stronger at night: 25% faster swings, +10% move speed while in your inventory)
//    Tap      - hits tear Shade Rends (crossing moon slashes) open on the cursor.
//    Wide     - three Twilight Crescents in a row, bigger each time.
//    Twirl    - gathers moonlight.
//    Heavy    - "Moonlit Massacre": the night closes in and rends cut over every enemy on screen - more the
//               more moonlight you gathered - ending in a giant X on the cursor.
//  The other side still echoes faintly: by day hits leave a small rend on the cursor. Holy swords are day only.
export class TerraStickProjectile extends KitStick {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 400;
    BladeSounds = true;      // sword-shaped: keeps the sword swing sounds (turn 35)
    Colors = [[30, 140, 60], [90, 240, 130], [230, 255, 220]];
    WideDPSMult = 1.3;
    HeavyDPSMult = 1.8;
    SpinDPSMult = 1.15;
    BaseKnockback = 6;
    KnockbackMult = { 1: 0.8, 2: 1, 3: 1.2, 4: 0.4, 5: 2.4 };
    SizeScale = 1.3;
    Bend = 0.25;
    WideBend = 1;
    HitThickness = 8;
    SpinPivot = 0.5;

    Moves = [
        { s: StickState.Swing, v: V.Rise },
        { s: StickState.Swing, v: V.Fall },
        { s: StickState.Stab, v: V.Thrust },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 55;
    StabTime = 20; StabReach = 36;
    SwingTime = 16;
    WideTime = 32;
    HeavyTime = 42;
    StabRecovery = 7; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 16;
    BodyLean = 1.1; LungeSpeed = 2.5;
    HeavyHitFrom = 0.5;
    SmearK = 0;              // Terra draws its own sword-slash ribbon

    // ---- day (Caliburn side) ----
    DayDamage = 1.35;        // all damage by day
    DaySlow = 1.25;          // swing time by day
    HolySwordShare = 0.8;    // holy sword (x tap hit)
    CursedShare = 1.5;       // a cursed sword's swing (x wide hit)
    BeamShare = 0.3;         // sunlight beam per hit, every 8 ticks (x heavy hit), + BeamPerCharge
    BeamPerCharge = 0.5;
    // ---- night (Shade side) ----
    NightFast = 0.8;         // swing time at night
    RendShare = 0.45;        // each tap rend on the cursor (x tap hit)
    CrescentShare = 0.7;     // each Twilight Crescent (x wide hit)
    StormShare = 0.12;       // each storm rend (x heavy hit), + StormPerCharge
    StormPerCharge = 0.18;
    // ---- the other side's echo ----
    EchoShare = 0.3;

    damageBonus(player, state, npc) {
        let k = isDay() ? this.DayDamage : 1;
        if (state === StickState.WideSwing) k *= 0.8;
        if (state === StickState.HeavySwing) k *= 1 + 0.5 * this.heavyCharge(this._proj, player);
        if (state === StickState.Swing && npc && this.variant() === V.Fall && !npc.noGravity && Math.abs(npc.velocity.Y) > 0.6) k *= 1.3;
        return k;
    }
    timeMult(proj) { return isDay() ? this.DaySlow : this.NightFast; }
    heavyCharge(proj, player) {
        const n = proj ? locked.get(proj.whoAmI) : undefined;
        return n !== undefined ? n : chargeOf(player);
    }
    swordsOut(player) { return cursedSwords(player.whoAmI).length > 0; }

    // ---------- animation ----------
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, off(aim, player.direction, -0.6 - pull * 1.5), -6, 1);
        const c = this.tipPos(proj, 0.45);
        this.light(c.X, c.Y, 0.2, 0.6, 0.3);
        if (Rand.Next(0, 4) === 0) this.dustAt(c.X, c.Y, isDay() ? GOLD : SHADE, 0, 0, 0.8 + 0.4 * pull);
    }

    attackPose(proj, player, state, t, aim, dir) {
        if (state === StickState.Swing) {
            if (this.variant() === V.Fall) {
                const k = keys(t, [[0, -1.9], [0.12, -2.05], [0.6, 1.35], [1, 1.2]], easeOut);
                return { a: off(aim, dir, k), d: lerp(-6, 2, seg(t, 0.1, 0.6)), s: 1.05 };
            }
            const k = lerp(1.5, -1.75, backOut(seg(t, 0.05, 0.75), 1.2));
            return { a: off(aim, dir, k), d: -4, s: 1 };
        }
        if (state === StickState.Stab) {
            const d = keys(t, [[0, -6], [0.3, -20], [0.5, 42], [0.72, 40], [1, -6]], (x) => x);
            const a = off(aim, dir, keys(t, [[0, -0.15], [0.3, -0.3], [0.5, 0], [1, 0.05]]));
            return { a, d, s: 1 };
        }
        if (state === StickState.WideSwing) {
            if (this.wideKind(proj) === 'call') {
                // Oath of the Fallen: the blade is raised to the sky and held while the swords come down
                const r = keys(t, [[0, 0.5], [0.28, -1.42], [0.8, -1.5], [1, -1.3]], easeOut);
                return { a: rel(dir, r + Math.sin(t * 40) * 0.02 * seg(t, 0.28, 0.8)), d: keys(t, [[0, -6], [0.3, 8], [1, 4]]), s: 1.15 };
            }
            if (t < 0.44) return { a: off(aim, dir, lerp(-2.0, 1.35, easeOut(seg(t, 0, 0.42), 3))), d: -4, s: 1.15 };
            if (t < 0.54) return { a: off(aim, dir, lerp(1.35, 1.85, seg(t, 0.44, 0.54))), d: -6, s: 1.1 };
            return { a: off(aim, dir, lerp(1.85, -1.7, easeOut(seg(t, 0.54, 0.95), 3))), d: lerp(-4, 6, seg(t, 0.54, 0.8)), s: 1.25, ox: dir * 6 };
        }
        if (state === StickState.HeavySwing) {
            const k = keys(t, [[0, 0.6], [0.36, -2.45], [0.5, -2.55], [0.66, 1.05], [1, 1.15]], (x) => (x < 1 ? 1 - Math.pow(1 - x, 2.2) : 1));
            const sh = t > 0.36 && t < 0.5 ? Math.sin(t * 160) * 0.03 : 0;
            return { a: off(aim, dir, k + sh), d: keys(t, [[0, -6], [0.5, -10], [0.66, 0], [1, -2]]), s: 1.15 };
        }
        return null;
    }
    wideKind(proj) { return wideCall.has(proj.whoAmI) ? 'call' : 'cut'; }

    bodyRotation(proj, player, state, t) {
        if (state === StickState.HeavySwing) return player.direction * keys(t, [[0, 0], [0.4, -0.22], [0.5, -0.24], [0.62, 0.3], [1, 0.12]]);
        return null;
    }
    // figure-eight in front of you
    spinPose(proj, player, ticks, dir) {
        const c = player.MountedCenter, ph = ticks * 0.15;
        const x = c.X + dir * (26 + 22 * Math.sin(ph)), y = c.Y - 6 + 16 * Math.sin(ph) * Math.cos(ph);
        return { x, y, a: proj.ai.get_Item(2) + dir * ph * 2, s: 1.05, along: 0, back: false };
    }
    armPose(proj, player) {
        if (this.stateOf(proj) !== StickState.Spin) return null;
        const m = this.tipPos(proj, 0), c = player.MountedCenter, a = Math.atan2(m.Y - c.Y, m.X - c.X) - Math.PI / 2;
        return { front: a, back: a + 0.3 * player.direction };
    }
    ghostTrail(proj, state) { return state === StickState.Spin; }

    // ---------- the light blade on the tip ----------
    bladeLen(proj, player, state) {
        if (state === StickState.HeavySwing) {
            const grow = easeOut(seg(this.progress(proj), 0.05, 0.4), 2);
            return (14 + (40 + 70 * this.heavyCharge(proj, player)) * grow) * proj.scale / this.SizeScale;
        }
        return 14 * proj.scale / this.SizeScale;
    }
    bladeLine(proj, player, state) {
        const tip = this.tipPos(proj, 0.5), a = this.shaftAngle(proj, 0.45), L = this.bladeLen(proj, player, state);
        return [tip, { X: tip.X + Math.cos(a) * L, Y: tip.Y + Math.sin(a) * L }];
    }
    extraHitShapes(proj, state) {
        if (state === StickState.Charge || state === StickState.Recover) return null;
        const player = Main.player[proj.owner];
        return [{ pts: this.bladeLine(proj, player, state), r: state === StickState.HeavySwing ? 16 : 7 }];
    }

    // ---------- events ----------
    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) {
            locked.set(proj.whoAmI, chargeOf(player));
            charge.delete(player.whoAmI);
            heavySwords.set(proj.whoAmI, isDay() && this.swordsOut(player));
        }
        // the day wide swing becomes the summoning when no swords are out
        if (state === StickState.WideSwing && isDay() && !this.swordsOut(player)) wideCall.add(proj.whoAmI); else wideCall.delete(proj.whoAmI);
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const c = player.MountedCenter, aim = this.aimOf(proj), cross = (x) => this.crossed(prevT, t, x);
        if (state === StickState.Stab && cross(0.3)) this.lunge(player, 5);
        if (state === StickState.Swing && this.variant() === V.Fall && cross(0.15)) this.lunge(player, 3);
        if (state === StickState.WideSwing && this.wideKind(proj) === 'cut' && cross(0.54)) { this.resetHits(proj); sound(SoundID.Item1, c.X, c.Y, 1, 0.3, 0); }
        if (proj.owner !== Main.myPlayer) return;
        const day = isDay();

        // ----- tap -----
        if ((state === StickState.Swing || state === StickState.Stab) && cross(0.3)) {
            if (day) {
                const cur = cursorOf(proj, player, 900);
                if (this.swordsOut(player)) orderSwords(player.whoAmI, 1, cur.X, cur.Y, false);
                else this.holySword(proj, player, this.shareDamage(proj, state, this.HolySwordShare), 1);
            }
        }
        // ----- wide -----
        if (state === StickState.WideSwing) {
            if (day && this.wideKind(proj) === 'call' && cross(0.3) && this.once(proj, 'oath')) {
                const dmg = this.shareDamage(proj, state, this.CursedShare);
                for (let k = 0; k < 5; k++) this.shoot(proj, 'CursedHolySword', c.X, c.Y - 400, 0, 0, dmg, 6, k, 0, 0);
                sound(SoundID.Item44, c.X, c.Y, 1, -0.4, 0); sound(SoundID.Item29, c.X, c.Y, 0.8, -0.7, 0);
                shake(proj, 4, 12);
            }
            if (day && this.wideKind(proj) === 'cut' && cross(0.35)) { const cur = cursorOf(proj, player, 900); orderSwords(player.whoAmI, 2, cur.X, cur.Y, false, 8); }
            if (!day) for (const [x, sc] of [[0.2, 1], [0.47, 1.15], [0.75, 1.35]]) if (cross(x)) {
                const tip = this.tipPos(proj, 0.5), sp = 15, a = aim + Rand.NextFloat(-0.05, 0.05);
                this.shoot(proj, 'TwilightCrescent', tip.X, tip.Y, Math.cos(a) * sp, Math.sin(a) * sp, this.shareDamage(proj, state, this.CrescentShare), 4, sc, 0, 0);
                sound(SoundID.Item60, tip.X, tip.Y, 0.7, 0.1 + x * 0.4, 0);
            }
        }
        // ----- heavy -----
        if (state === StickState.HeavySwing) {
            const ch = this.heavyCharge(proj, player);
            if (cross(0.08)) sound(SoundID.Item29, c.X, c.Y, 0.6, day ? -0.6 : -0.9, 0);
            if (cross(0.5)) { sound(SoundID.Item71, c.X, c.Y, 1, -0.4, 0); sound(SoundID.Item60, c.X, c.Y, 0.8, -0.5, 0); }
            // with the Cursed Holy Swords out the heavy is theirs (never the beam)
            const withSwords = heavySwords.get(proj.whoAmI) ?? (day && this.swordsOut(player));
            if (withSwords) {
                if (cross(0.5) && this.once(proj, 'verdict')) {
                    const cur = cursorOf(proj, player, 900);
                    orderSwords(player.whoAmI, 5, cur.X, cur.Y, true, 6);
                }
            } else if (cross(0.62) && this.once(proj, 'finisher')) {
                const cur = cursorOf(proj, player, 1000);
                if (day) this.shoot(proj, 'SunlightBeam', cur.X, cur.Y, 0, 0, this.shareDamage(proj, state, this.BeamShare + this.BeamPerCharge * ch), 3, ch, 0, 0);
                else this.shoot(proj, 'ShadeStorm', cur.X, cur.Y, 0, 0, this.shareDamage(proj, state, this.StormShare + this.StormPerCharge * ch), 3, ch, 0, 0);
            }
            if (t < 0.5) {
                const b = this.bladeLine(proj, player, state)[1];
                if (Rand.Next(0, 2) === 0) this.dustAt(b.X + Rand.NextFloat(-6, 6), b.Y + Rand.NextFloat(-6, 6), day ? GOLD : SHADE, 0, 0, 1.2);
            }
        }
        if (Rand.Next(0, 4) === 0) { const p = this.tipPos(proj, 0.5); this.dustAt(p.X, p.Y, Rand.Next(0, 3) ? TERRA : (day ? GOLD : SHADE), 0, 0, 0.9); }
    }

    // a holy sword (True Caliburn's Vigil): hovers by you, then launches at the nearest enemy
    holySword(proj, player, dmg, scale) {
        const c = player.MountedCenter, dir = player.direction;
        const x = c.X - dir * Rand.NextFloat(10, 40), y = c.Y - Rand.NextFloat(44, 70);
        this.shoot(proj, 'HolySword', x, y, 0, 0, dmg, 4, 26, 1 + 10 * 2, this.aimOf(proj));
        sound(SoundID.Item105, x, y, 0.5 * scale, 0.3, 0.1);
    }

    OnSpinTick(proj, player, ticks) {
        const day = isDay(), n = Math.min(1, ticks / CHARGE_TICKS);
        charge.set(player.whoAmI, { n, t: now() });
        const tip = this.tipPos(proj, 0.5), c = player.MountedCenter;
        // light streams down from the sky (day) or in from the dark (night) into the blade
        if (Main.netMode !== 2 && n < 1 && ticks % 2 === 0) {
            const sx = tip.X + Rand.NextFloat(-160, 160), sy = day ? tip.Y - Rand.NextFloat(180, 320) : tip.Y + Rand.NextFloat(-200, 200);
            const dx = tip.X - sx, dy = tip.Y - sy, d = Math.hypot(dx, dy) || 1;
            this.dustAt(sx, sy, day ? GOLD : SHADE, dx / d * 9, dy / d * 9, 1.4);
        }
        if (ticks % 30 === 0 && n < 1) sound(SoundID.Item29, tip.X, tip.Y, 0.35, -0.6 + n * 0.9, 0);
        if (ticks === CHARGE_TICKS) { sound(SoundID.Item4, tip.X, tip.Y, 0.8, day ? 0.2 : -0.2, 0); for (let i = 0; i < 14; i++) this.dustAt(tip.X, tip.Y, day ? GOLD : SHADE, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.5); }
        if (ticks % 21 === 1) sound(SoundID.Item7, c.X, c.Y, 0.6, 0.2, 0);
        this.light(tip.X, tip.Y, day ? 0.6 * n + 0.2 : 0.2, day ? 0.5 * n + 0.4 : 0.2 + 0.2 * n, day ? 0.2 : 0.4 + 0.5 * n);
    }
    spinSound(player) { }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), v = this.variant(), player = Main.player[proj.owner];
        if (state === StickState.Swing && v === V.Rise && movable(npc)) { npc.velocity = Vector2.new(npc.velocity.X * 0.3, -7.5); npc.netUpdate = true; }
        if (state === StickState.Swing && v === V.Fall && movable(npc) && !npc.noGravity) { npc.velocity = Vector2.new(npc.velocity.X * 0.3, 10); npc.netUpdate = true; }
        if (proj.owner === Main.myPlayer && (state === StickState.Swing || state === StickState.Stab) && this.once(proj, 'rend')) {
            const cur = cursorOf(proj, player, 900), base = Rand.NextFloat(0, Math.PI);
            if (!isDay()) {
                // True Shade: two moon slashes cross on the cursor
                this.fx(proj, 'ShadeRendFX', cur.X, cur.Y, base, 1.15, this.shareDamage(proj, state, this.RendShare));
                this.fx(proj, 'ShadeRendFX', cur.X, cur.Y, base + Math.PI / 2 + Rand.NextFloat(-0.3, 0.3), 1.15, this.shareDamage(proj, state, this.RendShare), true);
                sound(SoundID.Item71, cur.X, cur.Y, 0.7, 0.3, 0.1);
            } else this.fx(proj, 'ShadeRendFX', cur.X, cur.Y, base, 0.75, this.shareDamage(proj, state, this.RendShare * this.EchoShare));
        }
        if (state === StickState.HeavySwing) sound(SoundID.Item70, point.X, point.Y, 0.7, 0.2, 0);
        const a = this.shaftAngle(proj, 0.45);
        for (let i = 0; i < 7; i++) {
            const s = Rand.NextFloat(1, 5), side = i % 2 ? 1 : -1;
            this.dustAt(point.X, point.Y, i % 3 ? TERRA : (isDay() ? GOLD : SHADE), Math.cos(a + side * Math.PI / 2) * s, Math.sin(a + side * Math.PI / 2) * s, 1.2);
        }
    }
    SignatureHit(proj, player, state, npc, point) {
        if (this.once(proj, 'shatter' + npc.whoAmI)) this.fx(proj, 'TerraShatterFX', point.X, point.Y, 0, state === StickState.HeavySwing ? 1.4 : 0.6);
    }

    cleanup(proj) { ribbon.delete(proj.whoAmI); locked.delete(proj.whoAmI); wideCall.delete(proj.whoAmI); heavySwords.delete(proj.whoAmI); }

    KitAI(proj, player, state) {
        if (state === StickState.Charge) return;
        let h = ribbon.get(proj.whoAmI);
        if (!h) { h = []; ribbon.set(proj.whoAmI, h); }
        const line = this.bladeLine(proj, player, state);
        h.push({ a: this.tipPos(proj, 0.05), b: line[1] });
        if (h.length > (state === StickState.HeavySwing ? 9 : 7)) h.shift();
    }

    // ---------- drawing ----------
    drawBehind(proj, player, state, lightColor) {
        const h = ribbon.get(proj.whoAmI);
        if (!h || state === StickState.Charge || (state === StickState.WideSwing && this.wideKind(proj) === 'call')) return;
        const k = state === StickState.Recover ? 0.4 : state === StickState.Stab ? 0.5 : 1, day = isDay();
        // Terra green body; the edge takes the side's colour: sun gold by day, moon violet by night
        drawRibbon(h, [
            { color: [20, 120, 50], k: 0.55 * k, w: 1.2 },
            { color: day ? [150, 240, 90] : [90, 200, 200], k: 0.45 * k, w: 0.7 },
        ]);
        const rim = h.map(e => ({ a: { X: e.a.X + (e.b.X - e.a.X) * 0.82, Y: e.a.Y + (e.b.Y - e.a.Y) * 0.82 }, b: e.b }));
        drawRibbon(rim, [{ color: day ? [255, 240, 170] : [200, 170, 255], k: 0.7 * k, w: 0.5 }]);
    }

    drawFront(proj, player, state, lightColor) {
        const tex = fxTexture('TerraEdge'), tick = Number(Main.GameUpdateCount), day = isDay();
        const line = this.bladeLine(proj, player, state), tip = line[0], end = line[1];
        const a = Math.atan2(end.Y - tip.Y, end.X - tip.X), L = Math.hypot(end.X - tip.X, end.Y - tip.Y);
        const heavy = state === StickState.HeavySwing, pulse = 0.9 + 0.1 * Math.sin(tick * 0.3);
        if (tex && L > 2) {
            const thick = (heavy ? 1.6 : 0.8) * proj.scale / this.SizeScale;
            drawFX(tex, tip.X, tip.Y, glow(40, 200, 90, 0.55 * pulse), a, 0, tex.Height / 2, L / tex.Width, thick * 1.5);
            drawFX(tex, tip.X, tip.Y, day ? glow(255, 250, 200, 0.85) : glow(220, 210, 255, 0.85), a, 0, tex.Height / 2, L / tex.Width, thick * 0.6);
        }
        drawGlow(tip.X, tip.Y, (heavy ? 16 : 8) * pulse, day ? glow(255, 230, 120, 0.35) : glow(150, 130, 255, 0.35));
        // the gathered sun / moon on the blade
        const n = state === StickState.Spin ? chargeOf(player) : heavy && this.progress(proj) < 0.62 ? this.heavyCharge(proj, player) : 0;
        if (n > 0) {
            const orb = fxTexture(day ? 'SunOrb' : 'MoonOrb'), p = this.tipPos(proj, 0.62);
            drawGlow(p.X, p.Y, 20 + 40 * n, day ? glow(255, 160, 50, 0.35 * n) : glow(90, 80, 220, 0.35 * n));
            if (orb) drawFrame(orb, 6, Math.floor(tick / 4), p.X, p.Y, glow(255, 255, 255, 0.5 + 0.5 * n), day ? tick * 0.02 : 0, 0.25 + 0.75 * n);
        }
    }
}
