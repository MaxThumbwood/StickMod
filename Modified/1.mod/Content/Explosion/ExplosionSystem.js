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

const LAYER_NAME = 'StickMod: Explosion HUD';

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

// ---------------- Cinematic HUD State (Chant Text, Vignette, Impact Frame, Flash) ----------------
const hud = {
    chantText: '',
    chantProgress: 0,   // 0..1 during chant + gathering
    chantActive: false,
    shoutTicks: 0,      // ticks remaining for vocal "Explosion!!" callout (35.85s..37.85s)
    boomTicks: 0,       // ticks remaining for detonation "EXPLOSION!!" impact banner (44.05s+)
    vignetteAlpha: 0,
    flashAlpha: 0,
    flashRgb: [255, 240, 185],
    impactFrame: 0,
    letterbox: 0,
    collapseQuoteTicks: 0,
    toastText: '',
    toastTicks: 0,
    age: 0,
};

export function setExplosionHudChant(text, progress, vignette, letterboxTarget) {
    hud.chantActive = true;
    hud.chantText = text;
    hud.chantProgress = Math.max(0, Math.min(1, progress));
    hud.vignetteAlpha = Math.max(hud.vignetteAlpha, vignette);
    hud.letterbox += (letterboxTarget - hud.letterbox) * 0.14;
}

export function triggerExplosionHudShout() {
    hud.shoutTicks = 120; // ~2.0s blazing callout while Megumin shouts "Explosion!!" (35.85s..37.85s)
    hud.flashAlpha = Math.max(hud.flashAlpha, 0.36);
    hud.flashRgb = [255, 118, 48];
}

export function triggerExplosionHudImpactFrame(frames = 6) {
    hud.impactFrame = Math.max(hud.impactFrame, frames);
}

export function triggerExplosionHudBoom() {
    hud.chantActive = false;
    hud.chantText = '';
    hud.shoutTicks = 0;
    hud.boomTicks = 120;
    hud.flashAlpha = 0.96;
    hud.flashRgb = [255, 246, 200];
    hud.vignetteAlpha = 0.78;
}

export function triggerExplosionHudPulse(alpha = 0.32, rgb = [255, 165, 58]) {
    hud.flashAlpha = Math.max(hud.flashAlpha, alpha);
    hud.flashRgb = rgb;
}

export function clearExplosionHudCast() {
    hud.chantActive = false;
    hud.chantText = '';
    hud.shoutTicks = 0;
}

function rgba(r, g, b, a) {
    return Color.new(Math.round(r), Math.round(g), Math.round(b), Math.max(0, Math.min(255, Math.round(a))));
}

function measureStr(t) {
    try {
        const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](String(t));
        return { x: Number(v.X) || String(t).length * 9, y: Number(v.Y) || 24 };
    } catch (_) {
        return { x: String(t).length * 9, y: 24 };
    }
}

const textQueue = [];
let tmpOrigin = null;

function queueText(t, x, y, col, scale = 0.8, align = 'center', borderAlpha = 1) {
    if (!t) return;
    textQueue.push({ t: String(t), x, y, col, scale, align, borderAlpha });
}

function flushTexts(sb) {
    if (!textQueue.length) return;
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    try {
        sb['void End()']();
        sb[SB_BEGIN](SpriteSortMode.Deferred, null, null, null, null, null, XMatrix.Identity, true);
    } catch (_) { }
    const origin = tmpOrigin || (tmpOrigin = Vector2.new(0, 0));
    for (let i = 0; i < textQueue.length; i++) {
        const e = textQueue[i];
        let px = e.x;
        if (e.align === 'center') px -= measureStr(e.t).x * e.scale * 0.5;
        else if (e.align === 'right') px -= measureStr(e.t).x * e.scale;
        const border = rgba(12, 2, 6, 255 * e.borderAlpha);
        try { Utils[DRAW_TEXT](sb, font, e.t, px, e.y, e.col, border, origin, e.scale); } catch (_) { }
    }
    textQueue.length = 0;
}

function fillRect(sb, x, y, w, h, col) {
    if (w <= 0 || h <= 0) return;
    const pix = Terraria.GameContent.TextureAssets.MagicPixel.Value;
    sb[DRAW_RECT](pix, Rectangle.new(Math.round(x), Math.round(y), Math.round(w), Math.round(h)), col);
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

    if (hud.flashAlpha > 0) {
        hud.flashAlpha = Math.max(0, hud.flashAlpha - (hud.flashAlpha > 0.50 ? 0.024 : 0.014));
        if (hud.flashAlpha < 0.55 && hud.boomTicks > 0) hud.flashRgb = [255, 84, 34];
    }
    if (!hud.chantActive) {
        hud.vignetteAlpha = Math.max(0, hud.vignetteAlpha - 0.012);
        hud.letterbox *= 0.90;
        if (hud.letterbox < 0.5) hud.letterbox = 0;
    }
}

