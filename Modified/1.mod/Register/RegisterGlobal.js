import { MonkeyElementPlayer, MonkeyFreezeGlobal } from './../Content/MonkeyKing/MonkeyElements.js';
import { MonkeyClonePlayer } from './../Content/MonkeyKing/MonkeyClones.js';
import { MonkeyUIInput } from './../Content/MonkeyKing/MonkeyMode.js';
import { MonkeyKingDisguiseGlobal } from './../Content/NPCs/Bosses/MonkeyKingDisguise.js';
import { GlobalLoot } from './../TL/GlobalLoot.js';
import { GlobalNPC } from './../TL/GlobalNPC.js';
import { GlobalProjectile } from './../TL/GlobalProjectile.js';

import { StickLoot } from './../Content/Global/StickLoot.js';
import { StickShop } from './../Content/Global/StickShop.js';
import { StickProjectileImpacts } from './../Content/Global/StickProjectileImpacts.js';
import { CodexInputBlock } from './../Content/Global/CodexInputBlock.js';
import { ExplosionPlayer } from './../Content/Explosion/ExplosionSystem.js';
import { ModPlayer } from './../TL/ModPlayer.js';

export function RegisterGlobal() {
    GlobalLoot.register(StickLoot);
    GlobalNPC.register(StickShop);
    GlobalProjectile.register(StickProjectileImpacts);
    ModPlayer.register(CodexInputBlock);
    ModPlayer.register(MonkeyClonePlayer);
    ModPlayer.register(MonkeyUIInput);
    ModPlayer.register(MonkeyElementPlayer);
    ModPlayer.register(ExplosionPlayer);
    GlobalNPC.register(MonkeyFreezeGlobal);
    GlobalNPC.register(MonkeyKingDisguiseGlobal);
}
