import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ModLocalization } from './../../TL/ModLocalization.js';
import { CODEX_CATEGORIES } from './StickCodexData.js';
import { GLOBAL_REACH } from './../Sticks/StickProjectile.js';

/**
 * Stick Codex - the Stickwright's "Stick Guide" panel.
 * Left: categories in progression order. Middle: the sticks (or gear) in that category.
 * Right: the selected entry - stats, moves / mechanics, how to get it, live crafting recipe and "used in".
 * Touch friendly: tap to select, drag a list to scroll. Built on the interface-layer approach of the
 * reference magic-storage-lite mod (custom LegacyGameInterfaceLayer + DrawSelf hook + input blocking).
 */
const NativeClass = globalThis['NativeClass'];
const NC = (ns, c) => { try { return new NativeClass(ns, c); } catch (e) { return null; } };
const { Color, Rectangle, Vector2 } = Modules;
const Main = Terraria.Main;
const TextureAssets = Terraria.GameContent.TextureAssets;
const FontAssets = Terraria.GameContent.FontAssets;
const ItemSlot = Terraria.UI.ItemSlot;
const Utils = Terraria.Utils;
const LegacyGameInterfaceLayer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const InterfaceScaleType = NC('Terraria.UI', 'InterfaceScaleType');
const PlayerInput = NC('Terraria.GameInput', 'PlayerInput');
const SoundEngine = NC('Terraria.Audio', 'SoundEngine');
const Recipe = NC('Terraria', 'Recipe');
const GUIPanel = NC('', 'GUIPanel');
const PanelLayout = NC('', 'Panel_Layout');
const LayoutCalculator = NC('', 'LayoutCalculator');
const XMatrix = NC('Microsoft.Xna.Framework', 'Matrix');
const SpriteSortMode = NC('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
const SpriteEffects = NC('Microsoft.Xna.Framework.Graphics', 'SpriteEffects');

const GUIInstance = NC('', 'GUIInstance');
const LAYER_NAME = 'StickCodex';

// ---- mobile on-screen controls (move stick, attack/jump buttons...) ----
function vControls() { try { const a = GUIInstance && GUIInstance.Active; return a ? a.GUIVirtualInputController : null; } catch (e) { return null; } }
function releaseControls() {
    const v = vControls(); if (!v) return;
    try { v.ClearGroupStates(); } catch (e) { }
    try { v.InvalidateAllTouches(); } catch (e) { }
}
function hideControls() { const v = vControls(); if (!v) return; try { v.Hide(); } catch (e) { } }
function showControls() { const v = vControls(); if (!v) return; try { v.Show(); } catch (e) { } }

// Localized text: Localization/<lang>.json -> "Codex": { "UI", "Category", "How" }. English fallback is passed in.
function T(key, fallback, ...args) {
    let v = '';
    try { v = String(ModLocalization.TryTranslate('Codex.' + key) || ''); } catch (e) { }
    if (!v || typeof v !== 'string') v = fallback;
    args.forEach((a, i) => { v = v.split('{' + i + '}').join(String(a)); });
    return v;
}
// The Codex works like the game's own full-screen menus (Bestiary / Fancy UI): its layer sits right after
// "Vanilla: Fancy UI" and returns false while open, so every layer after it (hotbar, inventory, map,
// settings/chat/camera buttons, resource bars, mouse text...) is neither drawn nor able to take taps.
const INSERT_AFTER = ['Vanilla: Fancy UI', 'Vanilla: Ingame Options'];
const INSERT_AT = 13; // fallback if those layers aren't found

// ---------------- seasonal themes ----------------
// 'auto' follows the game (Main.halloween / Main.xMas, i.e. the real date or the forced-season setting).
const THEMES = ['auto', 'normal', 'halloween', 'christmas'];
let themePick = 'auto', theme = 'normal';
function detectTheme() {
    if (themePick !== 'auto') return themePick;
    try { if (Main.xMas) return 'christmas'; } catch (e) { }
    try { if (Main.halloween) return 'halloween'; } catch (e) { }
    return 'normal';
}
const PALETTES = {
    // [r, g, b, a]
    normal: {
        outer: [70, 48, 28, 245], inner: [34, 26, 20, 245], bar: [52, 36, 22, 250], card: [26, 20, 16, 235], cardSoft: [44, 33, 24, 230],
        border: [150, 108, 62, 230], bright: [255, 214, 120, 255], tab: [60, 44, 30, 240], tabOn: [120, 84, 44, 250], tabHover: [84, 62, 40, 245],
        head: [255, 200, 110, 255], scroll: [255, 214, 120, 160], slot: [255, 255, 255, 200], slotOn: [255, 220, 120, 255], accent: [255, 200, 110, 255],
    },
    halloween: {
        outer: [62, 28, 74, 245], inner: [20, 12, 26, 245], bar: [40, 18, 48, 250], card: [16, 10, 20, 235], cardSoft: [32, 18, 38, 230],
        border: [235, 120, 30, 230], bright: [255, 160, 50, 255], tab: [44, 24, 52, 240], tabOn: [150, 70, 20, 250], tabHover: [70, 36, 80, 245],
        head: [255, 140, 30, 255], scroll: [255, 140, 30, 170], slot: [255, 210, 170, 210], slotOn: [255, 150, 40, 255], accent: [170, 255, 90, 255],
    },
    christmas: {
        outer: [120, 26, 30, 245], inner: [18, 38, 28, 245], bar: [140, 30, 36, 250], card: [12, 30, 22, 235], cardSoft: [22, 48, 34, 230],
        border: [235, 235, 245, 230], bright: [255, 230, 120, 255], tab: [28, 62, 42, 240], tabOn: [170, 36, 42, 250], tabHover: [40, 86, 58, 245],
        head: [255, 255, 255, 255], scroll: [255, 255, 255, 170], slot: [225, 255, 235, 210], slotOn: [255, 230, 120, 255], accent: [255, 90, 90, 255],
    },
};
const THEME_ICON = { halloween: 'JackOLantern', christmas: 'Present', normal: '' };
const CT = {};
function colors() {
    if (CT[theme]) return CT[theme];
    const P = PALETTES[theme] || PALETTES.normal, col = a => Color.new(a[0], a[1], a[2], a[3]);
    const C = {
        dim: Color.new(0, 0, 0, 150),
        white: Color.new(255, 255, 255, 255), soft: Color.new(214, 200, 180, 255),
        dark: Color.new(150, 140, 125, 255), good: Color.new(150, 240, 150, 255),
        link: Color.new(140, 210, 255, 255), black: Color.new(0, 0, 0, 255),
        snow: Color.new(255, 255, 255, 200), ember: Color.new(255, 140, 30, 200), ember2: Color.new(170, 90, 255, 180),
        stage: { pre: Color.new(150, 225, 130, 255), hm: Color.new(255, 170, 90, 255), end: Color.new(210, 150, 255, 255), gear: Color.new(140, 210, 255, 255), legend: Color.new(255, 215, 80, 255), boss: Color.new(255, 115, 115, 255) },
        rare: [[150, 150, 150], [255, 255, 255], [150, 150, 255], [150, 255, 150], [255, 200, 150], [255, 150, 150],
            [255, 150, 255], [210, 160, 255], [150, 255, 10], [255, 255, 10], [5, 200, 255], [255, 40, 100], [180, 40, 255]]
            .map(([r, g, b]) => Color.new(r, g, b, 255)),
    };
    for (const k in P) C[k] = col(P[k]);
    if (theme === 'christmas') C.soft = Color.new(225, 235, 225, 255);
    if (theme === 'halloween') C.soft = Color.new(220, 200, 230, 255);
    CT[theme] = C;
    return C;
}
const catTitle = cat => T('Category.' + cat.key, cat.title);
const rareColor = r => { const c = colors(); return r < 0 ? c.rare[0] : c.rare[Math.min(c.rare.length - 1, r + 1)]; };

// ---------------- data helpers ----------------
const itemCache = new Map();
function makeItem(type) {
    if (itemCache.has(type)) return itemCache.get(type);
    let it = null;
    try {
        it = Terraria.Item.new();
        it['void .ctor()']();
        it['void SetDefaults(int Type, ItemVariant variant)'](type, null);
    } catch (e) { it = null; }
    itemCache.set(type, it);
    return it;
}
function itemName(type) {
    try { const v = String(Terraria.Lang.GetItemName(type).Value || ''); if (v) return v; } catch (e) { }
    try { const it = makeItem(type); if (it) return String(it.Name); } catch (e) { }
    return T('UI.UnknownItem', 'Item #{0}', type);
}
function len(col) { try { return Number(col.Length ?? col.Count ?? col.length ?? 0) || 0; } catch (e) { return 0; } }
function num(v, d = -1) { const n = Number(v); return Number.isFinite(n) ? n : d; }

function tileName(id) {
    const TID = Terraria.ID.TileID;
    const map = [[TID.WorkBenches, 'Work Bench'], [TID.Anvils, 'Iron / Lead Anvil'], [TID.MythrilAnvil, 'Mythril / Orichalcum Anvil'],
        [TID.DemonAltar, 'Demon / Crimson Altar'], [TID.LunarCraftingStation, 'Ancient Manipulator'], [TID.LihzahrdFurnace, 'Lihzahrd Furnace'],
        [TID.TinkerersWorkbench, "Tinkerer's Workshop"], [TID.Hellforge, 'Hellforge'], [TID.AdamantiteForge, 'Adamantite / Titanium Forge'],
        [TID.Furnaces, 'Furnace'], [TID.Sawmill, 'Sawmill'], [TID.Bookcases, 'Bookcase']];
    const keys = ['WorkBench', 'Anvil', 'MythrilAnvil', 'DemonAltar', 'AncientManipulator', 'LihzahrdFurnace', 'TinkerersWorkshop',
        'Hellforge', 'AdamantiteForge', 'Furnace', 'Sawmill', 'Bookcase'];
    for (let i = 0; i < map.length; i++) if (num(map[i][0]) === id) return T('UI.Tile_' + keys[i], map[i][1]);
    return T('UI.UnknownStation', 'Crafting station #{0}', id);
}

/** type -> { cat, idx } and recipe index, built once (after all recipes exist) */
let index = null;
function buildIndex() {
    if (index) return index;
    const pos = new Map(), entries = [];
    CODEX_CATEGORIES.forEach((c, ci) => c.items.forEach(([name], ii) => {
        const t = num(ModItem.getTypeByName(name), 0);
        entries.push(t);
        if (t > 0) pos.set(t, { ci, ii });
    }));
    const recipes = new Map(), usedIn = new Map();
    let n = 0;
    try { n = num(Recipe ? Recipe.numRecipes : len(Main.recipe), 0); } catch (e) { n = 0; }
    if (!n) n = len(Main.recipe);
    for (let i = 0; i < n; i++) {
        let r = null; try { r = Main.recipe[i]; } catch (e) { }
        if (!r) continue;
        let out = 0; try { out = num(r.createItem.type, 0); } catch (e) { }
        if (out <= 0) continue;
        const ings = [];
        try {
            const arr = r.requiredItem, L = len(arr);
            for (let j = 0; j < L; j++) {
                const it = arr[j]; if (!it) continue;
                const t = num(it.type, 0); if (t <= 0) continue;
                ings.push({ type: t, stack: Math.max(1, num(it.stack, 1)) });
            }
        } catch (e) { }
        const tiles = [];
        try {
            const tl_ = r.requiredTile, L = len(tl_);
            if (L > 0) { for (let j = 0; j < L; j++) { const t = num(tl_[j]); if (t >= 0 && !tiles.includes(t)) tiles.push(t); } }
            else { const t = num(tl_); if (t >= 0) tiles.push(t); }
        } catch (e) { }
        if (pos.has(out)) {
            if (!recipes.has(out)) recipes.set(out, []);
            recipes.get(out).push({ ings, tiles });
        }
        if (pos.has(out)) for (const g of ings) if (pos.has(g.type)) {
            if (!usedIn.has(g.type)) usedIn.set(g.type, []);
            if (!usedIn.get(g.type).includes(out)) usedIn.get(g.type).push(out);
        }
    }
    index = { pos, entries, recipes, usedIn };
    return index;
}
function typeOf(ci, ii) { const ix = buildIndex(); let k = 0; for (let c = 0; c < ci; c++) k += CODEX_CATEGORIES[c].items.length; return ix.entries[k + ii] || 0; }

function coins(copper) {
    copper = Math.floor(copper);
    if (copper <= 0) return T('UI.Nothing', 'nothing');
    const p = Math.floor(copper / 1000000), g = Math.floor(copper / 10000) % 100, s = Math.floor(copper / 100) % 100, c = copper % 100;
    return [[p, T('UI.Platinum', 'platinum')], [g, T('UI.Gold', 'gold')], [s, T('UI.Silver', 'silver')], [c, T('UI.Copper', 'copper')]].filter(x => x[0] > 0).map(x => x[0] + ' ' + x[1]).join(' ');
}
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

// ---------------- the panel ----------------
class StickCodexPanel {
    open = false;
    cat = 0; sel = 0;
    scroll = { tabs: 0, grid: 0, body: 0 };
    maxScroll = { tabs: 0, grid: 0, body: 0 };
    wasDown = false; pressX = 0; pressY = 0; pressRegion = null; pressScroll = 0; dragged = false;
    clickX = -1; clickY = -1; clicked = false;
    actions = [];
    texts = []; textCount = 0;
    measure = new Map();
    body = null; bodyKey = '';
    regions = {};
    blockStamp = -1;

    Open(startType = 0) {
        this.open = true;
        this.wasDown = true; // ignore the touch that pressed the chat button
        this.pressRegion = null; this.dragged = true;
        this.scroll = { tabs: 0, grid: 0, body: 0 };
        const ix = buildIndex();
        const p = startType ? ix.pos.get(startType) : null;
        if (p) { this.cat = p.ci; this.sel = p.ii; }
        this.bodyKey = '';
        releaseControls(); hideControls();
        try { const pl = Main.LocalPlayer; try { pl['void SetTalkNPC(int npcIndex)'](-1); } catch (e) { pl.talkNPC = -1; } } catch (e) { }
        try { Main.npcChatText = ''; Main.playerInventory = false; } catch (e) { }
        this.sound();
    }
    Close() { this.open = false; this.sound(); releaseControls(); showControls(); try { if (PlayerInput) PlayerInput.WritingText = false; } catch (e) { } }

    sound() { try { SoundEngine['void PlaySound(int type, Vector2 position, int style, float pitchOffset)'](12, Main.LocalPlayer.Center, 1, 0); } catch (e) { } }

    select(ci, ii) { if (ci !== this.cat) this.scroll.grid = 0; this.cat = ci; this.sel = ii; this.scroll.body = 0; this.bodyKey = ''; this.sound(); }
    jump(type) { const p = buildIndex().pos.get(type); if (p) this.select(p.ci, p.ii); }

    // ---- input blocking (same idea as the reference storage UI) ----
    Block(stamp) {
        if (!this.open || this.blockStamp === stamp) return;
        this.blockStamp = stamp;
        let p = null; try { p = Main.LocalPlayer; } catch (e) { }
        if (p) {
            try { p.mouseInterface = true; } catch (e) { }
            for (const n of ['controlUseItem', 'controlUseTile', 'controlJump', 'controlHook', 'controlMount', 'controlInv',
                'controlUp', 'controlDown', 'controlLeft', 'controlRight', 'controlThrow']) { try { p[n] = false; } catch (e) { } }
        }
        try { Main.blockMouse = true; } catch (e) { }
        try {
            const tr = PlayerInput.Triggers.Current;
            for (const n of ['MouseLeft', 'MouseRight', 'Up', 'Down', 'Left', 'Right', 'Jump', 'Throw', 'Inventory', 'Grapple',
                'SmartSelect', 'SmartCursor', 'QuickMount', 'QuickHeal', 'QuickMana', 'QuickBuff', 'MapFull',
                'Hotbar1', 'Hotbar2', 'Hotbar3', 'Hotbar4', 'Hotbar5', 'Hotbar6', 'Hotbar7', 'Hotbar8', 'Hotbar9', 'Hotbar10']) { try { tr[n] = false; } catch (e) { } }
        } catch (e) { }
    }
    Update() {
        if (!this.open) return;
        try { if (Main.gameMenu || !Main.LocalPlayer || Main.LocalPlayer.dead) { this.Close(); return; } } catch (e) { }
        try { Main.playerInventory = false; } catch (e) { }
        hideControls(); // the game may re-show them; keep them hidden while open
        this.Block('u' + this.tick);
    }
    tick = 0;

    // ---- primitives ----
    R(x, y, w, h) { const r = this._r || (this._r = Rectangle.new()); r.X = Math.round(x); r.Y = Math.round(y); r.Width = Math.max(0, Math.round(w)); r.Height = Math.max(0, Math.round(h)); return r; }
    fill(x, y, w, h, col) { Main.spriteBatch['void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)'](TextureAssets.MagicPixel.Value, this.R(x, y, w, h), col); }
    card(x, y, w, h, fillCol, border) { this.fill(x, y, w, h, border); this.fill(x + 2, y + 2, w - 4, h - 4, fillCol); }
    inside(px, py, x, y, w, h) { return px >= x && py >= y && px < x + w && py < y + h; }
    hover(x, y, w, h) { return this.inside(Main.mouseX, Main.mouseY, x, y, w, h); }
    /** registers a tap target; the action runs after the frame is drawn */
    tap(x, y, w, h, fn) {
        if (this.clicked && this.inside(this.clickX, this.clickY, x, y, w, h) && this.inside(this.pressX, this.pressY, x, y, w, h)) this.actions.push(fn);
    }
    size(text) {
        let s = this.measure.get(text);
        if (!s) {
            try { const v = FontAssets.MouseText.Value['Vector2 MeasureString(string text)'](text); s = { x: num(v.X, text.length * 9), y: num(v.Y, 24) }; }
            catch (e) { s = { x: text.length * 9, y: 24 }; }
            if (this.measure.size > 1500) this.measure.clear();
            this.measure.set(text, s);
        }
        return s;
    }
    text(t, x, y, col, scale = 0.8, maxW = 0, centered = false) {
        if (!t) return;
        t = String(t);
        if (maxW > 0) { const w = this.size(t).x * scale; if (w > maxW) scale = Math.max(0.45, maxW / Math.max(1, this.size(t).x)); }
        let e = this.texts[this.textCount]; if (!e) e = this.texts[this.textCount] = {};
        this.textCount++;
        e.t = t; e.x = x; e.y = y; e.col = col; e.scale = scale; e.centered = centered;
    }
    flushTexts() {
        if (!this.textCount) return;
        const font = FontAssets.MouseText.Value;
        try {
            Main.spriteBatch['void End()']();
            Main.spriteBatch['void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)'
            ](SpriteSortMode.Deferred, null, null, null, null, null, XMatrix.Identity, true);
        } catch (e) { }
        const origin = this._o || (this._o = Vector2.new(0, 0));
        for (let i = 0; i < this.textCount; i++) {
            const e = this.texts[i];
            let x = e.x, y = e.y;
            if (e.centered) { const s = this.size(e.t); x -= s.x * e.scale / 2; y -= s.y * e.scale / 2; }
            try {
                Utils['void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)'
                ](Main.spriteBatch, font, e.t, x, y, e.col, colors().black, origin, e.scale);
            } catch (err) { }
        }
        this.textCount = 0;
    }
    slot(type, x, y, s, selected) {
        Main.spriteBatch['void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)'](
            TextureAssets.InventoryBack9.Value, this.R(x, y, s, s), selected ? colors().slotOn : colors().slot);
        const it = makeItem(type);
        if (!it) return;
        try {
            ItemSlot.singleSlotArray[0] = it;
            const p = this._p || (this._p = Vector2.new(0, 0)); p.X = x; p.Y = y;
            const old = Main.inventoryScale;
            try {
                Main.inventoryScale = s / 52;
                ItemSlot['void Draw(SpriteBatch spriteBatch, Item[] inv, int context, int slot, Vector2 position, Color lightColor)'](Main.spriteBatch, ItemSlot.singleSlotArray, 4, 0, p, colors().white);
            } finally { Main.inventoryScale = old; }
        } catch (e) { }
    }
    itemIcon(name, x, y, s) {
        try {
            const id = num(Terraria.ID.ItemID[name], 0); if (id <= 0) return;
            try { Main.instance['void LoadItem(int i)'](id); } catch (e) { }
            const tex = TextureAssets.Item[id].Value;
            const tw = num(tex.Width, s), th = num(tex.Height, s), k = Math.min(s / tw, s / th);
            Main.spriteBatch['void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)'](
                tex, this.R(x + (s - tw * k) / 2, y + (s - th * k) / 2, tw * k, th * k), colors().white);
        } catch (e) { }
    }
    /** seasonal touches: falling snow + red/white trim (Christmas), drifting embers + orange trim (Halloween) */
    decorate(X, Y, W, H) {
        if (theme === 'normal') return;
        const c = colors(), t = this.tick;
        if (theme === 'christmas') {
            // candy-cane strip under the title bar
            for (let x = X + 2, i = 0; x < X + W - 2; x += 12, i++) this.fill(x, Y + 46, Math.min(12, X + W - 2 - x), 3, i % 2 ? c.white : c.accent);
            // snow on top of the title bar
            this.fill(X + 2, Y + 2, W - 4, 3, c.snow);
            for (let i = 0; i < 46; i++) {
                const sx = X + 4 + ((i * 97 + Math.floor(Math.sin((t + i * 40) / 50) * 10)) % (W - 8) + (W - 8)) % (W - 8);
                const sy = Y + ((i * 53 + t * (0.4 + (i % 5) * 0.15)) % H);
                const s = 2 + (i % 3 === 0 ? 1 : 0);
                this.fill(sx, sy, s, s, c.snow);
            }
        } else if (theme === 'halloween') {
            for (let x = X + 2, i = 0; x < X + W - 2; x += 16, i++) this.fill(x, Y + 46, Math.min(10, X + W - 2 - x), 2, i % 2 ? c.ember2 : c.ember);
            for (let i = 0; i < 30; i++) {
                const ex = X + 4 + ((i * 131 + Math.floor(Math.sin((t + i * 30) / 40) * 14)) % (W - 8) + (W - 8)) % (W - 8);
                const ey = Y + H - ((i * 71 + t * (0.3 + (i % 4) * 0.12)) % H);
                this.fill(ex, ey, 2, 2, i % 3 ? c.ember : c.ember2);
            }
        }
    }
    button(label, x, y, w, h, fn, col = null) {
        const c = colors();
        this.card(x, y, w, h, this.hover(x, y, w, h) ? c.tabHover : c.tab, c.border);
        this.text(label, x + w / 2, y + h / 2 + 2, col || c.white, 0.8, w - 8, true);
        this.tap(x, y, w, h, fn);
    }

    // ---- input ----
    handleInput() {
        const down = !!Main.mouseLeft, mx = Main.mouseX, my = Main.mouseY;
        this.clicked = false;
        if (down && !this.wasDown) {
            this.pressX = mx; this.pressY = my; this.dragged = false; this.pressRegion = null;
            for (const k in this.regions) { const r = this.regions[k]; if (this.inside(mx, my, r[0], r[1], r[2], r[3])) { this.pressRegion = k; break; } }
            this.pressScroll = this.pressRegion ? this.scroll[this.pressRegion] : 0;
        } else if (down && this.wasDown) {
            if (Math.abs(my - this.pressY) > 10 || Math.abs(mx - this.pressX) > 14) this.dragged = true;
            if (this.dragged && this.pressRegion) {
                const k = this.pressRegion;
                this.scroll[k] = Math.max(0, Math.min(this.maxScroll[k], this.pressScroll - (my - this.pressY)));
            }
        } else if (!down && this.wasDown && !this.dragged) {
            this.clicked = true; this.clickX = mx; this.clickY = my;
        }
        this.wasDown = down;
    }

    // ---- frame ----
    Draw() {
        if (!this.open) return;
        this.tick++;
        try {
            this.Block('d' + this.tick);
            this.textCount = 0; this.actions.length = 0;
            theme = detectTheme();
            this.handleInput();
            this.drawAll();
            this.flushTexts();
            for (const fn of this.actions) { try { fn(); } catch (e) { tl.log('[StickCodex] action: ' + e); } }
        } catch (e) {
            this.textCount = 0;
            this.open = false; showControls();
            try { tl.log('[StickCodex] closed after an error: ' + e); } catch (e2) { }
        }
    }

    pickRegion(rx, ry, rw, rh) {
        // register the whole screen as a touch-picking region so taps can't fall through to the mobile controls
        try {
            if (!GUIPanel || !PanelLayout) return;
            if (!this.layout) {
                this.layout = PanelLayout.new(); this.layout['void .ctor()']();
                this.layout.Anchor = LayoutCalculator.AnchorType.TopLeft;
            }
            this.layout.Size = Vector2.new(rw, rh);
            this.layout.Location = Vector2.new(rx + rw * 0.5, ry + rh * 0.5);
            GUIPanel['bool RegisterPickingRegion(Panel_Layout layout)'](this.layout);
        } catch (e) { }
    }

    drawAll() {
        const c = colors();
        const sw = Main.screenWidth, sh = Main.screenHeight;
        this.pickRegion(0, 0, sw, sh);
        this.fill(0, 0, sw, sh, c.dim);
        // centred on screen (the rest of the HUD is hidden while the Codex is open)
        const W = Math.min(880, sw - 110), H = Math.min(530, sh - 60);
        const X = Math.floor((sw - W) / 2), Y = Math.floor((sh - H) / 2);
        this.card(X, Y, W, H, c.inner, c.outer);
        this.fill(X + 2, Y + 2, W - 4, 44, c.bar);
        const icon = THEME_ICON[theme];
        let titleX = X + 16;
        if (icon) { this.itemIcon(icon, X + 12, Y + 8, 30); titleX += 34; }
        this.text(T('UI.Title', 'Stick Codex'), titleX, Y + 10, c.head, 1.0, 150);
        const cur = CODEX_CATEGORIES[this.cat] || {};
        const sub = cur.kind === 'summon' ? T('UI.SubtitleSummons', 'Boss summoning items - tap one to see which boss it calls and how to craft it')
            : cur.kind === 'gear' ? T('UI.Subtitle', 'Every stick in the order you can get it - tap one for its stats, moves and how to get it')
                : /Special$/.test(cur.key || '') ? T('UI.SubtitleSpecial', 'Sticks you buy or that drop from enemies and bosses - tap one for its stats, moves and how to get it')
                    : T('UI.SubtitleCrafted', 'Crafted sticks, in the order you can make them - tap one for its stats, moves and how to get it');
        const subX = titleX + 154, themeW = 110;
        this.text(sub, subX, Y + 16, c.soft, 0.7, X + W - 60 - themeW - subX);
        // season button: Auto -> Normal -> Halloween -> Christmas
        const tLabel = T('UI.Theme_' + themePick, { auto: 'Season: auto', normal: 'Normal', halloween: 'Halloween', christmas: 'Christmas' }[themePick]);
        this.button(tLabel, X + W - 56 - themeW, Y + 9, themeW, 28, () => {
            themePick = THEMES[(THEMES.indexOf(themePick) + 1) % THEMES.length]; theme = detectTheme(); this.sound();
        }, c.bright);
        this.button('X', X + W - 48, Y + 7, 38, 32, () => this.Close());

        const top = Y + 54, bottom = Y + H - 10, h = bottom - top;
        const tabW = Math.max(140, Math.min(196, Math.floor(W * 0.2)));
        const SLOT = 42, GAP = 6;
        const cols = W < 700 ? 3 : (W < 820 ? 4 : 5);
        const gridW = cols * (SLOT + GAP) - GAP + 20;
        const tx = X + 10, gx = tx + tabW + 8, dx = gx + gridW + 8, dw = X + W - 10 - dx;
        this.regions = {
            tabs: [tx, top, tabW, h],
            grid: [gx, top + 30, gridW, h - 30],
            body: [dx, top + 78, dw, h - 78],
        };
        this.drawTabs(tx, top, tabW, h);
        this.drawGrid(gx, top, gridW, h, SLOT, GAP, cols);
        this.drawDetail(dx, top, dw, h);
        this.decorate(X, Y, W, H); // on top of the panels, under the text
    }

    drawTabs(x, y, w, h) {
        const c = colors();
        this.card(x, y, w, h, c.card, c.border);
        const TH = 30, G = 4;
        const total = CODEX_CATEGORIES.length * (TH + G) + 8;
        this.maxScroll.tabs = Math.max(0, total - h);
        this.scroll.tabs = Math.min(this.scroll.tabs, this.maxScroll.tabs);
        CODEX_CATEGORIES.forEach((cat, i) => {
            const ty = y + 6 + i * (TH + G) - this.scroll.tabs;
            if (ty < y + 2 || ty + TH > y + h - 2) return;
            const on = i === this.cat;
            this.fill(x + 6, ty, w - 12, TH, on ? c.tabOn : (this.hover(x + 6, ty, w - 12, TH) ? c.tabHover : c.tab));
            this.fill(x + 6, ty, 4, TH, c.stage[cat.stage] || c.white);
            this.text(catTitle(cat), x + 16, ty + 7, on ? c.bright : c.soft, 0.72, w - 30);
            this.tap(x + 6, ty, w - 12, TH, () => { if (this.cat !== i) this.select(i, 0); });
        });
        if (this.maxScroll.tabs > 0) this.scrollBar(x + w - 5, y + 4, h - 8, 'tabs', total);
    }

    drawGrid(x, y, w, h, SLOT, GAP, cols) {
        const c = colors();
        const cat = CODEX_CATEGORIES[this.cat];
        this.card(x, y, w, h, c.cardSoft, c.border);
        this.text(catTitle(cat), x + 10, y + 8, c.stage[cat.stage] || c.head, 0.75, w - 80);
        const gy = y + 34, gh = h - 40;
        const rows = Math.ceil(cat.items.length / cols);
        const total = rows * (SLOT + GAP);
        this.maxScroll.grid = Math.max(0, total - gh);
        this.scroll.grid = Math.min(this.scroll.grid, this.maxScroll.grid);
        cat.items.forEach((_, i) => {
            const sx = x + Math.floor((w - (cols * (SLOT + GAP) - GAP)) / 2) + (i % cols) * (SLOT + GAP), sy = gy + Math.floor(i / cols) * (SLOT + GAP) - this.scroll.grid;
            if (sy < gy - 2 || sy + SLOT > y + h - 4) return;
            this.slot(typeOf(this.cat, i), sx, sy, SLOT, i === this.sel);
            this.tap(sx, sy, SLOT, SLOT, () => this.select(this.cat, i));
        });
        const count = cat.kind !== 'stick' ? T('UI.ItemCount', '{0} items', cat.items.length) : T('UI.StickCount', '{0} sticks', cat.items.length);
        this.text(count, x + w - 10 - this.size(count).x * 0.6, y + 12, c.dark, 0.6);
        if (this.maxScroll.grid > 0) this.scrollBar(x + w - 5, gy, gh, 'grid', total);
    }

    scrollBar(x, y, h, key, total) {
        const c = colors();
        const frac = h / Math.max(h, total);
        const bh = Math.max(20, h * frac);
        const by = y + (h - bh) * (this.maxScroll[key] ? this.scroll[key] / this.maxScroll[key] : 0);
        this.fill(x, by, 3, bh, c.scroll);
    }

    // ---- detail pane ----
    buildBody(type, bw) {
        const c = colors();
        const cat = CODEX_CATEGORIES[this.cat];
        const [name, how] = cat.items[this.sel];
        const lines = [];
        const it = makeItem(type);
        const S = 0.72, LH = 22;
        // hang = extra indent for wrapped continuation lines (bullets)
        const push = (t, col = c.soft, scale = S, indent = 0, hang = 0) => {
            this.wrap(t, scale, bw - indent - hang - 6).forEach((l, i) =>
                lines.push({ k: 'text', t: l, col, scale, indent: indent + (i ? hang : 0), h: Math.round(LH * scale / S) }));
        };
        const head = t => { lines.push({ k: 'gap', h: 6 }); lines.push({ k: 'head', t, h: 26 }); };
        if (cat.kind === 'stick') {
            head(T('UI.Stats', 'Stats'));
            let mp = null;
            try { const mi = ModItem.getModItem(type); mp = mi && mi.StickProjectileName ? ModProjectile.getByName(mi.StickProjectileName) : null; } catch (e) { }
            if (it) {
                push(T('UI.StatLine1', 'Damage {0}   Crit {1}%   Knockback {2}', num(it.damage, 0), num(it.crit, 0) + 4, round(num(it.knockBack, 0))), c.white);
            }
            if (mp) {
                push(T('UI.StatLine2', 'Tap combo DPS {0}   Wide swing x{1}   Heavy swing x{2}   Twirl x{3}', num(mp.TapDPS, 0), round(num(mp.WideDPSMult, 1), 2), round(num(mp.HeavyDPSMult, 1), 2), round(num(mp.SpinDPSMult, 1), 2)));
                const size = num(mp.SizeScale, 1) * GLOBAL_REACH;
                if (size !== 1) push(T('UI.Size', 'Size x{0}', round(size, 2)));
            }
            if (it) push(T('UI.StatLine3', 'Rarity {0}   Sells for {1}', num(it.rare, 0), coins(num(it.value, 0) / 5)), c.dark);
            head(T('UI.Moves', 'Moves & mechanics'));
        } else if (cat.kind === 'summon') {
            head(T('UI.SummonInfo', 'Boss summon'));
            if (it) push(T('UI.StatLine3', 'Rarity {0}   Sells for {1}', num(it.rare, 0), coins(num(it.value, 0) / 5)), c.dark);
        } else {
            head(T('UI.Bonuses', 'Bonuses'));
        }
        let tip = '';
        try { tip = String(ModLocalization.TryTranslate('ItemTooltip.' + name) || ''); } catch (e) { }
        for (const raw of tip.split('\n')) {
            if (!raw.trim() || raw.startsWith('[')) continue;
            const sub = /^\s/.test(raw), l = raw.trim();
            if (l.startsWith("'")) push(l, c.dark);
            else if (sub) push('- ' + l, c.soft, S, 14, 12);  // indented detail line
            else push('- ' + l, c.soft, S, 0, 12);
        }
        head(T('UI.HowToGet', 'How to get'));
        push(T('How.' + name, how), c.white);
        const ix = buildIndex();
        const recs = ix.recipes.get(type) || [];
        recs.forEach((r, ri) => {
            lines.push({ k: 'gap', h: 4 });
            push(T(recs.length > 1 ? 'UI.RecipeN' : 'UI.Recipe', recs.length > 1 ? 'Recipe {0} - crafted at: {1}' : 'Recipe - crafted at: {1}', ri + 1, r.tiles.length ? r.tiles.map(tileName).join(' + ') : T('UI.ByHand', 'by hand')), c.good);
            for (const g of r.ings) lines.push({ k: 'item', type: g.type, t: `${g.stack} x ${itemName(g.type)}`, link: ix.pos.has(g.type), h: 34 });
        });
        const used = ix.usedIn.get(type) || [];
        if (used.length) {
            head(T('UI.UsedIn', 'Used to make'));
            for (const t of used) lines.push({ k: 'item', type: t, t: itemName(t), link: true, h: 34 });
        }
        lines.push({ k: 'gap', h: 10 });
        return lines;
    }

    wrap(t, scale, maxW) {
        const out = [];
        for (const para of String(t).split('\n')) {
            const words = para.split(' ');
            let cur = '';
            for (const w of words) {
                const next = cur ? cur + ' ' + w : w;
                if (cur && this.size(next).x * scale > maxW) { out.push(cur); cur = w; }
                else cur = next;
            }
            if (cur) out.push(cur);
        }
        return out;
    }

    drawDetail(x, y, w, h) {
        const c = colors();
        const cat = CODEX_CATEGORIES[this.cat];
        if (this.sel >= cat.items.length) this.sel = 0;
        const type = typeOf(this.cat, this.sel);
        this.card(x, y, w, h, c.card, c.border);
        // header
        this.slot(type, x + 10, y + 10, 58, true);
        const it = makeItem(type);
        this.text(itemName(type), x + 80, y + 14, it ? rareColor(num(it.rare, 0)) : c.white, 1.0, w - 90);
        const kindLabel = cat.kind === 'summon' ? T('UI.KindSummon', 'boss summon')
            : cat.kind === 'gear' ? T('UI.KindGear', 'accessory (sticks only)') : T('UI.KindStick', 'stick');
        this.text(catTitle(cat) + '  -  ' + kindLabel, x + 80, y + 44, c.stage[cat.stage] || c.soft, 0.65, w - 90);
        this.fill(x + 8, y + 74, w - 16, 2, c.border);
        // body
        const bx = x + 12, by = y + 80, bw = w - 28, bh = h - 86;
        const key = `${this.cat}:${this.sel}:${bw}`;
        if (key !== this.bodyKey) { this.body = this.buildBody(type, bw); this.bodyKey = key; }
        const total = this.body.reduce((s, l) => s + l.h, 0);
        this.maxScroll.body = Math.max(0, total - bh);
        this.scroll.body = Math.min(this.scroll.body, this.maxScroll.body);
        let cy = by - this.scroll.body;
        for (const l of this.body) {
            const ly = cy; cy += l.h;
            if (ly < by - 1 || ly + l.h > by + bh + 1) continue;
            if (l.k === 'head') { this.text(l.t, bx, ly + 3, c.head, 0.82); this.fill(bx, ly + 24, Math.min(bw, 160), 1, c.border); }
            else if (l.k === 'text') this.text(l.t, bx + l.indent, ly, l.col, l.scale);
            else if (l.k === 'item') {
                this.slot(l.type, bx + 4, ly + 2, 30, false);
                this.text(l.t + (l.link ? '  >' : ''), bx + 42, ly + 8, l.link ? c.link : c.white, 0.7, bw - 50);
                if (l.link) this.tap(bx, ly, bw, l.h, () => this.jump(l.type));
            }
        }
        if (this.maxScroll.body > 0) {
            this.scrollBar(x + w - 7, by, bh, 'body', total);
            if (this.scroll.body < this.maxScroll.body) { const ds = T('UI.DragToScroll', 'drag to scroll'); this.text(ds, x + w - 14 - this.size(ds).x * 0.55, y + h - 18, c.dark, 0.55); }
        }
    }
}

export const StickCodex = new StickCodexPanel();

// ---------------- hooks ----------------
function insertIndex(list) {
    try {
        const n = list.Count;
        for (const want of INSERT_AFTER) {
            for (let i = 0; i < n; i++) {
                let name = ''; try { name = list.get_Item(i).Name; } catch (e) { try { name = list[i].Name; } catch (e2) { } }
                if (name === want) return i + 1;
            }
        }
    } catch (e) { }
    return INSERT_AT;
}
let hooked = false, layer = null, layerTick = 0;
function ensureLayer(force) {
    try {
        const list = Main.instance._gameInterfaceLayers;
        if (!list) return;
        if (!layer) {
            layer = LegacyGameInterfaceLayer.new();
            layer['void .ctor(string name, InterfaceScaleType scaleType)'](LAYER_NAME, InterfaceScaleType.None);
        }
        if (force || !list.Contains(layer)) list.Insert(Math.min(insertIndex(list), list.Count), layer);
    } catch (e) { }
}

export function InitStickCodex() {
    if (hooked) return;
    hooked = true;
    try {
        LegacyGameInterfaceLayer['bool DrawSelf()'].hook((original, ...args) => {
            let name = ''; try { name = args[0].Name; } catch (e) { }
            if (name === LAYER_NAME) { StickCodex.Draw(); return !StickCodex.open; } // false = stop all UI layers after this one
            return original(...args);
        });
    } catch (e) { tl.log('[StickCodex] draw hook failed: ' + e); }
    // mobile touch controls (move stick, attack/jump/quick buttons): while the Codex is open don't draw them...
    try {
        const VIC = NC('', 'GUIVirtualInputController');
        if (VIC) {
            // ...and don't let them take touches: the controller claims a touch (Cursor.InputLayer) in these, which is why
            // taps on the Codex where a (hidden) control sits did nothing. Skipped, the touch goes to the UI cursor instead.
            for (const sig of ['void Draw()', 'void DrawTouchOverlays()', 'void DrawControlStringNotifications()',
                'void Update(float elapsedTime)', 'void UpdateCursor(Cursor cursor)', 'void SecondaryUpdateCursor(Cursor cursor)',
                'void HandleTouchCursorDown(int slot, Vector2 cursorUIPosition, Cursor cursor)']) {
                try { VIC[sig].hook((original, ...args) => { if (StickCodex.open) return; original(...args); }); } catch (e) { }
            }
        }
    } catch (e) { tl.log('[StickCodex] touch-controls hook failed: ' + e); }
    try {
        Main['bool DrawVirtualControls()'].hook((original, ...args) => (StickCodex.open ? true : original(...args)));
    } catch (e) { }
    try {
        // static method - pass the arguments straight through
        Main['void UpdateUIStates(GameTime gameTime)'].hook((original, ...args) => {
            if (StickCodex.open) StickCodex.Block('pre' + StickCodex.tick);
            original(...args);
            // (inserted here, never while the layer list is being drawn)
            if (!layer || ++layerTick % 120 === 0) ensureLayer(false);
            StickCodex.Update();
        });
    } catch (e) { tl.log('[StickCodex] update hook failed: ' + e); }
}
