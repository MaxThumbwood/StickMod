import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { ComboStickProjectile } from './../../Sticks/StickCombo.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { aimTarget, nearestTo } from './../../Sticks/StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { doubloonsOf, addDoubloon, spendDoubloons, DOUBLOON_MAX } from './Doubloons.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const GOLD = 246, COINS = 18;

const events = new Set();
const rigging = new Map();   // proj -> { x, y, a } the orbiting hook during the twirl
const riggingHits = new Map(); // proj:npc -> tick
const V = { Prod: 0, Hook: 1, Prod2: 2 };

// Plunderer's Gaff - Flying Dutchman (25%) / Pirate Captain (~7%). A boat hook of dark wood and brass on a rope.
//  DOUBLOONS: staff hits have a 35% chance to plunder a doubloon (the combo finisher always does), up to 8.
//         They circle you and are lost after 10s without plundering.
//  Tap combo: Prod -> Hook (yanks the enemy toward you) -> Prod (always plunders).
//  Wide "Grapple": the swing flings the hook on its rope at the cursor (~19 tiles). If it bites an enemy you're
//         hauled across to it and finish with a boarding kick.
//  Twirl "Rigging": the hook whirls around you on its rope, hitting everything it passes.
//  Heavy "Pieces of Eight": a big hook chop, then every doubloon is flung at the cursor - each one
//         ricochets to up to 2 more enemies.
export class GaffStickProjectile extends ComboStickProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    TapDPS = 125;
    WideDPSMult = 0.9;       // + grapple
    HeavyDPSMult = 2.5;      // + coins
    SpinDPSMult = 0.9;       // + rigging hook
    BaseKnockback = 5;
    SizeScale = 1.1;
    Bend = 0.3;
    WideScale = 1.15;
    HeavyScale = 1.2;

    Moves = [
        { s: StickState.Stab, v: V.Prod },
        { s: StickState.Swing, v: V.Hook },
        { s: StickState.Stab, v: V.Prod2 },
    ];
    Combo = this.Moves.map(m => m.s);
    ComboResetTicks = 50;
    StabTime = 13; StabReach = 34;
    SwingTime = 17; SwingArc = 2.6;
    WideTime = 24; WideArc = 3.6;
    HeavyTime = 40; HeavyArc = 3.1;
    SpinSpeed = 0.32;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 14;
    BodyLean = 1; LungeSpeed = 3; HeavyHop = 0;
    HeavyHitFrom = 0.35;

    LatchShare = 0.35;       // grapple bite (x wide hit)
    KickShare = 0.75;        // boarding kick (x wide hit)
    RiggingShare = 0.6;      // whirling hook, each enemy every 15 ticks (x twirl hit)
    CoinShare = 0.15;        // each doubloon hit (x heavy hit)
    PlunderChance = 0.35;
    Colors = [[90, 60, 30], [200, 160, 70], [255, 230, 140]];

    // a heavy purse hits harder: +3% staff damage per doubloon
    damageBonus(player, state, npc) { return 1 + 0.03 * doubloonsOf(player); }

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (events.has(k)) return false;
        events.add(k);
        return true;
    }
    clearEvents(proj) { for (const k of Array.from(events)) if (k.startsWith(proj.whoAmI + ':')) events.delete(k); }

    // ---------- animation ----------
    swingReversed(state) { return state === StickState.Swing && this.variant() === V.Hook; }
    swingEase(state, t) {
        if (state === StickState.HeavySwing) return t < 0.3 ? 0.1 * easeInOut(t / 0.3) : 0.1 + 0.9 * Math.pow((t - 0.3) / 0.7, 0.55);
        return easeInOut(t);
    }
    stabMotion(t) {
        if (t < 0.3) return 1 - Math.pow(1 - t / 0.3, 3);
        if (t < 0.45) return 1;
        return 1 - easeInOut((t - 0.45) / 0.55);
    }
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
    }
    spinSound(player) { Effects.PlaySound(SoundID.Item7, player.Center.X, player.Center.Y, 1, -0.4, 0.7); }

    OnMoveStart(proj, player, state, v) {
        if (state === StickState.HeavySwing) Effects.PlaySound(SoundID.Item71, player.Center.X, player.Center.Y, 1, -0.4, 0.6);
    }

    // ---------- per tick ----------
    OnAttackTick(proj, player, state, t, prevT) {
        if (state === StickState.WideSwing && this.crossed(prevT, t, 0.5) && this.once(proj, 'grapple')) this.grapple(proj, player);
        if (state === StickState.HeavySwing && this.crossed(prevT, t, 0.6) && this.once(proj, 'coins')) this.piecesOfEight(proj, player);
    }

    grapple(proj, player) {
        if (proj.owner !== Main.myPlayer) return;
        const type = ModProjectile.getTypeByName('GaffHook');
        const max = Main.maxProjectiles ?? 1000;
        for (let i = 0; i < max; i++) {
            const p = Main.projectile[i];
            if (p && p.active && p.owner === proj.owner && p.type === type) return; // one rope at a time
        }
        const c = player.MountedCenter, m = aimTarget(proj, player, 300);
        const a = Math.atan2(m.Y - c.Y, m.X - c.X);
        Effects.PlaySound(SoundID.Item1, c.X, c.Y, 1, -0.3, 0.8);
        this.shoot(proj, 'GaffHook', c.X, c.Y, Math.cos(a) * 20, Math.sin(a) * 20,
            this.shareDamage(proj, StickState.WideSwing, this.LatchShare), 3,
            this.shareDamage(proj, StickState.WideSwing, this.KickShare), 0, 0);
    }

    piecesOfEight(proj, player) {
        const n = spendDoubloons(player);
        if (n <= 0) return;
        const tip = this.tipPos(proj, 0.5);
        Effects.PlaySound(COINS, tip.X, tip.Y, 1, 0.1, 1);
        if (proj.owner !== Main.myPlayer) return;
        const m = aimTarget(proj, player, 500), a = Math.atan2(m.Y - tip.Y, m.X - tip.X);
        const dmg = this.shareDamage(proj, StickState.HeavySwing, this.CoinShare);
        for (let i = 0; i < n; i++) {
            // fanned out, then they home in (ai1 = first target + 1)
            const aa = a + (n > 1 ? (i / (n - 1) - 0.5) * 0.9 : 0), sp = 13 + Rand.NextFloat(0, 3);
            this.shoot(proj, 'RicochetCoin', tip.X, tip.Y, Math.cos(aa) * sp, Math.sin(aa) * sp, dmg, 2, 2, m.npc ? m.npc.whoAmI + 1 : 0, 0);
        }
    }

    OnSpinTick(proj, player, ticks) {
        const c = player.MountedCenter, dir = player.direction;
        const a = ticks * 0.24 * dir, R = 100 * Math.min(1, ticks / 12);
        const hx = c.X + Math.cos(a) * R, hy = c.Y + Math.sin(a) * R * 0.8;
        rigging.set(proj.whoAmI, { x: hx, y: hy, a });
        if (ticks % 8 === 0) Effects.PlaySound(SoundID.Item7, hx, hy, 1, 0.3, 0.4);
        if (proj.owner !== Main.myPlayer || R < 60) return;
        const now = Number(Main.GameUpdateCount);
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            // the hook, or the taut rope anywhere along its length
            let touch = false;
            for (let s = 0.35; s <= 1.001 && !touch; s += 0.13) {
                const x = c.X + (hx - c.X) * s, y = c.Y + (hy - c.Y) * s, m = s > 0.95 ? 16 : 8;
                touch = x >= n.position.X - m && x <= n.position.X + n.width + m && y >= n.position.Y - m && y <= n.position.Y + n.height + m;
            }
            if (!touch) continue;
            const k = proj.whoAmI + ':' + i, last = riggingHits.get(k);
            if (last !== undefined && now - last < 15 && now >= last) continue;
            riggingHits.set(k, now);
            try { strikeNPC(player, n, this.shareDamage(proj, StickState.Spin, this.RiggingShare), 3, n.Center.X >= c.X ? 1 : -1); } catch (e) { }
            this.plunder(proj, player, n, n.Center, this.PlunderChance * 0.5);
        }
    }

    plunder(proj, player, npc, point, chance) {
        if (Math.random() >= chance) return;
        const n = addDoubloon(player);
        Effects.PlaySound(COINS, point.X, point.Y, 1, 0.3, 0.6);
        const c = player.MountedCenter, dx = c.X - point.X, dy = c.Y - point.Y, d = Math.hypot(dx, dy) || 1;
        for (let i = 0; i < 5; i++) this.dustAt(point.X, point.Y, GOLD, dx / d * 5 + Rand.NextFloat(-1, 1), dy / d * 5 + Rand.NextFloat(-1, 1), 1, true);
        if (n === DOUBLOON_MAX) for (let i = 0; i < 8; i++) this.dustAt(c.X, c.Y, GOLD, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.2);
    }

    OnStickHit(proj, npc, point) {
        const state = this.stateOf(proj), player = Main.player[proj.owner];
        const v = this.variant(proj);
        if (state === StickState.Swing && v === V.Hook && movable(npc)) {
            // yank it in
            const c = player.MountedCenter, dx = c.X - npc.Center.X, dy = c.Y - npc.Center.Y, d = Math.hypot(dx, dy) || 1;
            const k = 7 * Math.min(1, npc.knockBackResist + 0.3);
            npc.velocity = Vector2.new(dx / d * k, dy / d * k - 2);
            npc.netUpdate = true;
        }
        const sure = (state === StickState.Stab && v === V.Prod2) || state === StickState.HeavySwing;
        this.plunder(proj, player, npc, point, sure ? 1 : this.PlunderChance);
    }

    // ---------- bookkeeping ----------
    cleanup(proj) {
        this.clearEvents(proj); forgetSmear(proj); rigging.delete(proj.whoAmI);
        for (const k of Array.from(riggingHits.keys())) if (k.startsWith(proj.whoAmI + ':')) riggingHits.delete(k);
    }
    OnSpawn(proj) { this.cleanup(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) { this.cleanup(proj); super.OnKill(proj, timeLeft); }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const state = new ProjAI(proj)[0];
        if (state !== StickState.Spin) rigging.delete(proj.whoAmI);
        recordSmear(this, proj, Main.player[proj.owner], state);
    }

    // ---------- drawing ----------
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { drawStickSmear(proj, player, state, this.Colors, 0.35, 1.0); } catch (e) { }
        try {
            // the rope and hook whirling during the twirl
            const r = rigging.get(proj.whoAmI);
            if (r && state === StickState.Spin) {
                const tip = this.tipPos(proj, 0.5);
                drawRope(tip.X, tip.Y, r.x, r.y, lightColor, 2);
                const hook = fxTexture('Hook');
                if (hook) drawFX(hook, r.x, r.y, lightColor, Math.atan2(r.y - tip.Y, r.x - tip.X), hook.Width * 0.25, hook.Height / 2, 1, 1, player.direction < 0);
            }
        } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try {
            // the purse: doubloons circling you
            const n = doubloonsOf(player), coin = fxTexture('Doubloon'), now = Number(Main.GameUpdateCount);
            if (coin && n > 0) {
                const c = player.MountedCenter;
                for (let i = 0; i < n; i++) {
                    const a = now * 0.05 + i * Math.PI * 2 / n;
                    const spin = Math.abs(Math.cos(now * 0.15 + i));
                    drawFX(coin, c.X + Math.cos(a) * 28, c.Y - 6 + Math.sin(a) * 10, Color.White, 0, coin.Width / 2, coin.Height / 2, 0.15 + 0.85 * spin, 1);
                }
            }
        } catch (e) { }
        return res;
    }
}

// rope from (x0,y0) to (x1,y1) with a little sag
export function drawRope(x0, y0, x1, y1, color, sag = 6) {
    const link = fxTexture('Rope');
    if (!link) return;
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(d / (link.Height * 0.9)));
    let px = x0, py = y0;
    for (let i = 1; i <= steps; i++) {
        const t = i / steps, s = Math.sin(Math.PI * t) * sag;
        const x = x0 + dx * t, y = y0 + dy * t + s;
        drawFX(link, (px + x) / 2, (py + y) / 2, color, Math.atan2(y - py, x - px) - Math.PI / 2, link.Width / 2, link.Height / 2, 1, Math.hypot(x - px, y - py) / link.Height * 1.05);
        px = x; py = y;
    }
}
