import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, polylineHitsRect, NewProjectileRaw } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, glow, sparkle } from './../../Sticks/StickFX.js';
import { mirrorOf, placeMirror, glideMirror, shatterMirror } from './LookingGlass.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const PINK = 242, BLUE = 254, SILVER = 63;

const events = new Set();
const reflectHits = new Map(); // proj -> Map('transform:npc' -> tick)
const prevReflectPts = new Map(); // proj -> Map(key -> pts)
const kaleido = new Map();     // proj -> true: this heavy swing reflects four ways
const V = { Glint: 0, Facet: 1, Refrain: 2 };

// Mirror-anchored reflection transforms!
// Always projects your swing relative to player center `c` directly onto the Mirror's exact (m.X, m.Y) altitude,
// so placing the mirror on a flying boss or aerial foe ALWAYS connects instead of swinging in empty air!
const T = {
    x: (p, m, c) => ({ X: m.X - (p.X - c.X), Y: m.Y + (p.Y - c.Y) }),
    y: (p, m, c) => ({ X: m.X + (p.X - c.X), Y: m.Y - (p.Y - c.Y) }),
    p: (p, m, c) => ({ X: m.X - (p.X - c.X), Y: m.Y - (p.Y - c.Y) }),
    o: (p, m, c) => ({ X: m.X + (p.X - c.X), Y: m.Y + (p.Y - c.Y) }),
};

