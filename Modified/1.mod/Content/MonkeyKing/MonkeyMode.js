import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { StickCodex } from './../UI/StickCodex.js';
import { gokuIntro } from './../NPCs/Bosses/KidGokuBoss.js';
import { sailorIntro } from './../NPCs/Bosses/SailorMoonBoss.js';
import { dumbledoreIntro } from './../NPCs/Bosses/DumbledoreBoss.js';
import { namiIntro } from './../NPCs/Bosses/NamiBoss.js';
import { monkeyBossIntro } from './../NPCs/Bosses/MonkeyKingBoss.js';
import { boyfriendIntro } from './../NPCs/Bosses/BoyfriendBoss.js';
import { isFnfDuelActive } from './../FNF/FnfRhythmUI.js';
import { summonMonkeyClones, cloneRendererAvailable, clearMonkeyClones } from './MonkeyClones.js';

const { Main } = Terraria, { Color } = Modules;
const modes = ['Clone', 'Size', 'Element'], names = ['Water', 'Wind', 'Ice', 'Cloud'];
const SIZE_DURATION = 1800, SIZE_COOLDOWN = 600; // 30s empowered pillar window, 10s recharge
let mode = 0, element = 0, down = false, began = 0, fired = false, cloneEntered = false;
let sizeFactor = 1, sizeUntil = 0, sizeReady = 0, sizeSurge = true;

const tick = () => Number(Main.GameUpdateCount) || 0;
export const monkeyMode = () => mode;
export const monkeySize = () => (mode === 1 ? (tick() < sizeUntil ? sizeFactor : 1) : 1);
export const monkeySizeSurge = () => mode === 1 && (sizeSurge || tick() < sizeUntil);
export const monkeyElement = () => element;

export function monkeyHeld(p) {
    try {
        return p && p.active && !p.dead && p.whoAmI === Main.myPlayer && Main.netMode === 0 &&
            !Main.gameMenu && !Main.playerInventory &&
            p.HeldItem.type === ModItem.getTypeByName('MonkeyKingStaff') &&
            !StickCodex.open && !gokuIntro() && !sailorIntro() && !dumbledoreIntro() && !namiIntro() && !monkeyBossIntro() && !boyfriendIntro() && !isFnfDuelActive();
    } catch (_) { return false; }
}

export function monkeySay(p, s) {
    try {
        Terraria.CombatText['int NewText(Rectangle location, Color color, string text, bool dramatic, bool dot)'](
            p.Hitbox, Color.new(255, 210, 90, 255), s, false, false);
    } catch (_) {
        try { Main['void NewText(string newText, byte R, byte G, byte B, bool onlyCurrentPlayer)'](s, 255, 210, 90, true); }
        catch (__) { }
    }
}

function enterClones(p) {
    if (cloneEntered) return;
    cloneEntered = true;
    const n = summonMonkeyClones(p);
    if (!n) monkeySay(p, cloneRendererAvailable() ? 'Clones could not summon' : 'Clone rendering unavailable');
    else monkeySay(p, 'Clones: ' + n + '/5');
}

export function triggerMonkeySize(p, large) {
    if (mode !== 1 || !monkeyHeld(p)) return false;
    const now = tick();
    if (now >= sizeUntil && now >= sizeReady) {
        sizeUntil = now + SIZE_DURATION;
        sizeReady = sizeUntil + SIZE_COOLDOWN;
    }
    sizeFactor = large ? 1.25 : 1.0;
    return true;
}

function activate(p) {
    if (mode === 0) {
        const n = summonMonkeyClones(p);
        monkeySay(p, cloneRendererAvailable() ? 'Clones: ' + n + '/5' : 'Clones unavailable');
    } else if (mode === 1) {
        const now = tick();
        if (now < sizeUntil) {
            sizeFactor = sizeFactor > 1.1 ? 1.0 : 1.25;
            monkeySay(p, sizeFactor > 1.1 ? 'Titan Pillar overdrive!' : 'Dynamic Wukong growth');
        } else if (now < sizeReady) {
            const sec = Math.max(1, Math.ceil((sizeReady - now) / 60));
            monkeySay(p, 'Titan surge recharging (' + sec + 's)');
        } else {
            sizeUntil = now + SIZE_DURATION;
            sizeReady = sizeUntil + SIZE_COOLDOWN;
            sizeFactor = 1.25;
            monkeySay(p, 'Titan Pillar Surge: 30s');
        }
    } else {
        element = (element + 1) % names.length;
        monkeySay(p, 'Element: ' + names[element]);
    }
}

function release() { down = false; began = 0; fired = false; }
function reset() {
    mode = 0; element = 0; cloneEntered = false;
    sizeFactor = 1; sizeUntil = 0; sizeReady = 0; sizeSurge = true;
    release();
}

export class MonkeyUIInput extends ModPlayer {
    UpdateDead(p) {
        if (p.whoAmI === Main.myPlayer) {
            cloneEntered = false; sizeFactor = 1; sizeUntil = 0; sizeReady = 0;
            clearMonkeyClones(); release();
        }
    }
    PreItemCheck(p) {
        if (!monkeyHeld(p)) {
            release();
            try {
                if (p.whoAmI === Main.myPlayer && (!p.active || p.dead || !p.HeldItem || p.HeldItem.type !== ModItem.getTypeByName('MonkeyKingStaff'))) {
                    cloneEntered = false;
                    clearMonkeyClones();
                }
            } catch (_) { }
            return true;
        }
        if (mode === 0) enterClones(p);
        let pressed = false;
        try { pressed = !!p.controlInteraction || !!p.controlUseTile; } catch (_) { }
        const now = tick();
        if (pressed) {
            if (!down) { down = true; began = now; fired = false; }
            if (!fired && now - began >= 25) { activate(p); fired = true; }
            try { p.controlInteraction = false; p.controlUseTile = false; } catch (_) { }
            return false;
        }
        if (down) {
            if (!fired) {
                mode = (mode + 1) % modes.length;
                if (mode !== 0 && cloneEntered) { clearMonkeyClones(); cloneEntered = false; }
                const detail = mode === 1 ? ' (Dynamic Pillar)' : (mode === 2 ? ' / ' + names[element] : '');
                monkeySay(p, 'Mode: ' + modes[mode] + detail);
                if (mode === 0) enterClones(p);
            }
            release();
        }
        return true;
    }
}

export class MonkeyModeSystem extends ModSystem {
    OnWorldUnload() { reset(); }
    PreSaveAndQuit() { reset(); }
}

export function InitMonkeyMode() {
    try {
        const V = new NativeClass('', 'GUIVirtualInputController');
        V['bool CanInteract(Player player, Item item)'].hook((original, p, item) => {
            try { if (monkeyHeld(p) && item && item.type === ModItem.getTypeByName('MonkeyKingStaff')) return true; } catch (_) { }
            return original(p, item);
        });
    } catch (e) { tl.log('[MonkeyKing] interact availability hook unavailable: ' + e); }
}
