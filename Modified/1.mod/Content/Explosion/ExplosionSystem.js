import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModBuff } from './../../TL/ModBuff.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { fxTexture } from './../Sticks/StickFX.js';
import { registerInterfaceLayerDraw, registerUIStateUpdate } from './../Systems/HookHub.js';

const { Main, Utils } = Terraria;
const { Color, Rectangle, Vector2 } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const LegacyGameInterfaceLayer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const InterfaceScaleType = NC('Terraria.UI', 'InterfaceScaleType');
const SpriteSortMode = NC('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
const XMatrix = NC('Microsoft.Xna.Framework', 'Matrix');

const DRAW_RECT = 'void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)';
const DRAW_TEXT = 'void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)';
const SB_BEGIN = 'void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)';

const ATMO_LAYER_NAME = 'StickMod: Explosion Atmosphere';
const SUBTITLE_LAYER_NAME = 'StickMod: Explosion Subtitles';

export const EXPLOSION_COOLDOWN_TICKS = 3600; // 1 full minute (60s at 60 FPS)
export const EXPLOSION_COLLAPSE_TICKS = 270;  // 4.5s dramatic face-plant collapse

// Exact official English S1E2 chant synced to measured vocal boundaries in Audio/Weapons/ExplosionVoice.mp3 (58.75s)
export const CHANT_CUES = [
    { start: 2.85,  end: 6.20,  text: 'Darkness blacker than black and darker than dark,' },
    { start: 6.25,  end: 8.60,  text: 'I beseech thee, combine with my deep crimson.' },
    { start: 9.15,  end: 10.65, text: 'The time of awakening cometh.' },
    { start: 10.95, end: 13.25, text: 'Justice, fallen upon the infallible boundary,' },
    { start: 13.35, end: 15.85, text: 'appear now as an intangible distortions!' },
    { start: 16.20, end: 18.80, text: 'Dance, dance, dance!' },
    { start: 19.15, end: 22.10, text: 'I desire for my torrent of power a destructive force:' },
    { start: 22.25, end: 24.30, text: 'a destructive force without equal!' },
    { start: 24.65, end: 26.40, text: 'Return all creation to cinders,' },
    { start: 26.75, end: 28.25, text: 'and come from the abyss!' },
    { start: 28.75, end: 33.15, text: 'This is the mightiest means of attack known to man,' },
    { start: 33.35, end: 35.15, text: 'the ultimate attack magic!' },
];

// ---------------- Per-Player Cooldown & Collapse State ----------------
const playerStates = new Map(); // player.whoAmI -> { cooldown, collapse, activeProjId, lastWarnTick }

function getPState(pid) {
    let st = playerStates.get(pid);
    if (!st) {
        st = { cooldown: 0, collapse: 0, activeProjId: -1, lastWarnTick: -999 };
        playerStates.set(pid, st);
    }
    return st;
}

let cachedBuffType = 0;
export function getExhaustedBuffType() {
    if (!cachedBuffType) cachedBuffType = ModBuff.getTypeByName('ExplosionExhausted') || 0;
    return cachedBuffType;
}

export function setActiveExplosionProj(pid, projId) {
    getPState(pid).activeProjId = projId;
}

export function clearActiveExplosionProj(pid, projId) {
    const st = getPState(pid);
    if (projId === undefined || st.activeProjId === projId) st.activeProjId = -1;
}

export function hasActiveExplosion(pid) {
    const st = getPState(pid);
    if (st.activeProjId < 0 || st.activeProjId >= Main.maxProjectiles) return false;
    const p = Main.projectile[st.activeProjId];
    if (p && p.active) return true;
    st.activeProjId = -1;
    return false;
}

export function isExplosionActive() {
    try {
        if (activeAudio !== null) return true;
        const myId = Number(Main.myPlayer);
        if (Number.isFinite(myId) && myId >= 0 && hasActiveExplosion(myId)) return true;
    } catch (_) { }
    return false;
}

export function getExplosionCooldownSeconds(player) {
    if (!player) return 0;
    const st = getPState(player.whoAmI);
    let ticks = st.cooldown;
    try {
        const bt = getExhaustedBuffType();
        if (bt > 0) {
            const idx = player.FindBuffIndex(bt);
            if (idx >= 0) {
                const btLeft = Number(player.buffTime[idx]) || 0;
                if (btLeft > ticks) ticks = btLeft;
            }
        }
    } catch (_) { }
    return Math.ceil(ticks / 60);
}

export function canCastExplosion(player) {
    if (!player || player.dead || !player.active) return false;
    if (hasActiveExplosion(player.whoAmI)) return false;
    return getExplosionCooldownSeconds(player) <= 0;
}

export function notifyCooldownIfNeeded(player) {
    if (!player || player.whoAmI !== Main.myPlayer) return;
    const st = getPState(player.whoAmI);
    const nowTick = Number(Main.GameUpdateCount) || 0;
    if (nowTick - st.lastWarnTick < 45 && nowTick >= st.lastWarnTick) return;
    st.lastWarnTick = nowTick;
    const sec = getExplosionCooldownSeconds(player);
    if (sec > 0) {
        hud.toastText = `Exhausted... Explosion ready in ${sec}s`;
        hud.toastTicks = 70;
    }
}

export function triggerExplosionExhaustion(player) {
    if (!player || !player.active) return;
    const st = getPState(player.whoAmI);
    st.cooldown = EXPLOSION_COOLDOWN_TICKS;
    st.collapse = EXPLOSION_COLLAPSE_TICKS;
    try {
        player.statMana = 0;
        player.manaRegenDelay = 300;
        const bt = getExhaustedBuffType();
        if (bt > 0) player.AddBuff(bt, EXPLOSION_COOLDOWN_TICKS, false);
    } catch (_) { }
    if (player.whoAmI === Main.myPlayer) {
        hud.collapseQuoteTicks = EXPLOSION_COLLAPSE_TICKS;
    }
}

// ---------------- Android MediaPlayer Audio + Drift-Free Real-Time Clock ----------------
// Anchors Date.now() immediately AFTER MediaPlayer.start() returns (eliminating prepare()
// latency) and tracks pause durations cleanly so the 58.75s chant, detonation (44.05s),
// and collapse (54.78s) stay locked to ExplosionVoice.mp3 at any device refresh rate/FPS!
let nativeMedia = null;
let audioCallInt = null;
let audioPosAvailable = true;
let activeAudio = null;
let audioPaused = false;
let audioWarned = false;
let audioClockActive = false;
let audioStartWallMs = 0;
let audioPausedAtMs = 0;
let audioTotalPausedMs = 0;

function getNativeMedia() {
    if (nativeMedia) return nativeMedia;
    const A = new NativeClass('System', 'Array');
    const T = new NativeClass('System', 'Type');
    const Java = new NativeClass('UnityEngine', 'AndroidJavaObject');
    const File = new NativeClass('System.IO', 'File');
    if (audioCallInt === null) {
        try { audioCallInt = Java['int Call(string methodName, object[] args)'] || false; } catch (_) { audioCallInt = false; }
    }
    nativeMedia = {
        objectType: T['Type GetType(string typeName)']('System.Object'),
        create: A['Array CreateInstance(Type elementType, int length)'],
        set: A['void SetValue(object value, int index)'],
        Java,
        File,
        ctor: Java['void .ctor(string className, object[] args)'],
        call: Java['void Call(string methodName, object[] args)']
    };
    return nativeMedia;
}

function invokeAudio(api, method, items = []) {
    api.call(api.player, method, api.args(items));
}

export function stopExplosionAudio() {
    audioClockActive = false;
    audioStartWallMs = 0;
    audioPausedAtMs = 0;
    audioTotalPausedMs = 0;
    audioPaused = false;
    if (!activeAudio) return;
    const a = activeAudio;
    activeAudio = null;
    try { invokeAudio(a, 'pause'); } catch (_) { }
    try { invokeAudio(a, 'release'); } catch (_) { }
}

export function playExplosionAudio() {
    stopExplosionAudio();
    try {
        const m = getNativeMedia();
        const voicePath = tl.mod.path + '/Audio/Weapons/ExplosionVoice.mp3';
        if (!m.File['bool Exists(string path)'](voicePath)) {
            audioStartWallMs = Date.now();
            audioClockActive = true;
            return false;
        }

        const args = (items) => {
            const a = m.create(m.objectType, items.length);
            for (let i = 0; i < items.length; i++) m.set(a, NativeObject.wrap(items[i][0], items[i][1]), i);
            return a;
        };
        const player = m.Java.new();
        const api = { player, call: m.call, args };
        m.ctor(player, 'android.media.MediaPlayer', args([]));
        m.call(player, 'setDataSource', args([[voicePath, 'string']]));
        m.call(player, 'prepare', args([]));
        m.call(player, 'setLooping', args([[false, 'bool']]));
        const vol = Math.max(0.55, Math.min(1, Number(Main.soundVolume) || Number(Main.musicVolume) || 0.92));
        m.call(player, 'setVolume', args([[vol, 'float'], [vol, 'float']]));
        m.call(player, 'start', args([]));
        // Record clock epoch AFTER start() completes so prepare() I/O never puts visuals ahead of audio!
        audioStartWallMs = Date.now();
        audioPausedAtMs = 0;
        audioTotalPausedMs = 0;
        audioClockActive = true;
        activeAudio = api;
        audioPaused = false;
        return true;
    } catch (e) {
        audioStartWallMs = Date.now();
        audioPausedAtMs = 0;
        audioTotalPausedMs = 0;
        audioClockActive = true;
        if (!audioWarned) {
            audioWarned = true;
            tl.log('[Explosion] Custom MediaPlayer unavailable; using Terraria SFX fallback: ' + e);
        }
        return false;
    }
}

export function getExplosionAudioPosSec() {
    if (!activeAudio || audioPaused || !audioCallInt || !audioPosAvailable) return -1;
    try {
        const ms = Number(audioCallInt(activeAudio.player, 'getCurrentPosition', activeAudio.args([])));
        return Number.isFinite(ms) && ms >= 0 ? ms / 1000 : -1;
    } catch (_) {
        audioPosAvailable = false;
        return -1;
    }
}

export function getExplosionElapsedSec() {
    if (!audioClockActive) return -1;
    const now = audioPausedAtMs > 0 ? audioPausedAtMs : Date.now();
    let wallSec = Math.max(0, (now - audioStartWallMs - audioTotalPausedMs) / 1000);
    // Gentle hardware clock pull when MediaPlayer.getCurrentPosition() is available
    const hwSec = getExplosionAudioPosSec();
    if (hwSec >= 0 && Math.abs(hwSec - wallSec) > 0.05 && Math.abs(hwSec - wallSec) < 2.5) {
        audioStartWallMs += Math.round((wallSec - hwSec) * 250);
        wallSec = Math.max(0, (now - audioStartWallMs - audioTotalPausedMs) / 1000);
    }
    return wallSec;
}

function updateExplosionAudioPause() {
    const paused = !!Main.gamePaused || !!Main.gameInactive || !!Main.gameMenu;
    if (audioClockActive) {
        if (paused && audioPausedAtMs === 0) {
            audioPausedAtMs = Date.now();
        } else if (!paused && audioPausedAtMs > 0) {
            audioTotalPausedMs += Math.max(0, Date.now() - audioPausedAtMs);
            audioPausedAtMs = 0;
        }
    }
    if (!activeAudio) return;
    try {
        if (paused && !audioPaused) { invokeAudio(activeAudio, 'pause'); audioPaused = true; }
        else if (!paused && audioPaused) { invokeAudio(activeAudio, 'start'); audioPaused = false; }
    } catch (_) {
        stopExplosionAudio();
    }
}

// ---------------- Cinematic HUD State (Chant Text, Twilight Sky, Vignette, Impact Frames, Flash) ----------------
const hud = {
    chantText: '',
    lastChantText: '',
    lineFade: 0,        // 0..1 smooth fade-in / glide-up when a new chant line appears
    chantProgress: 0,   // 0..1 during chant + gathering
    chantActive: false,
    shoutTicks: 0,      // ticks remaining for vocal "Explosion!!" callout (35.85s..37.85s)
    boomTicks: 0,       // ticks remaining for detonation "EXPLOSION!!" impact banner (44.05s+)
    skyDarken: 0,       // 0..0.44 cinematic crimson-violet twilight sky darkening during chant
    vignetteAlpha: 0,
    flashAlpha: 0,
    flashRgb: [255, 240, 185],
    impactFrame: 0,
    collapseQuoteTicks: 0,
    toastText: '',
    toastTicks: 0,
    age: 0,
};

export function setExplosionHudChant(text, progress, vignette, skyDark = -1) {
    hud.chantActive = true;
    if (text !== hud.lastChantText) {
        hud.lastChantText = text;
        if (text) hud.lineFade = 0;
    }
    hud.chantText = text;
    hud.chantProgress = Math.max(0, Math.min(1, progress));
    hud.vignetteAlpha = Math.max(hud.vignetteAlpha, vignette);
    const targetSky = skyDark >= 0 ? skyDark : (hud.chantProgress * 0.42);
    hud.skyDarken = Math.max(hud.skyDarken, Math.min(0.46, targetSky));
}

export function triggerExplosionHudShout() {
    hud.shoutTicks = 120; // ~2.0s blazing callout while Megumin shouts "Explosion!!" (35.85s..37.85s)
    hud.flashAlpha = Math.max(hud.flashAlpha, 0.36);
    hud.flashRgb = [255, 118, 48];
}

export function triggerExplosionHudImpactFrame(frames = 14) {
    hud.impactFrame = Math.max(hud.impactFrame, frames);
}

export function triggerExplosionHudBoom() {
    hud.chantActive = false;
    hud.chantText = '';
    hud.lastChantText = '';
    hud.lineFade = 0;
    hud.shoutTicks = 0;
    hud.boomTicks = 130;
    hud.flashAlpha = 0.96;
    hud.flashRgb = [255, 248, 210];
    hud.vignetteAlpha = 0.85;
    hud.skyDarken = 0.36;
}

export function triggerExplosionHudPulse(alpha = 0.32, rgb = [255, 165, 58]) {
    hud.flashAlpha = Math.max(hud.flashAlpha, alpha);
    hud.flashRgb = rgb;
}

export function clearExplosionHudCast() {
    hud.chantActive = false;
    hud.chantText = '';
    hud.lastChantText = '';
    hud.lineFade = 0;
    hud.shoutTicks = 0;
}

function rgba(r, g, b, a) {
    return Color.new(Math.round(r), Math.round(g), Math.round(b), Math.max(0, Math.min(255, Math.round(a))));
}

function addCol(r, g, b, a = 1) {
    return Color.new(
        Math.max(0, Math.min(255, Math.round(r * a))),
        Math.max(0, Math.min(255, Math.round(g * a))),
        Math.max(0, Math.min(255, Math.round(b * a))),
        0
    );
}

// Terraria Mobile's SpriteBatch with Matrix.Identity draws in logical Main.screenWidth x Main.screenHeight!
// (Never use XNAUnityRunner.ScreenWidth physical pixels here — they are ~2x logical coords and push UI off-screen.)
function getViewport() {
    return {
        w: Math.max(320, Number(Main.screenWidth) || 960),
        h: Math.max(200, Number(Main.screenHeight) || 540),
    };
}

function beginIdentityBatch(sb) {
    try {
        sb['void End()']();
        sb[SB_BEGIN](SpriteSortMode.Deferred, null, null, null, null, null, XMatrix.Identity, true);
    } catch (_) { }
}

function measureStr(t) {
    try {
        const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](String(t));
        return { x: Number(v.X) || String(t).length * 9, y: Number(v.Y) || 24 };
    } catch (_) {
        return { x: String(t).length * 9, y: 24 };
    }
}

