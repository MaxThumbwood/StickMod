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

// ===================== Pinnacle Stick — Sovereign Continuum Relics =====================
// Every one of the 10 forged sticks carries a real elemental / debuff / projectile power!
// [item name, trail rgb, on-hit debuff or null, proc tag]
export const ZENITH_PARTS = [
    ['WoodenStick',    [215, 160, 96],  null,                        'impact'],
    ['EnchantedStick', [110, 185, 255], null,                        'beam'],
    ['StarryStick',    [255, 225, 95],  null,                        'star'],
    ['BeeStick',       [255, 198, 45],  [BuffID.Venom, 240],         'venom'],
    ['PlanteraStick',  [245, 92, 178],  [BuffID.Ichor, 240],         'ichor'],
    ['PumpkinStick',   [255, 145, 36],  [BuffID.OnFire3, 240],       'blaze'],
    ['MartianStick',   [90, 232, 255],  [BuffID.Electrified, 240],   'tesla'],
    ['TerraStick',     [90, 255, 130],  null,                        'terra'],
    ['MeowmereStick',  [255, 150, 235], null,                        'prism'],
    ['StarWrathStick', [255, 86, 175],  [BuffID.Daybreak, 240],      'cosmos'],
];
const itemTex = {};
export function partTexture(name) {
    if (!(name in itemTex)) {
        try { const t = new ModTexture('Textures/Items/Weapons/Stick/' + name); itemTex[name] = t.exists ? t.texture : null; }
        catch (_) { itemTex[name] = null; }
    }
    return itemTex[name];
}
const phantoms = new Map();
const phantomHits = new Map();
export const PHANTOM_SCALE = 1.42;

function triggerPartProc(proj, part, npc) {
    if (part[2]) buff(npc, part[2][0], part[2][1]);
    if (proj.owner !== Main.myPlayer) return;
    const tag = part[3], cx = npc.Center.X, cy = npc.Center.Y;
    if (tag === 'impact') {
        strikeCircle(proj, cx, cy, 88, Math.round(proj.damage * 0.45), 6, new Set([npc.whoAmI]), null, 0, true);
    } else if (tag === 'tesla') {
        const next = nearestTo(cx, cy, 320, new Set([npc.whoAmI]));
        if (next) strikeLine(proj, [{ X: cx, Y: cy }, { X: next.Center.X, Y: next.Center.Y }], 18, Math.round(proj.damage * 0.55), 3, new Set(), null, 0, true);
    } else if (tag === 'star' && Rand.Next(0, 2) === 0) {
        spawnVanilla(proj, ProjectileID.StarWrath, cx + Rand.NextFloat(-120, 120), cy - 420, Rand.NextFloat(-2, 2), 20, Math.round(proj.damage * 0.48), 3, 0, cy);
    }
}

