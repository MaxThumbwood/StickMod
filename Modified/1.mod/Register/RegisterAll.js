import { ModSystem } from './../TL/ModSystem.js';
import { ModLoader } from './../TL/Core/ModLoader.js';

import { RegisterSystems } from './RegisterSystems.js';
import { RegisterBuffs } from './RegisterBuffs.js';
import { RegisterNPCs } from './RegisterNPCs.js';
import { RegisterProjectiles } from './RegisterProjectiles.js';
import { RegisterItems } from './RegisterItems.js';
import { RegisterGlobal } from './RegisterGlobal.js';

// Register all mod content (order matters: Buffs -> NPCs -> Projectiles -> Items -> Global)
export function RegisterAll() {
    ModSystem.register(ModLoader);
    RegisterSystems();

    RegisterBuffs();
    RegisterNPCs();
    RegisterProjectiles();
    RegisterItems();

    RegisterGlobal();
}