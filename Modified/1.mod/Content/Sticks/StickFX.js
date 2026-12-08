import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { ModProjectile } from './../../TL/ModProjectile.js';

const { Color, Effects, Vector2, Rectangle } = Modules;
const { Main } = Terraria;
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';

// Shared visual helpers (additive glows, smears, sparkles). Everything fails safe.
const textures = {};
let drawBroken = false, sparkleBroken = false, frameBroken = false;
let glowTex = undefined, smearTex = undefined, extra98Tex = undefined;
let stickFlashType = 0, magmaBlastType = 0, stickBurstType = 0;

export function fxTexture(name) {
    if (!(name in textures)) {
        try {
            const t = new ModTexture('Textures/Effects/' + name);
            textures[name] = t.exists ? t.texture : null;
        } catch (e) {
            textures[name] = null;
            tl.log('[Stick] fx texture ' + name + ' failed: ' + e);
        }
    }
    return textures[name];
}

// Additive colour (alpha 0 = additive with premultiplied blending). k scales brightness.
export function glow(r, g, b, k = 1) {
    if (k <= 0) return Color.new(0, 0, 0, 0);
    if (k > 1) k = 1;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), 0);
}

// Draws texture at WORLD position (x,y) with separate X/Y scale.
export function drawFX(tex, x, y, color, rot, ox, oy, sx, sy, flipV = false, flipH = false) {
    if (!tex || drawBroken) return;
    try {
        const sp = Main.screenPosition;
        const se = Effects.SpriteEffects;
        Main.spriteBatch[DRAW_V](
            tex,
            Vector2.new(x - sp.X, y - sp.Y),
            null,
            color,
            rot,
            Vector2.new(ox, oy),
            Vector2.new(sx, sy),
            flipV ? se.FlipVertically : (flipH ? se.FlipHorizontally : se.None),
            0
        );
    } catch (e) {
        drawBroken = true;
        tl.log('[Stick] fx draw failed: ' + e);
    }
}

// Soft round glow of `radius` pixels.
export function drawGlow(x, y, radius, color) {
    if (glowTex === undefined) glowTex = fxTexture('Glow');
    if (glowTex) {
        const w = glowTex.Width, h = glowTex.Height;
        drawFX(glowTex, x, y, color, 0, w * 0.5, h * 0.5, (radius * 2) / w, (radius * 2) / h);
    }
}

// 4-point star flare (vanilla sparkle texture).
export function drawFlare(x, y, size, color, rot = 0) {
    if (extra98Tex === undefined) {
        try { extra98Tex = Terraria.GameContent.TextureAssets.Extra[98].Value || null; } catch (e) { extra98Tex = null; }
    }
    if (!extra98Tex) { drawGlow(x, y, size * 12, color); return; }
    const ox = extra98Tex.Width * 0.5, oy = extra98Tex.Height * 0.5;
    drawFX(extra98Tex, x, y, color, rot, ox, oy, size * 0.5, size);
    drawFX(extra98Tex, x, y, color, rot + Math.PI * 0.5, ox, oy, size * 0.5, size * 1.4);
}

// Vanilla pretty sparkle particle (rendered by the game).
export function sparkle(x, y, color, scale = 1, vx = 0, vy = 0, ttl = 30) {
    if (sparkleBroken) return;
    try {
        const p = Terraria.GameContent.Drawing.ParticleOrchestrator._poolPrettySparkle.RequestParticle();
        p.LocalPosition = Vector2.new(x, y);
        p.Velocity = Vector2.new(vx, vy);
        p.ColorTint = color;
        p.Scale = Vector2.new(scale, scale);
        p.TimeToLive = ttl;
        Main.ParticleSystem_World_OverPlayers.Add(p);
    } catch (e) {
        sparkleBroken = true;
        tl.log('[Stick] sparkles unavailable: ' + e);
    }
}

export function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

/**
 * Swing smear: a fan of glowing bars from the player's centre to the staff ends,
 * stamped between the recorded positions of the last few ticks.
 * hist = [{ ends: [{a, d}] }] oldest -> newest (a = angle, d = distance).
 * layers = [{ color: [r,g,b], width, k }]
 */
