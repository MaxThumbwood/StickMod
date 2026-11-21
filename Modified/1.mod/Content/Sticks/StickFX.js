import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { ModProjectile } from './../../TL/ModProjectile.js';

const { Color, Effects, Vector2 } = Modules;
const { Main } = Terraria;
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

// Shared visual helpers (additive glows, smears, sparkles). Everything fails safe.
const textures = {};
let drawBroken = false, sparkleBroken = false;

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
    k = Math.max(0, Math.min(1, k));
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), 0);
}

// Draws texture at WORLD position (x,y) with separate X/Y scale.
export function drawFX(tex, x, y, color, rot, ox, oy, sx, sy, flipV = false, flipH = false) {
    if (!tex || drawBroken) return;
    try {
        Main.spriteBatch[DRAW_V](tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), null, color,
            rot, Vector2.new(ox, oy), Vector2.new(sx, sy), flipV ? Effects.SpriteEffects.FlipVertically : (flipH ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None), 0);
    } catch (e) {
        drawBroken = true;
        tl.log('[Stick] fx draw failed: ' + e);
    }
}

// Soft round glow of `radius` pixels.
export function drawGlow(x, y, radius, color) {
    const tex = fxTexture('Glow');
    if (tex) drawFX(tex, x, y, color, 0, tex.Width / 2, tex.Height / 2, radius * 2 / tex.Width, radius * 2 / tex.Height);
}

// 4-point star flare (vanilla sparkle texture).
export function drawFlare(x, y, size, color, rot = 0) {
    let tex = null;
    try { tex = Terraria.GameContent.TextureAssets.Extra[98].Value; } catch (e) { }
    if (!tex) { drawGlow(x, y, size * 12, color); return; }
    const ox = tex.Width / 2, oy = tex.Height / 2;
    drawFX(tex, x, y, color, rot, ox, oy, size * 0.5, size);
    drawFX(tex, x, y, color, rot + Math.PI / 2, ox, oy, size * 0.5, size * 1.4);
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
    const tex = fxTexture('SmearBar');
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
                const age = (n - 1 - (i - 1 + f)) / (n - 1); // 0 = newest, 1 = oldest
                stamps.push({ a: a0 + da * f, d: d0 + dd * f, fade: Math.pow(1 - age, 1.4) });
            }
        }
    }
    // thin out evenly when there are too many stamps, widening each one so the fan stays solid
    const skip = Math.max(1, Math.ceil(stamps.length / maxStamps));
    const H = tex.Height;
    for (const L of layers) {
        for (let i = stamps.length - 1; i >= 0; i -= skip) {
            const s = stamps[i];
            if (s.fade < 0.03) continue;
            const gap = Math.min(0.5, Math.abs(wrapAngle(stamps[Math.max(0, i - skip)].a - s.a))) * s.d; // px between stamps at the tip
            const width = Math.max(L.width * (0.6 + 0.4 * s.fade), gap * 1.8 / H);
            drawFX(tex, cx, cy, glow(L.color[0], L.color[1], L.color[2], L.k * s.fade), s.a,
                0, H / 2, s.d / tex.Width, width);
        }
    }
}

export const Palette = { Night: 0, Blood: 1, Ghost: 2, Honey: 3, Mech: 4 };
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';

// Spawns a StickFlash visual (owner only). mode: 0 flash, 1 ring, 2 flash + flare.
export function spawnFlash(proj, x, y, size, mode, palette) {
    if (proj.owner !== Main.myPlayer) return;
    try {
        Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, size, mode, palette, null);
    } catch (e) { }
}

// Spawns an area blast (MagmaBlast) dealing `dmg` to everything within `size` px. mode: see MagmaBlast.
export function spawnBlast(proj, x, y, size, dmg, kb, mode) {
    if (proj.owner !== Main.myPlayer) return;
    Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
        ModProjectile.getTypeByName('MagmaBlast'), dmg, kb, proj.owner, size, mode, 0, null);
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
    drawHeatPuffs();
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
    try {
        Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('StickBurst'), 0, 0, proj.owner, size, kind, 0, null);
    } catch (e) { }
}