let tmpOrigin = null;
const textQueue = [];

function queueText(t, x, y, col, scale = 0.80, align = 'center', borderCol = null) {
    if (!t) return;
    textQueue.push({ t: String(t), x, y, col, scale, align, borderCol });
}

function flushTexts(sb) {
    if (!textQueue.length) return;
    // Start a fresh Deferred Identity pass right before text so glyphs ALWAYS render in front of ribbons & flares!
    beginIdentityBatch(sb);
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    const origin = tmpOrigin || (tmpOrigin = Vector2.new(0, 0));
    for (let i = 0; i < textQueue.length; i++) {
        const e = textQueue[i];
        let px = e.x;
        if (e.align === 'center') px -= measureStr(e.t).x * e.scale * 0.5;
        else if (e.align === 'right') px -= measureStr(e.t).x * e.scale;
        const border = e.borderCol || rgba(14, 3, 6, 245);
        try { Utils[DRAW_TEXT](sb, font, e.t, px, e.y, e.col, border, origin, e.scale); } catch (_) { }
    }
    textQueue.length = 0;
}

function fillRect(sb, x, y, w, h, col) {
    if (w <= 0 || h <= 0) return;
    const pix = Terraria.GameContent.TextureAssets.MagicPixel.Value;
    sb[DRAW_RECT](pix, Rectangle.new(Math.round(x), Math.round(y), Math.round(w), Math.round(h)), col);
}

