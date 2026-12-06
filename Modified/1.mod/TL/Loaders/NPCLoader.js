import { Terraria, Microsoft } from './../ModImports.js';
import { ModLoader } from './../Core/ModLoader.js';
import { ModTexture } from './../ModTexture.js';
import { ModLocalization } from './../ModLocalization.js';
import { GlobalNPC } from './../GlobalNPC.js';
import { GlobalLoot } from './../GlobalLoot.js';
import { NPCLoot } from './../NPCLoot.js';
import { NPCShop } from './../NPCShop.js';

const GUIInstance = new NativeClass('', 'GUIInstance');
const GUIPageIcons = new NativeClass('', 'GUIPageIcons');

function ensureArraySize(holder, prop, size) {
    const arr = holder[prop];
    if (arr.length < size) {
        const resized = arr.cloneResized(size);
        holder[prop] = resized;
        return resized;
    }
    return arr;
}

function resizeArrayProperty(propertyHolder, propertyName, newSize, value) {
    const resized = propertyHolder[propertyName].cloneResized(newSize);
    if (value != null) resized[newSize - 1] = value;
    propertyHolder[propertyName] = resized;
}

export class NPCLoader {
    static NPCs = [];
    static TownNPCs = [];
    static MAX_VANILLA_ID = Terraria.ID.NPCID.Count;
    static Count = 0;
    static TypeOffset = 0;
    static ModTypes = new Set();
    static IndexByName = {};
    static TypeToIndex = {};
    static NPCCount = this.MAX_VANILLA_ID + this.Count;
    static MenuCategories = {};
    static TL_Categories = tl.cheatMenu.getNpcCategories();

    static BaseProto = null;
    static HasPostDraw = new Set();

    // Pre-filtered GlobalNPC dispatch arrays (zero closures / zero no-op calls on hot paths)
    static _gOnSpawn = [];
    static _gPreAI = [];
    static _gPostAI = [];
    static _gCheckDead = [];
    static _gPreKill = [];
    static _gOnKill = [];
    static _gHitEffect = [];
    static _gCanBeCaughtBy = [];
    static _gOnHitByPlayer = [];
    static _gOnHitByProjectile = [];
    static _gSetupShop = [];

    static isModNPC(npc) { return this.isModType(npc.type); }
    static isModType(type) { return this.ModTypes.has(type); }
    static getByName(name) { return this.NPCs[this.IndexByName[name]]; }
    static getTypeByName(name) { return this.getByName(name)?.Type; }
    static getModNPC(type) {
        if (this.ModTypes.has(type)) {
            return this.NPCs[this.TypeToIndex[type]];
        }
        return undefined;
    }
    static register(npc) {
        const next = NPCLoader.NPCs.length;
        NPCLoader.NPCs.push(npc);
        this.IndexByName[npc.constructor.name] = next;
    }

    static TypeToNPCHead = {};
    static NPCHeadToType = {};

    static AnyBossActive = false;
    static ActiveBoss = -1;

    static KingStatueNPCs = new Set([
        17, 19, 22, 38, 54, 107, 108,
        142, 160, 207, 209, 227, 228,
        229, 368, 369, 550, 441, 588
    ]);
    static QueenStatueNPCs = new Set([
        18, 20, 124, 178, 208, 353, 633
    ]);

    static _initGlobalDispatch() {
        const gn = GlobalNPC.RegisteredNPCs;
        const proto = GlobalNPC.prototype;
        this._gOnSpawn = [];
        this._gPreAI = [];
        this._gPostAI = [];
        this._gCheckDead = [];
        this._gPreKill = [];
        this._gOnKill = [];
        this._gHitEffect = [];
        this._gCanBeCaughtBy = [];
        this._gOnHitByPlayer = [];
        this._gOnHitByProjectile = [];
        this._gSetupShop = [];
        for (let i = 0; i < gn.length; i++) {
            const g = gn[i];
            if (!g) continue;
            if (g.OnSpawn !== proto.OnSpawn) this._gOnSpawn.push(g);
            if (g.PreAI !== proto.PreAI) this._gPreAI.push(g);
            if (g.PostAI !== proto.PostAI) this._gPostAI.push(g);
            if (g.CheckDead !== proto.CheckDead) this._gCheckDead.push(g);
            if (g.PreKill !== proto.PreKill) this._gPreKill.push(g);
            if (g.OnKill !== proto.OnKill) this._gOnKill.push(g);
            if (g.HitEffect !== proto.HitEffect) this._gHitEffect.push(g);
            if (g.CanBeCaughtBy !== proto.CanBeCaughtBy) this._gCanBeCaughtBy.push(g);
            if (g.OnHitByPlayer !== proto.OnHitByPlayer) this._gOnHitByPlayer.push(g);
            if (g.OnHitByProjectile !== proto.OnHitByProjectile) this._gOnHitByProjectile.push(g);
            if (g.SetupShop !== proto.SetupShop) this._gSetupShop.push(g);
        }
    }