function drawExplosionHud() {
    if (Main.gameMenu) return;
    const any = hud.chantActive || hud.shoutTicks > 0 || hud.boomTicks > 0 || hud.vignetteAlpha > 0.01 ||
        hud.flashAlpha > 0.01 || hud.impactFrame > 0 || hud.letterbox > 1 ||
        hud.collapseQuoteTicks > 0 || hud.toastTicks > 0;
    if (!any) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const sw = Math.max(320, Number(Main.screenWidth) || 960);
    const sh = Math.max(200, Number(Main.screenHeight) || 540);
    textQueue.length = 0;

    // 1. Deep Crimson-Black Contrast Vignette
    if (hud.vignetteAlpha > 0.01) {
        const vig = fxTexture('ExplosionVignette');
        if (vig) {
            const pulse = 0.92 + Math.sin(hud.age * 0.22) * 0.08;
            sb[DRAW_RECT](vig, Rectangle.new(0, 0, sw, sh), rgba(255, 255, 255, Math.min(0.95, hud.vignetteAlpha * pulse) * 235));
        }
    }

    // 2. Anime Pre-Detonation Blackout Impact Frame (43.80s..44.04s)
    if (hud.impactFrame > 0) {
        fillRect(sb, 0, 0, sw, sh, rgba(10, 2, 4, 195));
    }

    // 3. Blinding White-Gold -> Crimson Explosion Screen Flash
    if (hud.flashAlpha > 0.01) {
        const [fr, fg, fb] = hud.flashRgb;
        fillRect(sb, 0, 0, sw, sh, rgba(fr, fg, fb, Math.min(0.88, hud.flashAlpha) * 230));
    }

    // 4. Subtle Cinematic Crimson Letterbox Framing during chant/blast
    const lb = Math.round(hud.letterbox);
    if (lb > 1) {
        fillRect(sb, 0, 0, sw, lb, rgba(10, 2, 4, 215));
        fillRect(sb, 0, sh - lb, sw, lb, rgba(10, 2, 4, 215));
        fillRect(sb, 0, lb - 2, sw, 2, rgba(255, 118, 42, 185));
        fillRect(sb, 0, sh - lb, sw, 2, rgba(255, 62, 42, 185));
    }

    // 5. Dramatic Live Chant Subtitle Box + Channeling Progress Bar
    if (hud.chantActive && hud.chantText && hud.shoutTicks <= 0) {
        const lines = wrapText(hud.chantText, sw < 640 ? 44 : 62);
        const boxW = Math.min(sw - 40, 620);
        const boxH = lines.length * 24 + 28;
        const bx = Math.round((sw - boxW) * 0.5);
        const by = Math.max(lb + 14, Math.round(sh * 0.13));

        fillRect(sb, bx, by, boxW, boxH, rgba(16, 3, 6, 200));
        fillRect(sb, bx, by, boxW, 2, rgba(255, 198, 76, 225));
        fillRect(sb, bx, by + boxH - 2, boxW, 2, rgba(255, 70, 42, 225));

        const progW = Math.round((boxW - 16) * hud.chantProgress);
        fillRect(sb, bx + 8, by + boxH - 10, boxW - 16, 4, rgba(45, 12, 16, 220));
        fillRect(sb, bx + 8, by + boxH - 10, progW, 4, rgba(255, Math.round(190 - 110 * hud.chantProgress), 52, 255));

        for (let i = 0; i < lines.length; i++) {
            queueText(lines[i], sw * 0.5, by + 8 + i * 24, rgba(255, 240, 196, 255), 0.80, 'center', 1);
        }
    }

    // 6. Blazing "Explosion!!" Callout (both at vocal shout 35.85s & detonation 44.05s!)
    const callTicks = Math.max(hud.shoutTicks, hud.boomTicks);
    if (callTicks > 0) {
        const isBoom = hud.boomTicks > 0;
        const alpha = Math.min(1, callTicks / 24);
        const jitterAmp = isBoom ? (callTicks > 75 ? 7 : 2) : (callTicks > 80 ? 4 : 1.5);
        const jx = (Math.random() - 0.5) * jitterAmp;
        const jy = (Math.random() - 0.5) * jitterAmp;
        const boomY = Math.round(sh * 0.15) + jy;
        const sc = isBoom ? 1.62 : 1.44;
        const pulseCol = (Math.floor(hud.age / 3) % 2 === 0)
            ? rgba(255, 236, 122, 255 * alpha)
            : rgba(255, 88, 38, 255 * alpha);
        queueText(isBoom ? 'EXPLOSION!!' : 'Explosion!!', sw * 0.5 + jx, boomY, pulseCol, sc, 'center', alpha);
    }

    // 7. Faithful Collapse Exhaustion Quote
    if (hud.collapseQuoteTicks > 0 && hud.boomTicks <= 15) {
        const a = Math.min(1, hud.collapseQuoteTicks / 30);
        const qy = Math.round(sh * 0.78);
        queueText('*thud*  ...Out of mana. Worth it.', sw * 0.5, qy, rgba(255, 214, 168, 255 * a), 0.82, 'center', a);
    }

    // 8. Cooldown Toast when tapping on 1-minute cooldown
    if (hud.toastTicks > 0 && hud.toastText) {
        const a = Math.min(1, hud.toastTicks / 20);
        queueText(hud.toastText, sw * 0.5, Math.round(sh * 0.72), rgba(255, 138, 118, 255 * a), 0.78, 'center', a);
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
                player.velocity.X *= 0.70;
                player.maxRunSpeed *= 0.20;
                player.accRunSpeed *= 0.20;
                player.fullRotationOrigin = Vector2.new(player.width * 0.5, player.height * 0.78);
                const dir = player.direction >= 0 ? 1 : -1;
                const tip = st.collapse > 30 ? 1.0 : (st.collapse / 30);
                player.fullRotation = dir * 1.44 * tip;

                if (Main.netMode !== 2 && st.collapse % 10 === 0) {
                    const a = st.collapse * 0.25;
                    const d = Terraria.Dust.NewDustPerfect(
                        Vector2.new(player.Center.X + Math.cos(a) * 14, player.position.Y - 4 + Math.sin(a) * 5),
                        228, Vector2.new(0, -0.6), 0, Color.White, 0.9
                    );
                    if (d) d.noGravity = true;
                }
            } catch (_) { }
            if (st.collapse === 0) {
                try { player.fullRotation = 0; } catch (_) { }
            }
        }
    }

    UpdateDead(player) {
        if (!player) return;
        const st = getPState(player.whoAmI);
        st.collapse = 0;
        st.activeProjId = -1;
        try { player.fullRotation = 0; } catch (_) { }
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
        hud.vignetteAlpha = 0;
        hud.flashAlpha = 0;
        hud.letterbox = 0;
    }

    OnWorldUnload() {
        this.PreSaveAndQuit();
    }
}