// Feathered horizontal gradient strip (soft transparent tips fading into rich obsidian-crimson center)
function drawFeatheredStrip(sb, cx, y, totalW, h, r, g, b, peakAlpha, slices = 16) {
    const sw = totalW / slices;
    const left = cx - totalW * 0.5;
    for (let i = 0; i < slices; i++) {
        const u = (i + 0.5) / slices; // 0..1
        const env = Math.sin(u * Math.PI);
        const a = peakAlpha * Math.pow(env, 0.72);
        if (a < 2) continue;
        fillRect(sb, left + i * sw, y, Math.ceil(sw) + 1, h, rgba(r, g, b, a));
    }
}

function wrapText(str, maxChars) {
    const words = String(str || '').split(' ');
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const next = cur ? (cur + ' ' + words[i]) : words[i];
        if (next.length > maxChars && cur) { lines.push(cur); cur = words[i]; }
        else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
}

function tickHud() {
    hud.age++;
    if (hud.impactFrame > 0) hud.impactFrame--;
    if (hud.shoutTicks > 0) hud.shoutTicks--;
    if (hud.boomTicks > 0) hud.boomTicks--;
    if (hud.collapseQuoteTicks > 0) hud.collapseQuoteTicks--;
    if (hud.toastTicks > 0) hud.toastTicks--;
    if (hud.chantActive && hud.chantText) {
        hud.lineFade = Math.min(1, hud.lineFade + 0.12);
    } else {
        hud.lineFade = Math.max(0, hud.lineFade - 0.14);
    }

    if (hud.flashAlpha > 0) {
        hud.flashAlpha = Math.max(0, hud.flashAlpha - (hud.flashAlpha > 0.50 ? 0.022 : 0.013));
        if (hud.flashAlpha < 0.55 && hud.boomTicks > 0) hud.flashRgb = [255, 84, 34];
    }
    if (!hud.chantActive) {
        hud.vignetteAlpha = Math.max(0, hud.vignetteAlpha - 0.012);
        hud.skyDarken = Math.max(0, hud.skyDarken - 0.005);
    }
}

