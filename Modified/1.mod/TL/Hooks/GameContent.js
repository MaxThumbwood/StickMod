import { Terraria, Modules, System } from './../ModImports.js';
import { NPCHooks } from './NPC.js';
import { ItemLoader } from './../Loaders/ItemLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';
import { NPCHappiness } from './../NPCHappiness.js';

const { Rand, Vector2 } = Modules;
const NewItem = Terraria.Item['int NewItem(int X, int Y, int Width, int Height, int Type, int Stack, bool noBroadcast, int pfix, NewItemOwnership ownership)'];

export class GameContentHooks {
    static initialized = false;

    static HookList = {
        All: (info) => info.hasItems || info.hasNPCs,
        DropItemFromNPC: (info) => info.hasItems || info.hasNPCs,
        GetShoppingSettings: (info) => info.hasNPCs,
        TownRoomManager: (info) => info.hasNPCs
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.DropItemFromNPC(info)) {
            Terraria.GameContent.ItemDropRules.CommonCode['void DropItemFromNPC(NPC npc, int itemId, int stack, bool scattered)'
            ].hook((original, npc, itemId, stack, scattered) => {
                if (!ItemLoader.isModType(itemId)) {
                    original(npc, itemId, stack, scattered);
                    return;
                }

                let X = Math.floor(npc.position.X + npc.width / 2);
                let Y = Math.floor(npc.position.Y + npc.height / 2);

                if (scattered) {
                    X = Math.floor(npc.position.X + Rand.Next(npc.width + 1));
                    Y = Math.floor(npc.position.Y + Rand.Next(npc.height + 1));
                }

                NewItem(X, Y, 0, 0, itemId, stack, false, -1, null);
            });

            Terraria.GameContent.ItemDropRules.CommonCode['void DropItemLocalPerClientAndSetNPCMoneyTo0(NPC npc, int itemId, int stack, bool interactionRequired)'
            ].hook((original, npc, itemId, stack, interactionRequired) => {
                if (!ItemLoader.isModType(itemId)) {
                    original(npc, itemId, stack, interactionRequired);
                    return;
                }

                if (Terraria.Main.netMode === 2) {
                    const itemSlot = NewItem(npc.position.X, npc.position.Y, npc.width, npc.height, itemId, stack, true, -1, null);
                    Terraria.Main.timeItemSlotCannotBeReusedFor[itemSlot] = 54000;
                    for (let rc = 0; rc < 255; rc++) {
                        if (Terraria.Main.player[rc].active && (npc.playerInteraction[rc] || !interactionRequired)) {
                            Terraria.NetMessage.SendData(90, rc, -1, null, itemSlot, 0, 0, 0, 0, 0, 0);
                        }
                        Terraria.Main.item[itemSlot].active = false;
                    }
                } else {
                    Terraria.GameContent.ItemDropRules.CommonCode.DropItemFromNPC(npc, itemId, stack, false);
                }

                npc.value = 0.0;
            });
        }

