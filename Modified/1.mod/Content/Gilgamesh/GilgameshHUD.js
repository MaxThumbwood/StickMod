import { Terraria, Modules } from './../../TL/ModImports.js';
import { fxTexture } from './../Sticks/StickFX.js';
import { getGilState, tickGilEffects, rgba } from './GilgameshEngine.js';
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

const LAYER_NAME = 'StickMod: Gilgamesh HUD';

let installed = false;
let layer = null;
let tick = 0;
let warned = false;
let tmpOrigin = null;
const textQueue = [];

function textCol(r, g, b, alpha = 1) {
    const al = Math.max(0, Math.min(255, Math.round(255 * alpha)));
    return Color.new(Math.round(r), Math.round(g), Math.round(b), al);
}

function measureStr(t) {
    try {
        const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](String(t));
        return { x: Number(v.X) || String(t).length * 9, y: Number(v.Y) || 24 };
    } catch (_) {
        return { x: String(t).length * 9, y: 24 };
    }
}

function queueText(t, x, y, col, scale = 0.72, align = 'left', borderAlpha = 1) {
    if (!t) return;
    textQueue.push({ t: String(t), x, y, col, scale, align, borderAlpha });
}

function flushTexts(sb) {
    if (!textQueue.length) return;
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    // End sprite pass and restart in Deferred mode so text ALWAYS renders IN FRONT of UI panels/bars!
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
        const border = Color.new(6, 2, 10, Math.max(0, Math.min(255, Math.round(255 * e.borderAlpha))));
        try {
            Utils[DRAW_TEXT](sb, font, e.t, px, e.y, e.col, border, origin, e.scale);
        } catch (_) { }
    }
    textQueue.length = 0;
}

function fillRect(sb, x, y, w, h, col) {
    const pix = Terraria.GameContent.TextureAssets.MagicPixel.Value;
    if (w <= 0 || h <= 0) return;
    sb[DRAW_RECT](pix, Rectangle.new(Math.round(x), Math.round(y), Math.round(w), Math.round(h)), col);
}