    static LoadNPCs() {
        const npcs = this.NPCs;
        const len = npcs.length;
        if (len === 0) return;

        this.TypeOffset = ModLoader.ModData.NPCCount ?? 0;

        // Pass 1: assign IDs
        let maxType = this.MAX_VANILLA_ID;
        for (let i = 0; i < len; i++) {
            const npc = npcs[i];
            npc.NPC = {};
            this.Count++;
            const nextNPC = this.MAX_VANILLA_ID + this.TypeOffset + this.Count;
            npc.Type = npc.NPC.type = npc.NPC.netID = nextNPC - 1;
            this.ModTypes.add(npc.Type);
            this.TypeToIndex[npc.Type] = i;
            if (npc.Type > maxType) maxType = npc.Type;
        }

        const finalSize = maxType + 1;

        // Pass 2: resize all native C# arrays ONCE
        ensureArraySize(Terraria.ID.NPCID, 'NetIdMap', finalSize);
        ensureArraySize(Terraria.ID.NPCHeadID.Sets, 'CannotBeDrawnInHousingUI', finalSize);

        const sets = Terraria.ID.NPCID.Sets;
        const setSpecs = [
            ['SpawnOnPlayerCanSpawnInMidairOnSkyblock', null],
            ['DontDoHardmodeScaling', null],
            ['DontDropDungeonKeysOrSouls', null],
            ['ReflectStarShotsInForTheWorthy', null],
            ['IsTownPet', null],
            ['IsTownSlime', null],
            ['CanConvertIntoCopperSlimeTownNPC', null],
            ['ZappingJellyfish', null],
            ['CantTakeLunchMoney', null],
            ['TrailingMode', -1],
            ['TrailCacheLength', null],
            ['IsDragonfly', null],
            ['BelongsToInvasionOldOnesArmy', null],
            ['TeleportationImmune', null],
            ['IsGoldCritter', null],
            ['UsesNewTargeting', null],
            ['CritterThatCanTurnOnPlayers', null],
            ['CanBeHurtByBees', null],
            ['ConveyorBeltCollision', null],
            ['SlimeCanContainItems', null],
            ['SearchSpawnSlotsInReverse', null],
            ['CannotSpawnInSlot0', null],
            ['SkipUpdateInUnsyncedTiles', null],
            ['HunterPotionFriendlyOverride', null],
            ['BirdThatCanPoop', null],
            ['TakesDamageFromHostilesWithoutBeingFriendly', null],
            ['AllNPCs', true],
            ['HurtingBees', null],
            ['FighterUsesDD2PortalAppearEffect', null],
            ['StatueSpawnedDropRarity', null],
            ['NoEarlymodeLootWhenSpawnedFromStatue', null],
            ['NeedsExpertScaling', null],
            ['ProjectileNPC', null],
            ['SavesAndLoads', null],
            ['UsesMultiplayerProximitySyncing', null],
            ['NoMultiplayerSmoothingByType', null],
            ['NoMultiplayerSmoothingByAI', null],
            ['MPAllowedEnemies', null],
            ['TownCritter', null],
            ['CountsAsCritter', null],
            ['HasNoPartyText', null],
            ['HatOffsetY', null],
            ['FaceEmote', null],
            ['ExtraFramesCount', 0],
            ['AttackFrameCount', 0],
            ['DangerDetectRange', -1],
            ['ShimmerImmunity', null],
            ['ShimmerTransformToItem', null],
            ['ShimmerTownTransform', null],
            ['ShimmerTransformToNPC', null],
            ['AttackTime', null],
            ['AttackAverageChance', null],
            ['AttackType', -1],
            ['PrettySafe', -1],
            ['MagicAuraColor', Microsoft.Xna.Framework.Graphics.Color.TransparentBlack],
            ['DemonEyes', null],
            ['Zombies', null],
            ['Skeletons', null],
            ['BossHeadTextures', -1],
            ['PositiveNPCTypesExcludedFromDeathTally', null],
            ['ShouldBeCountedAsBossForBestiary', null],
            ['ShouldBeCountedAsBossForRainbowBoulders', null],
            ['DangerThatPreventsOtherDangers', null],
            ['MustAlwaysDraw', null],
            ['ExpandedCullDraw', null],
            ['ExtraTextureCount', 0],
            ['CanHitPastShimmer', null],
            ['NPCFramingGroup', 0],
            ['TownNPCsFramingGroups', null]
        ];
        const resizedSets = setSpecs.map(([prop, val]) => [ensureArraySize(sets, prop, finalSize), val]);

        ensureArraySize(Terraria.Main, 'townNPCCanSpawn', finalSize);
        ensureArraySize(Terraria.Main, 'slimeRainNPC', finalSize);
        ensureArraySize(Terraria.Main, 'npcCatchable', finalSize);
        const frameCounts = ensureArraySize(Terraria.Main, 'npcFrameCount', finalSize);
        ensureArraySize(Terraria.Main.SceneMetrics, 'ClosestNPCPosition', finalSize);
        ensureArraySize(Terraria.Main.SceneMetrics, 'NPCBannerBuff', finalSize);
        ensureArraySize(Terraria.NPC, 'ShimmeredTownNPCs', finalSize);
        ensureArraySize(Terraria.NPC, 'npcsFoundForCheckActive', finalSize);
        ensureArraySize(Terraria.GameContent.UI.EmoteBubble, 'CountNPCs', finalSize);
        ensureArraySize(Terraria.WorldGen.TownManager, '_hasRoom', finalSize);
        ensureArraySize(Terraria.GameContent.TextureAssets, 'Npc', finalSize);
        const nameCache = ensureArraySize(Terraria.Lang, '_npcNameCache', finalSize);

        const emptyText = ModLocalization.empty();
        const base = this.BaseProto;

        // Pass 3: initialize each NPC
        for (let i = 0; i < len; i++) {
            const npc = npcs[i];
            const type = npc.Type;

            for (let s = 0; s < resizedSets.length; s++) {
                const val = resizedSets[s][1];
                if (val !== null) resizedSets[s][0][type] = val;
            }
            frameCounts[type] = 1;
            nameCache[type] = emptyText;

            this.SetupTextures(npc);
            npc.SetDefaults();
            npc.SetStaticDefaults();

            if (npc.NPC.townNPC) {
                Terraria.ID.NPCID.Sets.TownNPCBestiaryPriority.Add(type);
                const profile = npc.GetTownNPCProfile(this.TypeToNPCHead[type] ?? -1, -1);
                if (profile) {
                    const def = Terraria.GameContent.TextureAssets.Npc[type];
                    profile._profiles[0]._defaultNoAlt = def;
                    profile._profiles[0]._defaultParty = def;
                    profile._profiles[1]._defaultNoAlt = def;
                    profile._profiles[1]._defaultParty = def;
                    Terraria.GameContent.TownNPCProfiles.Instance._townNPCProfiles.Add(type, profile);
                }
            }

            if (npc.NPC.boss) {
                Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(type);
            }

            npc.MenuCategories.push('ModIcon', 'all');
            if ((npc.NPC.damage ?? 0) > 0 && !npc.NPC.friendly) npc.MenuCategories.push('enemy');
            if (npc.NPC.boss) npc.MenuCategories.push('boss');
            if (npc.NPC.townNPC) npc.MenuCategories.push('npc');
            if (npc.NPC.friendly && !npc.NPC.townNPC) npc.MenuCategories.push('friendly');

            if (npc.NPC.width === undefined || npc.NPC.height === undefined) {
                const texture = Terraria.GameContent.TextureAssets.Npc[type]?.Value;
                if (texture && texture.Width && texture.Height) {
                    if (npc.NPC.width === undefined) npc.NPC.width = texture.Width;
                    if (npc.NPC.height === undefined) npc.NPC.height = texture.Height / frameCounts[type];
                }
            }

            if (npc.NPC.townNPC && npc.NPC.housingCategory == null) {
                npc.NPC.housingCategory = 0;
            }

            if (!base || npc.PostDraw !== base.PostDraw) this.HasPostDraw.add(type);
        }
    }