// Camera punch for the local player's own big hits (fails safe if the build has no camera modifiers).
let shakeBroken = false;
export function shake(proj, strength = 4, frames = 10, rot = Math.PI / 2) {
    if (shakeBroken || proj.owner !== Main.myPlayer || Main.netMode === 2) return;
    try {
        const m = Terraria.Graphics.CameraModifiers.PunchCameraModifier.new(proj.Center, Vector2.new(Math.cos(rot), Math.sin(rot)), strength, 6, frames, 1000, null);
        Main.instance.CameraModifiers.Add(m);
    } catch (e) {
        shakeBroken = true;
        tl.log('[Stick] camera shake unavailable: ' + e);
    }
}

// Draws frame `frame` of a vertical sprite sheet with `frames` frames at WORLD (x, y). (ox, oy) = origin
// as a fraction of the frame (0.5, 0.5 = centre). Uniform scale.
const ENTITY_DRAW = 'void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)';
let frameBroken = false;
export function drawFrame(tex, frames, frame, x, y, color, rot = 0, scale = 1, ox = 0.5, oy = 0.5, flip = false) {
    if (!tex || frameBroken) return;
    try {
        const fh = Math.floor(tex.Height / frames), f = ((frame % frames) + frames) % frames;
        Main[ENTITY_DRAW](tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), Modules.Rectangle.new(0, f * fh, tex.Width, fh),
            color, rot, Vector2.new(tex.Width * ox, fh * oy), scale, flip ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None, 0);
    } catch (e) {
        frameBroken = true;
        tl.log('[Stick] frame draw failed: ' + e);
    }
}

// ---- Localized heat distortion -------------------------------------------------
// Terraria has no per-object distortion shader, but the vanilla "WaterDistortion" filter keeps a
// screen-space wave buffer that anything can stamp into with QueueRipple. Stamping small ripples
// along a swing arc warps ONLY where the stick passes, unlike the fullscreen "HeatDistortion".
// The exact native call shape differs between builds, so setup probes several and records what
// happened - run the /ripple command in game to print the report.
// RippleShape is a C# enum: the bridge will NOT take a plain number for it, so the real enum
// values have to be pulled off the native class (same as SpriteEffects).
export const Ripple = { None: 0, Square: 1, Circle: 2 };
const Shape = { 0: null, 1: null, 2: null };
function shapeOf(v) { return Shape[v] ?? Shape[1]; }
const report = [];
let queueFn = null, waveState = 0; // 0 = untried, 1 = working, -1 = unavailable
export function rippleReport() { return report; }

function step(label, fn) {
    try {
        const v = fn();
        report.push((v === null || v === undefined ? 'empty  ' : 'ok     ') + label);
        return v === undefined ? null : v;
    } catch (e) {
        report.push('FAILED ' + label + ': ' + e);
        return null;
    }
}

export let rippleForce = false;   // /ripple force: push the video settings the filter depends on
export let heatFake = false;      // /ripple fake: draw sprite haze instead of real distortion
export function setRippleForce(v) { rippleForce = !!v; }
export function setHeatFake(v) { heatFake = !!v; }

// Vanilla only renders the wave buffer when these are on, and SceneState turns the filter back off
// every tick when WaveQuality is 0 - which would eat the ripples with no error anywhere.
export function forceWaveSettings() {
    const out = [];
    try { out.push('WaveQuality was ' + Main.WaveQuality); Main.WaveQuality = 3; } catch (e) { out.push('WaveQuality: ' + e); }
    try { out.push('UseHeatDistortion was ' + Main.UseHeatDistortion); Main.UseHeatDistortion = true; } catch (e) { out.push('UseHeatDistortion: ' + e); }
    return out;
}