// Layer 1 (index 0, BEHIND hotbar/hearts/touch buttons): Edge-to-edge full-screen crimson twilight, vignette & sakuga impact frames!
function drawExplosionAtmosphere() {
    if (Main.gameMenu) return;
    const any = hud.skyDarken > 0.005 || hud.vignetteAlpha > 0.01 || hud.flashAlpha > 0.01 || hud.impactFrame > 0;
    if (!any) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const { w: sw, h: sh } = getViewport();
    // Generous overscan guarantees zero camera-notch / rounded-corner gap on any mobile aspect ratio!
    const ox = -128, oy = -128, ow = sw + 256, oh = sh + 256;

    beginIdentityBatch(sb);

    // 1. Cinematic KonoSuba Crimson-Violet Twilight Sky Darkening during chant!
    if (hud.skyDarken > 0.005) {
        fillRect(sb, ox, oy, ow, oh, rgba(22, 4, 16, Math.min(0.46, hud.skyDarken) * 235));
    }

    // 2. Symmetrical Edge-to-Edge Radial Crimson-Obsidian Vignette centered cleanly on [0..sw, 0..sh]
    if (hud.vignetteAlpha > 0.01) {
        const vig = fxTexture('ExplosionVignette');
        if (vig) {
            const pulse = 0.90 + Math.sin(hud.age * 0.18) * 0.10;
            const va = Math.min(0.95, hud.vignetteAlpha * pulse);
            const vx = -24, vy = -24, vw = sw + 48, vh = sh + 48;
            sb[DRAW_RECT](vig, Rectangle.new(vx, vy, vw, vh), rgba(255, 255, 255, va * 230));
            if (hud.vignetteAlpha > 0.28) {
                const bloom = Math.min(0.45, (hud.vignetteAlpha - 0.28) * 0.72) * pulse;
                sb[DRAW_RECT](vig, Rectangle.new(vx, vy, vw, vh), addCol(255, 72, 24, bloom));
            }
        }
    }

    // 3. Pre-Detonation 240ms Iconic 3-Phase KonoSuba Sakuga B&W / Crimson-Black Impact Frames!
    if (hud.impactFrame > 0) {
        if (hud.impactFrame >= 10) {
            // Frame 1: Deep eclipse blackout
            fillRect(sb, ox, oy, ow, oh, rgba(6, 1, 4, 228));
        } else if (hud.impactFrame >= 6) {
            // Frame 2: Stark inverted anime white-gold shock flash
            fillRect(sb, ox, oy, ow, oh, rgba(255, 246, 226, 226));
        } else {
            // Frame 3: Pitch crimson-black void heartbeat right before detonation!
            fillRect(sb, ox, oy, ow, oh, rgba(12, 1, 5, 240));
        }
    }

    // 4. Blinding White-Gold -> Fiery Crimson Detonation Screen Flash (edge-to-edge!)
    if (hud.flashAlpha > 0.01) {
        const [fr, fg, fb] = hud.flashRgb;
        fillRect(sb, ox, oy, ow, oh, rgba(fr, fg, fb, Math.min(0.90, hud.flashAlpha) * 235));
    }
}

