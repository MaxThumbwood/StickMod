import { Terraria, Modules } from './../ModImports.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';
import { TileData } from './../Modules/TileData.js';

const { Vector2 } = Modules;

export class WiringHooks {
    static initialized = false;

    static HookList = {
        All: (info) => info.hasNPCs,
        CheckMech: (info) => info.hasNPCs
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.CheckMech(info)) {
            Terraria.Wiring['bool CheckMech(int i, int j, int time)'
            ].hook((original, i, j, time) => {
                const result = original(i, j, time);
                if (result) {
                    const tileCache = new TileData(i, j);
                    if (tileCache.type === 105) {
                        const fx = tileCache.frameX;
                        const fy = tileCache.frameY;
                        const style = fx / 36 + (fy / 54 % 3) * 55;
                        if (style < 40 || style > 41) return result;

                        const isKing = style === 40;
                        const numArray = [];
                        const npcArr = Terraria.Main.npc;
                        const statueSet = isKing ? NPCLoader.KingStatueNPCs : NPCLoader.QueenStatueNPCs;
                        for (let idx = 0; idx < 200; idx++) {
                            if (numArray.length >= 50) break;
                            const npc = npcArr[idx];
                            if (!npc.active) continue;
                            const canGo = NPCLoader.CanGoToStatue(npc, isKing);
                            if (canGo || (canGo !== false && statueSet.has(npc.type))) {
                                numArray.push(idx);
                            }
                        }

                        if (numArray.length > 0) {
                            const selectedIndex = numArray[Math.floor(Math.random() * numArray.length)];
                            const selectedNPC = npcArr[selectedIndex];
                            const X = i * 16 + 16;
                            const Y = (j + 3) * 16;
                            selectedNPC.position = Vector2.new(X - selectedNPC.width / 2, Y - selectedNPC.height - 1);
                            Terraria.NetMessage.SendData(23, -1, -1, Terraria.Localization.NetworkText.Empty, selectedIndex, 0.0, 0, 0, 0, 0, 0);
                        }
                    }
                }
                return result;
            });
        }

        this.initialized = true;
    }
}