function setup() {
    report.length = 0;
    waveState = -1;
    step('Main.WaveQuality', () => 'WaveQuality = ' + Main.WaveQuality);
    step('enum RippleShape', () => {
        const E = new NativeClass('Terraria.GameContent.Shaders', 'RippleShape');
        Shape[0] = E.None; Shape[1] = E.Square; Shape[2] = E.Circle;
        return 'Square = ' + Shape[1];
    });
    const Filters = step('class Terraria.Graphics.Effects.Filters', () => new NativeClass('Terraria.Graphics.Effects', 'Filters'));
    if (!Filters) return;
    const scene = step('Filters.Scene', () => Filters.Scene);
    if (!scene) return;

    // the filter itself: Activate() returns it, and the indexer is a second way in
    let filter = step('Scene.Activate(name, pos, args)', () => scene.Activate('WaterDistortion', Vector2.new(0, 0), null));
    if (!filter) filter = step("Scene['T Activate(string name, Vector2 position, object[] args)']",
        () => scene['T Activate(string name, Vector2 position, object[] args)']('WaterDistortion', Vector2.new(0, 0), null));
    if (!filter) filter = step('Scene.get_Item(name)', () => scene.get_Item('WaterDistortion'));
    if (!filter) filter = step("Scene['T get_Item(string key)']", () => scene['T get_Item(string key)']('WaterDistortion'));
    if (!filter) filter = step("Scene['Filter get_Item(string key)']", () => scene['Filter get_Item(string key)']('WaterDistortion'));
    if (!filter) return;
    step('filter.IsActive()', () => 'IsActive = ' + filter.IsActive());

    let shader = step('filter.GetShader()', () => filter.GetShader());
    if (!shader) shader = step("filter['ScreenShaderData GetShader()']", () => filter['ScreenShaderData GetShader()']());
    if (!shader) return;

    // find a QueueRipple overload this build will actually accept, by really calling it
    const p = Main.LocalPlayer ? Main.LocalPlayer.Center : { X: 0, Y: 0 };
    const S5 = 'void QueueRipple(Vector2 position, float strength, Vector2 size, RippleShape shape, float rotation)';
    const S4 = 'void QueueRipple(Vector2 position, float strength, RippleShape shape, float rotation)';
    const SC = 'void QueueRipple(Vector2 position, Color waveData, Vector2 size, RippleShape shape, float rotation)';
    const tries = [
        ["shader['" + S5 + "'] (enum shape)",
            (x, y, st, sz, sh, r) => shader[S5](Vector2.new(x, y), st, Vector2.new(sz, sz), shapeOf(sh), r)],
        ["shader['" + SC + "'] (enum shape)",
            (x, y, st, sz, sh, r) => shader[SC](Vector2.new(x, y), Color.new(128, Math.round(Math.max(0, Math.min(255, 128 + st * 12))), 0, 255), Vector2.new(sz, sz), shapeOf(sh), r)],
        ["shader['" + S4 + "'] (enum shape)",
            (x, y, st, sz, sh, r) => shader[S4](Vector2.new(x, y), st, shapeOf(sh), r)],
    ];
    for (const [label, fn] of tries) {
        let ok = false;
        step(label, () => { fn(p.X, p.Y, 1, 20, Ripple.Square, 0); ok = true; return 'called'; });
        if (ok) {
            queueFn = fn; waveState = 1;
            report.push('USING  ' + label);
            // these decide whether a queued ripple is ever drawn
            step('>> Main.WaveQuality', () => Main.WaveQuality);
            step('>> Main.UseHeatDistortion', () => Main.UseHeatDistortion);
            step('>> filter.IsActive()', () => filter.IsActive());
            step('>> shader.DrawRipples', () => shader.DrawRipples);
            return;
        }
    }
}