export function drawSmear(cx, cy, hist, layers, step = 0.07, maxStamps = 45) {
    if (smearTex === undefined) smearTex = fxTexture('SmearBar');
    const tex = smearTex;
    if (!tex || hist.length < 2) return;
    const n = hist.length;
    const stamps = [];
    for (let i = 1; i < n; i++) {
        const A = hist[i - 1], B = hist[i];
        const ends = Math.min(A.ends.length, B.ends.length);
        for (let e = 0; e < ends; e++) {
            const a0 = A.ends[e].a, d0 = A.ends[e].d;
            const da = wrapAngle(B.ends[e].a - a0), dd = B.ends[e].d - d0;
            const steps = Math.max(1, Math.min(14, Math.ceil(Math.abs(da) / step)));
            for (let s = 0; s < steps; s++) {
                const f = s / steps;
                const age = (n - 1 - (i - 1 + f)) / (n - 1);
                stamps.push({ a: a0 + da * f, d: d0 + dd * f, fade: Math.pow(1 - age, 1.4) });
            }
        }
    }
    const skip = Math.max(1, Math.ceil(stamps.length / maxStamps));
    const W = tex.Width, H = tex.Height, halfH = H * 0.5;
    const sp = Main.screenPosition;
    const screenPos = Vector2.new(cx - sp.X, cy - sp.Y);
    const origin = Vector2.new(0, halfH);
    const seNone = Effects.SpriteEffects.None;
    const sb = Main.spriteBatch;
    if (drawBroken) return;
    try {
        for (let li = 0; li < layers.length; li++) {
            const L = layers[li];
            const c0 = L.color[0], c1 = L.color[1], c2 = L.color[2];
            for (let i = stamps.length - 1; i >= 0; i -= skip) {
                const s = stamps[i];
                if (s.fade < 0.03) continue;
                const gap = Math.min(0.5, Math.abs(wrapAngle(stamps[Math.max(0, i - skip)].a - s.a))) * s.d;
                const width = Math.max(L.width * (0.6 + 0.4 * s.fade), gap * 1.8 / H);
                sb[DRAW_V](tex, screenPos, null, glow(c0, c1, c2, L.k * s.fade), s.a, origin, Vector2.new(s.d / W, width), seNone, 0);
            }
        }
    } catch (e) {
        drawBroken = true;
        tl.log('[Stick] fx draw failed: ' + e);
    }
}

export const Palette = { Night: 0, Blood: 1, Ghost: 2, Honey: 3, Mech: 4 };

// Spawns a StickFlash visual (owner only). mode: 0 glow, 1 ring, 2 flash+flare, 3..16 bespoke geometric hit styles.
export function spawnFlash(proj, x, y, size, mode, palette, rot = 0) {
    if (proj.owner !== Main.myPlayer) return;
    if (!stickFlashType) stickFlashType = ModProjectile.getTypeByName('StickFlash') || 0;
    if (!stickFlashType) return;
    try {
        const idx = Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.Zero,
            stickFlashType, 0, 0, proj.owner, size, mode, palette, null);
        if (rot && idx >= 0 && idx < Main.maxProjectiles && Main.projectile[idx]) {
            Main.projectile[idx].rotation = rot;
        }
    } catch (e) { }
}

// Spawns an area blast (MagmaBlast) dealing `dmg` to everything within `size` px. mode: see MagmaBlast.
export function spawnBlast(proj, x, y, size, dmg, kb, mode) {
    if (proj.owner !== Main.myPlayer) return;
    if (!magmaBlastType) magmaBlastType = ModProjectile.getTypeByName('MagmaBlast') || 0;
    if (!magmaBlastType) return;
    Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.Zero,
        magmaBlastType, dmg, kb, proj.owner, size, mode, 0, null);
}

// ---- Swing smear for any stick (record in AI, draw in PreDraw) ----
const smearHist = new Map(); // proj -> [{ ends }]
export function recordSmear(stick, proj, player, state, len = 8) {
    if (state === 0) return; // charging
    const c = player.MountedCenter;
    const tip = stick.tipPos(proj, 0.5);
    const ends = [{ a: Math.atan2(tip.Y - c.Y, tip.X - c.X), d: Math.hypot(tip.X - c.X, tip.Y - c.Y) }];
    if (state === 4) {
        const b = stick.tipPos(proj, -0.5);
        ends.push({ a: Math.atan2(b.Y - c.Y, b.X - c.X), d: Math.hypot(b.X - c.X, b.Y - c.Y) });
    }
    let h = smearHist.get(proj.whoAmI);
    if (!h) { h = []; smearHist.set(proj.whoAmI, h); }
    h.push({ ends });
    if (h.length > len) h.shift();
}
export function forgetSmear(proj) { smearHist.delete(proj.whoAmI); }

