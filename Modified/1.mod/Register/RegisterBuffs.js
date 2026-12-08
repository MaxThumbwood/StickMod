import { ModBuff } from './../TL/ModBuff.js';

import { GazeCooldown } from './../Content/Buffs/GazeCooldown.js';
import { MechExtended } from './../Content/Buffs/MechExtended.js';
import { MechOverdrive } from './../Content/Buffs/MechOverdrive.js';
import { CobaltMomentum } from './../Content/Buffs/CobaltMomentum.js';
import { TitaniumWard } from './../Content/Buffs/TitaniumWard.js';
import { Radiance } from './../Content/Buffs/Radiance.js';
import { StarDragonCall } from './../Content/Buffs/StarDragonCall.js';
import { StarDragonRest } from './../Content/Buffs/StarDragonRest.js';
import { ExplosionExhausted } from './../Content/Buffs/ExplosionExhausted.js';

export function RegisterBuffs() {
    ModBuff.register(GazeCooldown);
    ModBuff.register(MechExtended);
    ModBuff.register(MechOverdrive);
    ModBuff.register(CobaltMomentum);
    ModBuff.register(TitaniumWard);
    ModBuff.register(Radiance);
    ModBuff.register(StarDragonCall);
    ModBuff.register(StarDragonRest);
    ModBuff.register(ExplosionExhausted);
}
