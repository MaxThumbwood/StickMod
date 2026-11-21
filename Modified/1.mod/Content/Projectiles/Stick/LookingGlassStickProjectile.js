import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { recordSmear, forgetSmear, drawStickSmear, drawGlow, drawFX, glow, sparkle } from './../../Sticks/StickFX.js';
import { mirrorOf, placeMirror, glideMirror, shatterMirror } from './LookingGlass.js';

const { Color, Effects, Rand } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const PINK = 242, BLUE = 254, SILVER = 63;

const events = new Set();
const reflectHits = new Map(); // proj -> Map('transform:npc' -> tick)
const kaleido = new Map();     // proj -> true: this heavy swing reflects four ways
const V = { Glint: 0, Facet: 1, Refrain: 2 };
// reflections: 'x' across the mirror's vertical line, 'y' across its horizontal line, 'p' through its centre
const T = {
    x: (p, m) => ({ X: 2 * m.X - p.X, Y: p.Y }),
    y: (p, m) => ({ X: p.X, Y: 2 * m.Y - p.Y }),
    p: (p, m) => ({ X: 2 * m.X - p.X, Y: 2 * m.Y - p.Y }),
};

// Looking-Glass Stick - dropped by the Hallowed Mimic (20%). A slender silver staff ending in a hand mirror.
//  Wide "Set the Glass": the swing hangs a floating mirror at the cursor (10s, one at a time; a new
//         wide swing moves it).
//  REFLECTION: while the mirror stands, everything the staff does is ALSO done by your reflection on the
//         other side of it - same swing, mirrored, hitting for 60%. Stand close to the glass to fight
//         right next to yourself, or far away to strike twice across the room.
//  Tap combo: Glint (a quick jab) -> Facet (a cut that moves in three sharp facets) -> Refrain (backhand).
//  Twirl: the mirror glides after your cursor while you spin (and your reflection spins too).
//  Heavy "Kaleidoscope": with a mirror up, you are reflected FOUR ways (across, above/below and through
//         the glass) for one great sweep - then the mirror shatters. Without one, the heavy hangs a new
//         mirror where the staff lands, reflecting the rest of the swing.
export class LookingGlassStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 112;            // + reflections (60%)
    WideDPSMult = 1.1;
    HeavyDPSMult = 1.6;
    BaseKnockback = 4.5;
    SizeScale = 1.15;
    Bend = 0.45;
    WideScale = 1.2;
    HeavyScale = 1.35;

    Moves = [
        { s: StickState.Stab, v: V.Glint },
        { s: StickState.Swing, v: V.Facet },
        { s: StickState.Swing, v: V.Refrain },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 45;
    StabTime = 11; StabReach = 32;
    SwingTime = 18; SwingArc = 2.6;
    WideTime = 26; WideArc = 3.6;
    HeavyTime = 34; HeavyArc = 4.6;
    SpinSpeed = 0.38;
    StabRecovery = 4; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 15;
    BodyLean = 0.9; LungeSpeed = 2.5; HeavyHop = 0;

    ReflectShare = 0.7;
    KaleidoShare = 0.75;
    HeavyHitFrom = 0.3;
    MirrorRange = 800;       // px from the mirror line you can be for it to reflect you
    PlaceRange = 420;
    Colors = [[110, 140, 240], [240, 150, 230], [255, 250, 255]];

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

    // which reflections are active right now
    transforms(proj, player) {
        const m = mirrorOf(player);
        if (!m) return null;
        if (Math.abs(player.Center.X - m.Center.X) > this.MirrorRange) return null;
        const st = this.stateOf(proj);
        const list = st === StickState.HeavySwing && kaleido.get(proj.whoAmI) ? ['x', 'y', 'p'] : ['x'];
        return { m: { X: m.Center.X, Y: m.Center.Y }, list };
    }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Refrain; }
    swingEase(state, t) {
        if (state === StickState.Swing && this.variant() === V.Facet) {
            // three sharp facets: snap - hold - snap - hold - snap
            const f = Math.min(2.999, t * 3), i = Math.floor(f), u = f - i;
            return (i + (u < 0.45 ? 1 - Math.pow(1 - u / 0.45, 3) : 1)) / 3;
        }
        if (state === StickState.HeavySwing) {
            if (t < 0.3) return -0.1 * easeInOut(t / 0.3);
            return -0.1 + 1.1 * easeInOut((t - 0.3) / 0.7);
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
        this.light(tip.X, tip.Y, 0.3, 0.3, 0.45 + 0.3 * pull);
        if (Rand.Next(0, 5) === 0) this.dustAt(tip.X, tip.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, -0.4, 0.8);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, 0.5, 0.6); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) {
            if (mirrorOf(player)) {
                kaleido.set(proj.whoAmI, true);
                Effects.PlaySound(SoundID.Item29, player.Center.X, player.Center.Y, 1, 0.2, 0.7);
            }
        }
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        const tip = this.tipPos(proj);
        this.light(tip.X, tip.Y, 0.35, 0.35, 0.6);
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, Rand.Next(0, 2) ? PINK : BLUE, 0, 0, 0.8);
        }
        if (state === StickState.Swing && this.variant() === V.Facet) {
            for (const at of [0.01, 0.34, 0.67]) if (this.crossed(prevT, t, at)) Effects.PlaySound(SoundID.Item1, tip.X, tip.Y, 1, 0.6, 0.45);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'place')) {
            const c = this.cursor(proj, player);
            placeMirror(proj, player, c.X, c.Y);
            sparkle(c.X, c.Y, Color.new(220, 220, 255, 0), 1.8, 0, 0, 24);
        }
        if (state === StickState.HeavySwing) {
            if (!kaleido.get(proj.whoAmI) && this.crossed(prevT, t, 0.45) && this.once(proj, 'hang')) {
                // no mirror: hang one where the staff is, the rest of the swing reflects in it
                const p = this.tipPos(proj, 0.5);
                placeMirror(proj, player, p.X, p.Y - 10);
            }
            if (kaleido.get(proj.whoAmI) && this.crossed(prevT, t, 0.97) && this.once(proj, 'shatter')) shatterMirror(player);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const a = this.tipPos(proj, 0.5);
        if (ticks % 2 === 0) this.dustAt(a.X, a.Y, ticks % 4 ? PINK : BLUE, 0, 0, 0.9);
        const c = this.cursor(proj, player);
        glideMirror(player, c.X, c.Y);
    }

    reflectTick(proj, player, state) {
        if (proj.owner !== Main.myPlayer) return;
        if (state === StickState.Charge || state === StickState.Recover) return;
        const tr = this.transforms(proj, player);
        if (!tr) return;
        let mem = reflectHits.get(proj.whoAmI);
        if (!mem) { mem = new Map(); reflectHits.set(proj.whoAmI, mem); }
        const now = Number(Main.GameUpdateCount);
        const pts = this.shapePoints(proj), r = this.hitRadius(proj);
        const share = state === StickState.HeavySwing && tr.list.length > 1 ? this.KaleidoShare : this.ReflectShare;
        for (const key of tr.list) {
            const rp = pts.map(p => T[key](p, tr.m));
            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
                const k = key + ':' + i, last = mem.get(k);
                if (last !== undefined && (state !== StickState.Spin || now - last < this.SpinHitCooldown)) continue;
                const hit = polylineHitsRect(rp, r, n.position.X, n.position.Y, n.width, n.height);
                if (!hit) continue;
                mem.set(k, now);
                try { strikeNPC(player, n, this.shareDamage(proj, state, share), this.knockbackFor(state), n.Center.X >= tr.m.X ? 1 : -1); } catch (e) { }
                for (let j = 0; j < 5; j++) this.dustAt(hit.X, hit.Y, j % 2 ? SILVER : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
                Effects.PlaySound(SoundID.Item27, hit.X, hit.Y, 1, 0.8, 0.25);
            }
        }
    }

    OnStickHit(proj, npc, point) {
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, i % 2 ? PINK : BLUE, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1);
    }

    // ---------- bookkeeping ----------
    OnSpawn(proj) { this.clearEvents(proj); reflectHits.delete(proj.whoAmI); kaleido.delete(proj.whoAmI); forgetSmear(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.clearEvents(proj); reflectHits.delete(proj.whoAmI); kaleido.delete(proj.whoAmI); forgetSmear(proj); super.OnKill(proj, timeLeft); }

    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const state = new ProjAI(proj)[0];
        this.reflectTick(proj, Main.player[proj.owner], state);
        recordSmear(this, proj, Main.player[proj.owner], state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.5, 1.05); } catch (e) { }
        try { this.drawReflections(proj, player, state); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 10, glow(190, 200, 255, 0.3));
        } catch (e) { }
        return res;
    }

    // The reflected staves (straight copies, flipped like a mirror would) and a pale ghost of you.
    drawReflections(proj, player, state) {
        const tr = this.transforms(proj, player);
        if (!tr) return;
        const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
        if (!tex) return;
        const pts = this.shapePoints(proj), b = pts[0], e = pts[pts.length - 1];
        const phi = Math.atan2(e.Y - b.Y, e.X - b.X);
        const W = tex.Width, H = tex.Height, hx = this.HandleOriginX, hy = this.HandleOriginY;
        const tint = Color.new(150, 175, 240, 170);
        const c = player.MountedCenter;
        for (const key of tr.list) {
            const rb = T[key](b, tr.m), rc = T[key](c, tr.m);
            // a pale ghost of you on the other side
            drawGlow(rc.X, rc.Y - 12, 9, glow(170, 190, 255, 0.35));
            drawGlow(rc.X, rc.Y + 6, 14, glow(150, 170, 255, 0.22));
            if (key === 'x') drawFX(tex, rb.X, rb.Y, tint, Math.PI - phi + 3 * Math.PI / 4, W - hx, hy, proj.scale, proj.scale, false, true);
            else if (key === 'y') drawFX(tex, rb.X, rb.Y, tint, -phi - Math.PI / 4, hx, H - hy, proj.scale, proj.scale, true, false);
            else drawFX(tex, rb.X, rb.Y, tint, phi + Math.PI + Math.PI / 4, hx, hy, proj.scale, proj.scale);
            const rt = T[key](e, tr.m);
            drawGlow(rt.X, rt.Y, 8, glow(200, 210, 255, 0.35));
        }
    }
}
