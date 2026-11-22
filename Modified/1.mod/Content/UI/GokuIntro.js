import { namiIntro, finishNamiIntro } from './../NPCs/Bosses/NamiBoss.js';
import { monkeyBossIntro, finishMonkeyBossIntro } from './../NPCs/Bosses/MonkeyKingBoss.js';
import { boyfriendIntro, finishBoyfriendIntro } from './../NPCs/Bosses/BoyfriendBoss.js';
import { reimuIntro, finishReimuIntro } from './../NPCs/Bosses/ReimuBoss.js';
import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModLocalization } from './../../TL/ModLocalization.js';
import { gokuIntro, finishGokuIntro } from './../NPCs/Bosses/KidGokuBoss.js';
import { dumbledoreIntro, finishDumbledoreIntro } from './../NPCs/Bosses/DumbledoreBoss.js';
import { sailorIntro, finishSailorIntro } from './../NPCs/Bosses/SailorMoonBoss.js';

const { Main, Utils } = Terraria;
const { Color, Rectangle, Vector2 } = Modules;
const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (e) { return null; } };
const Layer = NC('Terraria.UI', 'LegacyGameInterfaceLayer');
const ScaleType = NC('Terraria.UI', 'InterfaceScaleType');
const GUIInstance = NC('', 'GUIInstance');
const PlayerInput = NC('Terraria.GameInput', 'PlayerInput');
const CursorManager = NC('', 'CursorManager');
const SoundEngine = NC('Terraria.Audio', 'SoundEngine');
const NAME = 'StickMod: Kid Goku intro';
let layer = null, installed = false, tick = 0, warned = false;
let currentId = '', currentKind = 'goku', line = 0, chars = 0, wasDown = true, armed = false, controlsHidden = false;
const SOUND = 'SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)';
// One shared modal handles all boss intros without competing control/touch hooks.
function activeIntro() { return gokuIntro() || sailorIntro() || dumbledoreIntro() || namiIntro() || monkeyBossIntro() || boyfriendIntro() || reimuIntro(); }
function active() { return !!activeIntro(); }
function finishIntro(intro) { if (reimuIntro() === intro) finishReimuIntro(intro.id); else if (boyfriendIntro() === intro) finishBoyfriendIntro(intro.id); else if (monkeyBossIntro() === intro) finishMonkeyBossIntro(intro.id); else if (namiIntro() === intro) finishNamiIntro(intro.id); else if (sailorIntro() === intro) finishSailorIntro(intro.id); else if (dumbledoreIntro() === intro) finishDumbledoreIntro(intro.id); else finishGokuIntro(intro.id); }
function local(key, fallback) {
    try { const value = String(ModLocalization.TryTranslate((currentKind === 'reimu' ? 'ReimuIntro.' : currentKind === 'bf' ? 'BoyfriendIntro.' : currentKind === 'monkey' ? 'MonkeyKingIntro.' : currentKind === 'nami' ? 'NamiIntro.' : currentKind === 'moon' ? 'SailorMoonIntro.' : currentKind === 'wizard' ? 'DumbledoreIntro.' : 'GokuIntro.') + key) || ''); return value || fallback; }
    catch (e) { return fallback; }
}
function controller() { try { return GUIInstance.Active.GUIVirtualInputController; } catch (e) { return null; } }
function clearTouches(v) { if (!v) return; try { v.ClearGroupStates(); v.InvalidateAllTouches(); } catch (e) { } }
function restore() {
    if (controlsHidden) { const v = controller(); clearTouches(v); try { if (v) v.Show(); } catch (e) { } }
    if (controlsHidden) {
        try { Main.blockMouse = false; } catch (e) { }
        try { Main.LocalPlayer.mouseInterface = false; } catch (e) { }
    }
    controlsHidden = false; currentId = ''; currentKind = 'goku'; armed = false; wasDown = true;
}
function sound(type, volume, pitch) {
    try { if (SoundEngine) SoundEngine[SOUND](type, -1, -1, 1, volume, pitch); } catch (e) { }
}
function lineText() {
    if (currentKind === 'reimu') return line === 0 ? local('Line1', "Another incident already? You're making quite a mess of the barrier.") : local('Line2', "Rules are rules - let's settle this with Spell Card Danmaku!");
    if (currentKind === 'bf') return line === 0 ? local('Line1', 'Beep boop skdoo bep! Ready for Blammed (Hard)?') : local('Line2', 'Clear the whole chart with ZERO misses - or I am outta here!');
    if (currentKind === 'monkey') return line === 0 ? local('Line1', 'Heh! Sharp eyes, mortal - you saw right through my 72 Transformations!') : local('Line2', 'Come then! Show the Great Sage if you are worthy of Ruyi Jingu Bang!');
    if (currentKind === 'nami') return line === 0 ? local('Line1', "I'm Nami, the navigator!") : local('Line2', 'Ready for a change in the weather?');
    if (currentKind === 'wizard') return line === 0 ? local('Line1', 'A friendly duel, if you please.') : local('Line2', 'Show me the magic you have learned.');
    if (currentKind === 'moon') return line === 0 ? local('Line1', "I'm Sailor Moon, guardian of love and justice!") : local('Line2', 'Show me the light in your heart!');
    return line === 0 ? local('Line1', "Hey! I'm Goku. You look strong!") : local('Line2', "Let's see what your stick can do!");
}
function setupIntro(intro) {
    const kind = reimuIntro() === intro ? 'reimu' : boyfriendIntro() === intro ? 'bf' : monkeyBossIntro() === intro ? 'monkey' : namiIntro() === intro ? 'nami' : sailorIntro() === intro ? 'moon' : dumbledoreIntro() === intro ? 'wizard' : 'goku', key = kind + ':' + intro.id;
    if (key !== currentId) { currentId = key; currentKind = kind; line = 0; chars = 0; wasDown = true; armed = false; }
}
function pollInput() {
    const intro = activeIntro();
    if (!intro || intro.done || !intro.rendered) return;
    setupIntro(intro);
    // Main.mouseLeft is blocked by some mobile control layouts. CursorManager is
    // the mobile game's independent raw touch list, before UI mouse emulation.
    let down = false;
    try {
        const cm = CursorManager && CursorManager.Instance;
        if (cm) {
            const n = Math.min(16, cm.GetNumCursors());
            for (let i = 0; i < n; i++) { const c = cm.GetCursor(i); if (c && c.Down && !c.Dead) { down = true; break; } }
        }
    } catch (e) { }
    try { down = down || !!Main.mouseLeft; } catch (e) { }
    // Require an all-up frame so the summon touch cannot dismiss the scene.
    if (!armed) { if (!down) { armed = true; wasDown = false; } return; }
    if (down && !wasDown) {
        sound(Terraria.ID.SoundID.MenuOpen, 0.5, 0.05);
        if (chars < lineText().length) chars = lineText().length;
        else if (line === 0) { line = 1; chars = 0; }
        else finishIntro(intro);
    }
    wasDown = down;
}
function modalBlock() {
    const v = controller();
    if (!controlsHidden) { clearTouches(v); controlsHidden = true; }
    try { if (v) v.Hide(); } catch (e) { }
    try { Main.playerInventory = false; } catch (e) { }
    try {
        const p = Main.LocalPlayer; p.mouseInterface = true;
        for (const n of ['controlUseItem','controlUseTile','controlJump','controlHook','controlMount','controlInv','controlUp','controlDown','controlLeft','controlRight','controlThrow']) {
            try { p[n] = false; } catch (e) { }
        }
    } catch (e) { }
    try { Main.blockMouse = true; } catch (e) { }
    try {
        const tr = PlayerInput.Triggers.Current;
        for (const n of ['MouseLeft','MouseRight','Up','Down','Left','Right','Jump','Throw','Inventory','Grapple','SmartSelect','SmartCursor','QuickMount','QuickHeal','QuickMana','QuickBuff','MapFull','Hotbar1','Hotbar2','Hotbar3','Hotbar4','Hotbar5','Hotbar6','Hotbar7','Hotbar8','Hotbar9','Hotbar10']) {
            try { tr[n] = false; } catch (e) { }
        }
    } catch (e) { }
}
function drawBox() {
    const intro = activeIntro();
    if (!intro) { restore(); return false; }
    intro.rendered = true;
    setupIntro(intro);
    modalBlock();
    const text = lineText(), before = Math.floor(chars);
    chars = Math.min(text.length, chars + 0.5);
    const after = Math.floor(chars);
    // A quiet chirp every fourth character, rather than a loud sound every frame.
    if (after > before && after % 4 === 0 && /\S/.test(text.charAt(after - 1))) {
        sound(Terraria.ID.SoundID.MenuTick, 0.20, -0.25);
    }
    pollInput();
    const w = Math.max(180, Math.min(Main.screenWidth - 24, 620));
    const h = 112, x = Math.floor((Main.screenWidth - w) / 2), y = Math.max(12, Math.floor(Main.screenHeight * 0.10));
    const pixel = Terraria.GameContent.TextureAssets.MagicPixel.Value, sb = Main.spriteBatch;
    const rect = (x, y, w, h, c) => sb['void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)'](pixel, Rectangle.new(x, y, w, h), c);
    const white = Color.new(250, 249, 242, 255), black = Color.new(10, 8, 16, 245);
    rect(x, y, w, h, white); rect(x + 4, y + 4, w - 8, h - 8, black);
    const current = lineText();
    const font = Terraria.GameContent.FontAssets.MouseText.Value;
    const draw = 'void DrawBorderStringFourWay(SpriteBatch sb, SpriteFont font, string text, float x, float y, Color textColor, Color borderColor, Vector2 origin, float scale)';
    const scale = Math.max(0.4, Math.min(0.8, (w - 40) / Math.max(1, current.length * 11)));
    const drawText = (s, px, py, col, sc) => Utils[draw](sb, font, s, px, py, col, black, Vector2.new(0, 0), sc);
    const nameCol = currentKind === 'reimu' ? Color.new(255, 92, 118, 255) : currentKind === 'bf' ? Color.new(85, 235, 255, 255) : currentKind === 'moon' ? Color.new(255, 155, 210, 255) : Color.new(255, 205, 92, 255);
    drawText(local('Name', currentKind === 'reimu' ? 'REIMU HAKUREI' : currentKind === 'bf' ? 'BOYFRIEND' : currentKind === 'monkey' ? 'MONKEY KING' : currentKind === 'nami' ? 'NAMI' : currentKind === 'moon' ? 'SAILOR MOON' : currentKind === 'wizard' ? 'DUMBLEDORE' : 'KID GOKU'), x + 20, y + 12, nameCol, scale);
    drawText('* ' + current.slice(0, Math.floor(chars)), x + 20, y + 43, white, scale);
    drawText(local('Tap', 'Tap to continue'), x + 20, y + 80, Color.new(175, 175, 175, 255), Math.min(0.55, scale));
    return true;
}
function ensureLayer() {
    const list = Main.instance._gameInterfaceLayers; if (!list || !Layer || !ScaleType) return;
    if (!layer) { layer = Layer.new(); layer['void .ctor(string name, InterfaceScaleType scaleType)'](NAME, ScaleType.None); }
    if (list.Contains(layer)) return;
    let at = Math.min(13, list.Count);
    for (let i = 0; i < list.Count; i++) {
        if (list.get_Item(i).Name === 'Vanilla: Fancy UI') { at = i + 1; break; }
    }
    list.Insert(at, layer);
}
export function InitGokuIntro() {
    if (installed) return; installed = true;
    try {
        Layer['bool DrawSelf()'].hook((original, ...args) => {
            if (args[0].Name !== NAME) return original(...args);
            try { return !drawBox(); } catch (e) { if (!warned) { warned = true; tl.log('[Kid Goku] dialogue draw: ' + e); } const stuck = activeIntro(); if (stuck) finishIntro(stuck); restore(); return true; }
        });
        Main['void UpdateUIStates(GameTime gameTime)'].hook((original, ...args) => {
            if (active()) modalBlock(); else if (controlsHidden) restore();
            const result = original(...args);
            try { pollInput(); } catch (e) { }
            try { if (!layer || ++tick % 120 === 0) ensureLayer(); if (active()) modalBlock(); else if (controlsHidden) restore(); } catch (e) { }
            return result;
        });
    } catch (e) { tl.log('[Kid Goku] dialogue hook: ' + e); }
    // Poll immediately after native cursors update, so very short taps are not
    // lost between draw frames. The draw/update polls are compatibility fallbacks.
    try {
        if (CursorManager) CursorManager['void UpdateCursors()'].hook((original, ...args) => {
            const result = original(...args);
            try { pollInput(); } catch (e) { }
            return result;
        });
    } catch (e) { tl.log('[Kid Goku] raw touch hook: ' + e); }
    try {
        const VIC = NC('', 'GUIVirtualInputController');
        if (VIC) for (const sig of ['void Draw()', 'void DrawTouchOverlays()', 'void DrawControlStringNotifications()', 'void Update(float elapsedTime)', 'void UpdateCursor(Cursor cursor)', 'void SecondaryUpdateCursor(Cursor cursor)', 'void HandleTouchCursorDown(int slot, Vector2 cursorUIPosition, Cursor cursor)']) {
            try { VIC[sig].hook((original, ...args) => { if (!active()) return original(...args); }); } catch (e) { }
        }
        Main['bool DrawVirtualControls()'].hook((original, ...args) => active() ? true : original(...args));
    } catch (e) { tl.log('[Kid Goku] mobile controls hook: ' + e); }
}
