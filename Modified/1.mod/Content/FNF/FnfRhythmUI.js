import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { fxTexture } from './../Sticks/StickFX.js';
import { setFnfPlayerCapture, drawFnfPlayerAt } from './../MonkeyKing/MonkeyClones.js';
import { FINAL_STRETCH_META, FINAL_STRETCH_PLAYER, FINAL_STRETCH_ENEMY } from './FinalStretchChart.js';

const { Main, Utils } = Terraria;
const { Color, Rectangle, Vector2, Effects } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const LegacyGameInterfaceLayer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const InterfaceScaleType = NC('Terraria.UI', 'InterfaceScaleType');
const GUIInstance = NC('', 'GUIInstance');
const PlayerInput = NC('Terraria.GameInput', 'PlayerInput');
const CursorManager = NC('', 'CursorManager');
const SoundEngine = NC('Terraria.Audio', 'SoundEngine');
const GUIPanel = NC('', 'GUIPanel');
const PanelLayout = NC('', 'Panel_Layout');
const LayoutCalculator = NC('', 'LayoutCalculator');
const XMatrix = NC('Microsoft.Xna.Framework', 'Matrix');
const SpriteSortMode = NC('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
const XNAUnityRunner = NC('', 'XNAUnityRunner');
const UnityScreen = NC('UnityEngine', 'Screen');
const Keyboard = NC('Microsoft.Xna.Framework.Input', 'Keyboard');
const Keys = NC('Microsoft.Xna.Framework.Input', 'Keys');

const DRAW_RECT = 'void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)';
const DRAW_SRC = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const DRAW_TEXT = 'void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)';
const PLAY_SOUND = 'SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)';
const NEW_NPC = 'int NewNPC(IEntitySource source, int X, int Y, int Type, int Start, float ai0, float ai1, float ai2, float ai3, int Target)';

const LAYER_NAME = 'StickMod: FNF Rhythm';
const INSERT_AFTER = ['Vanilla: Fancy UI', 'Vanilla: Ingame Options'];
const INSERT_AT = 13;

// Timing windows (ms) — responsive on mobile while strictly enforcing 0 misses
const WIN_SICK = 55;
const WIN_GOOD = 105;
const WIN_BAD = 145;
const WIN_SHIT = 175;
const WIN_MISS = 175;

const LANE_NAMES = ['LEFT', 'DOWN', 'UP', 'RIGHT'];
const LANE_RGB = [
    [212, 132, 255], // LEFT: neon violet
    [82, 240, 255],  // DOWN: electric cyan
    [104, 255, 168], // UP: neon mint
    [255, 108, 138], // RIGHT: vibrant coral-red
];

const BEAT_MS = 60000 / FINAL_STRETCH_META.bpm;
const COUNTDOWN_MS = Math.round(BEAT_MS * 4); // 4-beat countdown (3, 2, 1, GO!)

// ---------------- Android MediaPlayer Audio Sync ----------------
let audioApi = null;
let audioCallInt = null;
let audioPosAvailable = true;

function createAudioPlayer(relPath) {
    let player = null, api = null;
    try {
        const A = new NativeClass('System', 'Array'), T = new NativeClass('System', 'Type');
        const objectType = T['Type GetType(string typeName)']('System.Object');
        const create = A['Array CreateInstance(Type elementType, int length)'];
        const set = A['void SetValue(object value, int index)'];
        const Java = new NativeClass('UnityEngine', 'AndroidJavaObject');
        const File = new NativeClass('System.IO', 'File');
        const full = tl.mod.path + '/' + relPath;
        if (!File['bool Exists(string path)'](full)) throw new Error('Audio missing: ' + full);
        const ctor = Java['void .ctor(string className, object[] args)'];
        const call = Java['void Call(string methodName, object[] args)'];
        // Probe Call<int> once for hardware clock drift correction
        if (audioCallInt === null) {
            try { audioCallInt = Java['int Call(string methodName, object[] args)'] || false; } catch (_) { audioCallInt = false; }
        }
        const args = (items) => {
            const a = create(objectType, items.length);
            for (let i = 0; i < items.length; i++) set(a, NativeObject.wrap(items[i][0], items[i][1]), i);
            return a;
        };
        player = Java.new();
        api = { player, call, args, playing: false };
        ctor(player, 'android.media.MediaPlayer', args([]));
        call(player, 'setDataSource', args([[full, 'string']]));
        call(player, 'prepare', args([]));
        call(player, 'setLooping', args([[false, 'bool']]));
        const vol = getMusicVolume();
        call(player, 'setVolume', args([[vol, 'float'], [vol, 'float']]));
        return api;
    } catch (e) {
        if (api) { try { api.call(player, 'release', api.args([])); } catch (_) { } }
        tl.log('[FNF] Audio init fallback (silent clock): ' + e);
        return null;
    }
}

function getMusicVolume() {
    try { return Math.max(0.2, Math.min(1, Number(Main.musicVolume) || 0.8)); } catch (_) { return 0.8; }
}

function stopAudio() {
    if (!audioApi) return;
    const a = audioApi;
    audioApi = null;
    try { a.call(a.player, 'pause', a.args([])); } catch (_) { }
    try { a.call(a.player, 'release', a.args([])); } catch (_) { }
}

function audioStart() {
    if (!audioApi || audioApi.playing) return;
    try {
        const vol = getMusicVolume();
        audioApi.call(audioApi.player, 'setVolume', audioApi.args([[vol, 'float'], [vol, 'float']]));
        audioApi.call(audioApi.player, 'start', audioApi.args([]));
        audioApi.playing = true;
    } catch (e) {
        tl.log('[FNF] audio start error: ' + e);
    }
}

function audioPause() {
    if (!audioApi || !audioApi.playing) return;
    try {
        audioApi.call(audioApi.player, 'pause', audioApi.args([]));
        audioApi.playing = false;
    } catch (_) { }
}

function audioGetPosMs() {
    if (!audioApi || !audioApi.playing || !audioCallInt || !audioPosAvailable) return -1;
    try {
        const ms = Number(audioCallInt(audioApi.player, 'getCurrentPosition', audioApi.args([])));
        return Number.isFinite(ms) && ms >= 0 ? ms : -1;
    } catch (_) {
        audioPosAvailable = false;
        return -1;
    }
}

// ---------------- Mobile Controls & Sound Helpers ----------------
function vControls() { try { return GUIInstance && GUIInstance.Active ? GUIInstance.Active.GUIVirtualInputController : null; } catch (_) { return null; } }
function clearTouches(v) { if (!v) return; try { v.ClearGroupStates(); v.InvalidateAllTouches(); } catch (_) { } }
function uiSound(type, vol = 0.5, pitch = 0) {
    try { if (SoundEngine) SoundEngine[PLAY_SOUND](type, -1, -1, 1, vol, pitch); } catch (_) { }
}
function chatMsg(text, r = 110, g = 235, b = 255) {
    try {
        Main['void NewText(string newText, byte R, byte G, byte B, bool onlyCurrentPlayer)'](String(text), r, g, b, false);
    } catch (_) {
        try { Main['void NewText(string newText, byte R, byte G, byte B)'](String(text), r, g, b); } catch (__) { }
    }
}

// ---------------- Game Session State ----------------
let installed = false, layer = null, layerTick = 0, warned = false, controlsHidden = false;
let scrollSpeed = FINAL_STRETCH_META.speed; // 2.6 default, adjustable via /fnf speed

const state = {
    active: false,
    phase: 'idle', // 'countdown' | 'playing' | 'paused' | 'failed' | 'victory'
    bossWhoAmI: -1,
    onResult: null,
    resultSent: false,

    // Clock
    songMs: -COUNTDOWN_MS,
    wallStartMs: 0,
    audioStarted: false,
    lastCountdownBeat: 4,
    phaseEndedWall: 0,
    pauseBtnBounds: { x: 0, y: 0, w: 0, h: 0 },
    menuButtons: [],

    // Chart runtime state
    playerNotes: [],
    enemyNotes: [],
    pCursor: 0,
    eCursor: 0,
    activeHolds: [null, null, null, null],

    // Score & Stats
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    accSum: 0,
    misses: 0,
    lastJudge: '',
    lastJudgeCol: [255, 255, 255],
    judgeTimer: 0,

    // Visual animations
    laneHeld: [false, false, false, false],
    laneFlash: [0, 0, 0, 0],
    lanePop: [0, 0, 0, 0],
    cpuPop: [0, 0, 0, 0],
    bfPose: 0,       // 0..3 idle, 4 left, 5 down, 6 up, 7 right, 8 victory, 9 miss
    bfPoseTimer: 0,
    plPose: 0,
    plPoseTimer: 0,

    // Multi-touch & input tracking
    touchMap: new Map(), // cursor.Id -> { lane, isPause }
    wasMouseDown: false,
    prevKeys: [false, false, false, false],
    prevEsc: false,
    xScaleMode: null, // 'screen' | 'direct' auto-calibrated against Main.mouseX
    yFlipped: null,   // auto-calibrated against Main.mouseY
    armedResultTap: false,
    wasAnyTouchDown: true,
    tick: 0,
};

// Reusable render scratch objects
let tmpRect = null, tmpOrigin = null, tmpLayout = null;
const textQueue = [];
const measureCache = new Map();

export function isFnfDuelActive() { return state.active; }

function resetChartState() {
    state.playerNotes = FINAL_STRETCH_PLAYER.map(n => ({
        t: n[0], lane: n[1], sus: n[2] || 0,
        hit: false, missed: false, holdDone: false, holdBroken: false,
    }));
    state.enemyNotes = FINAL_STRETCH_ENEMY.map(n => ({
        t: n[0], lane: n[1], sus: n[2] || 0, triggered: false,
    }));
    state.pCursor = 0;
    state.eCursor = 0;
    state.activeHolds = [null, null, null, null];
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.hits = 0;
    state.accSum = 0;
    state.misses = 0;
    state.lastJudge = '';
    state.judgeTimer = 0;
    state.laneHeld = [false, false, false, false];
    state.laneFlash = [0, 0, 0, 0];
    state.lanePop = [0, 0, 0, 0];
    state.cpuPop = [0, 0, 0, 0];
    state.bfPose = 0; state.bfPoseTimer = 0;
    state.plPose = 0; state.plPoseTimer = 0;
    state.touchMap.clear();
    state.prevKeys = [false, false, false, false];
    state.xScaleMode = null;
    state.yFlipped = null;
    state.armedResultTap = false;
    state.wasAnyTouchDown = true;
}

export function startFnfDuel(bossWhoAmI = -1, onResult = null) {
    stopAudio();
    resetChartState();
    state.active = true;
    state.phase = 'countdown';
    state.bossWhoAmI = bossWhoAmI;
    state.onResult = onResult;
    state.resultSent = false;
    state.songMs = -COUNTDOWN_MS;
    state.wallStartMs = Date.now() + COUNTDOWN_MS;
    state.audioStarted = false;
    state.lastCountdownBeat = 4;

    setFnfPlayerCapture(true);
    audioApi = createAudioPlayer(FINAL_STRETCH_META.audioPath);

    const v = vControls();
    clearTouches(v);
    try { if (v) v.Hide(); } catch (_) { }
    controlsHidden = true;
    try { Main.playerInventory = false; } catch (_) { }
    ensureLayer();
}

export function abortFnfDuel(notifyFail = false) {
    if (!state.active) return;
    stopAudio();
    setFnfPlayerCapture(false);
    const cb = state.onResult, alreadySent = state.resultSent;
    state.active = false;
    state.phase = 'idle';
    state.onResult = null;
    state.bossWhoAmI = -1;
    state.touchMap.clear();
    restoreControls();
    if (notifyFail && !alreadySent && typeof cb === 'function') {
        state.resultSent = true;
        try { cb(false, { score: state.score, maxCombo: state.maxCombo, accuracy: currentAccuracy(), misses: Math.max(1, state.misses) }); } catch (_) { }
    }
}

function restoreControls() {
    if (controlsHidden) {
        const v = vControls();
        clearTouches(v);
        try { if (v) v.Show(); } catch (_) { }
        try { Main.blockMouse = false; } catch (_) { }
        try { if (Main.LocalPlayer) Main.LocalPlayer.mouseInterface = false; } catch (_) { }
    }
    controlsHidden = false;
}

function currentAccuracy() {
    const total = state.hits + state.misses;
    if (total <= 0) return 100;
    return Math.max(0, Math.min(100, (state.accSum / total) * 100));
}

function triggerFail() {
    if (state.phase === 'failed' || state.phase === 'victory') return;
    stopAudio();
    state.misses++;
    state.combo = 0;
    state.phase = 'failed';
    state.bfPose = 9; // shocked pose
    state.bfPoseTimer = 120;
    state.plPose = 9;
    state.plPoseTimer = 120;
    state.lastJudge = 'MISS!';
    state.lastJudgeCol = [255, 75, 95];
    state.judgeTimer = 90;
    state.phaseEndedWall = Date.now();
    state.armedResultTap = false;
    state.wasAnyTouchDown = true;
    uiSound(Terraria.ID.SoundID.MenuClose, 0.85, -0.35);

    // Immediately notify BoyfriendBoss so Boyfriend disappears on miss!
    if (!state.resultSent && typeof state.onResult === 'function') {
        state.resultSent = true;
        try {
            state.onResult(false, {
                score: state.score,
                maxCombo: state.maxCombo,
                accuracy: currentAccuracy(),
                misses: state.misses,
            });
        } catch (e) { tl.log('[FNF] fail callback: ' + e); }
    }
}

function triggerVictory() {
    if (state.phase === 'failed' || state.phase === 'victory') return;
    stopAudio();
    state.phase = 'victory';
    state.bfPose = 8; // victory peace sign!
    state.bfPoseTimer = 240;
    state.plPose = 8;
    state.plPoseTimer = 240;
    state.lastJudge = 'FULL COMBO!';
    state.lastJudgeCol = [90, 255, 225];
    state.judgeTimer = 180;
    state.phaseEndedWall = Date.now();
    state.armedResultTap = false;
    state.wasAnyTouchDown = true;
    uiSound(Terraria.ID.SoundID.MenuOpen, 0.9, 0.25);

    if (!state.resultSent && typeof state.onResult === 'function') {
        state.resultSent = true;
        try {
            state.onResult(true, {
                score: state.score,
                maxCombo: state.maxCombo,
                accuracy: currentAccuracy(),
                misses: 0,
            });
        } catch (e) { tl.log('[FNF] victory callback: ' + e); }
    }
}

// ---------------- Lane Hit Detection ----------------
function onLanePress(lane) {
    if (lane < 0 || lane > 3) return;
    state.laneFlash[lane] = 1.0;
    state.lanePop[lane] = 1.0;
    state.plPose = 4 + lane;
    state.plPoseTimer = 18;

    if (state.phase !== 'playing' && state.phase !== 'countdown') return;

    // Find earliest unhit note in this lane within WIN_SHIT
    const notes = state.playerNotes;
    let best = null, bestAbs = Infinity;
    for (let i = state.pCursor; i < notes.length; i++) {
        const n = notes[i];
        const dt = n.t - state.songMs;
        if (dt > WIN_SHIT) break;
        if (n.hit || n.missed || n.lane !== lane) continue;
        const ad = Math.abs(dt);
        if (ad <= WIN_SHIT && ad < bestAbs) {
            bestAbs = ad;
            best = n;
        }
    }

    if (!best) return; // Ghost tapping enabled: empty taps don't unfairly end a 0-miss run

    best.hit = true;
    state.hits++;
    state.combo++;
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;

    if (bestAbs <= WIN_SICK) {
        state.score += 350;
        state.accSum += 1.0;
        state.lastJudge = 'SICK!';
        state.lastJudgeCol = [95, 248, 255];
    } else if (bestAbs <= WIN_GOOD) {
        state.score += 200;
        state.accSum += 0.8;
        state.lastJudge = 'GOOD!';
        state.lastJudgeCol = [120, 255, 160];
    } else if (bestAbs <= WIN_BAD) {
        state.score += 100;
        state.accSum += 0.5;
        state.lastJudge = 'BAD';
        state.lastJudgeCol = [255, 215, 95];
    } else {
        state.score += 50;
        state.accSum += 0.25;
        state.lastJudge = 'SHIT';
        state.lastJudgeCol = [255, 140, 105];
    }
    state.judgeTimer = 32;
    state.lanePop[lane] = 1.35;

    if (best.sus > 0) {
        state.activeHolds[lane] = best;
    }
}

// ---------------- Coordinate Mapping & Multi-Touch Polling ----------------
function cursorToUI(rawX, rawY, sw, sh) {
    // Cursor.Position is in raw physical Unity screen pixels [0..ScreenWidth, 0..ScreenHeight].
    // Map directly onto our unscaled InterfaceScaleType.None canvas [0..sw, 0..sh] so all 4 lanes
    // cover exact 25% quarters (0-25%, 25-50%, 50-75%, 75-100%) regardless of Main.UIScale!
    let rw = sw, rh = sh;
    try {
        const w = Number(XNAUnityRunner?.ScreenWidth), h = Number(XNAUnityRunner?.ScreenHeight);
        if (w > 0 && h > 0) { rw = w; rh = h; }
        else {
            const uw = Number(UnityScreen?.width), uh = Number(UnityScreen?.height);
            if (uw > 0 && uh > 0) { rw = uw; rh = uh; }
        }
    } catch (_) { }

    const ux = (rawX / Math.max(1, rw)) * sw;
    const uyRaw = (rawY / Math.max(1, rh)) * sh;

    if (state.yFlipped === null && Main.mouseLeft) {
        const my = Number(Main.mouseY) || 0;
        if (Math.abs(my - sh * 0.5) > sh * 0.15) {
            state.yFlipped = Math.abs((sh - uyRaw) - my) + 20 < Math.abs(uyRaw - my);
        }
    }
    return {
        x: Math.max(0, Math.min(sw - 1, ux)),
        y: Math.max(0, Math.min(sh - 1, state.yFlipped ? (sh - uyRaw) : uyRaw)),
    };
}

function insideBox(px, py, b) {
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
}

function togglePause() {
    if (state.phase === 'playing' || state.phase === 'countdown') {
        state.phase = 'paused';
        audioPause();
        uiSound(Terraria.ID.SoundID.MenuOpen, 0.55, 0);
        state.wasAnyTouchDown = true;
    } else if (state.phase === 'paused') {
        state.wallStartMs = Date.now() - state.songMs;
        state.phase = state.songMs < 0 ? 'countdown' : 'playing';
        if (state.phase === 'playing' && state.audioStarted) audioStart();
        uiSound(Terraria.ID.SoundID.MenuClose, 0.55, 0.15);
    }
}

function restartDuel() {
    const bossId = state.bossWhoAmI, cb = state.onResult;
    startFnfDuel(bossId, cb);
}

function pollInputs() {
    if (!state.active) return;
    const sw = Math.max(320, Number(Main.screenWidth) || 960);
    const sh = Math.max(200, Number(Main.screenHeight) || 540);

    // Collect all active touch pointers from raw CursorManager.
    // IMPORTANT: When CursorManager exists (mobile), NEVER fall back to Main.mouseLeft when all fingers lift,
    // because Main.mouseLeft can stay latched true for extra frames after TouchPhase.Ended!
    const pointers = [];
    let hasCursorMgr = false;
    try {
        const cm = CursorManager && CursorManager.Instance;
        if (cm) {
            hasCursorMgr = true;
            const n = Math.min(16, Number(cm.GetNumCursors()) || 0);
            for (let i = 0; i < n; i++) {
                const c = cm.GetCursor(i);
                if (!c || c.Dead || c.Ignore || !c.Down) continue;
                const pos = c.Position;
                const rx = Number(pos?.x ?? pos?.X ?? 0);
                const ry = Number(pos?.y ?? pos?.Y ?? 0);
                const pt = cursorToUI(rx, ry, sw, sh);
                const cid = Number(c.Id);
                pointers.push({ id: Number.isFinite(cid) ? cid : (1000 + i), x: pt.x, y: pt.y });
            }
        }
    } catch (_) { }

    if (!hasCursorMgr) {
        try {
            if (Main.mouseLeft) {
                pointers.push({ id: -1, x: Number(Main.mouseX) || 0, y: Number(Main.mouseY) || 0 });
            }
        } catch (_) { }
    }

    // Also poll keyboard (for PC / Bluetooth keyboard / emulator users)
    const keyDown = [false, false, false, false];
    let escDown = false;
    try {
        if (Keyboard && Keys) {
            const ks = Keyboard.GetState();
            const down = (k) => k !== undefined && k !== null && !!ks.IsKeyDown(k);
            keyDown[0] = down(Keys.Left) || down(Keys.D) || down(Keys.A);
            keyDown[1] = down(Keys.Down) || down(Keys.F) || down(Keys.S);
            keyDown[2] = down(Keys.Up) || down(Keys.J) || down(Keys.W);
            keyDown[3] = down(Keys.Right) || down(Keys.K);
            escDown = down(Keys.Escape);
        }
    } catch (_) { }

    if (escDown && !state.prevEsc && (state.phase === 'playing' || state.phase === 'countdown' || state.phase === 'paused')) {
        togglePause();
    }
    state.prevEsc = escDown;

    // Result screen (Victory or Instant-Fail): require brief release + tap anywhere to close
    if (state.phase === 'failed' || state.phase === 'victory') {
        const anyDown = pointers.length > 0;
        const elapsed = Date.now() - state.phaseEndedWall;
        if (!state.armedResultTap) {
            if (!anyDown && elapsed > 450) state.armedResultTap = true;
        } else if ((anyDown && !state.wasAnyTouchDown) || escDown) {
            abortFnfDuel(false);
        }
        state.wasAnyTouchDown = anyDown;
        return;
    }

    // Pause menu buttons (Resume / Restart / Give Up)
    if (state.phase === 'paused') {
        const anyDown = pointers.length > 0;
        if (anyDown && !state.wasAnyTouchDown) {
            const tapPts = [...pointers];
            try { if (Main.mouseLeft) tapPts.push({ x: Number(Main.mouseX) || 0, y: Number(Main.mouseY) || 0 }); } catch (_) { }
            for (const b of state.menuButtons) {
                if (tapPts.some(pt => insideBox(pt.x, pt.y, b))) {
                    b.fn();
                    break;
                }
            }
        }
        state.wasAnyTouchDown = anyDown;
        return;
    }

    // Live gameplay: map multi-touch pointers to Pause button or 4 fixed full-height columns
    const seenIds = new Set();
    const held = [keyDown[0], keyDown[1], keyDown[2], keyDown[3]];
    let pauseTapped = false;

    for (const pt of pointers) {
        seenIds.add(pt.id);
        const prev = state.touchMap.get(pt.id);
        if (!prev) {
            // Newly pressed finger!
            const hitPause = insideBox(pt.x, pt.y, state.pauseBtnBounds) ||
                (!hasCursorMgr && pointers.length === 1 && Main.mouseLeft && insideBox(Number(Main.mouseX) || 0, Number(Main.mouseY) || 0, state.pauseBtnBounds));
            if (hitPause) {
                state.touchMap.set(pt.id, { lane: -1, isPause: true });
                pauseTapped = true;
            } else {
                const lane = Math.max(0, Math.min(3, Math.floor((pt.x / sw) * 4)));
                state.touchMap.set(pt.id, { lane, isPause: false });
                held[lane] = true;
                onLanePress(lane);
            }
        } else if (!prev.isPause) {
            // Keep finger locked to its pressed lane while held
            if (prev.lane >= 0 && prev.lane <= 3) held[prev.lane] = true;
        }
    }

    // Immediately remove any lifted fingers
    for (const id of Array.from(state.touchMap.keys())) {
        if (!seenIds.has(id)) state.touchMap.delete(id);
    }

    // Keyboard edge presses
    for (let l = 0; l < 4; l++) {
        if (keyDown[l] && !state.prevKeys[l]) onLanePress(l);
        state.prevKeys[l] = keyDown[l];
    }

    // Immediately turn off lane highlight the moment a finger lifts!
    for (let l = 0; l < 4; l++) {
        if (!held[l]) state.laneFlash[l] = 0;
    }
    state.laneHeld = held;
    if (pauseTapped) togglePause();
}

// ---------------- Simulation Update ----------------
function updateRhythm() {
    if (!state.active) return;

    // Safety exit if player left world or died
    try {
        const p = Main.LocalPlayer;
        if (Main.gameMenu || !p || !p.active || p.dead) {
            abortFnfDuel(true);
            return;
        }
        // Keep player safe & locked in place during the rhythm duel
        p.immune = true;
        p.immuneTime = 12;
        p.velocity = Vector2.new(0, 0);
    } catch (_) { }

    // Auto-pause if app/game paused
    if ((Main.gamePaused || Main.gameInactive) && (state.phase === 'playing' || state.phase === 'countdown')) {
        togglePause();
        return;
    }

    // Decay visual timers (instant stop on column highlight when finger releases!)
    for (let l = 0; l < 4; l++) {
        state.laneFlash[l] = state.laneHeld[l] ? 1.0 : 0;
        state.lanePop[l] *= state.laneHeld[l] ? 0.72 : 0.55;
        state.cpuPop[l] *= 0.78;
    }
    if (state.judgeTimer > 0) state.judgeTimer--;
    if (state.bfPoseTimer > 0) {
        state.bfPoseTimer--;
        if (state.bfPoseTimer === 0 && (state.phase === 'playing' || state.phase === 'countdown')) state.bfPose = 0;
    }
    if (state.plPoseTimer > 0) {
        state.plPoseTimer--;
        if (state.plPoseTimer === 0 && (state.phase === 'playing' || state.phase === 'countdown')) state.plPose = 0;
    }

    if (state.phase !== 'countdown' && state.phase !== 'playing') return;

    // Advance song clock
    const now = Date.now();
    let ms = now - state.wallStartMs;

    if (state.phase === 'countdown') {
        const beatsLeft = Math.ceil(-ms / BEAT_MS);
        if (beatsLeft < state.lastCountdownBeat && beatsLeft >= 1 && beatsLeft <= 3) {
            state.lastCountdownBeat = beatsLeft;
            uiSound(Terraria.ID.SoundID.MenuTick, 0.7, (3 - beatsLeft) * 0.15);
        }
        if (ms >= 0) {
            state.phase = 'playing';
            state.wallStartMs = now;
            ms = 0;
            state.audioStarted = true;
            audioStart();
            uiSound(Terraria.ID.SoundID.MenuOpen, 0.75, 0.35);
        }
    } else {
        // Gentle hardware audio clock sync if MediaPlayer.getCurrentPosition() is available
        const hwMs = audioGetPosMs();
        if (hwMs >= 0 && Math.abs(hwMs - ms) > 45 && Math.abs(hwMs - ms) < 2500) {
            state.wallStartMs += Math.round((ms - hwMs) * 0.25);
            ms = now - state.wallStartMs;
        }
    }
    state.songMs = ms;

    // 1. Trigger enemy / CPU notes automatically on beat
    const eNotes = state.enemyNotes;
    while (state.eCursor < eNotes.length && eNotes[state.eCursor].t <= ms) {
        const en = eNotes[state.eCursor++];
        if (!en.triggered) {
            en.triggered = true;
            state.cpuPop[en.lane] = 1.25;
            state.bfPose = 4 + en.lane;
            state.bfPoseTimer = Math.max(18, Math.min(48, Math.round((en.sus || 220) / 16)));
        }
    }

    // 2. Tick active hold/sustain notes
    for (let l = 0; l < 4; l++) {
        const h = state.activeHolds[l];
        if (!h) continue;
        const endT = h.t + h.sus;
        if (ms >= endT - 40) {
            h.holdDone = true;
            state.score += 50;
            state.activeHolds[l] = null;
        } else if (state.laneHeld[l]) {
            state.score += 4;
            state.plPose = 4 + l;
            state.plPoseTimer = 10;
            state.lanePop[l] = Math.max(state.lanePop[l], 0.65);
        } else {
            // Released early — forgiving once past 65% of sustain so mobile thumb shifts don't unfairly nuke a FC
            const frac = (ms - h.t) / Math.max(1, h.sus);
            if (frac >= 0.65) {
                h.holdDone = true;
                state.activeHolds[l] = null;
            } else if (ms > h.t + 140) {
                h.holdBroken = true;
                state.activeHolds[l] = null;
                triggerFail();
                return;
            }
        }
    }

    // 3. Check missed player notes (STRICT NO-MISS: first missed note triggers instant fail + BF disappears!)
    const pNotes = state.playerNotes;
    while (state.pCursor < pNotes.length) {
        const pn = pNotes[state.pCursor];
        if (pn.hit || pn.missed) {
            state.pCursor++;
            continue;
        }
        if (ms > pn.t + WIN_MISS) {
            pn.missed = true;
            triggerFail();
            return;
        }
        break;
    }

    // 4. Victory check: chart finished with 0 misses!
    if (state.pCursor >= pNotes.length && ms >= FINAL_STRETCH_META.durationMs - 400 && state.misses === 0) {
        triggerVictory();
    }
}

// ---------------- Rendering Primitives ----------------
function R(x, y, w, h) {
    const r = tmpRect || (tmpRect = Rectangle.new());
    r.X = Math.round(x); r.Y = Math.round(y);
    r.Width = Math.max(0, Math.round(w)); r.Height = Math.max(0, Math.round(h));
    return r;
}

function fillRect(x, y, w, h, col) {
    const pix = Terraria.GameContent.TextureAssets.MagicPixel.Value;
    Main.spriteBatch[DRAW_RECT](pix, R(x, y, w, h), col);
}

function drawTexRect(tex, x, y, w, h, col) {
    if (!tex) return;
    Main.spriteBatch[DRAW_RECT](tex, R(x, y, w, h), col);
}

function measureStr(t) {
    let s = measureCache.get(t);
    if (!s) {
        try {
            const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](t);
            s = { x: Number(v.X) || t.length * 9, y: Number(v.Y) || 24 };
        } catch (_) {
            s = { x: t.length * 9, y: 24 };
        }
        if (measureCache.size > 400) measureCache.clear();
        measureCache.set(t, s);
    }
    return s;
}

