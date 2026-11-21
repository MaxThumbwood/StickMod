import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { KitProj, dust, light, sound, strikeLine, strikeCircle, spawnFX, now } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, drawFrame, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { hostileNPCs } from './../../Sticks/StickProjectile.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const TAU = Math.PI * 2;
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

/**
 * Terra Stick side projectiles (turn 12). The Terra Stick has two sides that follow the time of day:
 *  DAY  - True Caliburn side (holy): holy swords, the five Cursed Holy Swords, the Sunlight Beam.
 *  NIGHT- True Shade side (moon): Shade Rends at the cursor, Twilight Crescents, the Moonlit Massacre storm.
 * All of them hit manually (strikeLine / strikeCircle), so they always deal damage.
 */

// ===================== Cursed Holy Swords =====================
export const SWORD_LIFE = 1500;            // 25 s
const SWORD_SCALE = 1.45, GRIP_Y = 80, TIP_Y = 4;
const swordSets = new Map();               // owner -> Set(whoAmI)
const orders = new Map();                  // whoAmI -> { x, y, ux, uy, sd, explode, big, t0 }
const swordHits = new Map();               // whoAmI -> Set
const swordTrail = new Map();              // whoAmI -> [{x, y, a}]
const T_TRAVEL = 16, T_SWING = 24, T_HOLD = 8, T_BACK = 22;

function swordType() { return ModProjectile.getTypeByName('CursedHolySword'); }
export function cursedSwords(owner) {
    const set = swordSets.get(owner), out = [];
    if (!set) return out;
    const type = swordType();
    for (const i of Array.from(set)) {
        const p = Main.projectile[i];
        if (!p || !p.active || p.type !== type || p.owner !== owner) { set.delete(i); continue; }
        out.push(p);
    }
    return out;
}
function idleSword(p) { const o = orders.get(p.whoAmI); return !o || now() - o.t0 > o.delay + T_TRAVEL + T_SWING + T_HOLD + T_BACK || now() < o.t0; }
// Sends up to n idle swords to swing through (x, y). Returns how many went.
export function orderSwords(owner, n, x, y, explode = false, stagger = 5) {
    const player = Main.player[owner], c = player.MountedCenter;
    let sent = 0;
    const list = cursedSwords(owner).filter(idleSword).sort((a, b) => (a.ai.get_Item(1) - b.ai.get_Item(1)));
    // round-robin: start after the last sword that went
    const last = lastSent.get(owner) ?? -1;
    list.sort((a, b) => ((a.ai.get_Item(0) - last + 10) % 5) - ((b.ai.get_Item(0) - last + 10) % 5));
    for (const p of list) {
        if (sent >= n) break;
        const dx = x - c.X, dy = y - c.Y, d = Math.hypot(dx, dy) || 1;
        orders.set(p.whoAmI, { x, y, ux: dx / d, uy: dy / d, sd: (sent % 2 ? -1 : 1) * (dx >= 0 ? 1 : -1), explode, big: explode && sent === n - 1, t0: now(), delay: sent * stagger });
        swordHits.set(p.whoAmI, new Set());
        lastSent.set(owner, Math.round(p.ai.get_Item(0)));
        sent++;
    }
    return sent;
}
const lastSent = new Map();

