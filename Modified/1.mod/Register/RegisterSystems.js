import { MonkeyElementSystem } from './../Content/MonkeyKing/MonkeyElements.js';
import { MonkeyModeSystem } from './../Content/MonkeyKing/MonkeyMode.js';
import { MonkeyCloneSystem } from './../Content/MonkeyKing/MonkeyClones.js';
import { MonkeyKingDisguiseSystem } from './../Content/NPCs/Bosses/MonkeyKingDisguise.js';
import { FnfRhythmSystem } from './../Content/FNF/FnfRhythmUI.js';
import { ReimuDanmakuSystem } from './../Content/Reimu/ReimuDanmaku.js';
import { GilgameshSystem } from './../Content/Gilgamesh/GilgameshEngine.js';
import { ModSystem } from './../TL/ModSystem.js';
import { BossMusicSystem } from './../Content/Systems/BossMusic.js';
import { StickwrightDaySystem } from './../Content/NPCs/Stickwright.js';
import { ExplosionSystem } from './../Content/Explosion/ExplosionSystem.js';

export function RegisterSystems() {
    ModSystem.register(BossMusicSystem);
    ModSystem.register(StickwrightDaySystem);
    ModSystem.register(MonkeyCloneSystem);
    ModSystem.register(MonkeyModeSystem);
    ModSystem.register(MonkeyElementSystem);
    ModSystem.register(MonkeyKingDisguiseSystem);
    ModSystem.register(FnfRhythmSystem);
    ModSystem.register(ReimuDanmakuSystem);
    ModSystem.register(GilgameshSystem);
    ModSystem.register(ExplosionSystem);
}