function queueText(t, x, y, col, scale = 0.8, centered = false) {
    textQueue.push({ t: String(t), x, y, col, scale, centered });
}

function flushTexts() {
    if (!textQueue.length) return;
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    try {
        Main.spriteBatch['void End()']();
        Main.spriteBatch['void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)'
        ](SpriteSortMode.Deferred, null, null, null, null, null, XMatrix.Identity, true);
    } catch (_) { }
    const origin = tmpOrigin || (tmpOrigin = Vector2.new(0, 0));
    const black = Color.new(8, 10, 18, 255);
    for (let i = 0; i < textQueue.length; i++) {
        const e = textQueue[i];
        let x = e.x, y = e.y;
        if (e.centered) {
            const s = measureStr(e.t);
            x -= s.x * e.scale * 0.5;
            y -= s.y * e.scale * 0.5;
        }
        try { Utils[DRAW_TEXT](Main.spriteBatch, font, e.t, x, y, e.col, black, origin, e.scale); } catch (_) { }
    }
    textQueue.length = 0;
}

function pickWholeScreen(sw, sh) {
    try {
        if (!GUIPanel || !PanelLayout || !LayoutCalculator) return;
        if (!tmpLayout) {
            tmpLayout = PanelLayout.new();
            tmpLayout['void .ctor()']();
            tmpLayout.Anchor = LayoutCalculator.AnchorType.TopLeft;
        }
        tmpLayout.Size = Vector2.new(sw, sh);
        tmpLayout.Location = Vector2.new(sw * 0.5, sh * 0.5);
        GUIPanel['bool RegisterPickingRegion(Panel_Layout layout)'](tmpLayout);
    } catch (_) { }
}

