import { Terraria } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { NPCHooks } from './../../TL/Hooks/NPC.js';
import { registerUIStateUpdate } from './HookHub.js';
import { gokuFightReady } from './../NPCs/Bosses/KidGokuBoss.js';
import { sailorFightReady } from './../NPCs/Bosses/SailorMoonBoss.js';
import { dumbledoreFightReady } from './../NPCs/Bosses/DumbledoreBoss.js';
import { namiFightReady } from './../NPCs/Bosses/NamiBoss.js';
import { monkeyFightReady } from './../NPCs/Bosses/MonkeyKingBoss.js';
import { reimuFightReady } from './../NPCs/Bosses/ReimuBoss.js';
import { gilgameshFightReady } from './../NPCs/Bosses/GilgameshBoss.js';
import { isFnfDuelActive } from './../FNF/FnfRhythmUI.js';
import { isExplosionActive } from './../Explosion/ExplosionSystem.js';

const { Main } = Terraria;
const entries = [
    { name: 'KidGokuBoss', path: 'Audio/Bosses/KidGoku.mp3', ready: gokuFightReady, fallback: 'Boss3' },
    { name: 'SailorMoonBoss', path: 'Audio/Bosses/SailorMoon.mp3', ready: sailorFightReady, fallback: 'EmpressOfLight' },
    { name: 'DumbledoreBoss', path: 'Audio/Bosses/Dumbledore.mp3', ready: dumbledoreFightReady, fallback: 'OtherworldBoss2' },
    { name: 'NamiBoss', path: 'Audio/Bosses/Nami.mp3', ready: namiFightReady, fallback: 'DukeFishron' },
    { name: 'MonkeyKingBoss', path: 'Audio/Bosses/MonkeyKing.mp3', ready: monkeyFightReady, fallback: 'Boss2' },
    { name: 'ReimuBoss', path: 'Audio/Bosses/Reimu.mp3', ready: reimuFightReady, fallback: 'EmpressOfLight' },
    { name: 'GilgameshBoss', path: 'Audio/Bosses/Gilgamesh.mp3', ready: gilgameshFightReady, fallback: 'EmpressOfLight' }
];

let current = null, installed = false, warned = false, muteHookInstalled = false;
const failed = new Set();

// Cached O(1) type -> entry table and tracked live boss NPC slots
let entryByType = null;
const liveBossSlots = new Set();
let lastFallbackScanTick = -999;

function getEntryByType() {
    if (entryByType) return entryByType;
    const map = new Map();
    for (let i = 0; i < entries.length; i++) {
        const t = ModNPC.getTypeByName(entries[i].name);
        if (t > 0) map.set(t, entries[i]);
    }
    if (map.size === entries.length) entryByType = map;
    return map;
}

