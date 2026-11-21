import { Terraria } from './../../TL/ModImports.js';
import { GlobalNPC } from './../../TL/GlobalNPC.js';
import { ModItem } from './../../TL/ModItem.js';

// Mechanic sells the Mechanical Stick during a Blood Moon; Steampunker sells the Moonwinder Stick on a full moon night;
// Witch Doctor sells the Tiki Totem Stick once Golem has been defeated
export class StickShop extends GlobalNPC {
    SetupShop(npc, player, npcShop) {
        try {
            if (npc.type === Terraria.ID.NPCID.Mechanic && Terraria.Main.bloodMoon) npcShop.Add(ModItem.getTypeByName('MechanicalStick'));
            if (npc.type === Terraria.ID.NPCID.Steampunker && Terraria.Main.moonPhase === 0 && !Terraria.Main.dayTime) npcShop.Add(ModItem.getTypeByName('MoonwinderStick'));
            if (npc.type === Terraria.ID.NPCID.WitchDoctor && Terraria.NPC.downedGolemBoss) npcShop.Add(ModItem.getTypeByName('TikiStick'));
        } catch (e) { tl.log('[Stick] shop failed: ' + e); }
    }
}