// Original Continuum Manifestations (NOT vanilla Zenith boomerang loops!):
//  ai1 = 0 -> Dimensional Cross-Cut Rift Slash: materializes at target (tx, ty) and slices cleanly along angle ai2!
//  ai1 = 1 -> Sovereign Inward Impale Spear: materializes on a ring (radius 185px) around (tx, ty) at angle ai2, pauses with glint, then IMPALES inward through center!
//  ai1 = 2 -> Hovering Astral Gateway Totem: floats at (tx, ty) for 130 ticks, locking onto foes within 760px & firing prismatic Continuum Rail-Beams through walls!
export class ZenithPhantom extends KitProj {
    Size = 24; Life = 140; Friendly = false;
    Init(proj) {
        const mode = Math.round(proj.ai.get_Item(1));
        const ang = Number(proj.ai.get_Item(2)) || 0;
        const tx = proj.Center.X, ty = proj.Center.Y;
        const dur = mode === 2 ? 130 : (mode === 1 ? 30 : 20);
        phantoms.set(proj.whoAmI, {
            mode, ang, tx, ty, dur,
            hist: [],
            beamEnd: null,
            beamTicks: 0,
        });
        phantomHits.set(proj.whoAmI, new Map());
        proj.timeLeft = dur + 2;
        this.setVel(proj, 0, 0);
    }
    part(proj) { return ZENITH_PARTS[Math.max(0, Math.min(ZENITH_PARTS.length - 1, Math.round(proj.ai.get_Item(0))))]; }
    Tick(proj, age) {
        const ph = phantoms.get(proj.whoAmI), player = this.owner(proj);
        if (!ph || !player || !player.active || player.dead) { proj.Kill(); return; }
        const part = this.part(proj), col = part[1];
        const set = phantomHits.get(proj.whoAmI) ?? new Map();
        phantomHits.set(proj.whoAmI, set);

        if (ph.mode === 0) {
            // Mode 0: Dimensional Cross-Cut Rift Slash straight across (tx, ty)!
            const s = Math.min(1, age / ph.dur);
            const ease = 1 - Math.pow(1 - s, 3);
            const sweep = -125 + ease * 250;
            const px = ph.tx + Math.cos(ph.ang) * sweep;
            const py = ph.ty + Math.sin(ph.ang) * sweep;
            this.moveTo(proj, px, py);
            proj.rotation = ph.ang;
            ph.hist.unshift({ x: px, y: py, a: ph.ang });
            if (ph.hist.length > 8) ph.hist.length = 8;
            light(px, py, col[0] / 320, col[1] / 320, col[2] / 320);
            if (age % 2 === 0) tintDust(px, py, 267, 0, 0, col, 1.15);
            const L = 74 * PHANTOM_SCALE * 0.5, ca = Math.cos(ph.ang), sa = Math.sin(ph.ang);
            strikeLine(proj, [{ X: px - ca * L, Y: py - sa * L }, { X: px + ca * L, Y: py + sa * L }], 22, proj.damage, 5, set, (npc) => {
                triggerPartProc(proj, part, npc);
                for (let i = 0; i < 6; i++) tintDust(npc.Center.X, npc.Center.Y, 267, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), col, 1.35);
            }, 10, true);
        } else if (ph.mode === 1) {
            // Mode 1: Sovereign Inward Impale Spear — hovers on radial ring (0..10t), then rockets INWARD through (tx, ty) (10..30t)!
            const dirIn = ph.ang + Math.PI;
            let dist;
            if (age <= 10) {
                const w = age / 10;
                dist = 180 + w * 26; // dramatic pull-back glint before impale!
            } else {
                const u = Math.min(1, (age - 10) / 14);
                const ease = u * u * (3 - 2 * u);
                dist = 206 - ease * 310; // pierces completely through center to -104px!
            }
            const px = ph.tx + Math.cos(ph.ang) * dist;
            const py = ph.ty + Math.sin(ph.ang) * dist;
            this.moveTo(proj, px, py);
            proj.rotation = dirIn;
            ph.hist.unshift({ x: px, y: py, a: dirIn });
            if (ph.hist.length > 8) ph.hist.length = 8;
            light(px, py, col[0] / 300, col[1] / 300, col[2] / 300);
            if (age > 10) {
                const L = 72 * PHANTOM_SCALE * 0.5, ca = Math.cos(dirIn), sa = Math.sin(dirIn);
                strikeLine(proj, [{ X: px - ca * L, Y: py - sa * L }, { X: px + ca * L, Y: py + sa * L }], 24, proj.damage, 6, set, (npc) => {
                    triggerPartProc(proj, part, npc);
                    for (let i = 0; i < 6; i++) tintDust(npc.Center.X, npc.Center.Y, 267, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), col, 1.35);
                }, 12, true);
            }
        } else if (ph.mode === 2) {
            // Mode 2: Hovering Astral Gateway Totem — orbits slightly & fires piercing Continuum Rail-Beams at foes every 18 ticks!
            const bobY = Math.sin(age * 0.14 + ph.ang) * 8;
            const px = ph.tx, py = ph.ty + bobY;
            this.moveTo(proj, px, py);
            const target = nearestTo(px, py, 760);
            const aim = target ? Math.atan2(target.Center.Y - py, target.Center.X - px) : (ph.ang + age * 0.08);
            proj.rotation = aim;
            ph.hist = [{ x: px, y: py, a: aim }];
            if (ph.beamTicks > 0) ph.beamTicks--;
            light(px, py, col[0] / 280, col[1] / 280, col[2] / 280);
            if (age % 4 === 0) tintDust(px + Rand.NextFloat(-16, 16), py + Rand.NextFloat(-16, 16), 267, 0, -1, col, 1.0);
            if (target && age > 8 && age % 18 === 0 && proj.owner === Main.myPlayer) {
                const ex = target.Center.X + Math.cos(aim) * 140;
                const ey = target.Center.Y + Math.sin(aim) * 140;
                ph.beamEnd = { x: ex, y: ey };
                ph.beamTicks = 10;
                strikeLine(proj, [{ X: px, Y: py }, { X: ex, Y: ey }], 22, proj.damage, 3, new Set(), (npc) => {
                    triggerPartProc(proj, part, npc);
                }, 0, true);
                sound(SoundID.Item122, px, py, 0.42, 0.45, 0.15);
            }
        }
        if (age >= ph.dur) proj.Kill();
    }
    OnKill(proj) { phantoms.delete(proj.whoAmI); phantomHits.delete(proj.whoAmI); }
    PreDraw(proj) {
        try {
            const ph = phantoms.get(proj.whoAmI);
            if (!ph || !ph.hist.length) return false;
            const part = this.part(proj), col = part[1], t = partTexture(part[0]);
            if (!t) return false;
            const o = Vector2.new(t.Width / 2, t.Height / 2), sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const ring = fxTexture('Ring'), body = fxTexture('BeamBody');

            // Gateway Rail-Beam & Halo for Mode 2
            if (ph.mode === 2) {
                const h = ph.hist[0];
                const f = Math.min(1, Number(proj.timeLeft) / 16);
                if (ring) drawFX(ring, h.x, h.y, glow(col[0], col[1], col[2], 0.72 * f), now() * 0.08, ring.Width / 2, ring.Height / 2, 0.42, 0.42);
                if (ph.beamTicks > 0 && ph.beamEnd && body) {
                    const bk = ph.beamTicks / 10;
                    const len = Math.hypot(ph.beamEnd.x - h.x, ph.beamEnd.y - h.y);
                    const ba = Math.atan2(ph.beamEnd.y - h.y, ph.beamEnd.x - h.x);
                    drawFX(body, h.x, h.y, glow(col[0], col[1], col[2], 0.85 * bk), ba, 0, body.Height / 2, len / body.Width, 1.15 * bk);
                    drawFX(body, h.x, h.y, glow(255, 255, 255, 0.95 * bk), ba, 0, body.Height / 2, len / body.Width, 0.36 * bk);
                }
            }

            // Dimensional Slash Rift Glow for Mode 0 / Mode 1
            if ((ph.mode === 0 || ph.mode === 1) && body && ph.hist.length >= 2) {
                const a = ph.hist[ph.hist.length - 1], b = ph.hist[0];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len > 4) {
                    const ra = Math.atan2(b.y - a.y, b.x - a.x);
                    drawFX(body, a.x, a.y, glow(col[0], col[1], col[2], 0.65), ra, 0, body.Height / 2, len / body.Width, 0.9);
                    drawFX(body, a.x, a.y, glow(255, 255, 255, 0.75), ra, 0, body.Height / 2, len / body.Width, 0.28);
                }
            }

            for (let i = ph.hist.length - 1; i >= 1; i--) {
                const h = ph.hist[i], k = (1 - i / ph.hist.length) * 0.58;
                EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), glow(col[0], col[1], col[2], k), h.a + Math.PI / 4, o, PHANTOM_SCALE, Effects.SpriteEffects.None, 0);
            }
            const h = ph.hist[0];
            drawGlow(h.x, h.y, 38, glow(col[0], col[1], col[2], 0.42));
            EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), Color.new(240, 240, 245, 230), h.a + Math.PI / 4, o, PHANTOM_SCALE, Effects.SpriteEffects.None, 0);
            EntitySpriteDraw(t, Vector2.new(h.x - sx, h.y - sy), Rectangle.new(0, 0, t.Width, t.Height), glow(col[0], col[1], col[2], 0.42), h.a + Math.PI / 4, o, PHANTOM_SCALE * 1.08, Effects.SpriteEffects.None, 0);
        } catch (_) { }
        return false;
    }
}

export const MOONLORD_PROJECTILES = [NyanComet, WrathComet, TerrarianYoyo, ZenithPhantom];
