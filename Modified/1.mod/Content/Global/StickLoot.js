import { Terraria } from './../../TL/ModImports.js';
import { GlobalLoot } from './../../TL/GlobalLoot.js';
import { ModItem } from './../../TL/ModItem.js';

const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const { NPCID } = Terraria.ID;

// Special stick drops
export class StickLoot extends GlobalLoot {
    constructor(itemDropDatabase) {
        super(itemDropDatabase);
    }

    ModifyGlobalLoot() {
        const add = (npc, item, chance) => {
            try { this.RegisterToNPC(npc, ItemDropRule.Common(ModItem.getTypeByName(item), chance, 1, 1)); }
            catch (e) { tl.log('[Stick] loot ' + item + ' failed: ' + e); }
        };
        add(NPCID.EyeofCthulhu, 'EyeStick', 4);    // 25%
        add(NPCID.QueenBee, 'BeeStick', 3);        // 33%
        add(NPCID.CursedSkull, 'GhostStick', 10);  // 10%
        add(NPCID.QueenSlimeBoss, 'QueenStick', 4); // 25%
        add(NPCID.BigMimicCorruption, 'EbonchainStick', 5); // 20%
        add(NPCID.BigMimicCrimson, 'HeartstringStick', 5);    // 20%
        add(NPCID.BigMimicHallow, 'LookingGlassStick', 5);    // 20%
        add(NPCID.SandElemental, 'SiroccoStick', 4);          // 25%
        add(NPCID.IceGolem, 'PermafrostStick', 4);            // 25%
        add(NPCID.PirateShip, 'GaffStick', 4);                // 25% (Flying Dutchman)
        add(NPCID.PirateCaptain, 'GaffStick', 15);            // ~7%
        add(NPCID.DukeFishron, 'FishronStick', 4);            // 25%
        add(NPCID.Mothron, 'EclipseStick', 4);                // 25%
        add(NPCID.Plantera, 'PlanteraStick', 4);              // 25%
        add(NPCID.Pumpking, 'PumpkinStick', 4);               // 25%
        add(NPCID.Golem, 'GolemStick', 4);                    // 25%
        add(NPCID.MartianSaucerCore, 'MartianStick', 4);      // 25%
        add(NPCID.HallowBoss, 'EmpressStick', 4);             // 25%
        add(NPCID.Everscream, 'EverscreamStick', 4);          // 25% (Frost Moon)
        add(NPCID.DD2Betsy, 'BetsyStick', 4);                 // 25% (Old One's Army, wave 3)
        add(NPCID.CultistBoss, 'CultistStick', 3);            // 33%
        add(NPCID.EnchantedSword, 'EnchantedStick', 10);      // 10% (hardmode Enchanted Sword enemy)
        // ---- Stickwright accessories (turn 17). * = drop only, not sold ----
        add(NPCID.KingSlime, 'FlintTip', 4);                  // 25%
        add(NPCID.FireImp, 'EmberKnot', 25);                  // 4%
        add(NPCID.QueenBee, 'HoneycombGrip', 3);              // 33% *
        add(NPCID.SkeletronHead, 'BoneFerrule', 3);           // 33% *
        for (const n of [NPCID.AngryBones, NPCID.AngryBonesBig, NPCID.AngryBonesBigMuscle, NPCID.AngryBonesBigHelmet])
            add(n, 'BoneFerrule', 50);                        // 2% *
        add(NPCID.WallofFlesh, 'SoulLacquer', 4);             // 25%
        add(NPCID.IceElemental, 'FrostFiberWrap', 25);        // 4%
        add(NPCID.IceGolem, 'FrostFiberWrap', 3);             // 33%
        add(NPCID.IchorSticker, 'IchorVarnish', 25);          // 4%
        add(NPCID.Clinger, 'CursedFerrule', 25);              // 4%
        add(NPCID.TheDestroyer, 'MechanistsSpring', 5);       // 20%
        add(NPCID.SkeletronPrime, 'MechanistsSpring', 5);     // 20%
        add(NPCID.Plantera, 'HeartwoodCore', 3);              // 33%
        add(NPCID.Golem, 'LihzahrdIdol', 3);                  // 33% *
        for (const n of [NPCID.Lihzahrd, NPCID.LihzahrdCrawler, NPCID.FlyingSnake])
            add(n, 'LihzahrdIdol', 100);                      // 1% *
        add(NPCID.MoonLordCore, 'CelestialLattice', 5);       // 20%
        // Moon Lord: always one of its three sticks (like its swords)
        const moon = ['MeowmereStick', 'StarWrathStick', 'TerrarianStick'];
        try {
            const ids = moon.map(n => ModItem.getTypeByName(n));
            this.RegisterToNPC(NPCID.MoonLordCore, ItemDropRule.OneFromOptions(1, ids.makeGeneric('int')));
        } catch (e) {
            tl.log('[Stick] Moon Lord OneFromOptions failed, using separate drops: ' + e);
            for (const n of moon) add(NPCID.MoonLordCore, n, 3);
        }
    }
}