function blockTerrariaInput() {
    const v = vControls();
    try { if (v) v.Hide(); } catch (_) { }
    try { Main.playerInventory = false; } catch (_) { }
    try { Main.blockMouse = true; } catch (_) { }
    try {
        const p = Main.LocalPlayer;
        if (p) {
            p.mouseInterface = true;
            for (const n of ['controlUseItem', 'controlUseTile', 'controlJump', 'controlHook', 'controlMount', 'controlInv', 'controlUp', 'controlDown', 'controlLeft', 'controlRight', 'controlThrow']) {
                try { p[n] = false; } catch (_) { }
            }
        }
    } catch (_) { }
    try {
        if (PlayerInput) {
            const tr = PlayerInput.Triggers.Current;
            for (const n of ['MouseLeft', 'MouseRight', 'Up', 'Down', 'Left', 'Right', 'Jump', 'Throw', 'Inventory', 'Grapple', 'SmartSelect', 'SmartCursor', 'QuickMount', 'QuickHeal', 'QuickMana', 'QuickBuff', 'MapFull', 'Hotbar1', 'Hotbar2', 'Hotbar3', 'Hotbar4', 'Hotbar5', 'Hotbar6', 'Hotbar7', 'Hotbar8', 'Hotbar9', 'Hotbar10']) {
                try { tr[n] = false; } catch (_) { }
            }
        }
    } catch (_) { }
}