function wrapText(str, maxChars) {
    const words = String(str || '').split(' ');
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const next = cur ? (cur + ' ' + words[i]) : words[i];
        if (next.length > maxChars && cur) {
            lines.push(cur);
            cur = words[i];
        } else {
            cur = next;
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

function drawGilHud() {
    const s = getGilState();
    const hasHud = s.active || s.toastTicks > 0 || s.subtitleTicks > 0 || s.vignetteAlpha > 0.01 || s.flashAlpha > 0.01 || s.impactFrame > 0;
    if (!hasHud || Main.gameMenu) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const sw = Math.max(320, Number(Main.screenWidth) || 960);
    const sh = Math.max(200, Number(Main.screenHeight) || 540);
    textQueue.length = 0;

    // 1. Shader-Free Full-Screen Void Vignette Reality Distortion Overlay!
    if (s.vignetteAlpha > 0.01) {
        const vig = fxTexture('EaVoidVignette');
        if (vig) {
            const pulse = 0.90 + Math.sin(s.age * 0.14) * 0.10;
            const a = Math.min(0.95, s.vignetteAlpha * pulse);
            sb[DRAW_RECT](vig, Rectangle.new(0, 0, sw, sh), rgba(255, 255, 255, a * 235));
        }
    }

    // 2. Impact Card + Screen Flash!
    if (s.impactFrame > 0) {
        fillRect(sb, 0, 0, sw, sh, rgba(8, 2, 12, 165));
    }
    if (s.flashAlpha > 0.01) {
        const [fr, fg, fb] = s.flashRgb || [255, 40, 72];
        fillRect(sb, 0, 0, sw, sh, rgba(fr, fg, fb, Math.min(0.75, s.flashAlpha) * 200));
    }

    // 3. Cinematic Letterbox Bars during Intro Cutscene
    const lb = Math.round(s.letterbox);
    if (lb > 1) {
        fillRect(sb, 0, 0, sw, lb, rgba(6, 2, 10, 232));
        fillRect(sb, 0, sh - lb, sw, lb, rgba(6, 2, 10, 232));
        fillRect(sb, 0, lb - 1, sw, 2, rgba(255, 206, 86, 175));
        fillRect(sb, 0, sh - lb, sw, 2, rgba(255, 42, 74, 175));
    }

    // 4. Top Royal Gold-Crimson Boss HP Bar (hidden while intro letterbox covers top)
    const npc = s.npcId >= 0 && s.npcId < Main.maxNPCs ? Main.npc[s.npcId] : null;
    const bossAlive = !!(s.active && npc && npc.active && npc.life > 0);
    if (bossAlive && lb < 14) {
        const barW = Math.min(500, Math.round(sw * 0.56));
        const bx = Math.round((sw - barW) * 0.5);
        const by = 14;
        const hpFrac = Math.max(0, Math.min(1, npc.life / Math.max(1, npc.lifeMax)));

        // Boss Name & Live Stage/IMMUNE Status
        queueText('TYRANT KING, SOVEREIGN OF VAULTS', bx, by, Color.new(255, 236, 118, 255), 0.74, 'left');
        let rightStr = `${Math.round(hpFrac * 100)}%`;
        let rightCol = Color.new(255, 252, 235, 255);
        if (s.stage === 'enuma_chant') {
            rightStr = 'IMMUNE - INVOKING WORLD SUNDER';
            rightCol = Color.new(255, 108, 128, 255);
        } else if (s.stage === 'enuma') {
            const sec = Math.max(0, s.enumaTicksLeft / 60).toFixed(1);
            rightStr = `IMMUNE - ENDURE TO WIN: ${sec}s`;
            rightCol = (Math.floor(s.age / 8) % 2 === 0) ? Color.new(255, 110, 128, 255) : Color.new(255, 244, 138, 255);
        } else if (s.stage === 'phase2' || s.stage === 'phase2_surge') {
            rightStr = `PHASE 2: RUPTURE (${Math.round(hpFrac * 100)}%)`;
            rightCol = Color.new(255, 178, 96, 255);
        }
        queueText(rightStr, bx + barW, by, rightCol, 0.68, 'right');

        // Bar frame + HP fill + 65% & 30% Phase Notches
        const hy = by + 22;
        const hh = 9;
        fillRect(sb, bx - 2, hy - 2, barW + 4, hh + 4, rgba(16, 4, 12, 232));
        fillRect(sb, bx - 1, hy - 1, barW + 2, hh + 2, s.immune ? rgba(255, 76, 98, 220) : rgba(255, 224, 102, 210));
        fillRect(sb, bx, hy, barW, hh, rgba(38, 10, 20, 240));
        const fillCol = s.immune
            ? Color.new(255, 48, 82, 255)
            : (hpFrac <= 0.65 ? Color.new(255, 110, 56, 255) : Color.new(246, 192, 54, 255));
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), hh, fillCol);
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), 2, rgba(255, 250, 230, 185));
        fillRect(sb, bx + Math.round(barW * 0.65), hy - 1, 2, hh + 2, rgba(255, 244, 185, 235));
        fillRect(sb, bx + Math.round(barW * 0.30), hy - 1, 2, hh + 2, rgba(255, 92, 118, 250));
    }

    // 5. World Sunder Chant Banner (at 30% HP IMMUNE Charge-Up!)
    if (bossAlive && s.stage === 'enuma_chant' && s.chantLine) {
        const lines = wrapText(s.chantLine, Math.max(38, Math.min(68, Math.floor(sw / 13))));
        const bw = Math.min(sw - 36, 620);
        const bh = 38 + lines.length * 21;
        const bx = Math.round((sw - bw) * 0.5);
        const by = Math.round(sh - bh - Math.max(24, sh * 0.08));

        fillRect(sb, bx, by, bw, bh, rgba(12, 3, 12, 234));
        fillRect(sb, bx, by, bw, 3, s.chantClimax ? rgba(255, 226, 96, 255) : rgba(255, 48, 82, 248));
        fillRect(sb, bx, by + bh - 2, bw, 2, rgba(255, 216, 96, 225));
        queueText('SOVEREIGN EDICT - WORLD SUNDER (TYRANT KING IS IMMUNE!)', sw * 0.5, by + 7,
            s.chantClimax ? Color.new(255, 238, 112, 255) : Color.new(255, 132, 152, 255), 0.60, 'center');
        for (let i = 0; i < lines.length; i++) {
            const col = s.chantClimax ? Color.new(255, 248, 178, 255) : Color.new(255, 255, 255, 255);
            queueText(`"${lines[i]}"`, sw * 0.5, by + 27 + i * 21, col, s.chantClimax ? 0.80 : 0.70, 'center');
        }
    }

    // 6. Intro / Phase Subtitle Banner (clears both letterbox & top Boss HP bar cleanly!)
    if (s.subtitleTicks > 0 && s.subtitleText && s.stage !== 'enuma_chant') {
        const alpha = Math.min(1, s.subtitleTicks / 24);
        const lines = wrapText(s.subtitleText, Math.max(36, Math.min(64, Math.floor(sw / 14))));
        const bw = Math.min(sw - 40, 560);
        const bh = 32 + lines.length * 20;
        const bx = Math.round((sw - bw) * 0.5);
        const by = lb > 4 ? (lb + 12) : 56;

        fillRect(sb, bx, by, bw, bh, rgba(12, 3, 12, 228 * alpha));
        fillRect(sb, bx, by, bw, 2, rgba(255, 218, 96, 245 * alpha));
        fillRect(sb, bx, by + bh - 2, bw, 2, rgba(255, 56, 88, 225 * alpha));
        queueText(s.subtitleSpeaker || 'TYRANT KING', bx + 14, by + 6, textCol(255, 232, 112, alpha), 0.62, 'left', alpha);
        for (let i = 0; i < lines.length; i++) {
            queueText('* ' + lines[i], bx + 14, by + 25 + i * 20, textCol(255, 255, 255, alpha), 0.68, 'left', alpha);
        }
    }

    // 7. Victory Survival Toast
    if (s.toastTicks > 0 && s.toastTitle) {
        const a = Math.min(1, s.toastTicks / 28, (240 - s.toastTicks + 1) / 14);
        const bw = Math.min(sw - 32, 400), bh = 54;
        const bx = Math.round((sw - bw) * 0.5);
        const by = Math.round(sh * 0.24 - (1 - a) * 10);
        fillRect(sb, bx, by, bw, bh, rgba(16, 4, 14, 232 * a));
        fillRect(sb, bx, by, bw, 3, rgba(255, 228, 96, 250 * a));
        fillRect(sb, bx, by + bh - 2, bw, 2, rgba(255, 64, 92, 240 * a));
        queueText(s.toastTitle, sw * 0.5, by + 8, textCol(255, 238, 118, a), 0.82, 'center', a);
        if (s.toastSub) {
            queueText(s.toastSub, sw * 0.5, by + 31, textCol(255, 252, 255, a), 0.58, 'center', a);
        }
    }

    // Flush ALL queued text in a fresh Deferred SpriteBatch pass so text ALWAYS draws IN FRONT of UI panels!
    flushTexts(sb);
}

