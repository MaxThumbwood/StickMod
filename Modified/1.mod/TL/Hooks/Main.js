import { Terraria } from './../ModImports.js';
import { ModLoader } from './../Core/ModLoader.js';
import { ModRecipe } from './../ModRecipe.js';

import { NPCLoader } from './../Loaders/NPCLoader.js';
import { SystemLoader } from './../Loaders/SystemLoader.js';
import { ProjectileLoader } from './../Loaders/ProjectileLoader.js';

export class MainHooks {
    static initialized = false;

    static HookList = {
        All: () => true,
        DrawProj: (info) => info.hasProjectiles,
        UpdateTime: () => true,
        UpdateTime_SpawnTownNPCs: (info) => info.hasNPCs,
        UpdateAudio_DecideOnNewMusic: (info) => info.hasNPCs,
        DatabaseHooks: () => true
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        Terraria.Main['void Initialize_AlmostEverything()'
        ].hook((original, self) => {
            original(self);
            SystemLoader.SetupContent();
        });

        Terraria.Main['void PostContentLoadInitialize()'
        ].hook((original, self) => {
            original(self);
            SystemLoader.PostSetupContent();
            SystemLoader.AddRecipeGroups();
            SystemLoader.AddRecipes();

            new ModRecipe().SetResult(5013).AddIngredient(5013).SetProperty('needMechdusa', true).AddTile(668).Register();
            Terraria.ID.ContentSamples.FixItemsAfterRecipesAreAdded();
            Terraria.Recipe.CreateRequiredItemQuickLookups();
            Terraria.Recipe.UpdateMaterialFieldForAllRecipes();
            Terraria.Recipe.UpdateWhichItemsAreMaterials();
            Terraria.Recipe.UpdateWhichItemsAreCrafted();
            Terraria.GameContent.ShimmerTransforms.UpdateRecipeSets();
        });

        if (this.HookList.DrawProj(info)) {
            const GetColor = Terraria.Lighting['Color GetColor(int x, int y)'];
            Terraria.Main['void DrawProjDirect(Projectile proj, Player overridePlayer)'
            ].hook((original, self, proj, player) => {
                if (!ProjectileLoader.HasPreDraw.has(proj.type)) {
                    original(self, proj, player);
                    return;
                }
                const center = proj.Center;
                const lightColor = GetColor(Math.floor(center.X / 16), Math.floor(center.Y / 16));
                if (ProjectileLoader.PreDraw(proj, lightColor)) {
                    original(self, proj, player);
                }
            });
        }

        if (this.HookList.UpdateTime(info)) {
            Terraria.Main['void UpdateTime()'
            ].hook((original, self) => {
                original(self);
                SystemLoader.PostUpdateTime();
            });
        }

        if (this.HookList.UpdateTime_SpawnTownNPCs(info)) {
            Terraria.Main['void UpdateTime_SpawnTownNPCs()'
            ].hook((original, self) => {
                const worldUpdateRate = Terraria.WorldGen.GetWorldUpdateRate();
                if (Terraria.Main.netMode !== 1 && worldUpdateRate > 0 && Terraria.Main.checkForSpawns + 1 >= 7200 / worldUpdateRate) {
                    const canSpawn = Terraria.Main.townNPCCanSpawn;
                    const count = NPCLoader.NPCCount;
                    for (let index = NPCLoader.MAX_VANILLA_ID; index < count; index++) {
                        canSpawn[index] = false;
                    }
                }

                original(self);

                const townNPCCanSpawn = Terraria.Main.townNPCCanSpawn;
                const townNPCs = NPCLoader.TownNPCs;
                for (let i = 0; i < townNPCs.length; i++) {
                    const npc = townNPCs[i];
                    if (Terraria.NPC.AnyNPCs(npc.Type)) continue;

                    if (npc.CanTownNPCSpawn()) {
                        townNPCCanSpawn[npc.Type] = true;
                        Terraria.WorldGen.prioritizedTownNPCType = npc.Type;
                    }
                }
            });
        }

        if (this.HookList.UpdateAudio_DecideOnNewMusic(info)) {
            Terraria.Main['void UpdateAudio_DecideOnNewMusic()'
            ].hook((original, self) => {
                original(self);

                if (!Terraria.Main.showSplash && !Terraria.Main.gameMenu) {
                    if (NPCLoader.AnyBossActive && NPCLoader.ActiveBoss !== -1) {
                        const musicType = NPCLoader.getModNPC(NPCLoader.ActiveBoss)?.Music ?? -1;
                        if (musicType !== -1) {
                            Terraria.Main.newMusic = musicType;
                        }
                    }
                }

                if (Terraria.Main.gamePaused && !Terraria.Main.gameMenu) return;

                NPCLoader.AnyBossActive = false;
                NPCLoader.ActiveBoss = -1;
            });
        }

        if (this.HookList.DatabaseHooks(info)) {
            Terraria.Main['void ErasePlayer(int i)'
            ].hook((original, index) => {
                ModLoader.DeleteDatabase(Terraria.Main.PlayerList.get_Item(index)?.Path);
                original(index);
            });

            Terraria.Main['void EraseWorld(int i)'
            ].hook((original, index) => {
                ModLoader.DeleteDatabase(Terraria.Main.WorldList.get_Item(index)?.Path);
                original(index);
            });
        }

        this.initialized = true;
    }
}