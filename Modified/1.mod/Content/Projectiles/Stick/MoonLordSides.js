import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ModTexture } from './../../../TL/ModTexture.js';
import { KitProj, dust, light, sound, buff, strikeLine, strikeCircle, spawnFX, spawnVanilla, now } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, drawFlare, fxTexture, glow, shake } from './../../Sticks/StickFX.js';
import { drawLine } from './../../Sticks/StickMoves.js';
import { bounceOffTiles, solidAt } from './../../Sticks/StickPhysics.js';
import { nearestTo } from './../../Sticks/StickTarget.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const TAU = Math.PI * 2;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

/**
 * Side projectiles of the Moon Lord sticks and the Zenith Stick (turn 14). All hit manually.
 *   NyanComet      - Purrfect (Meowmere) Stick heavy: a giant rainbow cat that bounces off walls, bursting into cats.
 *   WrathComet     - Heavenwrath (Star Wrath) Stick heavy: a huge star falling from the sky onto the cursor.
 *   TerrarianYoyo  - Worldspinner (Terrarian) Stick heavy: the stick thrown out like a yoyo, spinning at the cursor.
 *   ZenithPhantom  - Pinnacle (Zenith) Stick: spectral copies of the sticks it was forged from, looping out to the cursor.
 */
export function hsv(h, s = 0.7, v = 1) {
    h = ((h % 1) + 1) % 1;
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}
// a coloured (rainbow-capable) dust
export function tintDust(x, y, type, vx, vy, rgb, scale = 1) {
    if (Main.netMode === 2) return null;
    try {
        const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), type, Vector2.new(vx, vy), 0, Color.new(rgb[0], rgb[1], rgb[2], 255), scale);
        d.noGravity = true;
        return d;
    } catch (e) { return null; }
}
function countOwned(name, owner) {
    let type = -1;
    try { type = ModProjectile.getTypeByName(name); } catch (e) { return 0; }
    let n = 0;
    for (let i = 0; i < Main.maxProjectiles; i++) {
        const p = Main.projectile[i];
        if (p && p.active && p.type === type && p.owner === owner) n++;
    }
    return n;
}
function trailPush(map, proj, max, extra = {}) {
    let h = map.get(proj.whoAmI);
    if (!h) { h = []; map.set(proj.whoAmI, h); }
    h.unshift(Object.assign({ x: proj.Center.X, y: proj.Center.Y }, extra));
    if (h.length > max) h.length = max;
    return h;
}

