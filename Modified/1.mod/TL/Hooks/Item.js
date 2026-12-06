import { Terraria } from './../ModImports.js';
import { ModLocalization } from './../ModLocalization.js';
import { ItemLoader } from './../Loaders/ItemLoader.js';

const MELEE_PREFIXES = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    36, 37, 38, 53, 54, 55, 39, 40, 56, 41, 57, 42, 43,
    44, 45, 46, 47, 48, 49, 50, 51, 59, 60, 61, 81
];
const WEAPON_PREFIXES = [
    36, 37, 38, 53, 54, 55, 39, 40, 56, 41, 57, 59, 60, 61
];
const RANGED_PREFIXES = [
    16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
    58, 36, 37, 38, 53, 54, 55, 39, 40, 56,
    41, 57, 42, 44, 45, 46, 47, 48, 49, 50,
    51, 59, 60, 61, 82
];
const MAGIC_PREFIXES = [
    26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
    52, 36, 37, 38, 53, 54, 55, 39, 40, 56,
    41, 57, 42, 43, 44, 45, 46, 47, 48, 49,
    50, 51, 59, 60, 61, 83
];
const SUMMON_PREFIXES = [
    85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97
];

const rollablePrefixCache = new Map();

export class ItemHooks {
    static initialized = false;

    static HookList = {
        All: (info) => info.hasItems,
        SetDefaults: (info) => info.hasItems,
        RebuildTooltip: (info) => info.hasItems,
        Prefix: (info) => info.hasItems
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.SetDefaults(info)) {
            Terraria.Item['void SetDefaults(int Type, ItemVariant variant)'
            ].hook((original, self, type, variant) => {
                if (!ItemLoader.isModType(type)) {
                    original(self, type, variant);
                    return;
                }
                self.ResetStats(type);
                self.type = type;
                self.material = Terraria.ID.ItemID.Sets.IsAMaterial[type];

                const item = ItemLoader.getModItem(type);
                item?.SetDefaults(self);
                self.RebuildTooltip();
                try {
                    Object.assign(self, item.Item);
                } catch (error) {
                    throw new Error(`SetDefaults failed for item <${item.constructor.name}>, error: ${error}`);
                }
            });
        }

        if (this.HookList.RebuildTooltip(info)) {
            Terraria.Item['void RebuildTooltip()'
            ].hook((original, self) => {
                original(self);
                if (ItemLoader.isModType(self.type)) {
                    self.ToolTip = ModLocalization.getTranslationItemTooltip(self.type);
                }
            });
        }

        if (this.HookList.Prefix(info)) {
            Terraria.Item['int[] GetRollablePrefixes()'
            ].hook((original, self) => {
                const type = self.type;
                if (!ItemLoader.isModType(type)) {
                    return original(self);
                }

                if (rollablePrefixCache.has(type)) {
                    return rollablePrefixCache.get(type);
                }

                if (self.IsAPrefixableAccessory()) {
                    const acc = Terraria.GameContent.Prefixes.PrefixLegacy.Prefixes.PrefixesForAccessories;
                    rollablePrefixCache.set(type, acc);
                    return acc;
                }

                const prefixes = [];
                const modItem = ItemLoader.getModItem(type);
                if (modItem.MeleePrefix(self)) prefixes.push(...MELEE_PREFIXES);
                if (modItem.RangedPrefix(self)) prefixes.push(...RANGED_PREFIXES);
                if (modItem.WeaponPrefix(self)) prefixes.push(...WEAPON_PREFIXES);
                if (modItem.MagicPrefix(self)) prefixes.push(...MAGIC_PREFIXES);
                if (modItem.SummonPrefix(self)) prefixes.push(...SUMMON_PREFIXES);
                if (Terraria.GameContent.Prefixes.PrefixLegacy.ItemSets.ItemsThatCanHaveLegendary2[type]) prefixes.push(84);

                const result = prefixes.length > 0 ? [...new Set(prefixes)].makeGeneric('int') : null;
                rollablePrefixCache.set(type, result);
                return result;
            });
        }

        this.initialized = true;
    }
}