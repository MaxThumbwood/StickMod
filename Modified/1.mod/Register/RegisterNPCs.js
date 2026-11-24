import { NamiBoss } from './../Content/NPCs/Bosses/NamiBoss.js';
import { DumbledoreBoss } from './../Content/NPCs/Bosses/DumbledoreBoss.js';
import { ModNPC } from './../TL/ModNPC.js';
import { Stickwright } from './../Content/NPCs/Stickwright.js';
import { KidGokuBoss } from './../Content/NPCs/Bosses/KidGokuBoss.js';

import { SailorMoonBoss } from './../Content/NPCs/Bosses/SailorMoonBoss.js';
import { MonkeyKingBoss } from './../Content/NPCs/Bosses/MonkeyKingBoss.js';
import { BoyfriendBoss } from './../Content/NPCs/Bosses/BoyfriendBoss.js';
import { ReimuBoss } from './../Content/NPCs/Bosses/ReimuBoss.js';
import { GilgameshBoss } from './../Content/NPCs/Bosses/GilgameshBoss.js';

export function RegisterNPCs() {
    ModNPC.register(Stickwright);
    ModNPC.register(KidGokuBoss);
    ModNPC.register(SailorMoonBoss);
    ModNPC.register(DumbledoreBoss);
    ModNPC.register(NamiBoss);
    ModNPC.register(MonkeyKingBoss);
    ModNPC.register(BoyfriendBoss);
    ModNPC.register(ReimuBoss);
    ModNPC.register(GilgameshBoss);
}