// ai0 = slot (0..4)
export class CursedHolySword extends KitProj {
    Size = 24; Life = SWORD_LIFE; Friendly = false;
    blade() { return (GRIP_Y - TIP_Y) * SWORD_SCALE; }
    idlePos(proj, player, age) {
        const k = Math.round(proj.ai.get_Item(0)), c = player.MountedCenter;
        const a = -Math.PI / 2 + (k - 2) * 0.42 - player.direction * 0.15;
        const bob = Math.sin(age * 0.05 + k * 1.3) * 5;
        return { x: c.X + Math.cos(a) * 96, y: c.Y + Math.sin(a) * 70 - 40 + bob, a: a * 0.35 - Math.PI / 2 * 0.65 };
    }
    Init(proj) {
        let set = swordSets.get(proj.owner);
        if (!set) { set = new Set(); swordSets.set(proj.owner, set); }
        set.add(proj.whoAmI);
        orders.delete(proj.whoAmI); swordTrail.delete(proj.whoAmI);
        proj.timeLeft = SWORD_LIFE;
    }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        swordSets.get(proj.owner)?.add(proj.whoAmI);
        proj.velocity = Vector2.new(0, 0);
        const idle = this.idlePos(proj, player, age);
        let x = idle.x, y = idle.y, a = idle.a;
        if (age < 36) {
            // arriving: falls out of the sky into formation
            const k = easeOut(age / 36);
            y = idle.y - 520 * (1 - k); a = -Math.PI / 2;
            if (age === 35) { sound(SoundID.Item70, x, y, 0.6, -0.3, 0); for (let i = 0; i < 10; i++) dust(x, y - 20, i % 2 ? 75 : 228, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.4); }
        }
        const o = orders.get(proj.whoAmI);
        if (o && age >= 36) {
            const tau = now() - o.t0 - o.delay, L = this.blade();
            const aim = Math.atan2(o.uy, o.ux);
            const px = o.x - o.ux * L * 0.55, py = o.y - o.uy * L * 0.55;      // pivot: the blade passes over the cursor
            const a0 = aim - 1.75 * o.sd, a1 = aim + 1.75 * o.sd;
            if (tau >= 0 && tau < T_TRAVEL) {
                const k = ease(tau / T_TRAVEL), s = this.last(proj) ?? idle;
                x = s.x + (px - s.x) * k; y = s.y + (py - s.y) * k; a = s.a + wrap(a0 - s.a) * k;
                if (tau === 0) sound(SoundID.Item8, x, y, 0.5, -0.5, 0);
            } else if (tau >= T_TRAVEL && tau < T_TRAVEL + T_SWING) {
                const k = ease((tau - T_TRAVEL) / T_SWING);
                x = px; y = py; a = a0 + (a1 - a0) * k;
                if (tau === T_TRAVEL) sound(SoundID.Item71, px, py, 0.9, -0.55, 0);
                const tip = { X: x + Math.cos(a) * L, Y: y + Math.sin(a) * L };
                let set = swordHits.get(proj.whoAmI);
                if (!set) { set = new Set(); swordHits.set(proj.whoAmI, set); }
                strikeLine(proj, [{ X: x, Y: y }, tip], 18 * SWORD_SCALE, proj.damage, 6, set, (npc) => {
                    for (let i = 0; i < 8; i++) dust(npc.Center.X, npc.Center.Y, i % 2 ? 75 : 228, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.4);
                    sound(SoundID.Item70, npc.Center.X, npc.Center.Y, 0.5, 0.1, 0);
                });
                if (Rand.Next(0, 2) === 0) { const u = Rand.NextFloat(0.3, 1); dust(x + Math.cos(a) * L * u, y + Math.sin(a) * L * u, 75, 0, 0, 1.3); }
            } else if (tau >= T_TRAVEL + T_SWING && tau < T_TRAVEL + T_SWING + T_HOLD) {
                x = px; y = py; a = a1;
                if (tau === T_TRAVEL + T_SWING && o.explode) {
                    spawnFX(proj, 'HolyCurseBlastFX', o.x, o.y, 0, o.big ? 2.1 : 1.1, proj.damage * (o.big ? 2.2 : 0.8));
                    sound(SoundID.Item14, o.x, o.y, o.big ? 1 : 0.6, -0.2, 0);
                    if (o.big) { shake(proj, 9, 18); sound(SoundID.Item122, o.x, o.y, 0.9, -0.3, 0); }
                }
            } else if (tau >= T_TRAVEL + T_SWING + T_HOLD && tau < T_TRAVEL + T_SWING + T_HOLD + T_BACK) {
                const k = ease((tau - T_TRAVEL - T_SWING - T_HOLD) / T_BACK);
                x = px + (idle.x - px) * k; y = py + (idle.y - py) * k; a = a1 + wrap(idle.a - a1) * k;
            } else if (tau >= T_TRAVEL + T_SWING + T_HOLD + T_BACK) orders.delete(proj.whoAmI);
            else { const s = this.last(proj); if (s) { x = s.x; y = s.y; a = s.a; } }
        }
        this.moveTo(proj, x, y);
        proj.rotation = a;
        let tr = swordTrail.get(proj.whoAmI);
        if (!tr) { tr = []; swordTrail.set(proj.whoAmI, tr); }
        tr.push({ x, y, a }); if (tr.length > 7) tr.shift();
        const L = this.blade();
        light(x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.5, 0.45, 0.3, 0.6);
        if (Rand.Next(0, 9) === 0) { const u = Rand.NextFloat(0.2, 1); dust(x + Math.cos(a) * L * u, y + Math.sin(a) * L * u, Rand.Next(0, 3) ? 75 : 27, 0, -1, 1); }
        if (proj.timeLeft === 30) sound(SoundID.Item8, x, y, 0.5, 0.3, 0);
    }
    last(proj) { const tr = swordTrail.get(proj.whoAmI); return tr && tr.length ? tr[tr.length - 1] : null; }
    OnKill(proj) {
        swordSets.get(proj.owner)?.delete(proj.whoAmI); orders.delete(proj.whoAmI); swordHits.delete(proj.whoAmI); swordTrail.delete(proj.whoAmI);
        for (let i = 0; i < 16; i++) dust(proj.Center.X, proj.Center.Y, i % 2 ? 75 : 228, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.3);
    }
    PreDraw(proj, lightColor) {
        try {
            const t = this.tex(), age = this.age(proj);
            if (!t) return false;
            const fade = Math.min(1, age / 10) * Math.min(1, proj.timeLeft / 30), fr = Math.floor(age / 5);
            const tr = swordTrail.get(proj.whoAmI) ?? [];
            const swinging = (() => { const o = orders.get(proj.whoAmI); if (!o) return false; const tau = now() - o.t0 - o.delay; return tau >= T_TRAVEL && tau < T_TRAVEL + T_SWING + 4; })();
            for (let i = 0; i < tr.length - 1; i++) {
                const e = tr[i], k = (i + 1) / tr.length;
                drawFrame(t, 4, fr, e.x, e.y, glow(150, 60, 255, (swinging ? 0.5 : 0.18) * k * fade), e.a + Math.PI / 2, SWORD_SCALE, 0.5, GRIP_Y / 96);
            }
            const x = proj.Center.X, y = proj.Center.Y, a = proj.rotation, L = this.blade();
            drawGlow(x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.5, 46, glow(110, 40, 180, 0.35 * fade));
            drawFrame(t, 4, fr, x, y, Color.new(Math.round(255 * fade), Math.round(255 * fade), Math.round(255 * fade), Math.round(255 * fade)), a + Math.PI / 2, SWORD_SCALE, 0.5, GRIP_Y / 96);
            drawFrame(t, 4, fr, x, y, glow(120, 255, 140, 0.25 * fade * (0.7 + 0.3 * Math.sin(age * 0.2))), a + Math.PI / 2, SWORD_SCALE, 0.5, GRIP_Y / 96);
        } catch (e) { }
        return false;
    }
}