// colors = [outer, mid, core] rgb arrays; k = overall strength
export function drawStickSmear(proj, player, state, colors, k = 1, width = 1.3) {
    const h = smearHist.get(proj.whoAmI);
    if (!h || h.length < 2 || state === 0) return;
    if (state === 4) { k *= 0.55; width *= 0.85; }
    else if (state === 6) k *= 0.45;
    else if (state === 1) { k *= 0.6; width *= 0.7; }
    else if (state === 3 || state === 5) width *= 1.2;
    const c = player.MountedCenter;
    drawSmear(c.X, c.Y, h, [
        { color: colors[0], width: width * 1.5, k: 0.5 * k },
        { color: colors[1], width: width * 0.8, k: 0.3 * k },
        { color: colors[2], width: width * 0.4, k: 0.35 * k },
    ]);
}

// Unique impact visual (StickBurst): kind 0 eye, 1 hive, 2 gears, 3 sunburst, 4 bloom, 5 crystal shatter
export function spawnBurst(proj, x, y, size, kind) {
    if (proj.owner !== Main.myPlayer) return;
    if (!stickBurstType) stickBurstType = ModProjectile.getTypeByName('StickBurst') || 0;
    if (!stickBurstType) return;
    try {
        Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.Zero,
            stickBurstType, 0, 0, proj.owner, size, kind, 0, null);
    } catch (e) { }
}

// Terraria native PunchCameraModifier screen shake (fails safe if unavailable).
let shakeBroken = false;
const PUNCH_CTOR = 'void .ctor(Vector2 startPosition, Vector2 direction, float strength, float vibrationCyclesPerSecond, int frames, float distanceFalloff, string uniqueIdentity)';

export function shakeAt(x, y, strength = 6, frames = 14, rot = Math.PI / 2, cycles = 8, falloff = -1) {
    if (shakeBroken || Main.netMode === 2 || Main.DisableCameraShake) return;
    try {
        const Punch = Terraria.Graphics.CameraModifiers.PunchCameraModifier;
        const m = Punch.new();
        m[PUNCH_CTOR](Vector2.new(x, y), Vector2.new(Math.cos(rot), Math.sin(rot)), strength, cycles, Math.max(1, Math.round(frames)), falloff, null);
        Main.instance.CameraModifiers.Add(m);
    } catch (e) {
        shakeBroken = true;
        tl.log('[Stick] camera shake unavailable: ' + e);
    }
}

export function shake(proj, strength = 4, frames = 10, rot = Math.PI / 2, cycles = 6, falloff = 1000) {
    if (!proj || proj.owner !== Main.myPlayer) return;
    const c = proj.Center;
    shakeAt(c.X, c.Y, strength, frames, rot, cycles, falloff);
}

// Draws frame `frame` of a vertical sprite sheet with `frames` frames at WORLD (x, y).
export function drawFrame(tex, frames, frame, x, y, color, rot = 0, scale = 1, ox = 0.5, oy = 0.5, flip = false) {
    if (!tex || frameBroken) return;
    try {
        const sp = Main.screenPosition;
        const w = tex.Width;
        const fh = Math.floor(tex.Height / frames), f = ((frame % frames) + frames) % frames;
        Main[ENTITY_DRAW](tex, Vector2.new(x - sp.X, y - sp.Y), Rectangle.new(0, f * fh, w, fh),
            color, rot, Vector2.new(w * ox, fh * oy), scale, flip ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None, 0);
    } catch (e) {
        frameBroken = true;
        tl.log('[Stick] frame draw failed: ' + e);
    }
}

// Heat distortion was scrapped; keep lightweight no-op exports for callers.
export const Ripple = { None: 0, Square: 1, Circle: 2 };
export let rippleForce = false;
export let heatFake = false;
export function setRippleForce(v) { rippleForce = !!v; }
export function setHeatFake(v) { heatFake = !!v; }
export function forceWaveSettings() { return []; }
export function rippleReport() { return []; }
export function ripple() {}
export function rippleBurst() {}
export function heatPuff() {}
export function drawHeatPuffs() {}
export function heatArc() {}
export function rippleProbe() { return []; }
export function rippleOk() { return false; }
