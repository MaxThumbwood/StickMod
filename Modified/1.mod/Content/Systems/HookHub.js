import { Terraria } from './../../TL/ModImports.js';

const { Main } = Terraria;
function NC(ns, name) { try { return new NativeClass(ns, name); } catch (_) { return null; } }

// Unified native hook hub: installs at most ONE native hook per C# method
// and fans out in JS to avoid stacking duplicate C# <-> JS trampolines.
const layerDrawHandlers = new Map();
const uiPreHandlers = [];
const uiPostHandlers = [];
const controlsBlockers = [];
const cursorUpdateHandlers = [];
const playerDrawHandlers = [];

let layerHooked = false;
let uiStateHooked = false;
let controlsHooked = false;
let cursorHooked = false;
let playerDrawHooked = false;

function isControlsBlocked() {
    for (let i = 0; i < controlsBlockers.length; i++) {
        if (controlsBlockers[i]()) return true;
    }
    return false;
}

export function registerInterfaceLayerDraw(layerName, handler) {
    layerDrawHandlers.set(layerName, handler);
    if (layerHooked) return;
    layerHooked = true;
    try {
        const Layer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
        if (!Layer) return;
        Layer['bool DrawSelf()'].hook((original, ...args) => {
            let name = '';
            try { name = args[0].Name; } catch (_) { }
            const fn = layerDrawHandlers.get(name);
            if (fn !== undefined) return fn(args[0]);
            return original(...args);
        });
    } catch (e) {
        tl.log('[HookHub] LegacyGameInterfaceLayer.DrawSelf hook failed: ' + e);
    }
}

export function registerUIStateUpdate(pre, post) {
    if (typeof pre === 'function') uiPreHandlers.push(pre);
    if (typeof post === 'function') uiPostHandlers.push(post);
    if (uiStateHooked) return;
    uiStateHooked = true;
    try {
        Main['void UpdateUIStates(GameTime gameTime)'].hook((original, ...args) => {
            for (let i = 0; i < uiPreHandlers.length; i++) uiPreHandlers[i]();
            const res = original(...args);
            for (let i = 0; i < uiPostHandlers.length; i++) uiPostHandlers[i]();
            return res;
        });
    } catch (e) {
        tl.log('[HookHub] Main.UpdateUIStates hook failed: ' + e);
    }
}

export function registerControlsBlocker(predicate) {
    if (typeof predicate === 'function') controlsBlockers.push(predicate);
    if (controlsHooked) return;
    controlsHooked = true;
    try {
        const VIC = NC('', 'GUIVirtualInputController');
        if (VIC) {
            const sigs = [
                'void Draw()',
                'void DrawTouchOverlays()',
                'void DrawControlStringNotifications()',
                'void Update(float elapsedTime)',
                'void UpdateCursor(Cursor cursor)',
                'void SecondaryUpdateCursor(Cursor cursor)',
                'void HandleTouchCursorDown(int slot, Vector2 cursorUIPosition, Cursor cursor)'
            ];
            for (let i = 0; i < sigs.length; i++) {
                try {
                    VIC[sigs[i]].hook((original, ...args) => {
                        if (isControlsBlocked()) return;
                        return original(...args);
                    });
                } catch (_) { }
            }
        }
        Main['bool DrawVirtualControls()'].hook((original, ...args) => (isControlsBlocked() ? true : original(...args)));
    } catch (e) {
        tl.log('[HookHub] Virtual controls hook failed: ' + e);
    }
}

export function registerCursorUpdate(handler) {
    if (typeof handler === 'function') cursorUpdateHandlers.push(handler);
    if (cursorHooked) return;
    cursorHooked = true;
    try {
        const CursorManager = NC('', 'CursorManager');
        if (!CursorManager) return;
        CursorManager['void UpdateCursors()'].hook((original, ...args) => {
            const res = original(...args);
            for (let i = 0; i < cursorUpdateHandlers.length; i++) {
                try { cursorUpdateHandlers[i](); } catch (_) { }
            }
            return res;
        });
    } catch (e) {
        tl.log('[HookHub] CursorManager.UpdateCursors hook failed: ' + e);
    }
}

export function registerPlayerDrawLayer(handler) {
    if (typeof handler === 'function') playerDrawHandlers.push(handler);
    if (playerDrawHooked) return;
    playerDrawHooked = true;
    try {
        const Layers = NC('Terraria.DataStructures', 'PlayerDrawLayers');
        if (!Layers) return;
        const sig = 'void DrawPlayer_RenderAllLayers(PlayerDrawSet drawinfo, Vector2[] positionalOffsets)';
        Layers[sig].hook((original, info, offsets) => {
            const result = original(info, offsets);
            for (let i = 0; i < playerDrawHandlers.length; i++) {
                playerDrawHandlers[i](info, offsets);
            }
            return result;
        });
    } catch (e) {
        tl.log('[HookHub] PlayerDrawLayers hook failed: ' + e);
    }
}