// ===================== Nyan Comet (Meowmere Stick) =====================
const nyanHits = new Map(), nyanTrail = new Map();
// ai0 = bounces left
export class NyanComet extends KitProj {
    Size = 34; Life = 170; Friendly = false;
    Init(proj) { nyanHits.set(proj.whoAmI, new Map()); nyanTrail.delete(proj.whoAmI); proj.ai.set_Item(0, 4); }
    Tick(proj, age) {
        const x = proj.Center.X, y = proj.Center.Y, h = (age * 0.02) % 1, rgb = hsv(h);
        light(x, y, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
        trailPush(nyanTrail, proj, 16);
        if (age % 2 === 0) tintDust(x - proj.velocity.X * 2, y - proj.velocity.Y * 2, 267, -proj.velocity.X * 0.2, -proj.velocity.Y * 0.2, hsv(Rand.NextFloat(0, 1)), 1.3);
        const set = nyanHits.get(proj.whoAmI) ?? new Map();
        nyanHits.set(proj.whoAmI, set);
        strikeCircle(proj, x, y, 26, proj.damage, 7, set, (npc) => {
            sound(SoundID.Item57, npc.Center.X, npc.Center.Y, 0.6, 0.3, 0.2);
            for (let i = 0; i < 8; i++) tintDust(npc.Center.X, npc.Center.Y, 267, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), hsv(i / 8), 1.4);
        }, 12);
        const b = age > 4 ? bounceOffTiles(proj, 0.95) : { x: false, y: false };
        if (b.x || b.y) {
            const left = proj.ai.get_Item(0) - 1;
            proj.ai.set_Item(0, left);
            this.burst(proj, left <= 0 ? 1.7 : 1, left <= 0);
            if (left <= 0) { proj.Kill(); return; }
        }
        if (age >= this.Life - 2) { this.burst(proj, 1.7, true); proj.Kill(); }
    }
    burst(proj, s, last) {
        const x = proj.Center.X, y = proj.Center.Y;
        sound(SoundID.Item57, x, y, 1, last ? -0.2 : 0.2, 0);
        spawnFX(proj, 'RainbowBurstFX', x, y, 0, s, proj.damage * (last ? 1.2 : 0.5));
        const n = last ? 6 : 3;
        for (let i = 0; i < n; i++) {
            const a = Rand.NextFloat(0, TAU);
            spawnVanilla(proj, ProjectileID.Meowmere, x, y, Math.cos(a) * 9, Math.sin(a) * 9 - 2, proj.damage * 0.3, 3);
        }
        if (last) shake(proj, 3, 10);
    }
    OnKill(proj) { nyanHits.delete(proj.whoAmI); nyanTrail.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const band = fxTexture('RainbowBand'), h = nyanTrail.get(proj.whoAmI);
            if (band && h) for (let i = 0; i + 1 < h.length; i++) {
                const a = h[i], b = h[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len < 0.5) continue;
                const k = 1 - i / h.length, wob = Math.sin((now() + i * 3) * 0.6) * 0.06;
                drawFX(band, a.x, a.y, Color.new(Math.round(255 * k), Math.round(255 * k), Math.round(255 * k), Math.round(255 * k)), Math.atan2(b.y - a.y, b.x - a.x),
                    0, band.Height / 2, (len + 1) / band.Width, 1.0 + wob);
            }
            const t = this.tex();
            if (!t) return false;
            const fh = t.Height / 2, fr = Math.floor(now() / 6) % 2, vx = proj.velocity.X, vy = proj.velocity.Y, left = vx < 0;
            const rot = left ? Math.atan2(-vy, -vx) : Math.atan2(vy, vx);
            EntitySpriteDraw(t, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, fr * fh, t.Width, fh),
                Color.White, rot * 0.5, Vector2.new(t.Width / 2, fh / 2), 1.15, left ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0);
        } catch (e) { }
        return false;
    }
}

// ===================== Wrath Comet (Star Wrath Stick) =====================
const cometHits = new Map(), cometTrail = new Map();
// ai0 = the Y it explodes at (the cursor's height)
export class WrathComet extends KitProj {
    Size = 30; Life = 120; Friendly = false; Updates = 1;
    Init(proj) { cometHits.set(proj.whoAmI, new Set()); cometTrail.delete(proj.whoAmI); sound(SoundID.Item9, proj.Center.X, proj.Center.Y, 1, -0.5, 0); }
    Tick(proj, age) {
        const x = proj.Center.X, y = proj.Center.Y, ty = proj.ai.get_Item(0);
        proj.rotation += 0.15;
        light(x, y, 1, 0.45, 0.8);
        trailPush(cometTrail, proj, 22);
        if (age % 2 === 0) dust(x + Rand.NextFloat(-10, 10), y + Rand.NextFloat(-10, 10), Rand.Next(0, 2) ? 58 : 242, -proj.velocity.X * 0.2, -proj.velocity.Y * 0.2, 1.5);
        const set = cometHits.get(proj.whoAmI) ?? new Set();
        cometHits.set(proj.whoAmI, set);
        strikeCircle(proj, x, y, 30, Math.round(proj.damage * 0.4), 6, set);
        if (y >= ty || (y >= ty - 200 && solidAt(x - 8, y - 8, 16, 16)) || age >= this.Life - 2) {
            this.explode(proj);
            proj.Kill();
        }
    }
    explode(proj) {
        const x = proj.Center.X, y = proj.Center.Y;
        sound(SoundID.Item14, x, y, 1, -0.3, 0);
        sound(SoundID.Item105, x, y, 0.9, -0.2, 0);
        spawnFX(proj, 'StarImpactFX', x, y, 0, 1.8, proj.damage);
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; dust(x, y, i % 2 ? 58 : 57, Math.cos(a) * 7, Math.sin(a) * 7, 1.7); }
        // a ring of falling shards from the burst
        for (let i = 0; i < 5; i++) {
            const a = -Math.PI / 2 + (i - 2) * 0.45;
            spawnVanilla(proj, ProjectileID.StarWrath, x, y - 10, Math.cos(a) * 10, Math.sin(a) * 10, proj.damage * 0.2, 3, 0, y + 400);
        }
        shake(proj, 5, 14);
    }
    OnKill(proj) { cometHits.delete(proj.whoAmI); cometTrail.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const h = cometTrail.get(proj.whoAmI);
            if (h) for (let i = h.length - 1; i >= 0; i--) {
                const k = 1 - i / h.length;
                drawGlow(h[i].x, h[i].y, 22 * k + 4, glow(255, 90 + 80 * k, 200, 0.35 * k));
            }
            drawGlow(proj.Center.X, proj.Center.Y, 40, glow(255, 120, 220, 0.6));
            drawFlare(proj.Center.X, proj.Center.Y, 1.6, glow(255, 220, 250, 0.9), now() * 0.05);
            this.drawSelf(proj, Color.White, proj.rotation, 1.4);
        } catch (e) { }
        return false;
    }
}

