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
export const EXPLOSION_WIDE_MANA = 150;       // Wide Swing Explosion cost
export const EXPLOSION_HEAVY_MANA = 200;      // Heavy Charged Explosion cost (100% crit + Abyssal Ribbons + Laser Flash)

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

// ---------------- Per-Player Cooldown, Cast Lock, Interrupt & Collapse State ----------------
const playerStates = new Map();

function getPState(pid) {
    let st = playerStates.get(pid);
    if (!st) {
        st = {
            cooldown: 0,
            collapse: 0,
            activeProjId: -1,
            lastWarnTick: -999,
            castLocked: false,
            lockedSlot: -1,
            lastLife: -1,
            interrupted: false,
        };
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
    if (projId === undefined || st.activeProjId === projId) {
        st.activeProjId = -1;
        st.castLocked = false;
        st.lockedSlot = -1;
        st.interrupted = false;
    }
}

export function beginExplosionCastLock(player, projId) {
    if (!player) return;
    const st = getPState(player.whoAmI);
    st.activeProjId = projId;
    st.castLocked = true;
    st.interrupted = false;
    st.lockedSlot = Math.max(0, Math.min(9, Number(player.selectedItem) || 0));
    st.lastLife = Number(player.statLife) || 0;
}

export function releaseExplosionCastLock(pid) {
    const st = getPState(pid);
    st.castLocked = false;
    st.lockedSlot = -1;
}

export function hasActiveExplosion(pid) {
    const st = getPState(pid);
    if (st.activeProjId < 0 || st.activeProjId >= Main.maxProjectiles) return false;
    const p = Main.projectile[st.activeProjId];
    if (p && p.active) return true;
    st.activeProjId = -1;
    st.castLocked = false;
    st.lockedSlot = -1;
    st.interrupted = false;
    return false;
}

export function isExplosionCastLocked(pid) {
    if (!Number.isFinite(pid) || pid < 0) return false;
    const st = getPState(pid);
    if (!st.castLocked || st.interrupted) return false;
    return hasActiveExplosion(pid);
}

export function isExplosionInterrupted(pid) {
    const st = getPState(pid);
    return !!st.interrupted;
}

export function notifyExplosionPlayerHurt(pid) {
    const st = getPState(pid);
    if (!st.castLocked || st.interrupted) return false;
    if (!hasActiveExplosion(pid)) {
        st.castLocked = false;
        st.lockedSlot = -1;
        return false;
    }
    // Immediately release movement & hotbar lock so the player can move, dodge & switch weapons!
    st.interrupted = true;
    st.castLocked = false;
    st.lockedSlot = -1;
    // Brief 2s recovery grace (no 1-minute exhaustion penalty when interrupted before detonation!)
    if (st.cooldown < 120) st.cooldown = 120;
    if (pid === Main.myPlayer) {
        stopExplosionAudio();
        clearExplosionHudCast();
        hud.toastText = 'Cast interrupted! Magic dispersing...';
        hud.toastTicks = 95;
    }
    return true;
}

export function isExplosionActive() {
    try {
        if (activeAudio !== null) return true;
        const myId = Number(Main.myPlayer);
        if (Number.isFinite(myId) && myId >= 0) {
            const st = getPState(myId);
            if (!st.interrupted && hasActiveExplosion(myId)) return true;
        }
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
    if (getExplosionCooldownSeconds(player) > 0) return false;
    if ((Number(player.statMana) || 0) < EXPLOSION_WIDE_MANA) return false;
    return true;
}

export function triggerExplosionHudToast(text, ticks = 75) {
    hud.toastText = String(text || '');
    hud.toastTicks = ticks;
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
    } else if (!hasActiveExplosion(player.whoAmI) && (Number(player.statMana) || 0) < EXPLOSION_WIDE_MANA) {
        hud.toastText = `Not enough mana! Need ${EXPLOSION_WIDE_MANA} MP (${EXPLOSION_HEAVY_MANA} for Heavy)`;
        hud.toastTicks = 75;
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
let audioLastHwPollMs = 0;
const AUDIO_HW_POLL_MS = 500; // MediaPlayer.getCurrentPosition() JNI poll interval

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
        audioLastHwPollMs = audioStartWallMs;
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
        // Reuse ONE empty C# object[] instead of allocating a new array on every poll
        if (!activeAudio.emptyArgs) activeAudio.emptyArgs = activeAudio.args([]);
        const ms = Number(audioCallInt(activeAudio.player, 'getCurrentPosition', activeAudio.emptyArgs));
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
    // Gentle hardware clock pull when MediaPlayer.getCurrentPosition() is available.
    // Polled at most every 500ms (JNI round-trips are expensive on Android); wall clock covers the gaps.
    if (audioPausedAtMs === 0 && (now - audioLastHwPollMs) >= AUDIO_HW_POLL_MS) {
        audioLastHwPollMs = now;
        const hwSec = getExplosionAudioPosSec();
        if (hwSec >= 0 && Math.abs(hwSec - wallSec) > 0.05 && Math.abs(hwSec - wallSec) < 2.5) {
            // Polls are rare now, so correct half of the drift per poll
            audioStartWallMs += Math.round((wallSec - hwSec) * 500);
            wallSec = Math.max(0, (now - audioStartWallMs - audioTotalPausedMs) / 1000);
        }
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
    heavyMode: false,   // true during Heavy (200 MP) cast -> stronger crimson red screen vignette!
    shoutTicks: 0,      // ticks remaining for vocal "Explosion!!" callout (35.85s..37.85s)
    boomTicks: 0,       // ticks remaining for detonation "EXPLOSION!!" impact banner (44.05s+)
    skyDarken: 0,       // 0..0.50 cinematic crimson-violet twilight sky darkening during chant
    vignetteAlpha: 0,
    flashAlpha: 0,
    flashRgb: [255, 240, 185],
    impactFrame: 0,
    collapseQuoteTicks: 0,
    toastText: '',
    toastTicks: 0,
    age: 0,
};

export function setExplosionHudChant(text, progress, vignette, skyDark = -1, isHeavy = false) {
    hud.chantActive = true;
    hud.heavyMode = !!isHeavy;
    if (text !== hud.lastChantText) {
        hud.lastChantText = text;
        if (text) hud.lineFade = 0;
    }
    hud.chantText = text;
    hud.chantProgress = Math.max(0, Math.min(1, progress));
    hud.vignetteAlpha = Math.max(hud.vignetteAlpha, vignette);
    const maxSky = hud.heavyMode ? 0.50 : 0.44;
    const targetSky = skyDark >= 0 ? skyDark : (hud.chantProgress * (hud.heavyMode ? 0.48 : 0.40));
    hud.skyDarken = Math.max(hud.skyDarken, Math.min(maxSky, targetSky));
}

export function triggerExplosionHudShout() {
    hud.shoutTicks = 120; // ~2.0s blazing callout while Megumin shouts "Explosion!!" (35.85s..37.85s)
    hud.flashAlpha = Math.max(hud.flashAlpha, 0.36);
    hud.flashRgb = [255, 118, 48];
}

export function triggerExplosionHudImpactFrame(frames = 15) {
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
    hud.vignetteAlpha = hud.heavyMode ? 0.95 : 0.84;
    hud.skyDarken = hud.heavyMode ? 0.42 : 0.34;
}

export function triggerExplosionHudPulse(alpha = 0.32, rgb = [255, 165, 58]) {
    hud.flashAlpha = Math.max(hud.flashAlpha, alpha);
    hud.flashRgb = rgb;
}

export function clearExplosionHudCast() {
    hud.chantActive = false;
    hud.heavyMode = false;
    hud.chantText = '';
    hud.lastChantText = '';
    hud.lineFade = 0;
    hud.shoutTicks = 0;
}

// Premultiplied RGBA for XNA/Terraria's BlendState.AlphaBlend (One, InvSrcAlpha):
// RGB MUST be multiplied by alpha/255 or translucent shapes glow additively instead of fading out!
function rgba(r, g, b, a) {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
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

// Single silky-smooth premultiplied anime ribbon texture (zero sliced-rect seams, zero banding!)
function drawRibbonPanel(sb, cx, y, totalW, h, alpha = 1) {
    const a = Math.max(0, Math.min(1, alpha));
    if (a <= 0.01) return;
    const left = Math.round(cx - totalW * 0.5);
    const ribTex = fxTexture('ExplosionSubtitleRibbon');
    if (ribTex) {
        sb[DRAW_RECT](ribTex, Rectangle.new(left, Math.round(y), Math.round(totalW), Math.round(h)), rgba(255, 255, 255, 255 * a));
    } else {
        fillRect(sb, left, y, totalW, h, rgba(16, 4, 9, 210 * a));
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
        if (hud.vignetteAlpha <= 0.01 && hud.boomTicks <= 0) hud.heavyMode = false;
    }
}

// Layer 1 (index 0, BEHIND hotbar/hearts/touch buttons): Edge-to-edge full-screen crimson twilight, vignette & 3-stage Laser Flash!
function drawExplosionAtmosphere() {
    if (Main.gameMenu) return;
    const any = hud.skyDarken > 0.005 || hud.vignetteAlpha > 0.01 || hud.flashAlpha > 0.01 || hud.impactFrame > 0;
    if (!any) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const { w: sw, h: sh } = getViewport();
    const ox = -128, oy = -128, ow = sw + 256, oh = sh + 256;

    beginIdentityBatch(sb);

    // 1. Cinematic KonoSuba Crimson-Violet Twilight Sky Darkening during chant!
    if (hud.skyDarken > 0.005) {
        const skyR = hud.heavyMode ? 32 : 20;
        fillRect(sb, ox, oy, ow, oh, rgba(skyR, 4, 14, Math.min(0.50, hud.skyDarken) * 235));
    }

    // 2. Symmetrical Edge-to-Edge Radial Crimson-Obsidian Vignette (stronger & deeper crimson red on Heavy!)
    if (hud.vignetteAlpha > 0.01) {
        const vig = fxTexture('ExplosionVignette');
        if (vig) {
            const pulse = 0.90 + Math.sin(hud.age * 0.18) * 0.10;
            const heavyMult = hud.heavyMode ? 1.24 : 1.0;
            const va = Math.min(1.0, hud.vignetteAlpha * heavyMult * pulse);
            const vx = -24, vy = -24, vw = sw + 48, vh = sh + 48;
            sb[DRAW_RECT](vig, Rectangle.new(vx, vy, vw, vh), rgba(255, 255, 255, va * (hud.heavyMode ? 245 : 225)));
            if (hud.vignetteAlpha > (hud.heavyMode ? 0.14 : 0.28)) {
                const baseThresh = hud.heavyMode ? 0.14 : 0.28;
                const bloom = Math.min(hud.heavyMode ? 0.72 : 0.40, (hud.vignetteAlpha - baseThresh) * (hud.heavyMode ? 0.96 : 0.65)) * pulse;
                sb[DRAW_RECT](vig, Rectangle.new(vx, vy, vw, vh), addCol(255, hud.heavyMode ? 36 : 72, hud.heavyMode ? 18 : 24, bloom));
            }
        }
    }

    // 3. Heavy-Only Pre-Detonation 3-Frame Expanding/Widening Centered Laser Flash (background stays slightly visible!)
    if (hud.impactFrame > 0) {
        // 3 progressive rapidly-growing stages across 15 ticks (~250ms):
        // Stage 1 (ticks 15..11): ignition hairline | Stage 2 (ticks 10..6): rapid widening | Stage 3 (ticks 5..1): full-screen surge!
        const stage = hud.impactFrame >= 11 ? 1 : (hud.impactFrame >= 6 ? 2 : 3);
        const ui = Math.max(0.72, Math.min(1.15, sh / 540));

        // Translucent dark crimson-black backdrop (lowered opacity so background & circles remain slightly noticeable!)
        const bgAlpha = stage === 1 ? 162 : (stage === 2 ? 178 : 192);
        fillRect(sb, ox, oy, ow, oh, rgba(5, 0, 2, bgAlpha));

        // Exact geometric dead center of the viewport (Glow & PrismaticStar are 100% centered symmetric textures!)
        const cx = Math.round(sw * 0.5);
        const cy = Math.round(sh * 0.5);
        const glowTex = fxTexture('Glow');
        const starTex = fxTexture('ExplosionPrismaticStar');

        const minDim = Math.min(sw, sh);
        const bloomR = Math.round(minDim * (stage === 1 ? 0.34 : (stage === 2 ? 0.60 : 0.92)));
        const beamW  = Math.round(sw * (stage === 1 ? 0.58 : (stage === 2 ? 0.98 : 1.28)));
        const outerH = Math.max(10, Math.round((stage === 1 ? 12 : (stage === 2 ? 34 : 78)) * ui));
        const midH   = Math.max(5,  Math.round((stage === 1 ? 6  : (stage === 2 ? 16 : 42)) * ui));
        const coreH  = Math.max(2,  Math.round((stage === 1 ? 3  : (stage === 2 ? 7  : 18)) * ui));
        const starSz = Math.round((stage === 1 ? 70 : (stage === 2 ? 148 : 250)) * ui);

        if (glowTex) {
            // Deep crimson centered aura bloom
            sb[DRAW_RECT](glowTex, Rectangle.new(cx - bloomR, cy - bloomR, bloomR * 2, bloomR * 2),
                addCol(240, 18, 14, stage === 1 ? 0.78 : (stage === 2 ? 0.90 : 0.98)));
            // Perfectly centered, smoothly tapered horizontal laser beam (gets dramatically wider & thicker across Frames 1 -> 2 -> 3!)
            sb[DRAW_RECT](glowTex, Rectangle.new(Math.round(cx - beamW * 0.5), Math.round(cy - outerH * 0.5), beamW, outerH),
                addCol(255, 76, 24, stage === 1 ? 0.82 : (stage === 2 ? 0.92 : 0.98)));
            sb[DRAW_RECT](glowTex, Rectangle.new(Math.round(cx - beamW * 0.46), Math.round(cy - midH * 0.5), Math.round(beamW * 0.92), midH),
                addCol(255, 210, 72, 0.96));
            sb[DRAW_RECT](glowTex, Rectangle.new(Math.round(cx - beamW * 0.40), Math.round(cy - coreH * 0.5), Math.round(beamW * 0.80), coreH),
                addCol(255, 254, 236, 1.0));
        }
        if (starTex) {
            // Crisp dead-center 4-point ignition starburst growing rapidly across the 3 frames!
            sb[DRAW_RECT](starTex, Rectangle.new(Math.round(cx - starSz * 0.5), Math.round(cy - starSz * 0.5), starSz, starSz),
                addCol(255, 248, 200, 0.98));
        }
    }

    // 4. Blinding White-Gold -> Fiery Crimson Detonation Screen Flash (edge-to-edge!)
    if (hud.flashAlpha > 0.01 && hud.impactFrame <= 0) {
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

    // 1. Silky-Smooth Tapered Anime Chant Subtitle Ribbon (zero stripes, zero seams, centered cleanly below hotbar!)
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
        // Generous horizontal feather wings so text always sits inside the solid dark center plateau!
        const ribW = Math.min(sw * 0.62, Math.max(290 * ui, maxLineW + 148 * ui));
        const lineStep = Math.round(21 * ui);
        const ribH = Math.round(lines.length * lineStep + 22 * ui);
        const cx = sw * 0.5;
        const by = Math.round(sh * 0.135) + slideY;

        drawRibbonPanel(sb, cx, by, ribW, ribH, ease);

        // Sleek luminous channeling progress bar nested cleanly inside bottom margin
        const barW = Math.round(ribW * 0.56);
        const barX = Math.round(cx - barW * 0.5);
        const barY = by + ribH - Math.round(8 * ui);
        const barH = Math.max(2, Math.round(2.5 * ui));
        const fillW = Math.round(barW * hud.chantProgress);
        fillRect(sb, barX, barY, barW, barH, rgba(36, 8, 12, 195 * ease));
        if (fillW > 0) {
            fillRect(sb, barX, barY, fillW, barH, rgba(255, Math.round(196 - 108 * hud.chantProgress), 48, 245 * ease));
            fillRect(sb, barX, barY, fillW, Math.max(1, Math.floor(barH * 0.5)), rgba(255, 245, 196, 220 * ease));
        }

        // Subtle glowing spark bead at the live tip of the progress bar
        const flareTex = fxTexture('ExplosionEyeFlare');
        if (flareTex && fillW > 2) {
            const orbSz = Math.round(16 * ui);
            sb[DRAW_RECT](
                flareTex,
                Rectangle.new(Math.round(barX + fillW - orbSz * 0.5), Math.round(barY + barH * 0.5 - orbSz * 0.5), orbSz, orbSz),
                addCol(255, 236, 165, 0.90 * ease)
            );
        }

        // Queue crisp centered anime subtitle text (flushed in fresh Deferred pass on top!)
        for (let i = 0; i < lines.length; i++) {
            const ty = by + Math.round(6 * ui) + i * lineStep;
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
        drawRibbonPanel(sb, sw * 0.5, qy - Math.round(5 * ui), Math.min(sw * 0.58, 390 * ui), Math.round(30 * ui), a);
        queueText('*thud*  ...Out of mana. Worth it.', sw * 0.5, qy, rgba(255, 224, 182, 255 * a), 0.78 * ui, 'center', rgba(16, 4, 8, 240 * a));
    }

    // 4. Cooldown Toast when tapping on 1-minute cooldown
    if (hud.toastTicks > 0 && hud.toastText) {
        const a = Math.min(1, hud.toastTicks / 20);
        const ty = Math.round(sh * 0.56);
        drawRibbonPanel(sb, sw * 0.5, ty - Math.round(5 * ui), Math.min(sw * 0.56, 380 * ui), Math.round(28 * ui), a);
        queueText(hud.toastText, sw * 0.5, ty, rgba(255, 152, 128, 255 * a), 0.76 * ui, 'center', rgba(18, 4, 8, 240 * a));
    }

    flushTexts(sb);
}

function enforceCastLock(player, st, beforeMove) {
    try {
        // Fallback damage detection in case an attack bypasses Player.Hurt
        const curLife = Number(player.statLife) || 0;
        if (st.lastLife > 0 && curLife < st.lastLife) {
            notifyExplosionPlayerHurt(player.whoAmI);
            st.lastLife = curLife;
            return;
        }
        st.lastLife = curLife;

        // Lock ALL player movement controls, dashes, wings, grapples & mounts until detonation or attacked!
        player.controlLeft = false;
        player.controlRight = false;
        player.controlJump = false;
        player.controlUp = false;
        player.controlDown = false;
        player.controlHook = false;
        player.controlMount = false;
        player.releaseJump = false;
        if (beforeMove) {
            player.maxRunSpeed = 0;
            player.accRunSpeed = 0;
            player.runAcceleration = 0;
            player.moveSpeed = 0;
            player.wingTime = 0;
            player.dashDelay = 5;
            // controlHook is forced false every frame, so no new hook can fire: clear existing hooks on the
            // first locked frame, then only every 30 ticks as a safety net (avoids a C# call every frame).
            st.hookClearTick = (st.hookClearTick || 0) + 1;
            if (st.hookClearTick % 30 === 1) {
                try { player.RemoveAllGrapplingHooks(); } catch (_) { }
            }
        }
        // Keep vertical gravity/arcane hover smooth while preventing any horizontal running/sliding!
        player.velocity = Vector2.new(0, player.velocity.Y);

        // Lock hotbar slot & keep itemAnimation/itemTime active so Terraria won't process buffered swaps!
        player.changeItem = -1;
        player.itemTime = Math.max(Number(player.itemTime) || 0, 4);
        player.itemAnimation = Math.max(Number(player.itemAnimation) || 0, 4);
        if (st.lockedSlot >= 0 && Number(player.selectedItem) !== st.lockedSlot) {
            try {
                const sis = player.selectedItemState;
                if (sis) {
                    sis['void Select(int item)'](st.lockedSlot);
                    player.selectedItemState = sis;
                }
            } catch (_) { }
        }
    } catch (_) { }
}

const cleanupCallbacks = [];
export function registerExplosionCleanup(fn) {
    if (typeof fn === 'function') cleanupCallbacks.push(fn);
}

export function resetExplosionSession() {
    stopExplosionAudio();
    playerStates.clear();
    clearExplosionHudCast();
    hud.boomTicks = 0;
    hud.collapseQuoteTicks = 0;
    hud.toastText = '';
    hud.toastTicks = 0;
    hud.skyDarken = 0;
    hud.vignetteAlpha = 0;
    hud.flashAlpha = 0;
    hud.impactFrame = 0;
    for (let i = 0; i < cleanupCallbacks.length; i++) {
        try { cleanupCallbacks[i](); } catch (_) { }
    }
}

// ---------------- ModPlayer: Cast Lock, Interrupt, Collapse Physics & 1-Minute Cooldown ----------------
export class ExplosionPlayer extends ModPlayer {
    OnEnterWorld(player) {
        resetExplosionSession();
        if (player) {
            try { player.fullRotation = 0; player.headRotation = 0; } catch (_) { }
        }
    }

    UpdateEquips(player) {
        if (!player || !player.active) return;
        const st = getPState(player.whoAmI);
        if (isExplosionCastLocked(player.whoAmI)) {
            enforceCastLock(player, st, true);
        } else if (st.collapse > 0) {
            // Face-planted Megumin cannot walk or jump until she gets back up!
            try {
                player.controlLeft = false;
                player.controlRight = false;
                player.controlJump = false;
                player.controlHook = false;
                player.maxRunSpeed = 0;
                player.accRunSpeed = 0;
                player.moveSpeed = 0;
                player.wingTime = 0;
            } catch (_) { }
        }
    }

    PreItemCheck(player) {
        if (!player || !player.active) return true;
        const st = getPState(player.whoAmI);
        if (isExplosionCastLocked(player.whoAmI)) {
            try {
                player.changeItem = -1;
                if (st.lockedSlot >= 0 && Number(player.selectedItem) !== st.lockedSlot) {
                    const sis = player.selectedItemState;
                    if (sis) {
                        sis['void Select(int item)'](st.lockedSlot);
                        player.selectedItemState = sis;
                    }
                }
            } catch (_) { }
        }
        return true;
    }

    CanUseItem(player, item) {
        if (player && isExplosionCastLocked(player.whoAmI)) return false;
        return true;
    }

    PostUpdate(player) {
        if (!player || !player.active) return;
        const st = getPState(player.whoAmI);
        if (st.cooldown > 0) st.cooldown--;

        if (isExplosionCastLocked(player.whoAmI)) {
            enforceCastLock(player, st, false);
        }

        // Faithful Megumin collapse for 4.5s right at the 54.78s audio thud!
        if (st.collapse > 0) {
            st.collapse--;
            try {
                player.velocity = Vector2.new(player.velocity.X * 0.55, player.velocity.Y);
                player.maxRunSpeed = 0;
                player.accRunSpeed = 0;
                player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.80);
                const dir = player.direction >= 0 ? 1 : -1;
                const elapsed = EXPLOSION_COLLAPSE_TICKS - st.collapse;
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

                if (Main.netMode !== 2 && elapsed === 14) {
                    for (let k = 0; k < 10; k++) {
                        const d = Terraria.Dust.NewDustPerfect(
                            Vector2.new(player.Center.X + dir * (12 + Math.random() * 14), player.position.Y + player.height - 2),
                            31, Vector2.new((Math.random() - 0.5) * 3.2, -0.8 - Math.random() * 1.8), 60, Color.White, 1.15
                        );
                        if (d) d.noGravity = false;
                    }
                }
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
        st.castLocked = false;
        st.lockedSlot = -1;
        st.interrupted = false;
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
        resetExplosionSession();
    }

    OnWorldUnload() {
        resetExplosionSession();
    }
}

// ---------------- HookHub Dual Interface Layer + Mobile Hotbar Lock + Hurt Interrupt Installer ----------------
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

        if (atmoLayer) {
            const count = Number(list.Count) || 0;
            let found = false;
            for (let i = 0; i < count; i++) {
                const it = list.get_Item(i);
                if (it && it.Name === ATMO_LAYER_NAME) { found = true; break; }
            }
            if (!found) list.Insert(0, atmoLayer);
        }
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

function installHotbarAndHurtHooks() {
    // 1. Lock Android/mobile touch hotbar switching, scroll, navigation & keybinds while Explosion is casting!
    try {
        const GUIHotbar = NC('', 'GUIHotbar');
        if (GUIHotbar) {
            const blockSigs = [
                'void SetItem(int item)',
                'void UpdateHotbarNavigation()',
                'void UpdateHotbarKeybinds()',
                'void UpdateHotbarScroll()',
            ];
            for (let i = 0; i < blockSigs.length; i++) {
                try {
                    GUIHotbar[blockSigs[i]].hook((original, ...args) => {
                        if (isExplosionCastLocked(Number(Main.myPlayer))) return;
                        return original(...args);
                    });
                } catch (_) { }
            }
        }
    } catch (_) { }

    // 2. Detect ANY enemy/projectile/trap attack on the player during cast -> instant unlock & smooth VFX settle!
    try {
        const hurtSig = 'double Hurt(PlayerDeathReason damageSource, int Damage, int hitDirection, bool pvp, bool quiet, bool Crit, int cooldownCounter, bool dodgeable)';
        Terraria.Player[hurtSig].hook((original, self, damageSource, Damage, hitDirection, pvp, quiet, Crit, cooldownCounter, dodgeable) => {
            const dealt = original(self, damageSource, Damage, hitDirection, pvp, quiet, Crit, cooldownCounter, dodgeable);
            try {
                if (Number(dealt) > 0 && self && isExplosionCastLocked(self.whoAmI)) {
                    notifyExplosionPlayerHurt(self.whoAmI);
                }
            } catch (_) { }
            return dealt;
        });
    } catch (_) { }
}

export function InitExplosionHUD() {
    if (hudInstalled) return;
    hudInstalled = true;
    installHotbarAndHurtHooks();
    registerInterfaceLayerDraw(ATMO_LAYER_NAME, () => {
        try { drawExplosionAtmosphere(); } catch (_) { }
        return true;
    });
    registerInterfaceLayerDraw(SUBTITLE_LAYER_NAME, () => {
        try { drawExplosionSubtitles(); } catch (_) { }
        return true;
    });
    let wasInMenu = true;
    registerUIStateUpdate(null, () => {
        try {
            const inMenu = !!Main.gameMenu;
            if (inMenu && !wasInMenu) {
                resetExplosionSession();
            }
            wasInMenu = inMenu;
            updateExplosionAudioPause();
            if (!Main.gamePaused && !Main.gameInactive && !inMenu) tickHud();
            if (++hudTick % 15 === 0) ensureHudLayers();
        } catch (_) { }
    });
}
