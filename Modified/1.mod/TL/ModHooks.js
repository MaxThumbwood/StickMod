import { NPCHooks } from './Hooks/NPC.js';
import { LangHooks } from './Hooks/Lang.js';
import { MainHooks } from './Hooks/Main.js';
import { ItemHooks } from './Hooks/Item.js';
import { PlayerHooks } from './Hooks/Player.js';
import { ProjectileHooks } from './Hooks/Projectile.js';
import { WiringHooks } from './Hooks/Wiring.js';
import { WorldGenHooks } from './Hooks/WorldGen.js';
import { GameContentHooks } from './Hooks/GameContent.js';
import { ChatHooks } from './Hooks/Chat.js';
import { UIHooks } from './Hooks/UI.js';

export class ModHooks {
    static initialized = false;

    static Initialize(info) {
        if (this.initialized) return;

        if (!info.is64Bits) {
            tl.log('\n[ExMod] 32-bit device detected: the mod will not work correctly.');
        }

        MainHooks.Initialize(info);
        NPCHooks.Initialize(info);
        ProjectileHooks.Initialize(info);
        ItemHooks.Initialize(info);
        PlayerHooks.Initialize(info);
        WiringHooks.Initialize(info);
        WorldGenHooks.Initialize(info);
        GameContentHooks.Initialize(info);
        ChatHooks.Initialize(info);
        UIHooks.Initialize(info);

        this.info = info;
        this.initialized = true;
    }

    static PostSetupContentInitialize() {
        const info = ModHooks.info;
        if (!info) return;
        ModHooks.info = null;

        LangHooks.Initialize(info);
    }

    static OnWorldLoad() {}

    static OnWorldUnload() {
        ProjectileHooks.OnWorldUnload();
        PlayerHooks.OnWorldUnload();
        NPCHooks.OnWorldUnload();
    }
}