// Looking-Glass Stick (Early HM, Hallowed Mimic 20%) — Mirror-World Refraction & Prism Shatter!
//  MIRROR-ANCHORED REFLECTION: Reflections mirror your swing directly at the mirror's exact (X, Y) position — hitting flying bosses effortlessly!
//  PRISM REFRACTION: Tap swings launch piercing Prism Crystal Bolts AND refract 3-way homing Crystal Fans straight out of your placed Mirror!
//  Twirl: The mirror glides smoothly onto your cursor (or nearest enemy), shredding bosses with dual-sided reflected spins!
//  Heavy "Kaleidoscope Shatter": Reflects 4 ways simultaneously around the mirror, then SHATTERS it in a massive 170px Prismatic Blast + 8 radial Crystal Shards!
export class LookingGlassStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 152;
    WideDPSMult = 1.35;
    HeavyDPSMult = 1.95;
    SpinDPSMult = 1.15;
    BaseKnockback = 4.8;
    SizeScale = 1.2;
    Bend = 0.42;
    WideScale = 1.24;
    HeavyScale = 1.38;

    Moves = [
        { s: StickState.Stab, v: V.Glint },
        { s: StickState.Swing, v: V.Facet },
        { s: StickState.Swing, v: V.Refrain },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 11; StabReach = 34;
    SwingTime = 16; SwingArc = 2.65;
    WideTime = 24; WideArc = 3.7;
    HeavyTime = 32; HeavyArc = 4.6;
    SpinSpeed = 0.4;
    StabRecovery = 4; SwingRecovery = 6; WideRecovery = 10; HeavyRecovery = 12;
    BodyLean = 0.9; LungeSpeed = 2.8; HeavyHop = 0;

    ReflectShare = 0.82;
    KaleidoShare = 0.90;
    HeavyHitFrom = 0.28;
    MirrorRange = 900;
    PlaceRange = 460;
    Colors = [[115, 148, 250], [245, 155, 238], [255, 250, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    cursor(proj, player) {
        const c = player.MountedCenter;
        let x, y;
        if (proj.owner === Main.myPlayer) { x = Main.MouseWorld.X; y = Main.MouseWorld.Y; }
        else { const a = this.aimOf(proj); x = c.X + Math.cos(a) * 200; y = c.Y + Math.sin(a) * 200; }
        let dx = x - c.X, dy = y - c.Y; const d = Math.hypot(dx, dy) || 1;
        if (d > this.PlaceRange) { dx *= this.PlaceRange / d; dy *= this.PlaceRange / d; }
        return { X: c.X + dx, Y: c.Y + dy };
    }

    transforms(proj, player) {
        const m = mirrorOf(player);
        if (!m) return null;
        if (Math.hypot(player.Center.X - m.Center.X, player.Center.Y - m.Center.Y) > this.MirrorRange) return null;
        const st = this.stateOf(proj);
        const list = st === StickState.HeavySwing && kaleido.get(proj.whoAmI) ? ['x', 'y', 'p', 'o'] : ['x'];
        return { m: { X: m.Center.X, Y: m.Center.Y }, c: { X: player.MountedCenter.X, Y: player.MountedCenter.Y }, list };
    }

    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Refrain; }
    swingEase(state, t) {
        if (state === StickState.Swing && this.variant() === V.Facet) {
            const f = Math.min(2.999, t * 3), i = Math.floor(f), u = f - i;
            return (i + (u < 0.45 ? 1 - Math.pow(1 - u / 0.45, 3) : 1)) / 3;
        }
        if (state === StickState.HeavySwing) {
            if (t < 0.28) return -0.1 * easeInOut(t / 0.28);
            return -0.1 + 1.1 * easeInOut((t - 0.28) / 0.72);
        }
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.3) return 1 - Math.pow(1 - t / 0.3, 4);
        return 1 - easeInOut((t - 0.3) / 0.7);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.3), -6, 1);
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.32, 0.34, 0.5 + 0.3 * pull);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, -0.4, 0.85);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.5, 0.6); }

    OnMoveStart(proj, player, state) {
        if (state === StickState.HeavySwing && mirrorOf(player)) {
            kaleido.set(proj.whoAmI, true);
            Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, 0.2, 0.75);
        }
    }

    // Refracted Prism Bolt volley from stick tip + 3-way Refraction Fan from placed Mirror!
    fireRefraction(proj, player, state) {
        if (proj.owner !== Main.myPlayer) return;
        const tip = this.tipPos(proj, 0.5), aim = this.aimOf(proj);
        const dmg = this.shareDamage(proj, state, 0.46);
        NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(tip.X, tip.Y),
            Vector2.new(Math.cos(aim) * 14, Math.sin(aim) * 14), ProjectileID.CrystalStorm,
            dmg, 2.5, proj.owner, 0, 0, 0, null);
        const m = mirrorOf(player);
        if (m) {
            const mx = m.Center.X, my = m.Center.Y;
            const target = nearestTo(mx, my, 540);
            const baseA = target ? Math.atan2(target.Center.Y - my, target.Center.X - mx) : aim;
            for (const offA of [-0.22, 0, 0.22]) {
                const a = baseA + offA;
                NewProjectileRaw(proj.GetProjectileSource_FromThis(), Vector2.new(mx, my),
                    Vector2.new(Math.cos(a) * 14.5, Math.sin(a) * 14.5), ProjectileID.CrystalShard,
                    Math.round(dmg * 0.78), 2, proj.owner, 0, 0, 0, null);
            }
            sparkle(mx, my, Color.new(235, 185, 255, 0), 1.15, 0, 0, 14);
        }
    }

    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.38, 0.38, 0.65);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, 0, 0.85);
        }
        if (state === StickState.Swing && this.variant() === V.Facet) {
            for (const at of [0.01, 0.34, 0.67]) if (this.crossed(prevT, t, at)) Effects.PlaySound(SoundID.Item1, tip.X, tip.Y, 1, 0.6, 0.45);
        }
        // Tap Refraction Prism Shot!
        if ((state === StickState.Stab || state === StickState.Swing) && this.crossed(prevT, t, 0.36) && this.once(proj, 'refract')) {
            this.fireRefraction(proj, player, state);
        }
        // Wide Swing: place / reposition Mirror & fire Refraction burst!
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.42) && this.once(proj, 'place')) {
            const c = this.cursor(proj, player);
            placeMirror(proj, player, c.X, c.Y);
            sparkle(c.X, c.Y, Color.new(225, 220, 255, 0), 1.9, 0, 0, 24);
            this.fireRefraction(proj, player, state);
        }
        if (state === StickState.HeavySwing) {
            if (!kaleido.get(proj.whoAmI) && this.crossed(prevT, t, 0.38) && this.once(proj, 'hang')) {
                const c = this.cursor(proj, player);
                placeMirror(proj, player, c.X, c.Y);
            }
            if (kaleido.get(proj.whoAmI) && this.crossed(prevT, t, 0.92) && this.once(proj, 'shatter')) {
                shatterMirror(player, proj, this.shareDamage(proj, state, 1.55));
            }
        }
        // Run reflection hits INSIDE OnAttackTick so final frames never skip and HeavyHitFrom is honored!
        if (!(state === StickState.HeavySwing && t < this.HeavyHitFrom)) {
            this.reflectTick(proj, player, state);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ticks % 4 ? PINK : BLUE, 0, 0, 0.95);
        const c = this.cursor(proj, player);
        const target = nearestTo(c.X, c.Y, 220);
        glideMirror(player, target ? target.Center.X : c.X, target ? target.Center.Y : c.Y);
        this.reflectTick(proj, player, StickState.Spin);
        if (ticks > 0 && ticks % 18 === 0) this.fireRefraction(proj, player, StickState.Spin);
    }

    reflectTick(proj, player, state) {
        if (proj.owner !== Main.myPlayer) return;
        if (state === StickState.Charge || state === StickState.Recover) return;
        const tr = this.transforms(proj, player);
        if (!tr) return;
        let mem = reflectHits.get(proj.whoAmI);
        if (!mem) { mem = new Map(); reflectHits.set(proj.whoAmI, mem); }
        let prevMap = prevReflectPts.get(proj.whoAmI);
        if (!prevMap) { prevMap = new Map(); prevReflectPts.set(proj.whoAmI, prevMap); }
        const now = Number(Main.GameUpdateCount);
        const pts = this.shapePoints(proj), r = this.hitRadius(proj) + 4;
        const share = state === StickState.HeavySwing && tr.list.length > 1 ? this.KaleidoShare : this.ReflectShare;

        for (const key of tr.list) {
            const rp = pts.map(p => T[key](p, tr.m, tr.c));
            const old = prevMap.get(key);
            // Swept midpoint interpolation prevents tunneling on fast swings!
            const mid = old && old.length === rp.length
                ? rp.map((p, idx) => ({ X: (p.X + old[idx].X) * 0.5, Y: (p.Y + old[idx].Y) * 0.5 }))
                : null;
            prevMap.set(key, rp);

            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
                const k = key + ':' + i, last = mem.get(k);
                if (last !== undefined && (state !== StickState.Spin || now - last < this.SpinHitCooldown)) continue;
                const hit = polylineHitsRect(rp, r, n.position.X, n.position.Y, n.width, n.height)
                    || (mid && polylineHitsRect(mid, r, n.position.X, n.position.Y, n.width, n.height));
                if (!hit) continue;
                mem.set(k, now);
                try { strikeNPC(player, n, this.shareDamage(proj, state, share), this.knockbackFor(state), n.Center.X >= tr.m.X ? 1 : -1, true); } catch (_) { }
                for (let j = 0; j < 5; j++) this.dustAt(hit.X, hit.Y, j % 2 ? SILVER : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.05);
                Effects.PlaySound(SoundID.Item27, hit.X, hit.Y, 1, 0.8, 0.25);
            }
        }
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? PINK : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
    }

    OnSpawn(proj) { this.clearEvents(proj); reflectHits.delete(proj.whoAmI); prevReflectPts.delete(proj.whoAmI); kaleido.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); reflectHits.delete(proj.whoAmI); prevReflectPts.delete(proj.whoAmI); kaleido.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        recordSmear(this, proj, Main.player[proj.owner], new ProjAI(proj)[0]);
    }

    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.55, 1.1); } catch (_) { }
        try { this.drawReflections(proj, player); } catch (_) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 12, glow(200, 210, 255, 0.38));
        } catch (_) { }
        return res;
    }

    drawReflections(proj, player) {
        const tr = this.transforms(proj, player);
        if (!tr) return;
        const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
        if (!tex) return;
        const pts = this.shapePoints(proj), b = pts[0], e = pts[pts.length - 1];
        const phi = Math.atan2(e.Y - b.Y, e.X - b.X);
        const W = tex.Width, H = tex.Height, hx = this.HandleOriginX, hy = this.HandleOriginY;
        const tint = Color.new(175, 195, 255, 195);
        for (const key of tr.list) {
            const rb = T[key](b, tr.m, tr.c), rt = T[key](e, tr.m, tr.c);
            drawGlow(tr.m.X, tr.m.Y - 8, 12, glow(185, 200, 255, 0.32));
            if (key === 'x') drawFX(tex, rb.X, rb.Y, tint, Math.PI - phi + 3 * Math.PI / 4, W - hx, hy, proj.scale, proj.scale, false, true);
            else if (key === 'y') drawFX(tex, rb.X, rb.Y, tint, -phi - Math.PI / 4, hx, H - hy, proj.scale, proj.scale, true, false);
            else if (key === 'p') drawFX(tex, rb.X, rb.Y, tint, phi + Math.PI + Math.PI / 4, hx, hy, proj.scale, proj.scale);
            else drawFX(tex, rb.X, rb.Y, tint, phi + Math.PI / 4, hx, hy, proj.scale, proj.scale);
            drawGlow(rt.X, rt.Y, 10, glow(220, 225, 255, 0.45));
        }
    }
}
