import { Terraria, Modules } from './../ModImports.js';
import { BuffLoader } from './../Loaders/BuffLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';

const NewItem = Terraria.Item['int NewItem(int X, int Y, int Width, int Height, int Type, int Stack, bool noBroadcast, int pfix, NewItemOwnership ownership)'];
const { Vector2 } = Modules;

export class NPCHooks {
    static initialized = false;
    static LoadedTypes = new Set();

    static HookList = {
        All: (info) => info.hasNPCs || info.hasGlobalNPCs,
        SetDefaults: (info) => info.hasNPCs,
        DrawNPCs: (info) => info.hasNPCs,
        CheckDead: (info) => info.hasNPCs || info.hasGlobalNPCs,
        NPCLoot: (info) => info.hasNPCs || info.hasGlobalNPCs,
        AI: (info) => info.hasNPCs || info.hasGlobalNPCs,
        TypeToDefaultHeadIndex: (info) => info.hasNPCs,
        CatchNPC: (info) => info.hasGlobalNPCs,
        HitEffect: (info) => info.hasNPCs || info.hasGlobalNPCs,
        GetChat: (info) => info.hasNPCs,
        getNewNPCName: (info) => info.hasNPCs,
        GUINPCDialogue: (info) => info.hasNPCs,
        OnSpawn: (info) => info.hasNPCs || info.hasGlobalNPCs,
        SetupShop: (info) => info.hasGlobalNPCs
    };

    static realTypes = {};
    static NPCsToDraw_BehindTiles = new Set();
    static NPCsToDraw_OverTiles = new Set();

    // Shared post-draw (over tiles) and on-spawn callbacks to avoid stacking duplicate native hooks
    static PostDrawOverTiles = [];
    static OnSpawnListeners = [];

    static registerPostDrawOverTiles(fn) {
        if (typeof fn === 'function' && !this.PostDrawOverTiles.includes(fn)) {
            this.PostDrawOverTiles.push(fn);
        }
    }

    static registerOnSpawnListener(fn) {
        if (typeof fn === 'function' && !this.OnSpawnListeners.includes(fn)) {
            this.OnSpawnListeners.push(fn);
        }
    }