        if (this.HookList.GetShoppingSettings(info)) {
            Terraria.GameContent.ShopHelper['ShoppingSettings GetShoppingSettings(Player player, NPC npc)'
            ].hook((original, self, player, npc) => {
                const shoppingSettings = Terraria.ShoppingSettings.new();
                shoppingSettings.PriceAdjustment = 1.0;
                shoppingSettings.HappinessReport = '';

                self._currentNPCBeingTalkedTo = npc;
                self._currentPlayerTalking = player;

                self.ProcessMood(player, npc);

                shoppingSettings.PriceAdjustment = self._currentPriceAdjustment;
                shoppingSettings.HappinessReport = self._currentHappiness;

                return shoppingSettings;
            });

            const NpcList = System.Collections.Generic.List.makeGeneric(Terraria.NPC);
            Terraria.GameContent.ShopHelper['void ProcessMood(Player player, NPC npc)'
            ].hook((original, self, player, npc) => {
                if (npc.type >= NPCLoader.MAX_VANILLA_ID && !NPCLoader.isModType(npc.type)) {
                    original(self, player, npc);
                    return;
                }
                self._currentHappiness = '';
                self._currentPriceAdjustment = 1.0;
                if (npc.loveStruck) {
                    self._currentPriceAdjustment *= 0.9;
                }
                if (npc.type === 368 || npc.type === 453) {
                    self._currentPriceAdjustment = 1.0;
                } else {
                    if (npc.type === 656 || npc.type === 637 || npc.type === 638) return;
                    if (self.IsNotReallyTownNPC(npc)) {
                        self._currentPriceAdjustment = 1.0;
                    } else {
                        const isModType = NPCLoader.isModType(npc.type);
                        if (isModType) {
                            if (npc.homeless) {
                                NPCHappiness.AddHappinessReportText(self, 'NoHome');
                                self._currentPriceAdjustment = 1000;
                            } else if (Vector2.Distance(Vector2.new(npc.homeTileX, npc.homeTileY), Vector2.new(npc.Center.X / 16, npc.Center.Y / 16)) > 120.0) {
                                NPCHappiness.AddHappinessReportText(self, 'FarFromHome');
                                self._currentPriceAdjustment = 1000;
                            }
                            let isInEvilBiome = false;
                            if (player.ZoneCorrupt) {
                                NPCHappiness.AddHappinessReportText(self, 'HateBiome', Terraria.GameContent.ShopHelper.BiomeNameByKey('Corruption'));
                                isInEvilBiome = true;
                            } else if (player.ZoneCrimson) {
                                NPCHappiness.AddHappinessReportText(self, 'HateBiome', Terraria.GameContent.ShopHelper.BiomeNameByKey('Crimson'));
                                isInEvilBiome = true;
                            } else if (player.ZoneDungeon) {
                                NPCHappiness.AddHappinessReportText(self, 'HateBiome', Terraria.GameContent.ShopHelper.BiomeNameByKey('Dungeon'));
                                isInEvilBiome = true;
                            }
                            if (isInEvilBiome) {
                                self._currentPriceAdjustment = 1000;
                            }
                        } else {
                            if (self.RuinMoodIfHomeless(npc)) {
                                self._currentPriceAdjustment = 1000;
                            } else if (self.IsFarFromHome(npc)) {
                                self._currentPriceAdjustment = 1000;
                            }
                            if (self.IsPlayerInEvilBiomes(player)) {
                                self._currentPriceAdjustment = 1000;
                            }
                        }

                        let npcsWithinHouse = 0;
                        let npcsWithinVillage = 0;

                        const list = NpcList.new();
                        list['void .ctor()']();
                        const vector2_1 = npc.homeless
                            ? Vector2.new(npc.Center.X / 16, npc.Center.Y / 16)
                            : Vector2.new(npc.homeTileX, npc.homeTileY);
                        const npcArr = Terraria.Main.npc;
                        for (let index = 0; index < 200; ++index) {
                            if (index !== npc.whoAmI) {
                                const npc1 = npcArr[index];
                                if (npc1.active && npc1.townNPC && !self.IsNotReallyTownNPC(npc1) && !Terraria.WorldGen.TownManager.CanNPCsLiveWithEachOther_ShopHelper(npc, npc1)) {
                                    const vector2_2 = npc1.homeless
                                        ? Vector2.new(npc1.Center.X / 16, npc1.Center.Y / 16)
                                        : Vector2.new(npc1.homeTileX, npc1.homeTileY);
                                    const num = Vector2.Distance(vector2_1, vector2_2);
                                    if (num < 25.0) {
                                        list.Add(npc1);
                                        ++npcsWithinHouse;
                                    } else if (num < 120.0) {
                                        ++npcsWithinVillage;
                                    }
                                }
                            }
                        }

                        if (npcsWithinHouse > 2) {
                            for (let index = 2; index < npcsWithinHouse + 1; ++index) {
                                self._currentPriceAdjustment *= 1.04;
                            }
                            if (npcsWithinHouse > 4) {
                                if (isModType) NPCHappiness.AddHappinessReportText(self, 'HateCrowded');
                                else self.AddHappinessReportText('HateCrowded', null);
                            } else {
                                if (isModType) NPCHappiness.AddHappinessReportText(self, 'DislikeCrowded');
                                else self.AddHappinessReportText('DislikeCrowded', null);
                            }
                        }

                        if (npcsWithinHouse < 2 && npcsWithinVillage < 4) {
                            if (isModType) NPCHappiness.AddHappinessReportText(self, 'LoveSpace');
                            else self.AddHappinessReportText('LoveSpace', null);
                            self._currentPriceAdjustment *= 0.9;
                        }

                        const flagArray = Array(NPCLoader.NPCCount).fill(false).makeGeneric('bool');
                        const npcListArray = Array.from(list.ToArray());
                        for (let i = 0; i < npcListArray.length; i++) {
                            const _npc = npcListArray[i];
                            const _type = NPCHooks.realTypes[_npc.whoAmI] ?? _npc.type;
                            flagArray[_type] = true;
                        }

                        const helperInfo = Terraria.GameContent.Personalities.HelperInfo.new();
                        helperInfo.player = player;
                        helperInfo.npc = npc;
                        helperInfo.NearbyNPCs = list;
                        helperInfo.nearbyNPCsByType = flagArray;

                        const PrimaryPlayerBiome = player.ZoneDungeon ? 8
                            : player.ZoneCorrupt ? 9
                            : player.ZoneCrimson ? 10
                            : player.ZoneGlowshroom ? 7
                            : player.ZoneHallow ? 6
                            : player.ZoneJungle ? 4
                            : player.ZoneSnow ? 2
                            : player.ZoneBeach ? 5
                            : player.ZoneDesert ? 3
                            : player.position.Y > Terraria.Main.worldSurface * 16.0 ? 1 : 0;

                        if (!isModType) Terraria.GameContent.Personalities.AllPersonalitiesModifier.new().ModifyShopPrice(helperInfo, self);
                        else NPCHappiness.ModifyShopPrice(helperInfo, PrimaryPlayerBiome, self);

                        if (self._currentHappiness === '') {
                            if (isModType) NPCHappiness.AddHappinessReportText(self, 'Content');
                            else self.AddHappinessReportText('Content', null);
                        }

                        self._currentPriceAdjustment = self.LimitAndRoundMultiplier(self._currentPriceAdjustment);
                    }
                }
            });
        }

        if (this.HookList.TownRoomManager(info)) {
            Terraria.GameContent.TownRoomManager['void Load(BinaryReader reader)'
            ].hook((original, self, reader) => {
                Terraria.Main.townNPCCanSpawn = Terraria.Main.townNPCCanSpawn.cloneResized(NPCLoader.NPCCount);
                Terraria.WorldGen.TownManager._hasRoom = Terraria.WorldGen.TownManager._hasRoom.cloneResized(NPCLoader.NPCCount);
                original(self, reader);
            });
        }

        this.initialized = true;
    }
}