// ===================== Terrarian yoyo (Terrarian Stick) =====================
export const YOYO_LIFE = 130, YOYO_RANGE = 360;
const yoyoHits = new Map(), yoyoState = new Map();
export function yoyoOut(owner) { return countOwned('TerrarianYoyo', owner) > 0; }
// ai0 = beam damage
export class TerrarianYoyo extends KitProj {
    Size = 28; Life = YOYO_LIFE + 120; Friendly = false;
    Init(proj) { yoyoHits.set(proj.whoAmI, new Map()); yoyoState.set(proj.whoAmI, { back: false }); sound(SoundID.Item1, proj.Center.X, proj.Center.Y, 1, -0.2, 0); }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const st = yoyoState.get(proj.whoAmI) ?? { back: false };
        yoyoState.set(proj.whoAmI, st);
        const c = player.MountedCenter, x = proj.Center.X, y = proj.Center.Y;
        proj.rotation += st.back ? 0.35 : 0.55;
        light(x, y, 0.2, 0.9, 0.5);
        if (age >= YOYO_LIFE) st.back = true;
        if (st.back) {
            const dx = c.X - x, dy = c.Y - y, d = Math.hypot(dx, dy) || 1;
            this.setVel(proj, dx / d * Math.min(22, d), dy / d * Math.min(22, d));
            if (d < 24) { proj.Kill(); return; }
        } else if (proj.owner === Main.myPlayer) {
            // follows the cursor, held on a string of YOYO_RANGE
            let mx = Main.MouseWorld.X, my = Main.MouseWorld.Y;
            const ex = mx - c.X, ey = my - c.Y, ed = Math.hypot(ex, ey);
            if (ed > YOYO_RANGE) { mx = c.X + ex / ed * YOYO_RANGE; my = c.Y + ey / ed * YOYO_RANGE; }
            const vx = proj.velocity.X + ((mx - x) * 0.18 - proj.velocity.X) * 0.35, vy = proj.velocity.Y + ((my - y) * 0.18 - proj.velocity.Y) * 0.35;
            const sp = Math.hypot(vx, vy), cap = 18;
            this.setVel(proj, sp > cap ? vx / sp * cap : vx, sp > cap ? vy / sp * cap : vy);
            if (age % 8 === 0) proj.netUpdate = true;
        }
        if (Rand.Next(0, 2) === 0) { const a = Rand.NextFloat(0, TAU); dust(x + Math.cos(a) * 16, y + Math.sin(a) * 16, Rand.Next(0, 2) ? 107 : 110, -Math.sin(a) * 3, Math.cos(a) * 3, 1.1); }
        if (st.back) return;
        const set = yoyoHits.get(proj.whoAmI) ?? new Map();
        yoyoHits.set(proj.whoAmI, set);
        strikeCircle(proj, x, y, 34, proj.damage, 3, set, (npc) => {
            if (Rand.Next(0, 3) === 0) spawnFX(proj, 'TerraBurstFX', npc.Center.X, npc.Center.Y, 0, 0.7);
            sound(SoundID.NPCHit4, npc.Center.X, npc.Center.Y, 0.3, 0.4, 0);
        }, 8);
        if (age % 20 === 10) {
            const n = nearestTo(x, y, 480);
            const a = n ? Math.atan2(n.Center.Y - y, n.Center.X - x) : Rand.NextFloat(0, TAU);
            spawnVanilla(proj, ProjectileID.TerrarianBeam, x, y, Math.cos(a) * 10, Math.sin(a) * 10, proj.ai.get_Item(0) || proj.damage, 3);
            sound(SoundID.Item9, x, y, 0.5, 0.3, 0);
        }
    }
    OnKill(proj) { yoyoHits.delete(proj.whoAmI); yoyoState.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const player = this.owner(proj), hand = player.MountedCenter, x = proj.Center.X, y = proj.Center.Y;
            drawLine(hand.X + player.direction * 8, hand.Y - 4, x, y, glow(200, 255, 220, 0.6), 0.12);
            drawGlow(x, y, 30, glow(60, 255, 140, 0.45));
            const ring = fxTexture('Ring');
            if (ring) drawFX(ring, x, y, glow(120, 255, 180, 0.4), proj.rotation * 0.5, ring.Width / 2, ring.Height / 2, 0.36, 0.36);
            this.drawSelf(proj, Color.White, proj.rotation, 1.15);
        } catch (e) { }
        return false;
    }
}