    static AddToMenu(npc) {
        if (npc.MenuCategories.length > 0) {
            npc.MenuCategories = [...new Set(npc.MenuCategories)];
            for (let i = 0; i < npc.MenuCategories.length; i++) {
                const category = npc.MenuCategories[i];
                if (this.TL_Categories.includes(category)) {
                    tl.cheatMenu.addNpcToCategory(category, npc.Type);
                } else {
                    if (!this.MenuCategories[category]) {
                        const texture = `Textures/Icons/${category}.png`;
                        if (tl.file.exists(texture)) {
                            this.MenuCategories[category] = tl.cheatMenu.addNpcCategory(category, texture);
                        }
                    }
                    if (this.MenuCategories[category]) {
                        tl.cheatMenu.addNpcToCategory(this.MenuCategories[category], npc.Type);
                    }
                }
            }
        }
    }

    static SetupContent() {
        this._initGlobalDispatch();
        this.LoadNPCs();
        ModLoader.ModData.NPCCount += this.Count;

        const npcs = this.NPCs;
        for (let i = 0; i < npcs.length; i++) {
            npcs[i].SetupContent();
        }
    }

    static PostSetupContent() {
        this.NPCCount = this.MAX_VANILLA_ID + ModLoader.ModData.NPCCount;
        const killTarget = Math.max(NPCLoader.NPCCount, Terraria.NPC.killCount.length);
        if (Terraria.NPC.killCount.length < killTarget) {
            Terraria.NPC.killCount = Terraria.NPC.killCount.cloneResized(killTarget);
        }

        const npcs = this.NPCs;
        for (let i = 0; i < npcs.length; i++) {
            const npc = npcs[i];
            npc.ModifyNPCLoot(new NPCLoot(npc.NPC.netID, Terraria.Main.ItemDropsDB));

            if (!npc.hideFromBestiary) {
                let bestiaryEntry = null;
                if (npc.NPC.townNPC) {
                    bestiaryEntry = Terraria.GameContent.Bestiary.BestiaryEntry.TownNPC(npc.Type);
                } else if (Terraria.ID.NPCID.Sets.CountsAsCritter[npc.Type]) {
                    bestiaryEntry = Terraria.GameContent.Bestiary.BestiaryEntry.Critter(npc.Type);
                } else {
                    bestiaryEntry = Terraria.GameContent.Bestiary.BestiaryEntry.Enemy(npc.Type);
                }

                npc.SetBestiary(Terraria.Main.BestiaryDB, bestiaryEntry);

                Terraria.Main.BestiaryDB['BestiaryEntry Register(BestiaryEntry entry)'](bestiaryEntry);
                Terraria.Main.BestiaryDB.ExtractDropsForNPC(Terraria.Main.ItemDropsDB, npc.Type);

                if (npc.NPC.townNPC) this.TownNPCs.push(npc);
            }

            npc.PostSetupContent();
        }

        Terraria.ID.ContentSamples['void CreateBestiarySortingIds(BestiaryDatabase database)'](Terraria.Main.BestiaryDB);

        const loots = GlobalLoot.Loots;
        for (let i = 0; i < loots.length; i++) {
            const gL = new loots[i](Terraria.Main.ItemDropsDB, Terraria.Main.BestiaryDB);
            gL.ModifyGlobalLoot();
        }
    }

