import { Terraria } from './../ModImports.js';
import { ModLoader } from './../Core/ModLoader.js';
import { ModTexture } from './../ModTexture.js';
import { ModLocalization } from './../ModLocalization.js';

function ensureArraySize(holder, prop, size) {
    const arr = holder[prop];
    if (arr.length < size) {
        const resized = arr.cloneResized(size);
        holder[prop] = resized;
        return resized;
    }
    return arr;
}

export class ItemLoader {
    static Items = [];
    static MAX_VANILLA_ID = Terraria.ID.ItemID.Count;
    static Count = 0;
    static TypeOffset = 0;
    static ModTypes = new Set();
    static IndexByName = {};
    static TypeToIndex = {};
    static ItemCount = this.MAX_VANILLA_ID + this.Count;
    static MenuCategories = {};
    static TL_Categories = tl.cheatMenu.getItemCategories();

    // Precomputed override capability sets for O(1) hot-path dispatch
    static BaseProto = null;
    static HasHoldItem = new Set();
    static HasCanUseItem = new Set();
    static HasUseItem = new Set();
    static HasUpdateAccessory = new Set();

    static isModItem(item) { return this.isModType(item.type); }
    static isModType(type) { return this.ModTypes.has(type); }
    static getByName(name) { return this.Items[this.IndexByName[name]]; }
    static getTypeByName(name) { return this.getByName(name)?.Type; }
    static getModItem(type) {
        if (this.ModTypes.has(type)) {
            return this.Items[this.TypeToIndex[type]];
        }
        return undefined;
    }
    static register(item) {
        const next = ItemLoader.Items.length;
        ItemLoader.Items.push(item);
        this.IndexByName[item.constructor.name] = next;
    }

    static LoadItems() {
        const items = this.Items;
        const len = items.length;
        if (len === 0) return;

        this.TypeOffset = ModLoader.ModData.ItemCount ?? 0;

        // Pass 1: register all item IDs with native engine and find final array size
        let maxType = this.MAX_VANILLA_ID;
        for (let i = 0; i < len; i++) {
            const item = items[i];
            this.Count++;
            item.Item = {};
            item.Type = item.Item.type = tl.item.registerNew(item.constructor.name);
            this.ModTypes.add(item.Type);
            this.TypeToIndex[item.Type] = i;
            if (item.Type > maxType) maxType = item.Type;
        }

        const finalSize = maxType + 1;

        // Pass 2: resize all native C# arrays ONCE instead of once per item
        const itemNameCache = ensureArraySize(Terraria.Lang, '_itemNameCache', finalSize);
        const itemTooltipCache = ensureArraySize(Terraria.Lang, '_itemTooltipCache', finalSize);

        const sets = Terraria.ID.ItemID.Sets;
        const setDefaults = [
            ['ToolTipDamageMultiplier', 1],
            ['BonusMeleeSpeedMultiplier', 1],
            ['CanGetPrefixes', true],
            ['ExtractinatorMode', -1],
            ['KillsToBanner', null],
            ['UsesCursedByPlanteraTooltip', false],
            ['ShimmerCountsAsItemForDecraft', -1],
            ['ShimmerCountsAsItem', -1],
            ['SortingPriorityMiscAcorns', -1],
            ['SortingPriorityMiscGems', -1],
            ['SortingPriorityMiscHerbsAndSeeds', -1],
            ['SortingPriorityMiscBossBags', -1],
            ['SortingPriorityToolsInstruments', -1],
            ['SortingPriorityToolsFishing', -1],
            ['SortingPriorityToolsGolf', -1],
            ['SortingPriorityToolsKites', -1],
            ['SortingPriorityToolsKeys', -1],
            ['SortingPriorityToolsMisc', -1],
            ['SortingPriorityWeaponsRanged', -1],
            ['SortingPriorityPotionsBuffs', -1],
            ['SortingPriorityPotionsDyeMaterial', -1],
            ['SortingPriorityMiscImportants', -1],
            ['SortingPriorityWiring', -1],
            ['SortingPriorityMaterials', -1],
            ['SortingPriorityExtractibles', -1],
            ['SortingPriorityRopes', -1],
            ['SortingPriorityPainting', -1],
            ['SortingPriorityTerraforming', -1]
        ];
        const resizedSets = setDefaults.map(([prop, val]) => [ensureArraySize(sets, prop, finalSize), val]);

        const preSets = Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets;
        const preProps = [
            'SwordsHammersAxesPicks',
            'SpearsMacesChainsawsDrillsPunchCannon',
            'GunsBows',
            'Magic',
            'Summon',
            'BoomerangsChakrams',
            'ItemsThatCanHaveLegendary2'
        ];
        const resizedPreSets = preProps.map(prop => ensureArraySize(preSets, prop, finalSize));

        const cachedSpawns = ensureArraySize(Terraria.Item, 'cachedItemSpawnsByType', finalSize);
        ensureArraySize(Terraria.Item, 'staff', finalSize);
        ensureArraySize(Terraria.Item, 'claw', finalSize);

        const setsContaining = ensureArraySize(Terraria.DataStructures.ArmorSetBonuses, 'SetsContaining', finalSize);
        const emptyArmorBonusArr = [].makeGeneric(Terraria.DataStructures.ArmorSetBonus);

        const sortLayerIdx = ensureArraySize(Terraria.UI.ItemSorting, '_layerIndexForItemType', finalSize);
        ensureArraySize(Terraria.GameContent.QuickStacking.matchingItemTypeScratch, 'firstEntryForType', finalSize);

        const tooltipNone = Terraria.UI.ItemTooltip.None;
        const base = this.BaseProto;

        // Pass 3: populate per-item defaults, textures, and capability sets
        for (let i = 0; i < len; i++) {
            const item = items[i];
            const type = item.Type;

            itemNameCache[type] = ModLocalization.getTranslationItemName(type);
            itemTooltipCache[type] = tooltipNone;

            for (let s = 0; s < resizedSets.length; s++) {
                const val = resizedSets[s][1];
                if (val !== null) resizedSets[s][0][type] = val;
            }
            for (let p = 0; p < resizedPreSets.length; p++) {
                resizedPreSets[p][type] = false;
            }
            cachedSpawns[type] = -1;
            setsContaining[type] = emptyArmorBonusArr;
            sortLayerIdx[type] = 52;

            this.SetupTextures(item);

            item.SetDefaults();
            item.SetStaticDefaults();

            const it = item.Item;
            item.MenuCategories.push('ModIcon', 'all');
            if (it.accessory) item.MenuCategories.push('accessory');
            if (it.melee) item.MenuCategories.push('melee');
            if (it.ranged) item.MenuCategories.push('ranged');
            if (it.magic) item.MenuCategories.push('magic');
            if (it.summon || it.sentry) item.MenuCategories.push('summon');
            if (it.consumable && it.shoot > 0 && !it.ammo) item.MenuCategories.push('thrown');
            if (it.expert || it.expertOnly) item.MenuCategories.push('expert');

            if (it.accessory || it.melee || it.ranged || it.magic || it.summon || it.sentry) {
                it.reforge = true;
                if (!it.melee) it.noMelee = it.noMelee ?? true;
            }

            if (it.width === undefined || it.height === undefined) {
                const itemTexture = Terraria.GameContent.TextureAssets.Item[type].Value;
                if (it.width === undefined) it.width = itemTexture.Width;
                if (it.height === undefined) it.height = itemTexture.Height;
            }

            if (!base || item.HoldItem !== base.HoldItem) this.HasHoldItem.add(type);
            if (!base || item.CanUseItem !== base.CanUseItem) this.HasCanUseItem.add(type);
            if (!base || item.UseItem !== base.UseItem) this.HasUseItem.add(type);
            if (!base || item.UpdateAccessory !== base.UpdateAccessory) this.HasUpdateAccessory.add(type);
        }
    }