function formatTimer(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// ---------------- Main FNF Render (Exact Screenshot Layout!) ----------------
function drawFnfScreen() {
    if (!state.active) return;
    state.tick++;
    textQueue.length = 0;

    const sw = Math.max(320, Number(Main.screenWidth) || 960);
    const sh = Math.max(200, Number(Main.screenHeight) || 540);
    pickWholeScreen(sw, sh);
    blockTerrariaInput();
    pollInputs();
    updateRhythm();
    if (!state.active) return;

    const headerH = Math.max(50, Math.round(sh * 0.11));
    const progH = 5;
    const subH = Math.max(20, Math.round(sh * 0.042));
    const playTop = headerH + progH + subH;
    const playH = sh - playTop;

    // 1. Stage Backdrop behind the 4 translucent touch boxes (matches screenshot diagonal teal streaks!)
    const bgTex = fxTexture('FnfStageBackdrop');
    if (bgTex) {
        drawTexRect(bgTex, 0, playTop, sw, playH, Color.new(255, 255, 255, 195));
    } else {
        fillRect(0, playTop, sw, playH, Color.new(12, 74, 92, 185));
    }

    // 2. Animated Boyfriend (Left) vs. Actual Terraria Player (Right) behind the translucent lanes!
    const posBeatMs = ((state.songMs % BEAT_MS) + BEAT_MS) % BEAT_MS;
    const beatFrac = posBeatMs / BEAT_MS;
    const beatBounce = Math.max(0, 1 - beatFrac * 2.8);
    const charY = playTop + playH * 0.78;
    const bfScale = Math.max(1.2, Math.min(2.5, playH / 168));
    const squashX = 1 + beatBounce * 0.045;
    const squashY = 1 - beatBounce * 0.045;

    try {
        const bfType = ModNPC.getTypeByName('BoyfriendBoss');
        const bfTex = bfType ? Terraria.GameContent.TextureAssets.Npc[bfType]?.Value : null;
        if (bfTex) {
            const idleFrame = ((Math.floor(state.songMs / (BEAT_MS * 0.5)) % 4) + 4) % 4;
            const lf = state.bfPoseTimer > 0 ? state.bfPose : idleFrame;
            Main.spriteBatch[DRAW_SRC](
                bfTex,
                Vector2.new(sw * 0.27, charY),
                Rectangle.new(0, lf * 112, 96, 112),
                Color.new(245, 250, 255, 238),
                0,
                Vector2.new(48, 95),
                Vector2.new(bfScale * squashX, bfScale * squashY),
                Effects.SpriteEffects.None,
                0
            );
        }
    } catch (_) { }

    // Right character: Your ACTUAL Terraria Player (with armor/vanity/hair) facing LEFT toward Boyfriend!
    try {
        const plScale = Math.max(1.5, Math.min(3.1, playH / 128));
        let pDx = 0, pDy = 0, pSx = squashX, pSy = squashY, pTilt = 0;
        if (state.plPoseTimer > 0) {
            const k = Math.min(1, state.plPoseTimer / 14);
            if (state.plPose === 4) { pDx = -10 * k; pTilt = -0.14 * k; }              // LEFT
            else if (state.plPose === 5) { pDy = 7 * k; pSx *= 1 + 0.14 * k; pSy *= 1 - 0.16 * k; } // DOWN
            else if (state.plPose === 6) { pDy = -9 * k; pSx *= 1 - 0.10 * k; pSy *= 1 + 0.14 * k; } // UP
            else if (state.plPose === 7) { pDx = 10 * k; pTilt = 0.14 * k; }           // RIGHT
            else if (state.plPose === 8) { pDy = -6 * k; }                             // VICTORY
            else if (state.plPose === 9) { pDx = Math.sin(state.tick * 1.4) * 5; }     // MISS
        }
        drawFnfPlayerAt(
            sw * 0.67 + pDx,
            charY + pDy,
            plScale * pSx,
            plScale * pSy,
            pTilt,
            -1, // face LEFT toward Boyfriend!
            state.phase === 'failed'
        );
    } catch (_) { }

    // 3. Four Full-Height Translucent Vertical Touch Boxes (LEFT | DOWN | UP | RIGHT)
    const colW = sw / 4;
    for (let i = 0; i < 4; i++) {
        const cx0 = Math.floor(i * colW);
        const cw = Math.ceil(colW);
        // Subtle base glass tint + crisp low-glow highlight ONLY while held (immediately off on release!)
        fillRect(cx0, playTop, cw, playH, Color.new(10, 74, 88, 64));
        if (state.laneHeld[i]) {
            const [r, g, b] = LANE_RGB[i];
            fillRect(cx0 + 1, playTop, cw - 2, playH, Color.new(r, g, b, 22));
        }
        // Vertical lane divider line
        if (i > 0) {
            fillRect(cx0 - 1, playTop, 2, playH, Color.new(210, 245, 255, 145));
        }
        // Bottom corner lane hint matching screenshot
        queueText(LANE_NAMES[i], cx0 + (i < 2 ? 12 : cw - 48), sh - 22, Color.new(195, 235, 245, 175), 0.56, false);
    }
    // Top Playfield border line
    fillRect(0, playTop, sw, 2, Color.new(175, 242, 255, 185));

    // 4. Minimal Circle Receptors & Scrolling Notes
    const recTex = fxTexture('FnfCircleReceptor');
    const noteTex = fxTexture('FnfCircleNote');
    const glowTex = fxTexture('FnfCircleGlow');
    const capTex = fxTexture('FnfHoldCap');

    const recSize = Math.max(40, Math.min(62, Math.round(sh * 0.105)));
    const recGap = Math.round(recSize * 1.48);
    const totalRecW = recGap * 3;
    const recStartX = sw * 0.5 - totalRecW * 0.5;
    const hitY = Math.round(playTop + playH * 0.78);
    const approachMs = Math.max(450, Math.round(1380 / (scrollSpeed / 2.0)));
    const pxPerMs = (hitY - playTop) / approachMs;

    // 4A. CPU / Opponent Mini-Receptors on the Right Side (Column 3, matching screenshot!)
    const cpuSize = Math.max(18, Math.min(28, Math.round(recSize * 0.44)));
    const cpuGap = Math.round(cpuSize * 1.38);
    const cpuStartX = sw * 0.875 - (cpuGap * 3) * 0.5;
    const cpuHitY = Math.round(playTop + playH * 0.62);
    const cpuPxPerMs = (cpuHitY - (playTop + 26)) / approachMs;

    queueText('CPU', sw * 0.76 + 10, playTop + 10, Color.new(210, 235, 245, 190), 0.62, false);

    for (let l = 0; l < 4; l++) {
        const rx = cpuStartX + l * cpuGap;
        const pop = 1 + state.cpuPop[l] * 0.16;
        const sz = cpuSize * pop;
        if (state.cpuPop[l] > 0.12 && glowTex) {
            const [r, g, b] = LANE_RGB[l];
            drawTexRect(glowTex, rx - sz * 0.66, cpuHitY - sz * 0.66, sz * 1.32, sz * 1.32, Color.new(r, g, b, Math.round(65 * state.cpuPop[l])));
        }
        drawTexRect(recTex, rx - sz * 0.5, cpuHitY - sz * 0.5, sz, sz, Color.new(235, 242, 255, 230));
    }

    // Draw Enemy / CPU notes scrolling down into the right-side mini receptors
    for (let i = state.eCursor; i < state.enemyNotes.length; i++) {
        const en = state.enemyNotes[i];
        const dt = en.t - state.songMs;
        if (dt > approachMs + 200) break;
        if (dt < -120) continue;
        const nx = cpuStartX + en.lane * cpuGap;
        const ny = cpuHitY - dt * cpuPxPerMs;
        if (ny < playTop + 18) continue;
        const [r, g, b] = LANE_RGB[en.lane];
        if (en.sus > 0) {
            const tailTop = Math.max(playTop + 18, ny - en.sus * cpuPxPerMs);
            const hw = Math.max(4, Math.round(cpuSize * 0.26));
            fillRect(nx - hw * 0.5, tailTop, hw, Math.max(0, ny - tailTop), Color.new(r, g, b, 155));
        }
        const ns = cpuSize * 0.86;
        drawTexRect(noteTex, nx - ns * 0.5, ny - ns * 0.5, ns, ns, Color.new(r, g, b, 230));
    }

    // 4B. Player Centered Minimal Circle Receptors (Middle Scroll!)
    for (let l = 0; l < 4; l++) {
        const rx = recStartX + l * recGap;
        const pop = 1 + state.lanePop[l] * 0.10 + (state.laneHeld[l] ? 0.04 : 0);
        const sz = recSize * pop;
        const [r, g, b] = LANE_RGB[l];

        if ((state.lanePop[l] > 0.12 || state.laneHeld[l]) && glowTex) {
            const ga = Math.min(1, state.lanePop[l] * 0.55 + (state.laneHeld[l] ? 0.30 : 0));
            drawTexRect(glowTex, rx - sz * 0.64, hitY - sz * 0.64, sz * 1.28, sz * 1.28, Color.new(r, g, b, Math.round(58 * ga)));
        }
        const recTint = state.laneHeld[l]
            ? Color.new(Math.min(255, Math.round(190 + r * 0.25)), Math.min(255, Math.round(190 + g * 0.25)), Math.min(255, Math.round(190 + b * 0.25)), 255)
            : Color.new(255, 255, 255, 245);
        drawTexRect(recTex, rx - sz * 0.5, hitY - sz * 0.5, sz, sz, recTint);
        queueText(LANE_NAMES[l], rx, hitY + recSize * 0.72, Color.new(210, 232, 245, 210), 0.55, true);
    }

    // 4C. Active Player Sustain Tails (notes already hit and currently being held)
    for (let l = 0; l < 4; l++) {
        const h = state.activeHolds[l];
        if (!h) continue;
        const endDt = (h.t + h.sus) - state.songMs;
        if (endDt <= 0) continue;
        const rx = recStartX + l * recGap;
        const tailTop = Math.max(playTop + 4, hitY - endDt * pxPerMs);
        const hw = Math.max(8, Math.round(recSize * 0.3));
        const [r, g, b] = LANE_RGB[l];
        fillRect(rx - hw * 0.5, tailTop, hw, Math.max(0, hitY - tailTop), Color.new(r, g, b, 200));
        drawTexRect(capTex, rx - hw * 0.5, tailTop - hw * 0.5, hw, hw, Color.new(255, 255, 255, 225));
    }

    // 4D. Incoming Player Minimal Circle Notes (Downscroll into Centered Receptors!)
    for (let i = state.pCursor; i < state.playerNotes.length; i++) {
        const pn = state.playerNotes[i];
        if (pn.hit || pn.missed) continue;
        const dt = pn.t - state.songMs;
        if (dt > approachMs + 220) break;
        const nx = recStartX + pn.lane * recGap;
        const ny = hitY - dt * pxPerMs;
        const [r, g, b] = LANE_RGB[pn.lane];

        // Sustain tail above head
        if (pn.sus > 0) {
            const tailTop = Math.max(playTop + 2, ny - pn.sus * pxPerMs);
            const tailBot = Math.min(sh, ny);
            if (tailBot > playTop + 2 && tailTop < sh) {
                const hw = Math.max(8, Math.round(recSize * 0.3));
                fillRect(nx - hw * 0.5, tailTop, hw, Math.max(0, tailBot - tailTop), Color.new(r, g, b, 175));
                if (tailTop > playTop + 4) {
                    drawTexRect(capTex, nx - hw * 0.5, tailTop - hw * 0.5, hw, hw, Color.new(r, g, b, 215));
                }
            }
        }

        if (ny < playTop - recSize * 0.4 || ny > sh + recSize * 0.5) continue;
        const ns = recSize * 0.94;
        if (glowTex) {
            drawTexRect(glowTex, nx - ns * 0.60, ny - ns * 0.60, ns * 1.20, ns * 1.20, Color.new(r, g, b, 36));
        }
        drawTexRect(noteTex, nx - ns * 0.5, ny - ns * 0.5, ns, ns, Color.new(r, g, b, 255));
    }

    // 5. Floating Hit Judgement & Countdown Text
    if (state.phase === 'countdown') {
        const beatsLeft = Math.ceil(-state.songMs / BEAT_MS);
        const label = beatsLeft >= 1 ? String(beatsLeft) : 'GO!';
        const col = beatsLeft >= 1 ? Color.new(95, 245, 255, 255) : Color.new(120, 255, 165, 255);
        queueText(label, sw * 0.5, playTop + playH * 0.36, col, 2.2, true);
    } else if (state.judgeTimer > 0 && state.lastJudge) {
        const [jr, jg, jb] = state.lastJudgeCol;
        const alpha = Math.min(255, state.judgeTimer * 14);
        const lift = (32 - Math.min(32, state.judgeTimer)) * 0.6;
        queueText(state.lastJudge, sw * 0.5, hitY - recSize * 1.45 - lift, Color.new(jr, jg, jb, alpha), 1.05, true);
    }

    // Bottom center status footer (matches screenshot!)
    queueText(`SCROLL ${scrollSpeed.toFixed(1)}  -  CIRCLE  -  NO-MISS`, sw * 0.5, sh - 16, Color.new(175, 215, 228, 170), 0.52, true);

    // 6. Top HUD Header Bar (exact screenshot layout!)
    fillRect(0, 0, sw, headerH, Color.new(10, 13, 22, 240));

    // Left: Song title & subtitle
    queueText(FINAL_STRETCH_META.title, 16, 8, Color.new(250, 252, 255, 255), 0.92, false);
    queueText(FINAL_STRETCH_META.subtitle, 16, 30, Color.new(150, 168, 190, 235), 0.58, false);

    // Center metrics: SCORE | COMBO | ACCURACY
    const accStr = currentAccuracy().toFixed(1) + '%';
    const mx1 = Math.round(sw * 0.39), mx2 = Math.round(sw * 0.55), mx3 = Math.round(sw * 0.70);
    queueText('SCORE', mx1, 6, Color.new(150, 168, 190, 225), 0.52, false);
    queueText(String(state.score), mx1, 22, Color.new(250, 252, 255, 255), 0.95, false);

    queueText('COMBO', mx2, 6, Color.new(150, 168, 190, 225), 0.52, false);
    queueText(`${state.combo}x`, mx2, 22, Color.new(88, 245, 255, 255), 0.95, false);

    queueText('ACCURACY', mx3, 6, Color.new(150, 168, 190, 225), 0.52, false);
    queueText(accStr, mx3, 22, Color.new(250, 252, 255, 255), 0.95, false);

    // Far-right: Pause button
    const pbW = 82, pbH = Math.max(30, headerH - 18);
    const pbX = sw - pbW - 14, pbY = Math.round((headerH - pbH) * 0.5);
    state.pauseBtnBounds = { x: pbX, y: pbY, w: pbW, h: pbH };
    fillRect(pbX - 2, pbY - 2, pbW + 4, pbH + 4, Color.new(130, 118, 175, 235));
    fillRect(pbX, pbY, pbW, pbH, Color.new(54, 46, 86, 245));
    queueText('Pause', pbX + pbW * 0.5, pbY + pbH * 0.5 + 1, Color.new(245, 248, 255, 255), 0.72, true);

    // Glowing cyan song progress bar
    const prog = Math.max(0, Math.min(1, state.songMs / FINAL_STRETCH_META.durationMs));
    fillRect(0, headerH, sw, progH, Color.new(22, 34, 48, 245));
    fillRect(0, headerH, Math.round(sw * prog), progH, Color.new(92, 246, 255, 255));

    // Sub-header strip (misses | centered hint | timer)
    const subY = headerH + progH;
    fillRect(0, subY, sw, subH, Color.new(8, 12, 20, 220));
    const missCol = state.misses > 0 ? Color.new(255, 90, 105, 255) : Color.new(185, 215, 228, 220);
    queueText(`${state.misses} misses (NO-MISS)`, 14, subY + 3, missCol, 0.54, false);
    queueText('FOUR FIXED TOUCH BOXES - NOTES IN THE CENTER', sw * 0.5, subY + subH * 0.5, Color.new(90, 242, 255, 235), 0.56, true);
    const remain = Math.max(0, FINAL_STRETCH_META.durationMs - Math.max(0, state.songMs));
    queueText(formatTimer(remain), sw - 46, subY + 3, Color.new(205, 225, 238, 225), 0.56, false);

    // 7. Pause Overlay Modal
    state.menuButtons = [];
    if (state.phase === 'paused') {
        fillRect(0, 0, sw, sh, Color.new(6, 8, 16, 185));
        const mw = Math.min(340, sw - 40), mh = 220;
        const mx = Math.round((sw - mw) * 0.5), my = Math.round((sh - mh) * 0.5);
        fillRect(mx - 3, my - 3, mw + 6, mh + 6, Color.new(92, 240, 255, 235));
        fillRect(mx, my, mw, mh, Color.new(16, 20, 34, 245));
        queueText('PAUSED', sw * 0.5, my + 28, Color.new(95, 245, 255, 255), 1.15, true);

        const opts = [
            { label: 'RESUME', col: Color.new(34, 96, 118, 245), fn: () => togglePause() },
            { label: 'RESTART', col: Color.new(62, 54, 112, 245), fn: () => restartDuel() },
            { label: 'GIVE UP (BF LEAVES)', col: Color.new(128, 36, 52, 245), fn: () => abortFnfDuel(true) },
        ];
        opts.forEach((o, idx) => {
            const bw = mw - 44, bh = 38, bx = mx + 22, by = my + 62 + idx * 48;
            fillRect(bx - 2, by - 2, bw + 4, bh + 4, Color.new(210, 240, 255, 195));
            fillRect(bx, by, bw, bh, o.col);
            queueText(o.label, bx + bw * 0.5, by + bh * 0.5 + 1, Color.new(250, 252, 255, 255), 0.72, true);
            state.menuButtons.push({ x: bx, y: by, w: bw, h: bh, fn: o.fn });
        });
    }

    // 8. Instant-Fail or Full-Combo Victory Result Modal
    if (state.phase === 'failed' || state.phase === 'victory') {
        const win = state.phase === 'victory';
        fillRect(0, 0, sw, sh, Color.new(6, 8, 16, 195));
        const mw = Math.min(440, sw - 36), mh = 210;
        const mx = Math.round((sw - mw) * 0.5), my = Math.round((sh - mh) * 0.5);
        const border = win ? Color.new(90, 255, 215, 250) : Color.new(255, 80, 100, 250);
        fillRect(mx - 3, my - 3, mw + 6, mh + 6, border);
        fillRect(mx, my, mw, mh, Color.new(14, 18, 30, 248));

        const title = win ? 'FULL COMBO - VICTORY!' : 'MISS! CHALLENGE FAILED';
        const sub = win
            ? 'You beat Final Stretch with 0 misses! Boyfriend dropped his Mic Stick!'
            : 'You missed a note - Boyfriend vanished from the world!';
        queueText(title, sw * 0.5, my + 34, border, 1.15, true);
        queueText(sub, sw * 0.5, my + 68, Color.new(235, 242, 250, 245), 0.62, true);

        const pct = Math.min(100, Math.max(0, Math.round((state.songMs / FINAL_STRETCH_META.durationMs) * 100)));
        queueText(`Score: ${state.score}   Max Combo: ${state.maxCombo}x   Accuracy: ${accStr}`, sw * 0.5, my + 114, Color.new(140, 242, 255, 255), 0.68, true);
        queueText(`Song Progress: ${win ? 100 : pct}%   Notes Hit: ${state.hits}/${FINAL_STRETCH_META.playerCount}`, sw * 0.5, my + 142, Color.new(195, 210, 228, 235), 0.62, true);
        queueText('Tap anywhere to return to Terraria', sw * 0.5, my + 182, Color.new(175, 185, 200, 220), 0.6, true);
    }

    flushTexts();
}

// ---------------- Layer & Hook Installation ----------------
function insertIndex(list) {
    try {
        const n = list.Count;
        for (const want of INSERT_AFTER) {
            for (let i = 0; i < n; i++) {
                let name = '';
                try { name = list.get_Item(i).Name; } catch (_) { try { name = list[i].Name; } catch (__) { } }
                if (name === want) return i + 1;
            }
        }
    } catch (_) { }
    return INSERT_AT;
}

function ensureLayer() {
    try {
        const list = Main.instance._gameInterfaceLayers;
        if (!list || !LegacyGameInterfaceLayer || !InterfaceScaleType) return;
        if (!layer) {
            layer = LegacyGameInterfaceLayer.new();
            layer['void .ctor(string name, InterfaceScaleType scaleType)'](LAYER_NAME, InterfaceScaleType.None);
        }
        if (!list.Contains(layer)) {
            list.Insert(Math.min(insertIndex(list), list.Count), layer);
        }
    } catch (_) { }
}

export function InitFnfRhythmUI() {
    if (installed) return;
    installed = true;
    try {
        LegacyGameInterfaceLayer['bool DrawSelf()'].hook((original, ...args) => {
            let name = '';
            try { name = args[0].Name; } catch (_) { }
            if (name !== LAYER_NAME) return original(...args);
            if (!state.active) return true;
            try {
                drawFnfScreen();
                return !state.active; // false = suppress hotbar, inventory, map, settings, chat & all layers after us!
            } catch (e) {
                if (!warned) { warned = true; tl.log('[FNF] DrawSelf error: ' + e); }
                abortFnfDuel(false);
                return true;
            }
        });
    } catch (e) { tl.log('[FNF] DrawSelf hook failed: ' + e); }

    try {
        Main['void UpdateUIStates(GameTime gameTime)'].hook((original, ...args) => {
            if (state.active) blockTerrariaInput();
            else if (controlsHidden) restoreControls();
            const res = original(...args);
            try {
                if (!layer || ++layerTick % 120 === 0) ensureLayer();
                if (state.active) {
                    blockTerrariaInput();
                    pollInputs();
                } else if (controlsHidden) {
                    restoreControls();
                }
            } catch (_) { }
            return res;
        });
    } catch (e) { tl.log('[FNF] UpdateUIStates hook failed: ' + e); }

    // Sub-frame raw multi-touch polling right when CursorManager updates touches
    try {
        if (CursorManager) {
            CursorManager['void UpdateCursors()'].hook((original, ...args) => {
                const res = original(...args);
                if (state.active) { try { pollInputs(); } catch (_) { } }
                return res;
            });
        }
    } catch (e) { tl.log('[FNF] CursorManager hook unavailable: ' + e); }

    // Completely suppress mobile virtual controls while FNF duel is active
    try {
        const VIC = NC('', 'GUIVirtualInputController');
        if (VIC) {
            for (const sig of [
                'void Draw()', 'void DrawTouchOverlays()', 'void DrawControlStringNotifications()',
                'void Update(float elapsedTime)', 'void UpdateCursor(Cursor cursor)',
                'void SecondaryUpdateCursor(Cursor cursor)',
                'void HandleTouchCursorDown(int slot, Vector2 cursorUIPosition, Cursor cursor)'
            ]) {
                try { VIC[sig].hook((original, ...args) => { if (!state.active) return original(...args); }); } catch (_) { }
            }
        }
        Main['bool DrawVirtualControls()'].hook((original, ...args) => (state.active ? true : original(...args)));
    } catch (e) { tl.log('[FNF] mobile controls hook unavailable: ' + e); }
}

// ---------------- Debug Chat Command (/fnf) & Cleanup System ----------------
function handleFnfChat(player, rawText) {
    const text = String(rawText || '').trim();
    if (!text) return false;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    if (cmd !== '/fnf' && cmd !== '!fnf' && cmd !== '/bf' && cmd !== '!bf') return false;

    const sub = (parts[1] || 'start').toLowerCase();
    const p = player || Main.LocalPlayer;

    if (sub === 'stop' || sub === 'exit') {
        abortFnfDuel(true);
        chatMsg('[FNF] Stopped FNF duel.', 255, 190, 120);
        return true;
    }

    if (sub === 'speed') {
        const v = Number(parts[2]);
        if (!Number.isFinite(v) || v < 1.2 || v > 5.0) {
            chatMsg(`[FNF] Current scroll speed: ${scrollSpeed.toFixed(1)} (default ${FINAL_STRETCH_META.speed}). Usage: /fnf speed <1.2..5.0>`, 110, 235, 255);
            return true;
        }
        scrollSpeed = Math.round(v * 10) / 10;
        chatMsg(`[FNF] Scroll speed set to ${scrollSpeed.toFixed(1)}.`, 120, 255, 170);
        return true;
    }

    if (sub === 'help') {
        chatMsg('[FNF] Commands: /fnf (spawn Boyfriend & start Final Stretch) | /fnf speed <1.2..5.0> | /fnf stop', 110, 235, 255);
        return true;
    }

    // Default: /fnf or /fnf start — spawn BoyfriendBoss right beside player so the full encounter runs!
    const bfType = ModNPC.getTypeByName('BoyfriendBoss');
    if (bfType && p && p.active && !Terraria.NPC.AnyNPCs(bfType)) {
        try {
            const dir = (Number(p.direction) || 1) >= 0 ? 1 : -1;
            Terraria.NPC[NEW_NPC](
                Terraria.NPC.GetBossSpawnSource(p.whoAmI),
                Math.round(p.Center.X + dir * 110),
                Math.round(p.position.Y + p.height),
                bfType, 0, 0, 0, 0, 0, p.whoAmI
            );
            chatMsg('[FNF] Boyfriend challenges you to Final Stretch (0 misses to win)!', 95, 245, 255);
            return true;
        } catch (e) {
            tl.log('[FNF] /fnf spawn failed: ' + e);
        }
    }
    if (!state.active) {
        startFnfDuel(-1, null);
    }
    return true;
}

export class FnfRhythmSystem extends ModSystem {
    SendMessage(player, message) {
        try {
            if (handleFnfChat(player, message)) return false;
        } catch (e) {
            tl.log('[FNF] chat command error: ' + e);
        }
        return true;
    }
    OnWorldUnload() { abortFnfDuel(false); }
    PreSaveAndQuit() { abortFnfDuel(false); }
}