// Lazily cached native classes for Android MediaPlayer
let nativeMedia = null;
function getNativeMedia() {
    if (nativeMedia) return nativeMedia;
    const A = new NativeClass('System', 'Array');
    const T = new NativeClass('System', 'Type');
    const Java = new NativeClass('UnityEngine', 'AndroidJavaObject');
    const File = new NativeClass('System.IO', 'File');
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

// Android native playback follows the AndroidSound pattern used by the bundled Thorium-FM reference.
// All Java objects are initialized lazily and every failure is contained; the game track is the fallback.
function playerFor(path) {
    let player = null, api = null;
    try {
        const m = getNativeMedia();
        const full = tl.mod.path + '/' + path;
        if (!m.File['bool Exists(string path)'](full)) throw new Error('Track file is missing');
        const args = (items) => {
            const a = m.create(m.objectType, items.length);
            for (let i = 0; i < items.length; i++) m.set(a, NativeObject.wrap(items[i][0], items[i][1]), i);
            return a;
        };
        player = m.Java.new();
        api = { player, call: m.call, args };
        m.ctor(player, 'android.media.MediaPlayer', args([]));
        m.call(player, 'setDataSource', args([[full, 'string']]));
        m.call(player, 'prepare', args([]));
        m.call(player, 'setLooping', args([[true, 'bool']]));
        return api;
    } catch (e) {
        if (api) { try { api.call(player, 'release', api.args([])); } catch (_) { } }
        throw e;
    }
}

function invoke(api, method, items = []) { api.call(api.player, method, api.args(items)); }
function setMusic(entry, id) { try { const mod = ModNPC.getByName(entry.name); if (mod) mod.Music = id; } catch (e) { } }
function resetFallback(entry) { if (entry) setMusic(entry, Terraria.ID.MusicID.None); }

export function stopBossMusic() {
    if (!current) return;
    const c = current;
    current = null;
    if (c.api) {
        try { invoke(c.api, 'pause'); } catch (e) { }
        try { invoke(c.api, 'release'); } catch (e) { }
    }
    resetFallback(c.entry);
}

function volume() { try { return Math.max(0, Math.min(1, Number(Main.musicVolume) || 0)); } catch (e) { return 0; } }

function scanBossesIfNeeded(map) {
    if (liveBossSlots.size > 0) return;
    const tick = Number(Main.GameUpdateCount) || 0;
    if (tick - lastFallbackScanTick < 30 && tick >= lastFallbackScanTick) return;
    lastFallbackScanTick = tick;
    const npcs = Main.npc;
    for (let i = 0; i < 200; i++) {
        const n = npcs[i];
        if (n && n.active && n.life > 0 && map.has(n.type)) {
            liveBossSlots.add(i);
        }
    }
}

function findBoss() {
    const map = getEntryByType();
    if (map.size === 0) return null;
    const npcs = Main.npc;
    if (current) {
        const n = npcs[current.id];
        if (n && n.active && n.life > 0 && map.get(n.type) === current.entry && current.entry.ready(n)) {
            return { n, entry: current.entry };
        }
    }
    scanBossesIfNeeded(map);
    if (liveBossSlots.size === 0) return null;
    for (const idx of liveBossSlots) {
        const n = npcs[idx];
        if (!n || !n.active || n.life <= 0) {
            liveBossSlots.delete(idx);
            continue;
        }
        const entry = map.get(n.type);
        if (!entry) {
            liveBossSlots.delete(idx);
            continue;
        }
        if (entry.ready(n)) return { n, entry };
    }
    return null;
}

// While our boss is on-screen (or during FNF duel / Megumin's Explosion chant), mute Terraria's music
// during its audio update and restore the setting immediately afterward.
function muteVanillaMusic() {
    try {
        if (Main.gameMenu || Main.netMode === 2) return false;
        if (isExplosionActive()) return true;
        const p = Main.LocalPlayer;
        if (Main.netMode !== 0 || !p || !p.active || p.dead) return false;
        if (isFnfDuelActive()) return true;
        if (current && current.fallback) return false;
        const map = getEntryByType();
        if (map.size === 0) return false;
        scanBossesIfNeeded(map);
        if (liveBossSlots.size === 0) return false;
        const npcs = Main.npc;
        for (const idx of liveBossSlots) {
            const n = npcs[idx];
            if (!n || !n.active || n.life <= 0 || !map.has(n.type)) {
                liveBossSlots.delete(idx);
                continue;
            }
            return true;
        }
    } catch (e) { }
    return false;
}

function fallback(c, e) {
    if (c.api) {
        try { invoke(c.api, 'pause'); } catch (_) { }
        try { invoke(c.api, 'release'); } catch (_) { }
        c.api = null;
    }
    failed.add(c.entry.path);
    c.fallback = true;
    setMusic(c.entry, Terraria.ID.MusicID[c.entry.fallback]);
    if (!warned) { warned = true; tl.log('[BossMusic] Custom audio unavailable; using Terraria music: ' + e); }
}

// Called after UI updates, including while the game is paused or in the menu.
export function updateBossMusic() {
    try {
        const local = Main.LocalPlayer;
        if (Main.gameMenu || Main.netMode !== 0 || !local || !local.active || local.dead || isFnfDuelActive() || isExplosionActive()) {
            stopBossMusic();
            return;
        }
        const found = findBoss();
        if (!found) { stopBossMusic(); return; }
        if (current && (current.id !== found.n.whoAmI || current.entry !== found.entry)) stopBossMusic();
        const paused = !!Main.gamePaused || !!Main.gameInactive;
        if (!current) {
            if (paused) return;
            const c = { id: found.n.whoAmI, entry: found.entry, api: null, fallback: false, paused: false, volume: -1 };
            current = c;
            if (!muteHookInstalled || failed.has(c.entry.path)) {
                fallback(c, !muteHookInstalled ? 'music isolation unavailable' : 'previous playback failure');
                return;
            }
            try {
                c.api = playerFor(c.entry.path);
                const v = volume();
                invoke(c.api, 'setVolume', [[v, 'float'], [v, 'float']]);
                c.volume = v;
                invoke(c.api, 'start');
            } catch (e) { fallback(c, e); }
            return;
        }
        if (current.fallback) return;
        try {
            if (paused && !current.paused) { invoke(current.api, 'pause'); current.paused = true; }
            else if (!paused && current.paused) { invoke(current.api, 'start'); current.paused = false; }
            const v = volume();
            if (Math.abs(v - current.volume) > 0.001) {
                invoke(current.api, 'setVolume', [[v, 'float'], [v, 'float']]);
                current.volume = v;
            }
        } catch (e) { fallback(current, e); }
    } catch (e) {
        stopBossMusic();
        if (!warned) { warned = true; tl.log('[BossMusic] update failed: ' + e); }
    }
}

export function InitBossMusic() {
    if (installed) return;
    installed = true;
    NPCHooks.registerOnSpawnListener((npc, type, index) => {
        const map = getEntryByType();
        if (map.has(type)) liveBossSlots.add(index);
    });
    try {
        Main['void UpdateAudio()'].hook((original, ...args) => {
            if (!muteVanillaMusic()) return original(...args);
            const saved = Main.musicVolume;
            try { Main.musicVolume = 0; return original(...args); } finally { Main.musicVolume = saved; }
        });
        muteHookInstalled = true;
    } catch (e) { tl.log('[BossMusic] music isolation unavailable: ' + e); }
    registerUIStateUpdate(null, updateBossMusic);
}

export class BossMusicSystem extends ModSystem {
    PreSaveAndQuit() { liveBossSlots.clear(); lastFallbackScanTick = -999; stopBossMusic(); }
    OnWorldUnload() { liveBossSlots.clear(); lastFallbackScanTick = -999; stopBossMusic(); }
}
