import { Terraria } from './../ModImports.js';
import { PlayerLoader } from './../Loaders/PlayerLoader.js';
import { ItemLoader } from './../Loaders/ItemLoader.js';
import { BuffLoader } from './../Loaders/BuffLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';
import { SystemLoader } from './../Loaders/SystemLoader.js';
import { ProjectileLoader } from './../Loaders/ProjectileLoader.js';

const PlaySound = Terraria.Audio.SoundEngine['SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)'];

export class PlayerHooks {
    static initialized = false;
    static worldLoaded = false;

    static HookList = {
        All: () => true,
        ItemCheck: (info) => info.hasItems || info.hasPlayers,
        ItemCheck_CheckCanUse: (info) => info.hasItems,
        ItemCheck_StartActualUse: (info) => info.hasItems,
        ApplyNPCOnHitEffects: (info) => info.hasGlobalNPCs,
        UpdateEquips: (info) => info.hasPlayers,
        ApplyEquipFunctional: (info) => info.hasItems,
        Update: (info) => info.hasPlayers,
        UpdateDead: (info) => info.hasPlayers,
        ResetEffects: (info) => info.hasBuffs,
        GUIBuffs: (info) => info.hasBuffs
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        Terraria.Player.Hooks.EnterWorld.hook((original, playerIndex) => {
            const player = Terraria.Main.player[playerIndex];

            // Resize arrays for modded content
            player.buffImmune = player.buffImmune.cloneResized(BuffLoader.BuffCount);
            player.ownedProjectileCounts = player.ownedProjectileCounts.cloneResized(ProjectileLoader.ProjectileCount);
            player.npcTypeNoAggro = player.npcTypeNoAggro.cloneResized(NPCLoader.NPCCount);

            // Fix double-click crash on buffs
            player.AddBuff(185, 2, false);

            if (!this.worldLoaded) {
                this.worldLoaded = true;
                SystemLoader.OnWorldLoad();
            }

            original(playerIndex);
        });

        if (this.HookList.ItemCheck(info)) {
            Terraria.Player['void ItemCheck()'
            ].hook((original, self) => {
                if (PlayerLoader.PreItemCheck(self)) {
                    original(self);
                    const item = self.HeldItem;
                    if (item && ItemLoader.HasHoldItem.has(item.type)) {
                        ItemLoader.HoldItem(item, self);
                    }
                }
            });
        }

        if (this.HookList.ItemCheck_CheckCanUse(info)) {
            Terraria.Player['bool ItemCheck_CheckCanUse_Inner(Item sItem, bool ignoreCursed)'
            ].hook((original, self, item, ignoreCursed) => {
                if (item && ItemLoader.HasCanUseItem.has(item.type) && !ItemLoader.CanUseItem(item, self)) {
                    return false;
                }
                return original(self, item, ignoreCursed);
            });
        }

        if (this.HookList.ItemCheck_StartActualUse(info)) {
            Terraria.Player['void ItemCheck_StartActualUse(Item sItem)'
            ].hook((original, self, item) => {
                const type = item.type;
                if (!ItemLoader.isModType(type)) {
                    original(self, item);
                    return;
                }

                const flag = ItemLoader.HasUseItem.has(type) ? ItemLoader.UseItem(item, self) : true;
                if (!flag) {
                    const flag1 = type === 4711;
                    if (((item.pick > 0 || item.axe > 0 ? 1 : (item.hammer > 0 ? 1 : 0)) | (flag1 ? 1 : 0)) !== 0)
                        self.toolTime = 1;
                    if (self.grappling[0] > -1) {
                        self.pulley = false;
                        self.pulleyDir = 1;
                        if (self.controlRight) self.direction = 1;
                        else if (self.controlLeft) self.direction = -1;
                    }
                    self['void StartChanneling(Item item)'](item);
                    self.attackCD = 0;
                    self.ResetMeleeHitCooldowns();
                    const flag2 = Terraria.ID.ItemID.Sets.SkipsInitialUseSound[type];
                    if (item.UseSound && !flag2) {
                        let flag3 = item.useStyle === 5 || item.useStyle === 13 || item.shoot > 0;
                        const nullable = Terraria.ID.ItemID.Sets.NetUseSoundSync[type];
                        if (nullable?.HasValue) flag3 = nullable.Value;
                        if (((self.whoAmI !== Terraria.Main.myPlayer ? 0 : (Terraria.Main.netMode === 1 ? 1 : 0)) & (flag3 ? 1 : 0)) !== 0) {
                            Terraria.NetMessage.SendData(152, -1, -1, null, self.whoAmI, 0, 0, 0, 0, 0, 0);
                        }
                        if (self.whoAmI === Terraria.Main.myPlayer || flag3) {
                            Terraria.Audio.SoundEngine['SoundEffectInstance PlaySound(LegacySoundStyle type, Vector2 position, float pitchOffset, float volumeScale)'
                            ](item.UseSound, self.Center, item.useSoundPitch, 1);
                        }
                    }
                } else {
                    original(self, item);
                }

                if (item.maxStack === 1
                    || item.createTile !== -1
                    || item.createWall !== -1
                    || item.buffType !== 0
                    || item.potion
                    || item.shoot > 0
                ) return;

                if (ItemLoader.ConsumeItem(item, self)) {
                    if (item.stack > 1) --item.stack;
                    else item.TurnToAir();
                }
            });
        }

        if (this.HookList.ApplyNPCOnHitEffects(info)) {
            Terraria.Player['void ApplyNPCOnHitEffects(Item sItem, Rectangle itemRectangle, int damage, float knockBack, NPC npc, int dmgRandomized, int dmgDone)'
            ].hook((original, self, item, itemRect, damage, knockBack, npc, dmgRandomized, dmgDone) => {
                original(self, item, itemRect, damage, knockBack, npc, dmgRandomized, dmgDone);
                NPCLoader.OnHitByPlayer(npc, self, item, dmgDone, knockBack, dmgDone >= dmgRandomized * 2);
            });
        }

        if (this.HookList.UpdateEquips(info)) {
            Terraria.Player['void UpdateEquips(int i)'
            ].hook((original, self, i) => {
                original(self, i);
                if (Terraria.Main.myPlayer === i) {
                    PlayerLoader.UpdateEquips(self);
                }
            });
        }

        if (this.HookList.ApplyEquipFunctional(info)) {
            Terraria.Player['void ApplyEquipFunctional(int itemSlot, Item currentItem)'
            ].hook((original, self, itemSlot, item) => {
                original(self, itemSlot, item);
                if (item && ItemLoader.HasUpdateAccessory.has(item.type)) {
                    if (item.expertOnly && !Terraria.Main.expertMode) return;
                    ItemLoader.UpdateAccessory(item, self, false, self.hideVisibleAccessory[itemSlot]);
                }
            });
        }

        if (this.HookList.Update(info)) {
            Terraria.Player['void Update(int i)'
            ].hook((original, self, i) => {
                original(self, i);
                PlayerLoader.PostUpdate(self, i);
            });
        }

        if (this.HookList.UpdateDead(info)) {
            Terraria.Player['void UpdateDead()'
            ].hook((original, self) => {
                original(self);
                PlayerLoader.UpdateDead(self);
            });
        }

        if (this.HookList.ResetEffects(info)) {
            Terraria.Player['void ResetEffects()'
            ].hook((original, self) => {
                original(self);
                const maxID = BuffLoader.MaxBuffID;
                let immune = self.buffImmune;
                if (maxID >= immune.length) {
                    immune = immune.cloneResized(BuffLoader.BuffCount);
                    self.buffImmune = immune;
                }
                for (let i = BuffLoader.MinBuffID; i <= maxID; i++) {
                    immune[i] = false;
                }
            });
        }

        if (this.HookList.GUIBuffs(info)) {
            const GUIBuffs = new NativeClass('', 'GUIBuffs');
            const buffs = new Map();

            GUIBuffs['void Draw()'
            ].hook((original, self) => {
                const player = Terraria.Main.player[Terraria.Main.myPlayer];
                const buffType = player.buffType;
                buffs.clear();
                if (BuffLoader.Count > 0) {
                    const buffTime = player.buffTime;
                    const len = buffType.length;
                    for (let i = 0; i < len; i++) {
                        const type = buffType[i];
                        if (type === 0) continue;
                        if (BuffLoader.isModType(type) && buffTime[i] > 0) {
                            buffs.set(i, type);
                            buffType[i] = 1;
                        }
                    }
                }
                original(self);
                if (buffs.size > 0) {
                    for (const [buffIndex, _buffType] of buffs) {
                        buffType[buffIndex] = _buffType;
                    }
                    buffs.clear();
                }
            });

            GUIBuffs['void ItemDraw(ItemGrid_Layout gridLayout, int index, Vector2 position, float scale)'
            ].hook((original, self, layout, index, position, scale) => {
                if (buffs.has(index)) {
                    const player = Terraria.Main.player[Terraria.Main.myPlayer];
                    player.buffType[index] = buffs.get(index);
                    buffs.delete(index);
                }
                original(self, layout, index, position, scale);
            });

            GUIBuffs['void RemoveBuff(int buff)'
            ].hook((original, self, buffIndex) => {
                const player = Terraria.Main.player[Terraria.Main.myPlayer];
                if (player === null || player.buffType === null) return;

                if (buffs.has(buffIndex)) {
                    player.buffType[buffIndex] = buffs.get(buffIndex);
                    buffs.delete(buffIndex);
                }

                const buffType = player.buffType[buffIndex];
                if (buffType === 60 || buffType === 151) return;
                if (Terraria.Main.debuff[buffType]) return;

                let isMount = false;
                if (player.mount !== null && player.mount.Active) {
                    if (player.mount.CheckBuff(buffType)) {
                        player.mount.Dismount(player, false);
                        isMount = true;
                    }
                }

                if (player.miscEquips !== null) {
                    if (player.miscEquips[0]?.buffType === buffType) {
                        const v = player.hideMisc;
                        v.value ^= (1 << 0);
                        player.hideMisc = v;
                    }
                    if (player.miscEquips[1]?.buffType === buffType) {
                        const v = player.hideMisc;
                        v.value ^= (1 << 1);
                        player.hideMisc = v;
                    }
                }

                PlaySound(12, -1, -1, 1, 1, 0);
                if (isMount) return;
                player.DelBuff(buffIndex);
            });
        }

        this.initialized = true;
    }

    static OnWorldUnload() {
        this.worldLoaded = false;
    }
}