// One distortion blob at a WORLD position. strength ~0.5-8, size in pixels.
export function ripple(x, y, strength = 1, size = 24, shape = Ripple.Square, rot = 0) { return; // heat distortion scrapped
    if (waveState === 0) { try { setup(); } catch (e) { waveState = -1; tl.log('[Stick] ripple setup: ' + e); } }
    if (waveState !== 1) return;
    if (rippleForce) { try { Main.WaveQuality = 3; } catch (e) { } }
    const dx = x - Main.screenPosition.X, dy = y - Main.screenPosition.Y;
    if (dx < -200 || dy < -200 || dx > Main.screenWidth + 200 || dy > Main.screenHeight + 200) return;
    try {
        queueFn(x, y, strength, size, shape, rot);
    } catch (e) {
        waveState = -1;
        report.push('FAILED during play: ' + e);
        tl.log('[Stick] ripple failed: ' + e);
    }
}

// A round shock of distortion - for explosions / impacts.
export function rippleBurst(x, y, strength = 4, size = 90) { return; // heat distortion scrapped
    ripple(x, y, strength, size, Ripple.Circle, 0);
}

// ---- Sprite fallback: no real refraction, but it always renders -------------------
const puffs = [];
export function heatPuff(x, y, size, k) { return; // heat distortion scrapped
    if (puffs.length > 120) return;
    puffs.push({ x, y, vy: -0.35 - Math.random() * 0.5, vx: (Math.random() - 0.5) * 0.6, age: 0, life: 22 + Math.random() * 14, size, k, rot: Math.random() * 6.28 });
}
// Called from drawStickSmear so any stick's draw pass flushes them. Cheap no-op when empty.
export function drawHeatPuffs() {
    if (!puffs.length) return;
    const tex = fxTexture('HeatHaze');
    for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.age++;
        p.x += p.vx; p.y += p.vy;
        if (p.age >= p.life) { puffs.splice(i, 1); continue; }
        const f = p.age / p.life, fade = Math.sin(Math.PI * f);        // fade in and out
        const wob = Math.sin((p.age + p.rot * 10) * 0.35) * 0.18;      // shimmer wobble
        if (tex) drawFrame(tex, 8, Math.floor(p.age / 3 + p.rot), p.x, p.y, glow(255, 150, 70, 0.3 * fade * p.k),
            wob, (p.size / 128) * (1 + f * 0.6));
    }
}

// Heat shimmer along the moving part of a stick. Call from OnAttackTick / OnSpinTick.
//   k     - overall strength (0 = off);  every - stamp once every N ticks
// state: 4 = Spin (both ends move), everything else sweeps the outer half of the stick.
export function heatArc(stick, proj, player, state, k = 1, every = 2, size = 26) { return; // heat distortion scrapped
    if (k <= 0 || (waveState === -1 && !heatFake)) return;
    if (Math.floor(proj.timeLeft) % every !== 0) return;
    const spin = state === 4;
    const lo = spin ? -0.5 : 0.05, hi = 0.5, n = spin ? 5 : 4;
    const c = player.MountedCenter;
    for (let i = 0; i < n; i++) {
        const f = lo + (hi - lo) * (i / (n - 1));
        const p = stick.tipPos(proj, f);
        const w = 0.35 + 1.3 * Math.abs(f);           // the tip moves fastest, so it warps most
        const rot = Math.atan2(p.Y - c.Y, p.X - c.X); // smear across the direction of travel
        if (heatFake) heatPuff(p.X, p.Y, size * w * 2.6, Math.min(1, w * k));
        else ripple(p.X, p.Y, 1.6 * w * k, size * w, Ripple.Square, rot);
    }
}

// Force a fresh probe (used by /ripple).
export function rippleProbe() { queueFn = null; waveState = 0; try { setup(); } catch (e) { waveState = -1; report.push('FAILED setup: ' + e); } return report; }
export function rippleOk() { return waveState === 1; }
