import { Terraria, System } from './../ModImports.js';
import { SystemLoader } from './../Loaders/SystemLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';

export class WorldGenHooks {
    static initialized = false;

    static HookList = {
        All: () => true,
        SaveAndQuit: () => true,
        SpawnTownNPC: (info) => info.hasNPCs
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.SaveAndQuit(info)) {
            Terraria.WorldGen['void SaveAndQuit()'
            ].hook((original) => {
                SystemLoader.PreSaveAndQuit();
                original();
                SystemLoader.OnWorldUnload();
            });
        }

        if (this.HookList.SpawnTownNPC(info)) {
            Terraria.WorldGen['bool CheckSpecialTownNPCSpawningConditions(int type)'
            ].hook((original, type) => {
                if (NPCLoader.isModType(type)) {
                    return true;
                }
                return original(type);
            });

            const ListInt = System.Collections.Generic.List.makeGeneric(System.Int32);
            Terraria.WorldGen.IsThereASpawnablePrioritizedTownNPC.hook((original, x, y) => {
                const occupantsList = ListInt.new();
                occupantsList['void .ctor()']();
                Terraria.WorldGen.TownManager['void AddOccupantsToList(int x, int y, List`1 occupantsList)'](x, y, occupantsList);

                const townCanSpawn = Terraria.Main.townNPCCanSpawn;
                const occCount = occupantsList.Count;
                for (let index1 = 0; index1 < occCount; ++index1) {
                    const index2 = occupantsList.get_Item(index1);
                    if (townCanSpawn[index2] && !Terraria.NPC.AnyNPCs(index2) && Terraria.WorldGen.CheckSpecialTownNPCSpawningConditions(index2)) {
                        return index2;
                    }
                }

                if (Terraria.WorldGen.TownManager._hasRoom.length < NPCLoader.NPCCount) {
                    Terraria.WorldGen.TownManager._hasRoom = Terraria.WorldGen.TownManager._hasRoom.cloneResized(NPCLoader.NPCCount);
                }

                let num = -1;
                const npcCount = NPCLoader.NPCCount;
                const isTownPet = Terraria.ID.NPCID.Sets.IsTownPet;
                const townManager = Terraria.WorldGen.TownManager;
                for (let index = 0; index < npcCount; ++index) {
                    if (townCanSpawn[index] && Terraria.WorldGen.CheckSpecialTownNPCSpawningConditions(index)) {
                        if (Terraria.NPC.AnyNPCs(index)) {
                            townCanSpawn[index] = false;
                        } else {
                            if (townManager.HasRoomQuick(index)) {
                                return index;
                            }
                            if (!isTownPet[Terraria.WorldGen.prioritizedTownNPCType] || isTownPet[index]) {
                                num = index;
                            }
                        }
                    }
                }
                return num;
            });
        }

        this.initialized = true;
    }
}