// Layer 2 (logical Main.screenWidth x Main.screenHeight, Matrix.Identity): Perfectly centered Triple-AAA Anime Subtitles!
function drawExplosionSubtitles() {
    if (Main.gameMenu) return;
    const any = (hud.chantActive && hud.chantText) || hud.shoutTicks > 0 || hud.boomTicks > 0 ||
        hud.collapseQuoteTicks > 0 || hud.toastTicks > 0;
    if (!any) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const { w: sw, h: sh } = getViewport();
    const ui = Math.max(0.72, Math.min(1.06, sh / 540));

    textQueue.length = 0;
    beginIdentityBatch(sb);

    // 1. Feathered Anime Chant Subtitle Ribbon (dead-center in open sky clear of hotbar, minimap & hearts!)
    if (hud.chantActive && hud.chantText && hud.shoutTicks <= 0) {
        const fade = Math.max(0, Math.min(1, hud.lineFade));
        const ease = 1 - Math.pow(1 - fade, 3);
        const slideY = Math.round((1 - ease) * 6 * ui);
        const textScale = 0.78 * ui;
        const maxChars = sw < 720 ? 38 : 48;
        const lines = wrapText(hud.chantText, maxChars);

        let maxLineW = 0;
        for (let i = 0; i < lines.length; i++) {
            const lw = measureStr(lines[i]).x * textScale;
            if (lw > maxLineW) maxLineW = lw;
        }
        const ribW = Math.min(sw * 0.56, Math.max(250 * ui, maxLineW + 76 * ui));
        const lineStep = Math.round(23 * ui);
        const ribH = Math.round(lines.length * lineStep + 22 * ui);
        const cx = sw * 0.5;
        const by = Math.round(sh * 0.14) + slideY;

        // Soft feathered dark wine-obsidian anime subtitle ribbon
        drawFeatheredStrip(sb, cx, by, ribW, ribH, 14, 3, 7, 196 * ease, 18);
        // Inner crimson magic glow wash along center
        drawFeatheredStrip(sb, cx, by + 2, ribW * 0.84, ribH - 4, 86, 14, 18, 54 * ease, 14);
        // Fine gold & crimson filigree hairlines
        const lineH = Math.max(1, Math.round(1.5 * ui));
        drawFeatheredStrip(sb, cx, by, ribW * 0.94, lineH, 255, 206, 98, 225 * ease, 14);
        drawFeatheredStrip(sb, cx, by + ribH - lineH, ribW * 0.94, lineH, 255, 92, 46, 215 * ease, 14);

        // Sleek luminous channeling progress bar embedded smoothly above bottom filigree
        const barW = Math.round(ribW * 0.66);
        const barX = Math.round(cx - barW * 0.5);
        const barY = by + ribH - Math.round(6 * ui);
        const barH = Math.max(2, Math.round(2.5 * ui));
        const fillW = Math.round(barW * hud.chantProgress);
        fillRect(sb, barX, barY, barW, barH, rgba(46, 10, 14, 180 * ease));
        if (fillW > 0) {
            fillRect(sb, barX, barY, fillW, barH, rgba(255, Math.round(196 - 108 * hud.chantProgress), 48, 245 * ease));
            fillRect(sb, barX, barY, fillW, Math.max(1, Math.floor(barH * 0.5)), rgba(255, 245, 196, 210 * ease));
        }

        // Additive anamorphic star crest on top hairline & glowing progress spark bead
        const flareTex = fxTexture('ExplosionEyeFlare');
        if (flareTex) {
            const crestW = Math.round(48 * ui * (0.92 + Math.sin(hud.age * 0.2) * 0.08));
            const crestH = Math.round(20 * ui);
            sb[DRAW_RECT](
                flareTex,
                Rectangle.new(Math.round(cx - crestW * 0.5), Math.round(by - crestH * 0.48), crestW, crestH),
                addCol(255, 185, 78, 0.90 * ease)
            );
            if (fillW > 2) {
                const orbSz = Math.round(18 * ui);
                sb[DRAW_RECT](
                    flareTex,
                    Rectangle.new(Math.round(barX + fillW - orbSz * 0.5), Math.round(barY + barH * 0.5 - orbSz * 0.5), orbSz, orbSz),
                    addCol(255, 236, 165, 0.92 * ease)
                );
            }
        }

        // Queue crisp anime subtitle text (flushed in dedicated Deferred pass on top!)
        for (let i = 0; i < lines.length; i++) {
            const ty = by + Math.round(7 * ui) + i * lineStep;
            queueText(lines[i], cx, ty, rgba(255, 244, 212, 255 * ease), textScale, 'center', rgba(18, 3, 8, 245 * ease));
        }
    }

    // 2. Blazing "Explosion!!" / "EXPLOSION!!" Impact Callout with Wide Anamorphic Lens Flare!
    const callTicks = Math.max(hud.shoutTicks, hud.boomTicks);
    if (callTicks > 0) {
        const isBoom = hud.boomTicks > 0;
        const alpha = Math.min(1, callTicks / 24);
        const jitterAmp = (isBoom ? (callTicks > 75 ? 6 : 2) : (callTicks > 80 ? 3.5 : 1.2)) * ui;
        const jx = (Math.random() - 0.5) * jitterAmp;
        const jy = (Math.random() - 0.5) * jitterAmp;
        const cx = sw * 0.5 + jx;
        const boomY = Math.round(sh * 0.155) + jy;
        const label = isBoom ? 'EXPLOSION!!' : 'Explosion!!';
        const sc = (isBoom ? 1.54 : 1.34) * ui;

        const flareTex = fxTexture('ExplosionEyeFlare');
        if (flareTex) {
            const fw = Math.round((isBoom ? 460 : 340) * ui * (0.92 + Math.sin(hud.age * 0.6) * 0.12));
            const fh = Math.round((isBoom ? 92 : 68) * ui);
            const cyF = Math.round(boomY + 15 * ui);
            sb[DRAW_RECT](flareTex, Rectangle.new(Math.round(cx - fw * 0.5), Math.round(cyF - fh * 0.5), fw, fh), addCol(255, 92, 32, 0.88 * alpha));
            sb[DRAW_RECT](flareTex, Rectangle.new(Math.round(cx - fw * 0.32), Math.round(cyF - fh * 0.30), Math.round(fw * 0.64), Math.round(fh * 0.60)), addCol(255, 236, 150, 0.95 * alpha));
        }

        const pulseCol = (Math.floor(hud.age / 3) % 2 === 0)
            ? rgba(255, 244, 152, 255 * alpha)
            : rgba(255, 112, 42, 255 * alpha);
        queueText(label, cx, boomY, pulseCol, sc, 'center', rgba(36, 4, 8, 255 * alpha));
    }

    // 3. Faithful Collapse Exhaustion Quote (centered cleanly above bottom mobile touch controls!)
    if (hud.collapseQuoteTicks > 0 && hud.boomTicks <= 15) {
        const a = Math.min(1, hud.collapseQuoteTicks / 30);
        const qy = Math.round(sh * 0.60);
        drawFeatheredStrip(sb, sw * 0.5, qy - Math.round(4 * ui), Math.min(sw * 0.54, 360 * ui), Math.round(28 * ui), 14, 3, 7, 175 * a, 14);
        queueText('*thud*  ...Out of mana. Worth it.', sw * 0.5, qy, rgba(255, 224, 182, 255 * a), 0.78 * ui, 'center', rgba(16, 4, 8, 240 * a));
    }

    // 4. Cooldown Toast when tapping on 1-minute cooldown
    if (hud.toastTicks > 0 && hud.toastText) {
        const a = Math.min(1, hud.toastTicks / 20);
        const ty = Math.round(sh * 0.56);
        drawFeatheredStrip(sb, sw * 0.5, ty - Math.round(4 * ui), Math.min(sw * 0.52, 350 * ui), Math.round(26 * ui), 22, 4, 8, 180 * a, 12);
        queueText(hud.toastText, sw * 0.5, ty, rgba(255, 152, 128, 255 * a), 0.76 * ui, 'center', rgba(18, 4, 8, 240 * a));
    }

    flushTexts(sb);
}