// ===================== Sunlight Beam (day heavy) =====================
// ai0 = sun charge (0..1). Spawned at the cursor; falls on the ground under it.
const TELE = 16;
const beams = new Map(); // whoAmI -> { gy, hits }
export class SunlightBeam extends KitProj {
    Size = 10; Life = 200; Friendly = false;
    charge(proj) { return Math.max(0, Math.min(1, proj.ai.get_Item(0))); }
    dur(proj) { return Math.round(36 + 54 * this.charge(proj)); }
    width(proj) { return 30 + 64 * this.charge(proj); }
    Init(proj) {
        const x = proj.Center.X, y = proj.Center.Y;
        let gy = y + 600;
        for (let d = -32; d <= 900; d += 8) {
            try { if (Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'](Vector2.new(x - 2, y + d), 4, 4)) { gy = y + d; break; } } catch (e) { break; }
        }
        beams.set(proj.whoAmI, { gy, hits: new Map() });
        proj.velocity = Vector2.new(0, 0);
        proj.timeLeft = TELE + this.dur(proj) + 16;
        sound(SoundID.Item29, x, gy, 0.8, -0.6, 0);
    }
    Tick(proj, age) {
        const b = beams.get(proj.whoAmI);
        if (!b) return;
        proj.velocity = Vector2.new(0, 0);
        const x = proj.Center.X, c = this.charge(proj), w = this.width(proj), top = b.gy - 1700;
        const on = age >= TELE && age < TELE + this.dur(proj);
        if (age === TELE) {
            spawnFX(proj, 'SunImpactFX', x, b.gy, -Math.PI / 2, 0.9 + 1.1 * c, proj.damage * 1.5);
            shake(proj, 6 + 8 * c, 22);
            sound(SoundID.Item122, x, b.gy, 1, -0.4, 0); sound(SoundID.Item14, x, b.gy, 1, -0.5, 0);
        }
        if (on) {
            strikeLine(proj, [{ X: x, Y: top }, { X: x, Y: b.gy + 10 }], w * 0.55, proj.damage, 3, b.hits, null, 8);
            for (let yy = b.gy; yy > b.gy - 900; yy -= 90) light(x, yy, 1.2, 0.9, 0.4);
            if (Main.netMode !== 2) for (let i = 0; i < 3; i++) dust(x + Rand.NextFloat(-w, w) * 0.6, b.gy - Rand.NextFloat(0, 260), Rand.Next(0, 2) ? 228 : 6, Rand.NextFloat(-1, 1), Rand.NextFloat(-6, -2), 1.5);
            if (age % 12 === 0) sound(SoundID.Item34, x, b.gy, 0.5, -0.3, 0);
        }
    }
    OnKill(proj) { beams.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const b = beams.get(proj.whoAmI);
            if (!b) return false;
            const age = this.age(proj), x = proj.Center.X, c = this.charge(proj), w = this.width(proj), dur = this.dur(proj);
            const tex = fxTexture('SunBeam'), orb = fxTexture('SunOrb');
            const top = Math.max(b.gy - 1700, Main.screenPosition.Y - 200);
            let k, width;
            if (age < TELE) { k = age / TELE * 0.5; width = w * 0.18; }
            else if (age < TELE + dur) { k = 1; width = w * (1 + 0.06 * Math.sin(age * 0.6)) * Math.min(1, (age - TELE) / 4 + 0.3); }
            else { const f = 1 - (age - TELE - dur) / 16; k = f; width = w * f; }
            if (tex && width > 1) {
                const s = width * 2.4 / tex.Width, segH = tex.Height / 6 * s;
                if (segH >= 60) for (let yy = top; yy < b.gy; yy += segH - 1) drawFrame(tex, 6, Math.floor(age / 2), x, yy, glow(255, 255, 255, k), 0, s, 0.5, 0);
                else drawFX(tex, x, top, glow(255, 255, 255, k), 0, tex.Width / 2, 0, s, (b.gy - top) / tex.Height);   // thin warning line
            }
            drawGlow(x, b.gy, width * 1.6, glow(255, 170, 60, 0.6 * k));
            // the sun gathering in the sky above the beam
            const sy = Math.max(Main.screenPosition.Y + 60, b.gy - 1500);
            if (orb) drawFrame(orb, 6, Math.floor(age / 4), x, sy, glow(255, 255, 255, Math.min(1, age / 8) * (age < TELE + dur ? 1 : k)), age * 0.02, 1.2 + 1.6 * c);
        } catch (e) { }
        return false;
    }
}

// ===================== Twilight Crescent (night wide) =====================
// ai0 = scale. Flies along its velocity, piercing; once per enemy.
const crescentHits = new Map(), crescentTrail = new Map();
export class TwilightCrescent extends KitProj {
    Size = 20; Life = 48; Friendly = false;
    Init(proj) { crescentHits.set(proj.whoAmI, new Set()); crescentTrail.set(proj.whoAmI, []); proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X); }
    Tick(proj, age) {
        const s = proj.ai.get_Item(0) || 1, a = proj.rotation, x = proj.Center.X, y = proj.Center.Y;
        if (age > 8) this.setVel(proj, proj.velocity.X * 0.975, proj.velocity.Y * 0.975);
        const tr = crescentTrail.get(proj.whoAmI) ?? [];
        tr.push({ x, y }); if (tr.length > 6) tr.shift(); crescentTrail.set(proj.whoAmI, tr);
        // the hit line runs along the crescent's arc
        const pts = [];
        for (let i = -2; i <= 2; i++) {
            const ang = i * 0.5, R = 38 * s, lx = (-14 + Math.cos(ang) * R) * 1, ly = Math.sin(ang) * R;
            pts.push({ X: x + Math.cos(a) * lx - Math.sin(a) * ly, Y: y + Math.sin(a) * lx + Math.cos(a) * ly });
        }
        strikeLine(proj, pts, 10 * s, proj.damage, 4, crescentHits.get(proj.whoAmI), (npc) => {
            sound(SoundID.Item71, npc.Center.X, npc.Center.Y, 0.5, 0.4, 0.1);
            for (let i = 0; i < 6; i++) dust(npc.Center.X, npc.Center.Y, i % 2 ? 27 : 62, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.4);
            try { npc.AddBuff(Terraria.ID.BuffID.ShadowFlame, 240, false); } catch (e) { }
        });
        light(x, y, 0.35, 0.25, 0.7);
        if (Rand.Next(0, 2) === 0) { const p = pts[Rand.Next(0, 5)]; dust(p.X, p.Y, Rand.Next(0, 3) ? 27 : 15, -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, 1.2); }
    }
    OnKill(proj) { crescentHits.delete(proj.whoAmI); crescentTrail.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const t = this.tex(), age = this.age(proj), s = proj.ai.get_Item(0) || 1;
            const fade = Math.min(1, age / 3) * Math.min(1, proj.timeLeft / 10);
            const tr = crescentTrail.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) drawFrame(t, 4, Math.floor(age / 3) + i, tr[i].x, tr[i].y, glow(120, 90, 255, 0.35 * fade * (i + 1) / tr.length), proj.rotation, s);
            drawFrame(t, 4, Math.floor(age / 3), proj.Center.X, proj.Center.Y, glow(255, 255, 255, fade), proj.rotation, s);
            drawFrame(t, 4, Math.floor(age / 3), proj.Center.X, proj.Center.Y, glow(160, 200, 255, 0.5 * fade), proj.rotation, s * 1.05);
        } catch (e) { }
        return false;
    }
}

