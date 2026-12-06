import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const VILE = 14, SHADOW = 27, CURSED = 75;

// The loose third section, per player: position / velocity (it keeps swinging between attacks)
const flails = new Map();   // player -> { x, y, vx, vy, last, sp }
const flailHits = new Map(); // proj -> Map(npc -> tick)
const cracks = new Map();   // player -> [{ x, y, a, t, big }]
const grabs = new Map();    // proj -> { npc, a0, r, target, done, bit }
const events = new Set();
const V = { Lash: 0, Backlash: 1, Pinwheel: 2 };

// Ebonchain Stick - dropped by the Corrupt Mimic (20%). A three-section staff of ebonwood: two sections
// you hold, and a third that hangs from the end on a short chain and swings freely (real physics).
//  The loose section lags behind every move and whips past at the end - hits with it are extra damage.
//  CRACK: if the loose section is moving fast when it connects, it cracks like a whip: +60% damage,
//         Cursed Inferno and a loud snap.
//  Tap combo: Lash -> Backlash -> Pinwheel (a thrust where the loose section spins around the tip).
//  Wide "Reaping Chain": the chain pays out to five times its length for one huge sweep, then reels in.
//  Twirl: the classic three-section spin - the loose section circles at full reach.
//  Heavy "Strangle": the loose section is hurled at the cursor. If it catches an enemy (not bosses or
//         heavy foes) the chain wraps it - you swing it over your head and SLAM it down on the other side,
//         hurting everything it lands on. A boss is just bitten hard instead.
export class EbonchainStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 132;            // + the loose section (about +50% when it connects)
    WideDPSMult = 1.6;
    HeavyDPSMult = 1.9;      // + strangle slam
    SpinDPSMult = 1.05;
    BaseKnockback = 4;
    SizeScale = 1.05;
    Bend = 0;                // the held sections are rigid - only the chain bends
    WideScale = 1.1;
    HeavyScale = 1.1;

    Moves = [
        { s: StickState.Swing, v: V.Lash },
        { s: StickState.Swing, v: V.Backlash },
        { s: StickState.Stab, v: V.Pinwheel },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 45;
    StabTime = 18; StabReach = 26;
    SwingTime = 15; SwingArc = 2.6;
    WideTime = 32; WideArc = 4.4;
    HeavyTime = 48; HeavyArc = 3;
    SpinSpeed = 0.42;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 2.5; HeavyHop = 0;

    Chain = 12;              // chain length (px at scale 1)
    Section = 24;            // loose section length
    ReapChain = 72;          // extra chain during the wide swing
    CrackSpeed = 14;         // px / tick
    FlailShare = 0.72;
    CrackMult = 1.6;
    ThrowRange = 340;
    SlamShare = 2.1;
    SplashShare = 1.0;
    Colors = [[80, 30, 120], [160, 90, 200], [200, 255, 120]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Backlash; }
    swingEase(state, t) {
        if (state === StickState.Swing) {
            // a sharp flick: the held part stops early so the loose section whips through
            return Math.min(1, 1 - Math.pow(1 - Math.min(1, t / 0.7), 3));
        }
        if (state === StickState.WideSwing) return easeInOut(t);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.25) return easeInOut(t / 0.25);
        if (t < 0.8) return 1;
        return 1 - easeInOut((t - 0.8) / 0.2);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y, VILE, 0, 0.5, 0.9, false);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, 0.2, 0.7); }

    bodyForAttack(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return super.bodyForAttack(proj, player, state, t, prevT);
        const g = grabs.get(proj.whoAmI);
        this.animateBody(proj, player, player.direction * (g && g.npc >= 0 && t < 0.82 ? -0.15 : 0.1));
    }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item1, player.Center.X, player.Center.Y, 1, -0.5, 0.8);
    }

    // ---------- the loose section ----------
    // The loose section is a rigid rod A-B (A = chained end) simulated with Verlet steps,
    // so it lags, swings and whips through on its own. Scripted moves pin A and let B trail.
    flailOf(player, anchor) {
        const now = Number(Main.GameUpdateCount);
        let f = flails.get(player.whoAmI);
        if (!f || now - f.last > 3 || now < f.last) {
            const L = this.Chain, S = this.Section;
            f = { x: anchor.X, y: anchor.Y + L, px: anchor.X, py: anchor.Y + L, bx: anchor.X, by: anchor.Y + L + S, pbx: anchor.X, pby: anchor.Y + L + S,
                ex: anchor.X, ey: anchor.Y + L, vx: 0, vy: 0, sp: 0, last: now };
            flails.set(player.whoAmI, f);
        }
        return f;
    }
    chainLength(proj, state) {
        const s = proj.scale;
        if (state === StickState.WideSwing) return (this.Chain + this.ReapChain * Math.sin(Math.PI * Math.min(1, this.progress(proj) * 1.1))) * s;
        if (state === StickState.Spin) return (this.Chain + 10) * s;
        return this.Chain * s;
    }

    stepFlail(proj, player, state) {
        const anchor = this.tipPos(proj, 0.5);
        const f = this.flailOf(player, anchor);
        const now = Number(Main.GameUpdateCount);
        const L = this.chainLength(proj, state), S = this.Section * proj.scale;
        const g = 0.38 * player.gravDir, c = player.MountedCenter;
        const obx = f.bx, oby = f.by;
        const pinwheel = state === StickState.Stab && this.variant() === V.Pinwheel;
        const scripted = state === StickState.HeavySwing || pinwheel;
        const clamp = (vx, vy, m) => { const d = Math.hypot(vx, vy); return d > m ? [vx / d * m, vy / d * m] : [vx, vy]; };
        if (pinwheel) {
            const t = this.progress(proj), phi = proj.rotation + player.direction * t * Math.PI * 5;
            const r = (this.Chain + 4) * proj.scale;
            f.x = anchor.X + Math.cos(phi) * r; f.y = anchor.Y + Math.sin(phi) * r;
        }
        if (scripted) { f.px = f.ex; f.py = f.ey; }   // A was placed by the move this tick
        else {
            let [vx, vy] = clamp((f.x - f.px) * 0.985, (f.y - f.py) * 0.985 + g, 26);
            if (state === StickState.Spin) {
                // centrifugal pull keeps the twirl taut
                const dx = f.x - c.X, dy = f.y - c.Y, d = Math.hypot(dx, dy) || 1;
                vx += dx / d * 1.6; vy += dy / d * 1.6 - g;
            }
            f.px = f.x; f.py = f.y; f.x += vx; f.y += vy;
        }
        {
            let [vx, vy] = clamp((f.bx - f.pbx) * 0.98, (f.by - f.pby) * 0.98 + g, 30);
            if (state === StickState.Spin) {
                const dx = f.bx - c.X, dy = f.by - c.Y, d = Math.hypot(dx, dy) || 1;
                vx += dx / d * 1.6; vy += dy / d * 1.6 - g;
            }
            f.pbx = f.bx; f.pby = f.by; f.bx += vx; f.by += vy;
        }
        for (let k = 0; k < 4; k++) {
            if (!scripted) {
                const dx = f.x - anchor.X, dy = f.y - anchor.Y, d = Math.hypot(dx, dy);
                if (d > L) { f.x = anchor.X + dx / d * L; f.y = anchor.Y + dy / d * L; }
            }
            let dx = f.bx - f.x, dy = f.by - f.y, d = Math.hypot(dx, dy);
            if (d < 0.01) { dx = 0; dy = 1; d = 1; }
            const e = (d - S) / d;
            if (scripted) { f.bx -= dx * e; f.by -= dy * e; }
            else { f.x += dx * e * 0.35; f.y += dy * e * 0.35; f.bx -= dx * e * 0.65; f.by -= dy * e * 0.65; }
        }
        if (!scripted) {
            const dx = f.x - anchor.X, dy = f.y - anchor.Y, d = Math.hypot(dx, dy);
            if (d > L) { f.x = anchor.X + dx / d * L; f.y = anchor.Y + dy / d * L; }
        }
        f.vx = f.bx - obx; f.vy = f.by - oby; f.sp = Math.hypot(f.vx, f.vy);
        f.ex = f.x; f.ey = f.y; f.last = now;
        return { f, anchor };
    }

    sectionPts(proj, f, anchor) {
        return [{ X: f.x, Y: f.y }, { X: f.bx, Y: f.by }];
    }

    flailHitsTick(proj, player, state, f, anchor) {
        if (proj.owner !== Main.myPlayer) return;
        if (state === StickState.Recover || state === StickState.Charge) return;
        let mem = flailHits.get(proj.whoAmI);
        if (!mem) { mem = new Map(); flailHits.set(proj.whoAmI, mem); }
        const now = Number(Main.GameUpdateCount);
        const pts = this.sectionPts(proj, f, anchor);
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const last = mem.get(i);
            if (last !== undefined && (state !== StickState.Spin || now - last < 12)) continue;
            const hit = polylineHitsRect(pts, 7 * proj.scale, n.position.X, n.position.Y, n.width, n.height);
            if (!hit) continue;
            mem.set(i, now);
            const crack = f.sp >= this.CrackSpeed;
            const k = this.FlailShare * (crack ? this.CrackMult : 1) * (state === StickState.Spin ? 0.8 : 1);
            try { strikeNPC(player, n, this.shareDamage(proj, state, k), this.BaseKnockback * (crack ? 1.4 : 0.8), n.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            if (crack) {
                try { n.AddBuff(BuffID.CursedInferno, 240, false); } catch (e) { }
                this.crackAt(player, hit.X, hit.Y, Math.atan2(f.vy, f.vx), false);
            } else Effects.PlaySound(SoundID.NPCHit18, hit.X, hit.Y, 1, 0.4, 0.4);
            for (let j = 0; j < 5; j++) this.dustAt(hit.X, hit.Y, j % 2 ? VILE : SHADOW, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
        }
    }

    crackAt(player, x, y, a, big) {
        Effects.PlaySound(SoundID.Item153, x, y, 1, big ? -0.3 : Rand.NextFloat(0, 0.3), big ? 1 : 0.8);
        let list = cracks.get(player.whoAmI);
        if (!list) { list = []; cracks.set(player.whoAmI, list); }
        list.push({ x, y, a, t: Number(Main.GameUpdateCount), big });
        if (list.length > 6) list.shift();
        for (let j = 0; j < (big ? 16 : 8); j++) this.dustAt(x, y, j % 2 ? CURSED : VILE, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), big ? 1.5 : 1.2);
    }

    // ---------- heavy: Strangle ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (state !== StickState.HeavySwing) return;
        const c = player.MountedCenter, aim = this.aimOf(proj), dir = player.direction;
        let g = grabs.get(proj.whoAmI);
        if (!g) {
            const m = proj.owner === Main.myPlayer ? Main.MouseWorld : { X: c.X + Math.cos(aim) * 200, Y: c.Y + Math.sin(aim) * 200 };
            let tx = m.X - c.X, ty = m.Y - c.Y; const d = Math.hypot(tx, ty) || 1;
            if (d > this.ThrowRange) { tx *= this.ThrowRange / d; ty *= this.ThrowRange / d; }
            g = { npc: -1, bit: false, a0: 0, r: 0, target: { X: c.X + tx, Y: c.Y + ty }, from: null };
            grabs.set(proj.whoAmI, g);
        }
        const THROW = 0.3, SLAM = 0.82;
        // hold the staff out first, so the throw starts from where the staff really is
        if (!g.bit && (t < THROW || (g.npc < 0 && t < THROW + 0.02))) this.place(proj, player, aim, -6 + 14 * easeInOut(Math.min(1, t / 0.12)), 1);
        const anchor = this.tipPos(proj, 0.5);
        const f = this.flailOf(player, anchor);
        const ox = f.x, oy = f.y;
        if (!g.bit && (t < THROW || (g.npc < 0 && t < THROW + 0.02))) {
            // hurl the loose section at the cursor
            this.place(proj, player, aim, -6 + 14 * easeInOut(Math.min(1, t / 0.12)), 1);
            if (!g.from) g.from = { X: anchor.X, Y: anchor.Y };
            const u = 1 - Math.pow(1 - Math.min(1, t / THROW), 3);
            f.x = g.from.X + (g.target.X - g.from.X) * u;
            f.y = g.from.Y + (g.target.Y - g.from.Y) * u - Math.sin(Math.PI * u) * 30;
            if (g.npc < 0 && !g.bit && proj.owner === Main.myPlayer) this.tryGrab(proj, player, g, f, anchor);
        } else if (g.npc >= 0 && t < SLAM) {
            const n = Main.npc[g.npc];
            if (!n || !n.active || n.life <= 0) { g.npc = -1; g.bit = true; }
            else {
                // swing it over your head to the other side
                const u = easeInOut((t - THROW) / (SLAM - THROW));
                const a = g.a0 + (g.a1 - g.a0) * u;
                const nx = c.X + Math.cos(a) * g.r, ny = c.Y + Math.sin(a) * g.r * player.gravDir;
                n.Center = Vector2.new(nx, ny);
                n.velocity = Vector2.new(0, 0);
                f.x = nx; f.y = ny;
                this.place(proj, player, Math.atan2(ny - c.Y, nx - c.X), -4, 1.1);
                player.ChangeDir(Math.cos(a) >= 0 ? 1 : -1);
                player.immune = true;
                player.immuneTime = Math.max(player.immuneTime, 8);
                if (Rand.Next(0, 2) === 0) this.dustAt(nx, ny, VILE, 0, 0, 1.2);
                if (this.crossed(prevT, t, (THROW + SLAM) / 2)) Effects.PlaySound(SoundID.Item1, c.X, c.Y, 1, -0.6, 0.9);
            }
        } else if (g.npc >= 0 && this.once(proj, 'slam')) {
            this.slam(proj, player, g);
        } else {
            // reel the loose section back in
            if (!g.back) { g.back = { X: f.x, Y: f.y }; g.reelAt = t; }
            const u = Math.min(1, (t - g.reelAt) / 0.3);
            f.x = g.back.X + (anchor.X - g.back.X) * easeInOut(u);
            f.y = g.back.Y + (anchor.Y + this.Chain - g.back.Y) * easeInOut(u);
            this.place(proj, player, aim + dir * 0.5 * easeInOut(u), -4, 1);
        }
        f.last = Number(Main.GameUpdateCount);
    }

    tryGrab(proj, player, g, f, anchor) {
        const pts = this.sectionPts(proj, f, anchor);
        const c = player.MountedCenter;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || n.lifeMax <= 5) continue;
            const hit = polylineHitsRect(pts, 10, n.position.X, n.position.Y, n.width, n.height);
            if (!hit) continue;
            if (movable(n) && n.width * n.height <= 110 * 110) {
                g.npc = i;
                g.r = Math.max(70, Math.min(130, Math.hypot(n.Center.X - c.X, n.Center.Y - c.Y)));
                const side = n.Center.X >= c.X ? 1 : -1;
                g.a0 = Math.atan2((n.Center.Y - c.Y) * player.gravDir, n.Center.X - c.X);
                // over the top (through straight up) and down on the far side, a little below the horizon
                if (side > 0) { if (g.a0 > 0.6) g.a0 = 0.6; g.a1 = -(Math.PI + 0.35); }
                else { if (g.a0 < 0) g.a0 += Math.PI * 2; if (g.a0 < Math.PI - 0.6) g.a0 = Math.PI - 0.6; g.a1 = Math.PI * 2 + 0.35; }
                Effects.PlaySound(SoundID.NPCHit18, hit.X, hit.Y, 1, -0.2, 0.8);
                Effects.PlaySound(SoundID.Item153, hit.X, hit.Y, 1, -0.5, 0.6);
            } else {
                g.bit = true;
                try { strikeNPC(player, n, this.shareDamage(proj, StickState.HeavySwing, this.SlamShare), 3, n.Center.X >= c.X ? 1 : -1); } catch (e) { }
                try { n.AddBuff(BuffID.CursedInferno, 300, false); } catch (e) { }
                this.crackAt(player, hit.X, hit.Y, Math.atan2(hit.Y - c.Y, hit.X - c.X), true);
            }
            return;
        }
    }

    slam(proj, player, g) {
        const n = Main.npc[g.npc];
        g.npc = -1;
        if (!n || !n.active) return;
        const x = n.Center.X, y = n.Center.Y;
        n.velocity = Vector2.new(0, 6 * player.gravDir);
        if (proj.owner === Main.myPlayer) {
            try { strikeNPC(player, n, this.shareDamage(proj, StickState.HeavySwing, this.SlamShare), 2, x >= player.Center.X ? 1 : -1); } catch (e) { }
            try { n.AddBuff(BuffID.CursedInferno, 300, false); } catch (e) { }
            for (const i of hostileNPCs()) {
                const o = Main.npc[i];
                if (!o || !o.active || o.whoAmI === n.whoAmI || o.dontTakeDamage || o.life <= 0) continue;
                if (Math.hypot(o.Center.X - x, o.Center.Y - y) > 100) continue;
                try { strikeNPC(player, o, this.shareDamage(proj, StickState.HeavySwing, this.SplashShare), 6, o.Center.X >= x ? 1 : -1); } catch (e) { }
            }
        }
        Effects.PlaySound(SoundID.NPCHit18, x, y, 1, -0.6, 1);
        this.crackAt(player, x, y, Math.PI / 2, true);
        for (let i = 0; i < 18; i++) this.dustAt(x, y + 10, i % 3 ? VILE : SHADOW, (i - 9) * 0.8, -Rand.NextFloat(1, 5), 1.4, false);
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 4; i++) this.dustAt(point.X, point.Y, VILE, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); flailHits.delete(proj.whoAmI); grabs.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) {
        const g = grabs.get(proj.whoAmI);
        if (g && g.npc >= 0) { const n = Main.npc[g.npc]; if (n && n.active) n.velocity = Vector2.new(0, 2); }
        this.clearEvents(proj); flailHits.delete(proj.whoAmI); grabs.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft);
    }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner];
        const state = new ProjAI(proj)[0];
        const { f, anchor } = this.stepFlail(proj, player, state);
        if (state !== StickState.HeavySwing) this.flailHitsTick(proj, player, state, f, anchor);
        else if (f.sp >= this.CrackSpeed && Rand.Next(0, 2) === 0) this.dustAt(f.x, f.y, VILE, 0, 0, 1);
        recordSmear(this, proj, player, state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { if (state !== StickState.HeavySwing) drawStickSmear(proj, player, state, this.Colors, 0.4, 0.9); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const f = flails.get(player.whoAmI);
            if (f) {
                const anchor = this.tipPos(proj, 0.5);
                const link = fxTexture('ChainLink'), seg = fxTexture('EbonSegment');
                const dx = f.x - anchor.X, dy = f.y - anchor.Y, d = Math.hypot(dx, dy);
                const linkColor = Color.Multiply(lightColor, 0.85);
                if (link && d > 1) {
                    // a slack chain sags; a taut one is straight
                    const st = this.stateOf(proj);
                    const L = Math.max(d, this.chainLength(proj, st === StickState.Recover ? StickState.Swing : st));
                    const sag = Math.min(40, Math.sqrt(Math.max(0, L * L - d * d)) * 0.5) * player.gravDir;
                    const step = 4 * proj.scale, n = Math.max(2, Math.ceil(L / step));
                    const pt = k => ({ X: anchor.X + dx * k, Y: anchor.Y + dy * k + sag * 4 * k * (1 - k) });
                    for (let i = 0; i < n; i++) {
                        const p0 = pt(i / n), p1 = pt((i + 1) / n);
                        const a = Math.atan2(p1.Y - p0.Y, p1.X - p0.X);
                        drawFX(link, (p0.X + p1.X) / 2, (p0.Y + p1.Y) / 2, linkColor, a + Math.PI / 2, link.Width / 2, link.Height / 2, (i % 2 ? 0.45 : 0.7) * proj.scale, proj.scale * 0.55);
                    }
                }
                if (seg) {
                    const pts = this.sectionPts(proj, f, anchor);
                    const sa = Math.atan2(pts[1].Y - pts[0].Y, pts[1].X - pts[0].X);
                    const sy = Math.hypot(pts[1].X - pts[0].X, pts[1].Y - pts[0].Y) / seg.Height;
                    // motion blur when it is cracking
                    if (f.sp >= this.CrackSpeed * 0.8) for (let k = 1; k <= 3; k++) {
                        drawFX(seg, pts[0].X - f.vx * k * 0.5, pts[0].Y - f.vy * k * 0.5, glow(150, 90, 200, 0.25 / k), sa - Math.PI / 2, seg.Width / 2, 0, proj.scale, sy);
                    }
                    drawFX(seg, pts[0].X, pts[0].Y, lightColor, sa - Math.PI / 2, seg.Width / 2, 0, proj.scale, sy);
                    drawGlow(pts[1].X, pts[1].Y, 5, glow(150, 255, 90, f.sp >= this.CrackSpeed ? 0.5 : 0.15));
                }
            }
            // whip cracks: a jagged burst that snaps open and fades
            const snap = fxTexture('Snap'), list = cracks.get(player.whoAmI), now = Number(Main.GameUpdateCount);
            if (snap && list) for (const cr of list) {
                const age = now - cr.t, life = cr.big ? 16 : 10;
                if (age < 0 || age > life) continue;
                const u = age / life, s = (cr.big ? 1.6 : 0.9) * (0.6 + 0.8 * Math.sqrt(u));
                drawFX(snap, cr.x, cr.y, glow(170, 255, 90, 1 - u), cr.a, snap.Width / 2, snap.Height / 2, s, s);
                drawFX(snap, cr.x, cr.y, glow(150, 60, 210, 0.7 * (1 - u)), cr.a + 0.4, snap.Width / 2, snap.Height / 2, s * 1.3, s * 1.3);
            }
        } catch (e) { }
        return res;
    }
}