// ---------------- ModPlayer: Collapse Physics & 1-Minute Cooldown ----------------
export class ExplosionPlayer extends ModPlayer {
    PostUpdate(player) {
        if (!player || !player.active) return;
        const st = getPState(player.whoAmI);
        if (st.cooldown > 0) st.cooldown--;

        // Faithful Megumin collapse for 4.5s right at the 54.78s audio thud!
        if (st.collapse > 0) {
            st.collapse--;
            try {
                player.velocity.X *= 0.68;
                player.maxRunSpeed *= 0.16;
                player.accRunSpeed *= 0.16;
                player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.80);
                const dir = player.direction >= 0 ? 1 : -1;
                const elapsed = EXPLOSION_COLLAPSE_TICKS - st.collapse;
                // Dramatic fast fall + subtle impact bounce at frame 14 + slow recovery rise in last 32 frames!
                let tip = 1.0;
                if (elapsed < 14) {
                    const u = elapsed / 14;
                    tip = u * u * 1.08;
                } else if (elapsed < 22) {
                    const b = (elapsed - 14) / 8;
                    tip = 1.08 - Math.sin(b * Math.PI) * 0.10 - b * 0.08;
                } else if (st.collapse < 32) {
                    tip = st.collapse / 32;
                }
                player.fullRotation = dir * 1.48 * tip;
                player.headRotation = 0;

                // Ground impact dust puff right when face hits the dirt!
                if (Main.netMode !== 2 && elapsed === 14) {
                    for (let k = 0; k < 10; k++) {
                        const d = Terraria.Dust.NewDustPerfect(
                            Vector2.new(player.Center.X + dir * (12 + Math.random() * 14), player.position.Y + player.height - 2),
                            31, Vector2.new((Math.random() - 0.5) * 3.2, -0.8 - Math.random() * 1.8), 60, Color.White, 1.15
                        );
                        if (d) d.noGravity = false;
                    }
                }
                // Orbiting dizzy golden stars above head while face-planted
                if (Main.netMode !== 2 && st.collapse % 8 === 0) {
                    const a = st.collapse * 0.28;
                    const d = Terraria.Dust.NewDustPerfect(
                        Vector2.new(player.Center.X + dir * 14 + Math.cos(a) * 14, player.position.Y + 4 + Math.sin(a) * 5),
                        228, Vector2.new(0, -0.5), 0, Color.White, 0.95
                    );
                    if (d) d.noGravity = true;
                }
            } catch (_) { }
            if (st.collapse === 0) {
                try { player.fullRotation = 0; player.headRotation = 0; } catch (_) { }
            }
        }
    }

    UpdateDead(player) {
        if (!player) return;
        const st = getPState(player.whoAmI);
        st.collapse = 0;
        st.activeProjId = -1;
        try { player.fullRotation = 0; player.headRotation = 0; } catch (_) { }
        if (player.whoAmI === Main.myPlayer) {
            stopExplosionAudio();
            clearExplosionHudCast();
            hud.collapseQuoteTicks = 0;
        }
    }
}