// ===================== Zenith phantoms =====================
// The sticks the Zenith Stick is forged from: [item name, trail colour, on-hit debuff or null]
export const ZENITH_PARTS = [
    ['WoodenStick', [200, 150, 90], null],
    ['EnchantedStick', [110, 170, 255], null],
    ['StarryStick', [255, 220, 90], null],
    ['BeeStick', [255, 190, 40], [BuffID.Poisoned, 240]],
    ['PlanteraStick', [240, 90, 170], [BuffID.Poisoned, 300]],
    ['PumpkinStick', [255, 140, 30], [BuffID.OnFire3, 240]],
    ['MartianStick', [90, 220, 255], [BuffID.Electrified, 180]],
    ['TerraStick', [90, 255, 120], null],
    ['MeowmereStick', [255, 150, 230], null],
    ['StarWrathStick', [255, 80, 170], null],
];
const itemTex = {};
function partTexture(name) {
    if (!(name in itemTex)) {
        try { const t = new ModTexture('Textures/Items/Weapons/Stick/' + name); itemTex[name] = t.exists ? t.texture : null; }
        catch (e) { itemTex[name] = null; }
    }
    return itemTex[name];
}
const phantoms = new Map();   // whoAmI -> { dx, dy, side, wide, dur, hist: [] }
const phantomHits = new Map();
export const PHANTOM_SCALE = 1.3;
// velocity = (cursor - player) / 60, ai0 = part index, ai1 = side (0 / 1), ai2 = loop width (0..1 x distance)
export class ZenithPhantom extends KitProj {
    Size = 20; Life = 90; Friendly = false;
    Init(proj) {
        const v = proj.velocity, dx = v.X * 60, dy = v.Y * 60, D = Math.hypot(dx, dy) || 1;
        const dur = Math.round(Math.max(26, Math.min(52, 22 + D / 26)));
        phantoms.set(proj.whoAmI, { dx, dy, D, side: this.mode(proj) ? -1 : 1, wide: proj.ai.get_Item(2) || 0.3, dur, hist: [] });
        phantomHits.set(proj.whoAmI, new Map());
        proj.timeLeft = dur + 2;
    }
    part(proj) { return ZENITH_PARTS[Math.max(0, Math.min(ZENITH_PARTS.length - 1, Math.round(proj.ai.get_Item(0))))]; }
    pathAt(ph, c, s) {
        const th = s * TAU, ux = ph.dx / ph.D, uy = ph.dy / ph.D;
        const f = ph.D * (1 - Math.cos(th)) / 2, w = ph.D * ph.wide * Math.sin(th) * ph.side;
        return { X: c.X + ux * f - uy * w, Y: c.Y + uy * f + ux * w };
    }
    Tick(proj, age) {
        const ph = phantoms.get(proj.whoAmI), player = this.owner(proj);
        if (!ph || !player || !player.active || player.dead) { proj.Kill(); return; }
        const c = player.MountedCenter, s = Math.min(1, age / ph.dur);
        const p = this.pathAt(ph, c, s), q = this.pathAt(ph, c, Math.min(1, s + 0.02));
        const a = Math.atan2(q.Y - p.Y, q.X - p.X);
        this.moveTo(proj, p.X, p.Y);
        this.setVel(proj, 0, 0);   // placed on its loop every tick
        proj.rotation = a;
        ph.hist.unshift({ x: p.X, y: p.Y, a });
        if (ph.hist.length > 7) ph.hist.length = 7;
        const part = this.part(proj), col = part[1];
        light(p.X, p.Y, col[0] / 400, col[1] / 400, col[2] / 400);
        if (Rand.Next(0, 3) === 0) tintDust(p.X, p.Y, 267, 0, 0, col, 0.9);
        const L = 64 * PHANTOM_SCALE / 2, ca = Math.cos(a), sa = Math.sin(a);
        const set = phantomHits.get(proj.whoAmI) ?? new Map();
        phantomHits.set(proj.whoAmI, set);
        strikeLine(proj, [{ X: p.X - ca * L, Y: p.Y - sa * L }, { X: p.X + ca * L, Y: p.Y + sa * L }], 13, proj.damage, 4, set, (npc) => {
            if (part[2]) buff(npc, part[2][0], part[2][1]);
            for (let i = 0; i < 5; i++) tintDust(npc.Center.X, npc.Center.Y, 267, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), col, 1.3);
        }, Math.max(8, Math.round(ph.dur * 0.4)));
        if (age >= ph.dur) proj.Kill();
    }
    OnKill(proj) { phantoms.delete(proj.whoAmI); phantomHits.delete(proj.whoAmI); }
    PreDraw(proj, lightColor) {
        try {
            const ph = phantoms.get(proj.whoAmI);
            if (!ph || !ph.hist.length) return false;
            const part = this.part(proj), col = part[1], t = partTexture(part[0]);
            if (!t) return false;
            const o = Vector2.new(t.Width / 2, t.Height / 2), sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            for (let i = ph.hist.length - 1; i >= 1; i--) {
                const h = ph.hist[i], k = (1 - i / ph.hist.length) * 0.55;
                EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), glow(col[0], col[1], col[2], k), h.a + Math.PI / 4, o, PHANTOM_SCALE, Effects.SpriteEffects.None, 0);
            }
            const h = ph.hist[0];
            drawGlow(h.x, h.y, 34, glow(col[0], col[1], col[2], 0.3));
            EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), Color.new(225, 225, 225, 200), h.a + Math.PI / 4, o, PHANTOM_SCALE, Effects.SpriteEffects.None, 0);
            EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), glow(col[0], col[1], col[2], 0.35), h.a + Math.PI / 4, o, PHANTOM_SCALE * 1.06, Effects.SpriteEffects.None, 0);
        } catch (e) { }
        return false;
    }
}

export const MOONLORD_PROJECTILES = [NyanComet, WrathComet, TerrarianYoyo, ZenithPhantom];
