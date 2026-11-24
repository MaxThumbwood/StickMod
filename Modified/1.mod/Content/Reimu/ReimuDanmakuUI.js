import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { getDanmakuState, tickDanmakuEffects } from './ReimuDanmaku.js';

const { Main, Utils } = Terraria;
const { Color, Rectangle, Vector2, Effects } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const LegacyGameInterfaceLayer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const InterfaceScaleType = NC('Terraria.UI', 'InterfaceScaleType');

const DRAW_RECT = 'void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)';
const DRAW_SRC = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const DRAW_TEXT = 'void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)';

const LAYER_NAME = 'StickMod: Reimu Danmaku HUD';
const PHASE_NOTCHES = [0.22, 0.44, 0.58, 0.82];

let installed = false;
let layer = null;
let tick = 0;
let warned = false;
let tmpOrigin = null;

function rgba(r, g, b, a) {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
}

function measureStr(t) {
    try {
        const v = Terraria.GameContent.FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](String(t));
        return { x: Number(v.X) || t.length * 9, y: Number(v.Y) || 24 };
    } catch (_) {
        return { x: String(t).length * 9, y: 24 };
    }
}

function drawText(sb, t, x, y, col, scale = 0.72, align = 'left', borderAlpha = 1) {
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    const origin = tmpOrigin || (tmpOrigin = Vector2.new(0, 0));
    const str = String(t);
    let px = x;
    if (align === 'center') px -= measureStr(str).x * scale * 0.5;
    else if (align === 'right') px -= measureStr(str).x * scale;
    try {
        Utils[DRAW_TEXT](sb, font, str, px, y, col, rgba(16, 6, 12, 235 * borderAlpha), origin, scale);
    } catch (_) { }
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

    // 1. Sleek Top Touhou Boss & Spell Card Bar (non-blocking — leaves mobile hotbar & controls open!)
    if (bossAlive) {
        const barW = Math.min(480, Math.round(sw * 0.54));
        const bx = Math.round((sw - barW) * 0.5);
        const by = 14;
        const hpFrac = Math.max(0, Math.min(1, npc.life / Math.max(1, npc.lifeMax)));

        // Top row: Name + Remaining Spell Card Stars (★) + Countdown Timer
        const stars = '* '.repeat(Math.max(0, s.spellCardsLeft)).trim();
        drawText(sb, 'Reimu Hakurei', bx, by, Color.new(255, 224, 230, 255), 0.72, 'left');
        if (stars) {
            drawText(sb, stars, bx + 118, by + 1, Color.new(255, 220, 92, 255), 0.76, 'left');
        }
        if (s.timerMaxTicks > 0) {
            const sec = Math.max(0, s.timerTicks / 60);
            const low = sec < 10;
            const tCol = low
                ? ((Math.floor(s.age / 8) % 2 === 0) ? Color.new(255, 86, 98, 255) : Color.new(255, 240, 210, 255))
                : Color.new(255, 236, 168, 255);
            drawText(sb, sec.toFixed(1), bx + barW, by - 1, tCol, low ? 0.88 : 0.78, 'right');
        }

        // Segmented Crimson-Gold Touhou HP Bar with Spell Card phase notches
        const hy = by + 20;
        const hh = 8;
        fillRect(sb, bx - 2, hy - 2, barW + 4, hh + 4, rgba(22, 6, 14, 215));
        fillRect(sb, bx - 1, hy - 1, barW + 2, hh + 2, rgba(255, 225, 230, 170));
        fillRect(sb, bx, hy, barW, hh, rgba(44, 12, 22, 230));
        const fillCol = s.isSpellCard ? Color.new(255, 62, 92, 255) : Color.new(255, 162, 178, 255);
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), hh, fillCol);
        fillRect(sb, bx, hy, Math.round(barW * hpFrac), 2, rgba(255, 245, 248, 170));
        for (let i = 0; i < PHASE_NOTCHES.length; i++) {
            const nx = bx + Math.round(barW * PHASE_NOTCHES[i]);
            fillRect(sb, nx, hy - 1, 2, hh + 2, rgba(255, 242, 185, 220));
        }

        // Sub-row: Active Spell Card Name (left) + Graze & No-Hit status (right)
        const sy = hy + 12;
        if (s.isSpellCard && s.spellName) {
            drawText(sb, s.spellName, bx, sy, Color.new(255, 185, 200, 255), 0.62, 'left');
        }
        const statusStr = s.isSpellCard
            ? `GRAZE ${s.grazeCount}   ${s.cardHitTaken ? 'BONUS LOST' : 'NO-HIT BONUS'}`
            : `GRAZE ${s.grazeCount}`;
        const statusCol = (s.isSpellCard && !s.cardHitTaken)
            ? Color.new(145, 255, 195, 255)
            : Color.new(225, 205, 218, 255);
        drawText(sb, statusStr, bx + barW, sy, statusCol, 0.56, 'right');
    }

    // 2. Dramatic Sliding Spell Card Declaration Cut-In Banner!
    if (s.cutInTicks > 0 && s.cutInTitle) {
        const elapsed = s.cutInMax - s.cutInTicks;
        const enter = Math.min(1, elapsed / 14);
        const exit = Math.min(1, s.cutInTicks / 20);
        const easeIn = 1 - Math.pow(1 - enter, 3);
        const alpha = Math.min(1, enter * 1.4, exit);

        const cw = Math.min(390, Math.round(sw * 0.48));
        const ch = 64;
        const targetX = sw - cw - 18;
        const cx = Math.round(targetX + (1 - easeIn) * (cw + 40));
        const cy = Math.round(sh * 0.16);

        fillRect(sb, cx, cy, cw, ch, rgba(24, 6, 16, 208 * alpha));
        fillRect(sb, cx, cy, cw, 3, rgba(255, 68, 96, 235 * alpha));
        fillRect(sb, cx, cy + ch - 3, cw, 3, rgba(255, 215, 110, 225 * alpha));
        fillRect(sb, cx, cy, 4, ch, rgba(255, 240, 244, 225 * alpha));

        // Reimu Spell-Pose Portrait preview inside cut-in banner!
        try {
            const rType = ModNPC.getTypeByName('ReimuBoss');
            const rTex = rType ? Terraria.GameContent.TextureAssets.Npc[rType]?.Value : null;
            if (rTex) {
                sb[DRAW_SRC](
                    rTex,
                    Vector2.new(cx + 34, cy + ch - 4),
                    Rectangle.new(0, 12 * 112 + 8, 96, 78),
                    rgba(255, 248, 250, 240 * alpha),
                    0,
                    Vector2.new(48, 72),
                    Vector2.new(0.76, 0.76),
                    Effects.SpriteEffects.FlipHorizontally,
                    0
                );
            }
        } catch (_) { }

        drawText(sb, 'SPELL CARD', cx + 70, cy + 7, rgba(255, 216, 108, 255 * alpha), 0.56, 'left', alpha);
        drawText(sb, s.cutInTitle, cx + 70, cy + 22, rgba(255, 246, 248, 255 * alpha), 0.78, 'left', alpha);
        if (s.cutInSub) {
            drawText(sb, s.cutInSub, cx + 70, cy + 44, rgba(255, 168, 186, 235 * alpha), 0.52, 'left', alpha);
        }
    }

    // 3. Spell Card Captured / Bonus Toast
    if (s.bonusTicks > 0 && s.bonusText) {
        const a = Math.min(1, s.bonusTicks / 24, (150 - s.bonusTicks + 1) / 12);
        const by = Math.round(sh * 0.28 - (1 - a) * 10);
        const bw = 320, bh = 46;
        const bx = Math.round((sw - bw) * 0.5);
        fillRect(sb, bx, by, bw, bh, rgba(24, 10, 18, 195 * a));
        fillRect(sb, bx, by, bw, 2, rgba(255, 224, 104, 240 * a));
        fillRect(sb, bx, by + bh - 2, bw, 2, rgba(255, 224, 104, 240 * a));
        drawText(sb, s.bonusText, sw * 0.5, by + 7, rgba(255, 230, 118, 255 * a), 0.76, 'center', a);
        if (s.bonusSub) {
            drawText(sb, s.bonusSub, sw * 0.5, by + 27, rgba(245, 236, 242, 240 * a), 0.56, 'center', a);
        }
    }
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
    try {
        LegacyGameInterfaceLayer['bool DrawSelf()'].hook((original, ...args) => {
            let name = '';
            try { name = args[0].Name; } catch (_) { }
            if (name !== LAYER_NAME) return original(...args);
            try {
                drawDanmakuHud();
            } catch (e) {
                if (!warned) { warned = true; tl.log('[Reimu] HUD draw error: ' + e); }
            }
            return true; // ALWAYS non-blocking so Terraria controls & weapons stay active!
        });
        Main['void UpdateUIStates(GameTime gameTime)'].hook((original, ...args) => {
            const res = original(...args);
            try {
                if (!layer || ++tick % 120 === 0) ensureLayer();
                if (!Main.gameMenu && !Main.gamePaused) tickDanmakuEffects();
            } catch (_) { }
            return res;
        });
    } catch (e) {
        tl.log('[Reimu] HUD hook unavailable: ' + e);
    }
}
