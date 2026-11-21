import { Terraria } from './../../TL/ModImports.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { StickCodex } from './../UI/StickCodex.js';

const CONTROLS = ['controlUp', 'controlDown', 'controlLeft', 'controlRight', 'controlJump', 'controlUseItem', 'controlUseTile',
    'controlThrow', 'controlHook', 'controlTorch', 'controlSmart', 'controlMount', 'controlDash', 'controlQuickHeal',
    'controlQuickMana', 'controlInv'];

/**
 * While the Stick Codex is open the local player ignores every input (touch move stick, attack, jump, quick buttons...).
 * Player.Update reads the controls first and runs UpdateEquips before movement / jumping / item use,
 * so clearing them here (same as the game does for the fullscreen map) stops the player completely.
 */
export class CodexInputBlock extends ModPlayer {
    UpdateEquips(player) {
        if (!StickCodex.open) return;
        try { if (player.whoAmI !== Terraria.Main.myPlayer) return; } catch (e) { return; }
        for (const n of CONTROLS) { try { player[n] = false; } catch (e) { } }
        try { player.channel = false; } catch (e) { }
    }
    PreItemCheck(player) {
        if (!StickCodex.open) return true;
        try { if (player.whoAmI !== Terraria.Main.myPlayer) return true; } catch (e) { return true; }
        try { player.controlUseItem = false; player.controlUseTile = false; } catch (e) { }
        return true;
    }
}