    // These NPCs usually appear in large numbers and can cause lag.
    static BlackListedNPCs = new Set([
        135, 136 // destroyer
    ]);

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.SetDefaults(info)) {
            Terraria.NPC['void SetDefaults(int Type, NPCSpawnParams spawnparams)'
            ].hook((original, self, type, spawnparams) => {
                original(self, type, spawnparams);
                if (self.buffImmune.length !== BuffLoader.BuffCount) {
                    self.buffImmune = self.buffImmune.cloneResized(BuffLoader.BuffCount);
                }
                if (NPCLoader.isModType(type) && Terraria.Main.npcCatchable[type]) {
                    self.catchableNPCTempImmunityCounter = 90;
                    self.friendly = true;
                }
            });

            Terraria.NPC['void ScaleStats(Nullable`1 activePlayersCount, Nullable`1 strengthOverride)'
            ].hook((original, self, activePlayersCount, strengthOverride) => {
                if (self.buffImmune.length !== BuffLoader.BuffCount) {
                    self.buffImmune = self.buffImmune.cloneResized(BuffLoader.BuffCount);
                }
                if (NPCLoader.isModType(self.type)) {
                    const npc = NPCLoader.getModNPC(self.type);
                    npc.SetDefaults(self);
                    try {
                        Object.assign(self, npc.NPC);
                    } catch (error) {
                        throw new Error(`SetDefaults failed for npc <${npc.constructor.name}>, error: ${error}`);
                    }

                    self.life = self.lifeMax;
                    self.defDamage = self.damage;
                    self.defDefense = self.defense;
                    self.defLifeMax = self.lifeMax;
                    self.netID = self.type;

                    if (npc.ScaleStats(self, activePlayersCount, strengthOverride) === false) return;
                }
                original(self, activePlayersCount, strengthOverride);
            });
        }

        if (this.HookList.DrawNPCs(info)) {
            const DRAW_NPC_SIG = 'void DrawNPCDirect(SpriteBatch mySpriteBatch, NPC rCurrentNPC, bool behindTiles, Vector2 screenPos)';
            Terraria.Main['void DrawNPCs(bool behindTiles)'
            ].hook((original, self, behindTiles) => {
                original(self, behindTiles);

                const drawNpcs = behindTiles ? NPCHooks.NPCsToDraw_BehindTiles : NPCHooks.NPCsToDraw_OverTiles;
                if (drawNpcs.size > 0) {
                    const npcArray = Terraria.Main.npc;
                    const DrawNPCDirect = Terraria.Main.instance[DRAW_NPC_SIG];
                    const screenPosition = Terraria.Main.screenPosition;
                    const spriteBatch = Terraria.Main.spriteBatch;
                    const sX = screenPosition.X, sY = screenPosition.Y, sW = Terraria.Main.screenWidth, sH = Terraria.Main.screenHeight;
                    for (const npcIndex of drawNpcs) {
                        const npc = npcArray[npcIndex];
                        const pos = npc.position;
                        if (!npc.active || pos.X + npc.width < sX || pos.X >= sX + sW || pos.Y + npc.height < sY || pos.Y >= sY + sH) {
                            drawNpcs.delete(npcIndex);
                            continue;
                        }
                        if (NPCLoader.PreDraw(npc, spriteBatch, screenPosition)) {
                            DrawNPCDirect(spriteBatch, npc, behindTiles, screenPosition);
                            NPCLoader.PostDraw(npc, spriteBatch, screenPosition);
                        }
                    }
                }

                if (!behindTiles) {
                    const cbs = NPCHooks.PostDrawOverTiles;
                    for (let i = 0; i < cbs.length; i++) {
                        cbs[i]();
                    }
                }
            });

            function _cacheNpcDraw(self) {
                if (!self.active) return;
                const isBoss = self.boss && !self.IsABestiaryIconDummy && !self.IsAPortraitDummy;
                if (isBoss) {
                    NPCLoader.AnyBossActive = true;
                    NPCLoader.ActiveBoss = self.type;
                }
                if (self.behindTiles) {
                    NPCHooks.NPCsToDraw_BehindTiles.add(self.whoAmI);
                } else {
                    NPCHooks.NPCsToDraw_OverTiles.add(self.whoAmI);
                }
            }

            Terraria.NPC['void FindFrame()'
            ].hook((original, self) => {
                const type = self.type;
                if (!NPCLoader.isModType(type)) {
                    original(self);
                    return;
                }

                let frameHeight = 1;
                if (!Terraria.Main.dedServ) {
                    const asset = Terraria.GameContent.TextureAssets.Npc[type];
                    if (!asset.IsLoaded) return;
                    frameHeight = asset.Value.Height / Terraria.Main.npcFrameCount[type];
                }

                const modnpc = NPCLoader.getModNPC(type);
                if (modnpc && modnpc.AnimationType > 0) {
                    const isTownNPC = self.townNPC;
                    const npcAssets = Terraria.GameContent.TextureAssets.Npc;
                    const oldTexture = npcAssets[modnpc.AnimationType];
                    if (!isTownNPC) npcAssets[modnpc.AnimationType] = npcAssets[modnpc.Type];
                    self.type = modnpc.AnimationType;
                    if (!this.LoadedTypes.has(modnpc.AnimationType)) {
                        Terraria.Main.instance.LoadNPC(modnpc.AnimationType);
                        this.LoadedTypes.add(modnpc.AnimationType);
                    }
                    original(self);
                    self.type = modnpc.Type;
                    if (!isTownNPC) npcAssets[modnpc.AnimationType] = oldTexture;
                    NPCLoader.FindFrame(self, frameHeight);
                    _cacheNpcDraw(self);
                    return;
                }

                NPCLoader.FindFrame(self, frameHeight);
                _cacheNpcDraw(self);
            });
        }

        if (this.HookList.CheckDead(info)) {
            Terraria.NPC['void checkDead()'
            ].hook((original, self) => {
                if (NPCHooks.BlackListedNPCs.has(self.type)) {
                    original(self);
                    return;
                }

                if (NPCLoader.CheckDead(self)) {
                    if (!self.active || (self.realLife >= 0 && self.realLife !== self.whoAmI) || self.life > 0) {
                        original(self);
                        return;
                    }
                    if (NPCLoader.PreKill(self)) {
                        original(self);
                    } else {
                        self.active = false;
                    }
                }
            });
        }

        if (this.HookList.NPCLoot(info)) {
            Terraria.NPC['void NPCLoot()'
            ].hook((original, self) => {
                original(self);
                if (!NPCLoader.isModType(self.type)) {
                    NPCLoader.OnKill(self);
                    return;
                }

                if (Terraria.Main.netMode === 1) return;

                const closestPlayer = Terraria.Main.player[Terraria.Main.myPlayer];

                self.CountKillForAchievements();
                if (self.GetWereThereAnyInteractions()) {
                    if (self.IsNPCValidForBestiaryKillCredit()) {
                        Terraria.Main.BestiaryTracker.Kills.RegisterKill(self);
                    }
                    self.CountKillForBannersAndDropThem();
                }

                if (self.SpawnedFromStatue && ((Terraria.ID.NPCID.Sets.NoEarlymodeLootWhenSpawnedFromStatue[self.type] && !Terraria.Main.hardMode) || (Terraria.ID.NPCID.Sets.StatueSpawnedDropRarity[self.type] !== -1 && (Terraria.Main.rand['float NextFloat()']() >= Terraria.ID.NPCID.Sets.StatueSpawnedDropRarity[self.type] || !self.AnyInteractions())))) {
                    return;
                }

                self.NPCLoot_DropItems(closestPlayer);
                NPCLoader.OnKill(self);

                if (self.boss) {
                    const Next = Terraria.Main.rand['int Next(int minValue, int maxValue)'];
                    const Stack = Next(5, 16);
                    NewItem(self.position.X, self.position.Y, self.width, self.height, 28, Stack, false, 0, null);
                    const num = Next(0, 5) + 5;
                    for (let i = 0; i < num; i++) {
                        NewItem(self.position.X, self.position.Y, self.width, self.height, 58, 1, false, 0, null);
                    }
                }

                self.NPCLoot_DropMoney(closestPlayer);
                self.NPCLoot_DropCommonLifeAndMana(closestPlayer);
            });
        }

        if (this.HookList.AI(info)) {
            Terraria.NPC['void AI()'
            ].hook((original, self) => {
                const type = self.type;
                if (NPCHooks.BlackListedNPCs.has(type)) {
                    original(self);
                    return;
                }
                if (NPCLoader.PreAI(self)) {
                    original(self);
                    if (NPCLoader.isModType(type)) {
                        if (self.aiStyle === 7) {
                            const attackType = Terraria.ID.NPCID.Sets.AttackType[type];
                            const ai0 = self.ai[0];
                            if ((attackType === 0 && ai0 === 10.0) ||
                                (attackType === 1 && ai0 === 12.0) ||
                                (attackType === 2 && ai0 === 14.0) ||
                                (attackType === 3 && ai0 === 15.0)) {
                                const ai1 = self.ai[1];
                                NPCLoader.getModNPC(type)?.TownNPCAttack(self, ai1 === Terraria.ID.NPCID.Sets.AttackTime[type], ai1);
                            }
                        }
                        NPCLoader.AI(self);
                    }
                }
                NPCLoader.PostAI(self);
            });
        }

        if (this.HookList.TypeToDefaultHeadIndex(info)) {
            Terraria.NPC['int TypeToDefaultHeadIndex(int type)'
            ].hook((original, type) => {
                if (!NPCLoader.isModType(type)) return original(type);
                return NPCLoader.NPCHeadSlot(type) ?? original(type);
            });
        }

        if (this.HookList.CatchNPC(info)) {
            Terraria.NPC['void CatchNPC(int i, int who)'
            ].hook((original, npcIndex, playerIndex) => {
                const npc = Terraria.Main.npc[npcIndex];
                const player = Terraria.Main.player[playerIndex];
                if (!npc || !npc.active) return;
                if (!NPCLoader.CanBeCaughtBy(npc, player, player.inventory[player.selectedItem])) return;
                if (Terraria.Main.netMode === 1) {
                    npc.active = false;
                    Terraria.NetMessage.SendData(70, -1, -1, Terraria.Localization.NetworkText.Empty, npcIndex, playerIndex, 0, 0, 0, 0, 0);
                } else {
                    if (npc.catchItem <= 0) return;
                    if (npc.SpawnedFromStatue) {
                        const position = Vector2.new(npc.Center.X - 20, npc.Center.Y);
                        Terraria.Utils.PoofOfSmoke(position);
                        Terraria.NetMessage.SendData(23, -1, -1, Terraria.Localization.NetworkText.Empty, npcIndex, 0, 0, 0, 0, 0, 0);
                        Terraria.NetMessage.SendData(106, -1, -1, Terraria.Localization.NetworkText.Empty, Math.floor(position.X), position.Y, 0, 0, 0, 0, 0);
                    } else {
                        NewItem(player.Center.X, player.Center.Y, 0, 0, npc.catchItem, 1, false, 0, null);
                        npc.active = false;
                        Terraria.NetMessage.SendData(23, -1, -1, Terraria.Localization.NetworkText.Empty, npcIndex, 0, 0, 0, 0, 0, 0);
                    }
                }
            });
        }

        if (this.HookList.HitEffect(info)) {
            Terraria.NPC['void HitEffect(int hitDirection, double dmg)'
            ].hook((original, self, hitDirection, dmg) => {
                original(self, hitDirection, dmg);
                NPCLoader.HitEffect(self, hitDirection, dmg);
            });
        }

        if (this.HookList.GetChat(info)) {
            Terraria.NPC['string GetChat()'
            ].hook((original, self) => {
                if (!NPCLoader.isModType(self.type)) return original(self);
                return NPCLoader.GetChat(self) ?? original(self);
            });
        }

        if (this.HookList.getNewNPCName(info)) {
            Terraria.NPC['string getNewNPCName(int npcType)'
            ].hook((original, type) => {
                if (!NPCLoader.isModType(type)) return original(type);
                return NPCLoader.GetNewNPCName(type) ?? original(type);
            });
        }

        if (this.HookList.GUINPCDialogue(info)) {
            const SpriteSortMode = new NativeClass('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode');
            const GUINPCDialogue = new NativeClass('', 'GUINPCDialogue');
            const GUIControlsBanner = new NativeClass('', 'GUIControlsBanner');
            const GUIInstance = new NativeClass('', 'GUIInstance');
            const GUITransactionButton = new NativeClass('', 'GUITransactionButton');
            const GUITransactionButton_Draw = GUITransactionButton['InputState Draw(TransactionButton_Layout layout, Texture2D itemTexture, string label, bool disabled, ref float scale, Nullable`1 overloadedItemColour, bool forcedPressed, bool hasControllerFocus, bool forceOver, bool disablePressedState)'];
            const ControllerActionManager = new NativeClass('Controller', 'ControllerActionManager');
            const NPCDialogue_Layout = new NativeClass('', 'NPCDialogue_Layout');
            const LayoutCalculator = new NativeClass('', 'LayoutCalculator');
            const TutorialLevel = new NativeClass('', 'TutorialLevel');
            const ItemSlot = new NativeClass('Terraria.UI', 'ItemSlot');
            GUINPCDialogue.Draw.hook((original, self) => {
                const player = Terraria.Main.player[Terraria.Main.myPlayer];
                if (player.talkNPC < 0 || TutorialLevel.Instance?.Enabled) {
                    original(self);
                    return;
                }

                const npc = Terraria.Main.npc[player.talkNPC];
                if (!NPCLoader.isModType(npc.type)) {
                    original(self);
                    return;
                }

                original(self);

                const active = GUIInstance.Active;
                const layout = NPCDialogue_Layout.Instance;

                const button1 = { text: '', texture: null, cost: 0 };
                const button2 = { text: '', texture: null };
                NPCLoader.SetChatButtons(npc, player, button1, button2);

                ControllerActionManager.Instance.get_ActiveController();

                let option1Clicked = false;
                if (self.NumberOfOptions < 1 && button1.text.length > 0) {
                    self.NumberOfOptions = 1;
                    const option1State = GUITransactionButton_Draw(
                        layout.Option1, button1.texture, button1.text,
                        false, 0, null,
                        active.GUIVirtualInputController.ControllerActive,
                        false, false, false
                    );
                    if (option1State.value__ !== GUITransactionButton.InputState.None.value__ && ControllerActionManager.AnyControllerConnected) {
                        active.GUIControlsBanner.AddAction(
                            GUIControlsBanner.ActionSource.NPCDialogue,
                            active.GUIControllerNavigationController.UIAction[0],
                            button1.text
                        );
                    }
                    option1Clicked = option1State.value__ === GUITransactionButton.InputState.Clicked.value__;
                }

                let option2Clicked = false;
                if (self.NumberOfOptions < 2 && button2.text.length > 0) {
                    self.NumberOfOptions = 2;
                    const option2State = GUITransactionButton_Draw(
                        layout.Option2, button2.texture, button2.text,
                        false, 0, null,
                        active.GUIVirtualInputController.ControllerActive,
                        false, false, false
                    );
                    if (option2State.value__ !== GUITransactionButton.InputState.None.value__ && ControllerActionManager.AnyControllerConnected) {
                        active.GUIControlsBanner.AddAction(
                            GUIControlsBanner.ActionSource.NPCDialogue,
                            active.GUIControllerNavigationController.UIAction[0],
                            button2.text
                        );
                    }
                    option2Clicked = option2State.value__ === GUITransactionButton.InputState.Clicked.value__;
                }

                if (button1.cost > 0) {
                    const costLayout = ControllerActionManager.AnyControllerConnected
                        ? layout.Option1CostController
                        : layout.Option1Cost;

                    const costPosition = LayoutCalculator.GetAnchoredPosition(
                        costLayout.AnchorControl,
                        costLayout.Anchor,
                        costLayout.Location);

                    const BEGIN = 'void Begin(SpriteSortMode sortMode, BlendState blendState, SamplerState samplerState, DepthStencilState depthStencilState, RasterizerState rasterizerState, Effect effect, Nullable`1 transformMatrix, bool defferedBatch)';
                    Terraria.Main.spriteBatch.End();
                    Terraria.Main.spriteBatch[BEGIN](SpriteSortMode.Deferred, null, null, null, null, null, null, true);
                    Terraria.Main.spriteBatch2[BEGIN](SpriteSortMode.Deferred, null, null, null, null, null, null, true);
                    ItemSlot.DrawCost(Terraria.Main.spriteBatch, costPosition.X, costPosition.Y, BigInt(button1.cost), Terraria.Main.spriteBatch2);
                    Terraria.Main.spriteBatch.End();
                    Terraria.Main.spriteBatch2.End();
                    Terraria.Main.spriteBatch[BEGIN](SpriteSortMode.Deferred, null, null, null, null, null, null, true);
                }

                if (option1Clicked) {
                    Terraria.Audio.SoundEngine['SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)'](12, -1, -1, 1, 1, 0);
                    NPCLoader.Option1Clicked(npc, player, button1.cost);
                } else if (option2Clicked) {
                    NPCLoader.Option2Clicked(npc, player);
                }
            });
        }

        if (this.HookList.OnSpawn(info)) {
            Terraria.NPC['void GiveTownUniqueDataToNPCsThatNeedIt(int Type, int nextNPC)'
            ].hook((original, type, index) => {
                original(type, index);
                const npc = Terraria.Main.npc[index];
                npc.active = true;
                NPCLoader.OnSpawn(npc);
                const listeners = NPCHooks.OnSpawnListeners;
                for (let i = 0; i < listeners.length; i++) {
                    listeners[i](npc, type, index);
                }
            });
        }

        if (this.HookList.SetupShop(info)) {
            Terraria.InventoryStorage['void SetupShop(int type)'
            ].hook((original, self, type) => {
                original(self, type);
                const player = Terraria.Main.player[Terraria.Main.myPlayer];
                if (player && player.talkNPC >= 0 && player.talkNPC < 200) {
                    const npc = Terraria.Main.npc[player.talkNPC];
                    if (npc && npc.active) {
                        NPCLoader.SetupShop(npc, player, type);
                    }
                }
            });
        }

        this.initialized = true;
    }

    static OnWorldUnload() {
        this.realTypes = {};
        this.NPCsToDraw_BehindTiles.clear();
        this.NPCsToDraw_OverTiles.clear();
    }
}