    // Automatic creation and addition to TL menus
    static AddToMenu(item) {
        if (item.MenuCategories.length > 0) {
            item.MenuCategories = [...new Set(item.MenuCategories)];
            for (let i = 0; i < item.MenuCategories.length; i++) {
                const category = item.MenuCategories[i];
                if (this.TL_Categories.includes(category)) {
                    tl.cheatMenu.addItemToCategory(category, item.Type);
                } else {
                    if (!this.MenuCategories[category]) {
                        const texture = `Textures/Icons/${category}.png`;
                        if (tl.file.exists(texture)) {
                            this.MenuCategories[category] = tl.cheatMenu.addItemCategory(category, texture);
                        }
                    }
                    if (this.MenuCategories[category]) {
                        tl.cheatMenu.addItemToCategory(this.MenuCategories[category], item.Type);
                    }
                }
            }
        }
    }

    static SetupContent() {
        this.LoadItems();
        ModLoader.ModData.ItemCount += this.Count;

        const items = this.Items;
        for (let i = 0; i < items.length; i++) {
            items[i].SetupContent();
        }
    }

    static PostSetupContent() {
        this.ItemCount = this.MAX_VANILLA_ID + ModLoader.ModData.ItemCount;
        const items = this.Items;
        for (let i = 0; i < items.length; i++) {
            items[i].PostSetupContent();
        }
    }

    static SetupTextures(item) {
        if (!item.Texture?.startsWith('Textures/')) {
            item.Texture = 'Textures/' + item.Texture;
        }

        const itemTexture = new ModTexture(item.Texture, item.horizontalFrames, item.frameCount, item.ticksPerFrame);
        if (itemTexture?.exists) {
            Terraria.GameContent.TextureAssets.Item[item.Type] = itemTexture.asset.asset;
        }
    }

    static GeneralPrefix(item) { return item.damage > 0 && item.ammo === 0 && !item.accessory; }
    static MeleePrefix(item) { return this.GeneralPrefix(item) && ((item.melee && !item.noUseGraphic) || Terraria.ID.ProjectileID.Sets.IsAWhip[item.shoot] || Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.SwordsHammersAxesPicks[item.type]); }
    static WeaponPrefix(item) { return this.GeneralPrefix(item) && ((item.melee && item.noUseGraphic) || Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.SpearsMacesChainsawsDrillsPunchCannon[item.type]); }
    static RangedPrefix(item) { return this.GeneralPrefix(item) && ((item.ranged && item.shoot > 0) || Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.GunsBows[item.type]); }
    static MagicPrefix(item) { return this.GeneralPrefix(item) && (item.magic || Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.Magic[item.type]); }
    static SummonPrefix(item) { return this.GeneralPrefix(item) && (((item.summon || item.sentry) && item.shoot > 0) || Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.Summon[item.type]); }

    static CanUseItem(item, player) {
        return this.getModItem(item.type)?.CanUseItem(item, player) ?? true;
    }

    static ConsumeItem(item, player) {
        if (this.isModType(item.type)) {
            return this.getModItem(item.type)?.ConsumeItem(item, player) ?? item.consumable;
        }
        return false;
    }

    static HoldItem(item, player) {
        this.getModItem(item.type)?.HoldItem(item, player);
    }

    static UseItem(item, player) {
        return this.getModItem(item.type)?.UseItem(item, player) ?? true;
    }

    static UpdateAccessory(item, player, vanity, hideVisual) {
        this.getModItem(item.type)?.UpdateAccessory(item, player, vanity, hideVisual);
    }
}