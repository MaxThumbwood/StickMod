import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { getDanmakuState, tickDanmakuEffects } from './ReimuDanmaku.js';
import { registerInterfaceLayerDraw, registerUIStateUpdate } from './../Systems/HookHub.js';

const { Main, Utils } = Terraria;
const { Color, Rectangle, Vector2, Effects } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const LegacyGameInterfaceLayer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const InterfaceScaleType = NC('Terraria.UI', 'InterfaceScaleType');
const SpriteSortMode = NC('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
const XMatrix = NC('Microsoft.Xna.Framework', 'Matrix');

const DRAW_RECT = 'void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)';
const DRAW_SRC = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const DRAW_TEXT = 'void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)';
const SB_BEGIN = 'void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)';

const LAYER_NAME = 'StickMod: Reimu Danmaku HUD';
const PHASE_NOTCHES = [0.22, 0.44, 0.58, 0.82];

let installed = false;
let layer = null;
let tick = 0;
let warned = false;
let tmpOrigin = null;
const textQueue = [];

function rgba(r, g, b, a) {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
}

function textCol(r, g, b, alpha = 1) {
    const al = Math.max(0, Math.min(255, Math.round(255 * alpha)));
    return Color.new(Math.round(r), Math.round(g), Math.round(b), al);
}

function measureStr(t) {
    try {
        const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](String(t));
        return { x: Number(v.X) || t.length * 9, y: Number(v.Y) || 24 };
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
    // End current sprite pass and restart in Deferred mode so Unity SpriteBatch always draws text IN FRONT of UI panels!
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

function drawDanmakuHud() {
    const s = getDanmakuState();
    if (!s.active && s.bonusTicks <= 0) return;
    if (Main.gameMenu) return;

    const npc = s.npcId >= 0 && s.npcId < Main.maxNPCs ? Main.npc[s.npcId] : null;
    const bossAlive = !!(s.active && npc && npc.active && npc.life > 0);
    if (!bossAlive && s.bonusTicks <= 0) return;

    const sb = Main.spriteBatch;
    if (!sb) return;
    const sw = Math.max(320, Number(Main.screenWidth) || 960);
    const sh = Math.max(200, Number(Main.screenHeight) || 540);
    textQueue.length = 0;

    // 1. Sleek Top Boss & Spell Card Bar (non-blocking — leaves mobile hotbar & controls open!)
    if (bossAlive) {
        const barW = Math.min(480, Math.round(sw * 0.54));
        const bx = Math.round((sw - barW) * 0.5);
        const by = 14;
        const hpFrac = Math.max(0, Math.min(1, npc.life / Math.max(1, npc.lifeMax)));

        // Top row: Name + Remaining Seal Stars + Countdown Timer
        const stars = '* '.repeat(Math.max(0, s.spellCardsLeft)).trim();
        queueText('Crimson Shrine Maiden', bx, by, Color.new(255, 250, 252, 255), 0.74, 'left');
        if (stars) {
            queueText(stars, bx + 185, by + 1, Color.new(255, 232, 90, 255), 0.78, 'left');
        }
        if (s.timerMaxTicks > 0) {
            const sec = Math.max(0, s.timerTicks / 60);
            const low = sec < 10;
            const tCol = low
                ? ((Math.floor(s.age / 8) % 2 === 0) ? Color.new(255, 96, 108, 255) : Color.new(255, 255, 240, 255))
                : Color.new(255, 242, 148, 255);
            queueText(sec.toFixed(1), bx + barW, by - 1, tCol, low ? 0.90 : 0.80, 'right');
        }

        // Segmented Crimson-Gold HP Bar with Phase Notches
        const hy = by + 22;
        const hh = 8;
        fillRect(sb, bx - 2, hy - 2, barW + 4, hh + 4, rgba(16, 4, 12, 232));
        fillRect(sb, bx - 1, hy - 1, barW + 2, hh + 2, rgba(255, 235, 240, 190));
        fillRect(sb, bx, hy, barW, hh, rgba(38, 10, 20, 238));
        const fillCol = s.isSpellCard ? Color.new(255, 62, 92, 255) : Color.new(255, 162, 178, 255);
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), hh, fillCol);
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), 2, rgba(255, 248, 250, 185));
        for (let i = 0; i < PHASE_NOTCHES.length; i++) {
            const nx = bx + Math.round(barW * PHASE_NOTCHES[i]);
            fillRect(sb, nx, hy - 1, 2, hh + 2, rgba(255, 242, 185, 230));
        }

        // Sub-row: Active Spell Name (left) + Graze & No-Hit status (right)
        const sy = hy + 13;
        if (s.isSpellCard && s.spellName) {
            queueText(s.spellName, bx, sy, Color.new(255, 224, 128, 255), 0.64, 'left');
        }
        const statusStr = s.isSpellCard
            ? `GRAZE ${s.grazeCount}   ${s.cardHitTaken ? 'BONUS LOST' : 'NO-HIT BONUS'}`
            : `GRAZE ${s.grazeCount}`;
        const statusCol = (s.isSpellCard && !s.cardHitTaken)
            ? Color.new(135, 255, 190, 255)
            : Color.new(245, 238, 248, 255);
        queueText(statusStr, bx + barW, sy, statusCol, 0.58, 'right');
    }

    // 2. Dramatic Sliding Seal Declaration Cut-In Banner!
    if (s.cutInTicks > 0 && s.cutInTitle) {
        const elapsed = s.cutInMax - s.cutInTicks;
        const enter = Math.min(1, elapsed / 14);
        const exit = Math.min(1, s.cutInTicks / 20);
        const easeIn = 1 - Math.pow(1 - enter, 3);
        const alpha = Math.min(1, enter * 1.4, exit);

        const cw = Math.min(400, Math.round(sw * 0.50));
        const ch = 66;
        const targetX = sw - cw - 18;
        const cx = Math.round(targetX + (1 - easeIn) * (cw + 40));
        const cy = Math.round(sh * 0.16);

        fillRect(sb, cx, cy, cw, ch, rgba(16, 4, 14, 226 * alpha));
        fillRect(sb, cx, cy, cw, 3, rgba(255, 68, 96, 245 * alpha));
        fillRect(sb, cx, cy + ch - 3, cw, 3, rgba(255, 220, 110, 235 * alpha));
        fillRect(sb, cx, cy, 4, ch, rgba(255, 245, 248, 235 * alpha));

        // Boss Spell-Pose Portrait preview inside cut-in banner!
        try {
            const rType = ModNPC.getTypeByName('ReimuBoss');
            const rTex = rType ? Terraria.GameContent.TextureAssets.Npc[rType]?.Value : null;
            if (rTex) {
                sb[DRAW_SRC](
                    rTex,
                    Vector2.new(cx + 34, cy + ch - 4),
                    Rectangle.new(0, 12 * 112 + 8, 96, 78),
                    rgba(255, 248, 250, 245 * alpha),
                    0,
                    Vector2.new(48, 72),
                    Vector2.new(0.76, 0.76),
                    Effects.SpriteEffects.FlipHorizontally,
                    0
                );
            }
        } catch (_) { }

        queueText('SACRED SEAL', cx + 70, cy + 7, textCol(255, 224, 102, alpha), 0.58, 'left', alpha);
        queueText(s.cutInTitle, cx + 70, cy + 23, textCol(255, 255, 255, alpha), 0.80, 'left', alpha);
        if (s.cutInSub) {
            queueText(s.cutInSub, cx + 70, cy + 46, textCol(255, 198, 212, alpha), 0.54, 'left', alpha);
        }
    }

    // 3. Seal Captured / Bonus Toast
    if (s.bonusTicks > 0 && s.bonusText) {
        const a = Math.min(1, s.bonusTicks / 24, (150 - s.bonusTicks + 1) / 12);
        const by = Math.round(sh * 0.28 - (1 - a) * 10);
        const bw = 340, bh = 48;
        const bx = Math.round((sw - bw) * 0.5);
        fillRect(sb, bx, by, bw, bh, rgba(16, 6, 14, 225 * a));
        fillRect(sb, bx, by, bw, 2, rgba(255, 226, 104, 245 * a));
        fillRect(sb, bx, by + bh - 2, bw, 2, rgba(255, 226, 104, 245 * a));
        queueText(s.bonusText, sw * 0.5, by + 7, textCol(255, 236, 112, a), 0.78, 'center', a);
        if (s.bonusSub) {
            queueText(s.bonusSub, sw * 0.5, by + 28, textCol(255, 252, 255, a), 0.58, 'center', a);
        }
    }

    // Flush ALL queued text in a dedicated SpriteBatch pass so text ALWAYS draws cleanly IN FRONT of panels!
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

export function InitReimuDanmakuUI() {
    if (installed) return;
    installed = true;
    registerInterfaceLayerDraw(LAYER_NAME, () => {
        try {
            drawDanmakuHud();
        } catch (e) {
            if (!warned) { warned = true; tl.log('[Reimu] HUD draw error: ' + e); }
        }
        return true; // ALWAYS non-blocking so Terraria controls & weapons stay active!
    });
    registerUIStateUpdate(null, () => {
        try {
            if (!layer || ++tick % 120 === 0) ensureLayer();
            if (!Main.gameMenu && !Main.gamePaused) tickDanmakuEffects();
        } catch (_) { }
    });
}