// ===================== Moonlit Massacre (night heavy) =====================
// ai0 = moon charge (0..1). A storm of Shade Rends over every enemy on screen, then a giant X on the cursor.
const storms = new Map();
export class ShadeStorm extends KitProj {
    Size = 10; Life = 200; Friendly = false;
    count(proj) { return Math.round(10 + 22 * Math.max(0, Math.min(1, proj.ai.get_Item(0)))); }
    Init(proj) {
        const player = this.owner(proj), c = player.MountedCenter, list = [];
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (n && n.active && n.life > 0 && !n.dontTakeDamage && n.lifeMax > 5 && Math.abs(n.Center.X - c.X) < 1100 && Math.abs(n.Center.Y - c.Y) < 700) list.push(i);
        }
        storms.set(proj.whoAmI, { list, n: 0 });
        proj.velocity = Vector2.new(0, 0);
        proj.timeLeft = this.count(proj) * 2 + 40;
        sound(SoundID.Item117, c.X, c.Y, 0.8, -0.5, 0);
    }
    Tick(proj, age) {
        const st = storms.get(proj.whoAmI);
        if (!st) return;
        proj.velocity = Vector2.new(0, 0);
        const N = this.count(proj), x = proj.Center.X, y = proj.Center.Y, ch = Math.max(0, Math.min(1, proj.ai.get_Item(0)));
        if (age % 2 === 0 && st.n < N) {
            let tx = x + Rand.NextFloat(-170, 170), ty = y + Rand.NextFloat(-120, 120);
            const alive = st.list.filter(i => { const n = Main.npc[i]; return n && n.active && n.life > 0; });
            if (alive.length && st.n % 3 !== 2) { const n = Main.npc[alive[st.n % alive.length]]; tx = n.Center.X + Rand.NextFloat(-18, 18); ty = n.Center.Y + Rand.NextFloat(-18, 18); }
            spawnFX(proj, 'ShadeRendFX', tx, ty, Rand.NextFloat(0, TAU), 1.1 + 0.7 * ch + Rand.NextFloat(0, 0.3), proj.damage, Rand.Next(0, 2) === 0);
            if (st.n % 4 === 0) sound(SoundID.Item71, tx, ty, 0.6, Rand.NextFloat(-0.2, 0.5), 0);
            st.n++;
        }
        if (age === N * 2 + 8) {
            const base = Rand.NextFloat(0, Math.PI);
            spawnFX(proj, 'ShadeRendFX', x, y, base + 0.78, 2.6 + ch, proj.damage * 3);
            spawnFX(proj, 'ShadeRendFX', x, y, base - 0.78, 2.6 + ch, proj.damage * 3, true);
            shake(proj, 7 + 6 * ch, 18);
            sound(SoundID.Item122, x, y, 0.9, -0.5, 0); sound(SoundID.Item71, x, y, 1, -0.6, 0);
        }
        light(x, y, 0.3, 0.3, 0.8);
    }
    OnKill(proj) { storms.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const age = this.age(proj), life = age + proj.timeLeft, k = Math.min(1, age / 10) * Math.min(1, proj.timeLeft / 14);
            // the night closes in: darken the screen and hang the moon over the storm
            if (proj.owner === Main.myPlayer) {
                const px = fxTexture('Glow');
                if (px) drawFX(px, Main.screenPosition.X + Main.screenWidth / 2, Main.screenPosition.Y + Main.screenHeight / 2, Color.new(0, 0, 10, Math.round(110 * k)), 0, px.Width / 2, px.Height / 2, Main.screenWidth * 3 / px.Width, Main.screenHeight * 3 / px.Height);
            }
            const moon = fxTexture('MoonOrb'), ch = Math.max(0, Math.min(1, proj.ai.get_Item(0)));
            if (moon) drawFrame(moon, 6, Math.floor(age / 4), proj.Center.X, Math.max(Main.screenPosition.Y + 90, proj.Center.Y - 420), glow(255, 255, 255, k), 0, 1.6 + 1.4 * ch);
            if (moon && age > this.count(proj) * 2 + 6) drawFrame(moon, 6, Math.floor(age / 4), proj.Center.X, proj.Center.Y, glow(200, 210, 255, k * 0.8), 0, 2.5 + ch);
        } catch (e) { }
        return false;
    }
}

export const TERRA_SIDE_PROJECTILES = [CursedHolySword, SunlightBeam, TwilightCrescent, ShadeStorm];