function ensureLayer() {
    try {
        const list = Main.instance._gameInterfaceLayers;
        if (!list || !LegacyGameInterfaceLayer || !InterfaceScaleType) return;
        if (!layer) {
            layer = LegacyGameInterfaceLayer.new();
            layer['void .ctor(string name, InterfaceScaleType scaleType)'](LAYER_NAME, InterfaceScaleType.None);
        }
        if (list.Contains(layer)) return;
        let at = Math.min(13, list.Count);
        for (let i = 0; i < list.Count; i++) {
            let name = '';
            try { name = list.get_Item(i).Name; } catch (_) { }
            if (name === 'Vanilla: Fancy UI') { at = i + 1; break; }
        }
        list.Insert(at, layer);
    } catch (_) { }
}

export function InitGilgameshHUD() {
    if (installed) return;
    installed = true;
    registerInterfaceLayerDraw(LAYER_NAME, () => {
        try {
            drawGilHud();
        } catch (e) {
            if (!warned) { warned = true; tl.log('[Gilgamesh] HUD draw error: ' + e); }
        }
        return true; // Non-blocking: mobile controls & hotbar stay responsive!
    });
    registerUIStateUpdate(null, () => {
        try {
            if (!layer || ++tick % 120 === 0) ensureLayer();
            if (!Main.gameMenu && !Main.gamePaused) tickGilEffects();
        } catch (_) { }
    });
}