    static SetupTextures(npc) {
        if (!npc.Texture?.startsWith('Textures/')) {
            npc.Texture = 'Textures/' + npc.Texture;
        }

        // Main NPC Texture
        const npcTexture = new ModTexture(npc.Texture);
        if (npcTexture?.exists) {
            Terraria.GameContent.TextureAssets.Npc[npc.Type] = npcTexture.asset.asset;
        }

        // Boss Head
        const bossHeadTexture = new ModTexture(npc.Texture + '_Head_Boss');
        if (bossHeadTexture?.exists) {
            const nextBossHead = Terraria.GameContent.TextureAssets.NpcHeadBoss.length;
            resizeArrayProperty(Terraria.GameContent.TextureAssets, 'NpcHeadBoss', nextBossHead + 1, bossHeadTexture.asset.asset);
            Terraria.ID.NPCID.Sets.BossHeadTextures[npc.Type] = nextBossHead;
        }

        // Town NPC Head
        const npcHeadTexture = new ModTexture(npc.Texture + '_Head');
        if (npcHeadTexture?.exists) {
            const nextHead = Terraria.GameContent.TextureAssets.NpcHead.length;
            resizeArrayProperty(Terraria.GameContent.TextureAssets, 'NpcHead', nextHead + 1, npcHeadTexture.asset.asset);
            resizeArrayProperty(Terraria.ID.NPCHeadID.Sets, 'CannotBeDrawnInHousingUI', nextHead + 1, false);
            resizeArrayProperty(Terraria.ID.NPCHeadID.Sets, 'HeadListOrder', nextHead + 1, nextHead);
            this.TypeToNPCHead[npc.Type] = nextHead;
            this.NPCHeadToType[nextHead] = npc.Type;
        }

        // Town NPC Portrait
        const basicPortraitTexture = new ModTexture(npc.Texture + '_Portrait');
        if (basicPortraitTexture?.exists) {
            const basicPortrait = Terraria.ID.NPCID.Sets.BasicPortrait('Images/TownNPCs/Portraits/Portrait_Guide');
            basicPortrait._image = basicPortraitTexture.asset.asset;
            const npcPortraitProvider = Terraria.ID.NPCID.Sets.PrioritizedPortrait();
            Terraria.ID.NPCID.Sets.NPCPortraits.Add(npc.Type, npcPortraitProvider.Default(basicPortrait));
        }
    }

