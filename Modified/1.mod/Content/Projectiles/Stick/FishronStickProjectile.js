import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { StickState, easeInOut, hostileNPCs } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { solidAt, movable } from './../../Sticks/StickPhysics.js';
import { aimTarget, shootSolo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const WATER = 33, FOAM = 176;

const events = new Set();
const frenzy = new Map(); // player -> { n, tick }
const V = { Pierce: 0, Cleave: 1, Gore: 2 };
const FRENZY_MAX = 5, FRENZY_KEEP = 75;

export function frenzyOf(player) {
    const f = frenzy.get(player.whoAmI), now = Number(Main.GameUpdateCount);
    if (!f || now < f.tick || now - f.tick > FRENZY_KEEP) return 0;
    return f.n;
}

// Maelstrom Stick - dropped by Duke Fishron (25%). A sea-green trident staff with fins and a pink gill-eye.
//  FRENZY: hitting again within ~1.2s builds Frenzy (up to 5): each stack is +7% attack speed.
//  Tap combo: Pierce -> Fin Cleave -> Gore (sends two sharkrons darting at enemies).
//  Wide "Bubble Barrage": the swing looses detonating bubbles that drift onto enemies and burst.
//  Twirl "Riptide": a ring of current around you flings enemies out and away, soaking them (Wet).
//  Heavy "Sharknado": the slam calls a sharknado onto the target - it shreds whatever is inside and
//         keeps flinging sharkrons for 3s.
export class FishronStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 360;
    WideDPSMult = 1.35;       // + bubbles
    HeavyDPSMult = 1.95;      // + sharknado
    SpinDPSMult = 1.0;
    BaseKnockback = 6;
    SizeScale = 1.15;
    Bend = 0.4;
    WideScale = 1.2;
    HeavyScale = 1.25;

    Moves = [
        { s: StickState.Stab, v: V.Pierce },
        { s: StickState.Swing, v: V.Cleave },
        { s: StickState.Stab, v: V.Gore },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 38;
    SwingTime = 16; SwingArc = 2.6;
    WideTime = 24; WideArc = 3.9;
    HeavyTime = 40; HeavyArc = 3.2;
    SpinSpeed = 0.4;
    StabRecovery = 6; SwingRecovery = 7; WideRecovery = 11; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3.5; HeavyHop = 0;
    HeavyHitFrom = 0.35;

    SharkShare = 0.36;        // each Gore sharkron (x tap hit)
    BubbleShare = 0.34;       // each of 4 bubbles (x wide hit)
    NadoShare = 0.22;        // sharknado shred, every 10 ticks for 3s (x heavy hit)
    NadoSharkShare = 0.42;   // sharknado sharkron, every 40 ticks (x heavy hit)
    Colors = [[30, 90, 140], [90, 200, 220], [230, 255, 255]];

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    timeMult(proj) { return 1 / (1 + 0.07 * frenzyOf(Main.player[proj.owner])); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Cleave; }
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.28) return 1 - Math.pow(1 - t / 0.28, 3);
        if (t < 0.45) return 1;
        return 1 - easeInOut((t - 0.45) / 0.55);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
        if (Rand.Next(0, 4) === 0) { const tip = this.tipPos(proj); this.dustAt(tip.X, tip.Y, WATER, 0, -0.5, 1); }
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.2, 0.7); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item84, player.Center.X, player.Center.Y, 1, 0, 0.7);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (Rand.Next(0, 3) === 0) {
            const p = this.tipPos(proj, Rand.NextFloat(0.2, 0.5));
            this.dustAt(p.X, p.Y, WATER, Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1), 1);
        }
        const aim = this.aimOf(proj);
        if (state === StickState.Stab && this.variant() === V.Gore && this.crossed(prevT, t, 0.3) && this.once(proj, 'gore')) {
            const tip = this.tipPos(proj, 0.5);
            Effects.PlaySound(SoundID.Item85, tip.X, tip.Y, 1, 0.2, 0.6);
            const dmg = this.shareDamage(proj, state, this.SharkShare);
            for (const s of [-1, 1]) this.shoot(proj, 'Sharkron', tip.X, tip.Y, Math.cos(aim + s * 0.5) * 9, Math.sin(aim + s * 0.5) * 9, dmg, 2, 0, 0, 0);
        }
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'bubbles')) {
            const c = player.MountedCenter;
            Effects.PlaySound(SoundID.Item85, c.X, c.Y, 1, -0.2, 0.8);
            const dmg = this.shareDamage(proj, state, this.BubbleShare);
            for (let i = 0; i < 4; i++) {
                const a = aim + (i - 1.5) * 0.35, sp = 4 + Rand.NextFloat(0, 1.5);
                this.shoot(proj, 'TideBubble', c.X + Math.cos(a) * 40, c.Y + Math.sin(a) * 40, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 4, 0, 0, 0);
            }
        }
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.55) && this.once(proj, 'nado')) {
            const m = aimTarget(proj, player, 450);
            let x = m.X, y = m.npc ? m.npc.position.Y + m.npc.height : m.Y;
            if (!m.npc) for (let k = 0; k < 12; k++) { if (solidAt(x - 8, y + k * 16, 16, 16)) { y = y + k * 16; break; } }
            Effects.PlaySound(SoundID.Item122, x, y, 1, -0.3, 0.8);
            shootSolo(this, proj, 'Sharknado', x, y - 80, 0, 0, this.shareDamage(proj, state, this.NadoShare), 1, this.shareDamage(proj, state, this.NadoSharkShare), 0, 0, false);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter;
        const a = ticks * 0.35, r = 70 + Math.sin(ticks * 0.1) * 20;
        this.dustAt(c.X + Math.cos(a) * r, c.Y + Math.sin(a) * r * 0.6, ticks % 3 ? WATER : FOAM, -Math.sin(a) * 4, Math.cos(a) * 2.4, 1.1);
        if (ticks % 6 !== 0 || proj.owner !== Main.myPlayer) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.life <= 0 || !movable(n)) continue;
            const dx = c.X - n.Center.X, dy = c.Y - n.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (d > 160) continue;
            // riptide: the current spins out and away from you, soaking whatever it carries
            const k = 3.0 * Math.min(1, n.knockBackResist + 0.3);
            n.velocity = Vector2.new(n.velocity.X * 0.7 - dx / d * k - dy / d * k * 0.5, n.velocity.Y * 0.7 - dy / d * k + dx / d * k * 0.5);
            try { n.AddBuff(BuffID.Wet, 300, false); } catch (e) { }
        }
    }

    OnStickHit(proj, npc, point) {
        const player = Main.player[proj.owner], now = Number(Main.GameUpdateCount);
        const n = Math.min(FRENZY_MAX, frenzyOf(player) + 1);
        frenzy.set(player.whoAmI, { n, tick: now });
        for (let i = 0; i < 3 + n; i++) this.dustAt(point.X, point.Y, i % 2 ? WATER : FOAM, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.1);
        if (n === FRENZY_MAX) this.light(point.X, point.Y, 0.2, 0.6, 0.9);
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
        const f = frenzyOf(player);
        try { drawStickSmear(proj, player, state, this.Colors, 0.4 + 0.08 * f, 1.1); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            const tip = this.tipPos(proj, 0.5);
            drawGlow(tip.X, tip.Y, 7 + f, glow(120, 220, 255, 0.3 + 0.07 * f));
            if (f > 0) {
                // frenzy: little fins circling the hands
                const shark = fxTexture('Shark'), now = Number(Main.GameUpdateCount), c = player.MountedCenter;
                if (shark) for (let i = 0; i < f; i++) {
                    const a = now * 0.12 + i * Math.PI * 2 / f;
                    drawFX(shark, c.X + Math.cos(a) * 30, c.Y + Math.sin(a) * 12, Color.White, a + Math.PI / 2, shark.Width / 2, shark.Height / 2, 0.6, 0.6, false, Math.cos(a + Math.PI / 2) < 0);
                }
            }
        } catch (e) { }
        return res;
    }
}