// ---------------- ModSystem Lifecycle Cleanup ----------------
export class ExplosionSystem extends ModSystem {
    PreSaveAndQuit() {
        stopExplosionAudio();
        playerStates.clear();
        clearExplosionHudCast();
        hud.boomTicks = 0;
        hud.collapseQuoteTicks = 0;
        hud.skyDarken = 0;
        hud.vignetteAlpha = 0;
        hud.flashAlpha = 0;
        hud.impactFrame = 0;
    }

    OnWorldUnload() {
        this.PreSaveAndQuit();
    }
}

// ---------------- HookHub Dual Interface Layer Installer ----------------
let hudInstalled = false;
let atmoLayer = null;
let subLayer = null;
let hudTick = 0;

function makeLayer(name) {
    const scaleNone = InterfaceScaleType ? (InterfaceScaleType.None ?? InterfaceScaleType.UI) : null;
    if (!LegacyGameInterfaceLayer || scaleNone === null) return null;
    const lyr = LegacyGameInterfaceLayer.new();
    try {
        lyr['void .ctor(string name, InterfaceScaleType scaleType)'](name, scaleNone);
    } catch (_) {
        lyr.Name = name;
        lyr.ScaleType = scaleNone;
    }
    return lyr;
}

function ensureHudLayers() {
    try {
        const list = Main.instance?._gameInterfaceLayers;
        if (!list) return;
        if (!atmoLayer) atmoLayer = makeLayer(ATMO_LAYER_NAME);
        if (!subLayer) subLayer = makeLayer(SUBTITLE_LAYER_NAME);

        // 1. Insert Atmosphere layer at index 0 (behind hotbar, hearts & touch buttons -> zero UI clash!)
        if (atmoLayer) {
            const count = Number(list.Count) || 0;
            let found = false;
            for (let i = 0; i < count; i++) {
                const it = list.get_Item(i);
                if (it && it.Name === ATMO_LAYER_NAME) { found = true; break; }
            }
            if (!found) list.Insert(0, atmoLayer);
        }
        // 2. Insert Subtitles layer cleanly before Mouse Text / Cursor
        if (subLayer) {
            const count = Number(list.Count) || 0;
            let found = false;
            let insertAt = count;
            for (let i = 0; i < count; i++) {
                const it = list.get_Item(i);
                if (it && it.Name === SUBTITLE_LAYER_NAME) { found = true; break; }
                if (it && (it.Name === 'Vanilla: Mouse Text' || it.Name === 'Vanilla: Cursor')) {
                    if (insertAt === count) insertAt = i;
                }
            }
            if (!found) list.Insert(insertAt, subLayer);
        }
    } catch (_) { }
}

export function InitExplosionHUD() {
    if (hudInstalled) return;
    hudInstalled = true;
    registerInterfaceLayerDraw(ATMO_LAYER_NAME, () => {
        try { drawExplosionAtmosphere(); } catch (_) { }
        return true;
    });
    registerInterfaceLayerDraw(SUBTITLE_LAYER_NAME, () => {
        try { drawExplosionSubtitles(); } catch (_) { }
        return true;
    });
    registerUIStateUpdate(null, () => {
        updateExplosionAudioPause();
        if (!Main.gamePaused && !Main.gameInactive && !Main.gameMenu) tickHud();
        if (++hudTick % 15 === 0) ensureHudLayers();
    });
}