    static OnSpawn(npc) {
        if (this.ModTypes.has(npc.type)) {
            this.NPCs[this.TypeToIndex[npc.type]]?.OnSpawn(npc);
        }
        const gn = this._gOnSpawn;
        for (let i = 0; i < gn.length; i++) gn[i].OnSpawn(npc);
    }

    static PreAI(npc) {
        const gn = this._gPreAI;
        for (let i = 0; i < gn.length; i++) {
            if (gn[i].PreAI(npc) === false) return false;
        }
        return true;
    }

    static AI(npc) {
        this.NPCs[this.TypeToIndex[npc.type]]?.AI(npc);
    }

    static PostAI(npc) {
        const gn = this._gPostAI;
        for (let i = 0; i < gn.length; i++) gn[i].PostAI(npc);
    }

    static PreDraw(npc, spriteBatch, screenPos) {
        return this.NPCs[this.TypeToIndex[npc.type]]?.PreDraw(npc, spriteBatch, screenPos) ?? true;
    }

    static PostDraw(npc, spriteBatch, screenPos) {
        if (this.HasPostDraw.has(npc.type)) {
            this.NPCs[this.TypeToIndex[npc.type]]?.PostDraw(npc, spriteBatch, screenPos);
        }
    }

    static FindFrame(npc, frameHeight) {
        this.NPCs[this.TypeToIndex[npc.type]]?.FindFrame(npc, frameHeight);
    }

    static NPCHeadSlot(type) {
        if (this.ModTypes.has(type)) {
            return this.NPCs[this.TypeToIndex[type]]?.NPCHeadSlot() ?? -1;
        }
        return undefined;
    }

    static CheckDead(npc) {
        if (this.ModTypes.has(npc.type)) {
            if ((this.NPCs[this.TypeToIndex[npc.type]]?.CheckDead(npc) ?? true) === false) return false;
        }
        const gn = this._gCheckDead;
        for (let i = 0; i < gn.length; i++) {
            if (gn[i].CheckDead(npc) === false) return false;
        }
        return true;
    }