// ---------------- HookHub Interface Layer Installer ----------------
let hudInstalled = false;
let hudLayer = null;
let hudTick = 0;

function ensureHudLayer() {
    try {
        const list = Main.instance?._gameInterfaceLayers;
        if (!list) return;
        const count = Number(list.Count) || 0;
        if (!hudLayer && LegacyGameInterfaceLayer && InterfaceScaleType) {
            hudLayer = LegacyGameInterfaceLayer.new();
            hudLayer.Name = LAYER_NAME;
            hudLayer.ScaleType = InterfaceScaleType.UI;
        }
        if (!hudLayer) return;
        let idx = -1;
        for (let i = 0; i < count; i++) {
            const it = list.get_Item(i);
            if (it && it.Name === LAYER_NAME) { idx = i; break; }
        }
        if (idx === -1) {
            let insertAt = count;
            for (let i = 0; i < count; i++) {
                const it = list.get_Item(i);
                if (it && (it.Name === 'Vanilla: Mouse Text' || it.Name === 'Vanilla: Cursor')) { insertAt = i; break; }
            }
            list.Insert(insertAt, hudLayer);
        }
    } catch (_) { }
}

export function InitExplosionHUD() {
    if (hudInstalled) return;
    hudInstalled = true;
    registerInterfaceLayerDraw(LAYER_NAME, () => {
        try { drawExplosionHud(); } catch (_) { }
        return true;
    });
    registerUIStateUpdate(null, () => {
        updateExplosionAudioPause();
        if (!Main.gamePaused && !Main.gameInactive && !Main.gameMenu) tickHud();
        if (++hudTick % 15 === 0) ensureHudLayer();
    });
}