    static PreKill(npc) {
        const gn = this._gPreKill;
        for (let i = 0; i < gn.length; i++) {
            if (gn[i].PreKill(npc) === false) return false;
        }
        return true;
    }

    static OnKill(npc) {
        if (this.ModTypes.has(npc.type)) {
            this.NPCs[this.TypeToIndex[npc.type]]?.OnKill(npc);
        }
        const gn = this._gOnKill;
        for (let i = 0; i < gn.length; i++) gn[i].OnKill(npc);
    }

    static HitEffect(npc, hitDirection, damage) {
        if (this.ModTypes.has(npc.type)) {
            this.NPCs[this.TypeToIndex[npc.type]]?.HitEffect(npc, hitDirection, damage);
        }
        const gn = this._gHitEffect;
        for (let i = 0; i < gn.length; i++) gn[i].HitEffect(npc, hitDirection, damage);
    }

    static CanBeCaughtBy(npc, player, item) {
        const gn = this._gCanBeCaughtBy;
        for (let i = 0; i < gn.length; i++) {
            if (gn[i].CanBeCaughtBy(npc, player, item) === false) return false;
        }
        return true;
    }

    static OnHitByPlayer(npc, player, item, damageDone, knockBack, crit) {
        const gn = this._gOnHitByPlayer;
        for (let i = 0; i < gn.length; i++) gn[i].OnHitByPlayer(npc, player, item, damageDone, knockBack, crit);
    }

    static OnHitByProjectile(npc, projectile) {
        const gn = this._gOnHitByProjectile;
        for (let i = 0; i < gn.length; i++) gn[i].OnHitByProjectile(npc, projectile);
    }

    static GetNewNPCName(type) {
        const list = this.NPCs[this.TypeToIndex[type]]?.SetNPCNameList();
        if (!list || list.length === 0) return null;
        return list[Math.floor(Math.random() * list.length)];
    }

    static GetChat(npc) {
        const value = this.NPCs[this.TypeToIndex[npc.type]]?.GetChat(npc) ?? '';
        if (value.length > 0) {
            Terraria.Recipe.FindRecipes(false);
            return value;
        }
        return null;
    }

    static CanGoToStatue(npc, toKingStatue) {
        if (this.ModTypes.has(npc.type)) {
            return this.NPCs[this.TypeToIndex[npc.type]]?.CanGoToStatue(npc, toKingStatue);
        }
        return null;
    }

    static SetChatButtons(npc, player, button1, button2) {
        this.NPCs[this.TypeToIndex[npc.type]]?.SetChatButtons(npc, player, button1, button2);
    }

    static Option1Clicked(npc, player, cost) {
        this.NPCs[this.TypeToIndex[npc.type]]?.Option1Clicked(npc, player, cost);
    }

    static Option2Clicked(npc, player) {
        this.NPCs[this.TypeToIndex[npc.type]]?.Option2Clicked(npc, player);
    }

    static OpenShop(npc, player, shopIndexOrName) {
        const flag1 = this.isModType(npc.type);
        if (!flag1 && npc.type >= this.MAX_VANILLA_ID) return;

        const shopIndex = (typeof shopIndexOrName === 'string'
            ? NPCShop.GetShopByName(shopIndexOrName) : shopIndexOrName) ?? 99;

        Terraria.Main.playerInventory = true;
        Terraria.Main.npcChatText = '';
        Terraria.Main.npcShop = shopIndex;
        GUIInstance.Active.GUIPageIcons.OpenUI(GUIPageIcons.Category.Inventory, GUIPageIcons.Category.Shop);

        const shop = new NPCShop(shopIndex);
        if (flag1) {
            this.NPCs[this.TypeToIndex[npc.type]].SetupShop(npc, player, shop);
        }
    }

    static SetupShop(npc, player, type) {
        const gn = this._gSetupShop;
        if (gn.length === 0) return;
        const shop = new NPCShop(type);
        for (let i = 0; i < gn.length; i++) gn[i].SetupShop(npc, player, shop);
    }
}