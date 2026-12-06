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

export class BuffLoader {
    static Buffs = [];
    static MAX_VANILLA_ID = Terraria.ID.BuffID.Count;
    static Count = 0;
    static TypeOffset = 0;
    static ModTypes = new Set();
    static IndexByName = {};
    static TypeToIndex = {};
    static BuffCount = this.MAX_VANILLA_ID + this.Count;
    static MinBuffID = 0;
    static MaxBuffID = 0;
    static MenuCategories = {};
    static TL_Categories = tl.cheatMenu.getBuffCategories();

    static isModBuff(buff) { return this.isModType(buff.type); }
    static isModType(type) { return this.ModTypes.has(type); }
    static getByName(name) { return this.Buffs[this.IndexByName[name]]; }
    static getTypeByName(name) { return this.getByName(name)?.Type; }
    static getModBuff(type) {
        if (this.ModTypes.has(type)) {
            return this.Buffs[this.TypeToIndex[type]];
        }
        return undefined;
    }
    static register(buff) {
        const next = BuffLoader.Buffs.length;
        BuffLoader.Buffs.push(buff);
        this.IndexByName[buff.constructor.name] = next;
    }

    static LoadBuffs() {
        const buffs = this.Buffs;
        const len = buffs.length;
        if (len === 0) return;

        this.TypeOffset = ModLoader.ModData.BuffCount ?? 0;

        // Pass 1: assign IDs
        let maxType = this.MAX_VANILLA_ID;
        for (let i = 0; i < len; i++) {
            const buff = buffs[i];
            this.Count++;
            buff.Buff = {};
            const nextBuff = this.MAX_VANILLA_ID + this.Count + this.TypeOffset;
            buff.Type = buff.Buff.type = nextBuff - 1;
            this.ModTypes.add(buff.Type);
            this.TypeToIndex[buff.Type] = i;
            if (buff.Type > maxType) maxType = buff.Type;
        }

        const finalSize = maxType + 1;

        // Pass 2: resize all native C# arrays ONCE
        const sets = Terraria.ID.BuffID.Sets;
        const setSpecs = [
            ['IsWellFed', false],
            ['SortingPriorityFoodBuffs', 0],
            ['IsFedState', false],
            ['IsAnNPCWhipDebuff', false],
            ['TimeLeftDoesNotDecrease', false],
            ['CanBeRemovedByNetMessage', false],
            ['IsAFlaskBuff', false],
            ['BuffTimeIsExtendedWithGameDifficulty', false],
            ['BuffTimeIsExtendedByDeadCellsPotionStationBuff', false],
            ['NurseCannotRemoveDebuff', false],
            ['AddBuffTimeAdditivelyToCap', 0],
            ['MountType', -1]
        ];
        const resizedSets = setSpecs.map(([prop, val]) => [ensureArraySize(sets, prop, finalSize), val]);

        const mainSpecs = [
            ['pvpBuff', false],
            ['persistentBuff', false],
            ['vanityPet', false],
            ['lightPet', false],
            ['meleeBuff', false],
            ['debuff', false],
            ['buffNoSave', false],
            ['buffNoTimeDisplay', false],
            ['buffDoubleApply', false],
            ['buffAlpha', 0]
        ];
        const resizedMain = mainSpecs.map(([prop, val]) => [ensureArraySize(Terraria.Main, prop, finalSize), val]);

        const nameCache = ensureArraySize(Terraria.Lang, '_buffNameCache', finalSize);
        const descCache = ensureArraySize(Terraria.Lang, '_buffDescriptionCache', finalSize);
        const texBuff = ensureArraySize(Terraria.GameContent.TextureAssets, 'Buff', finalSize);
        const emptyText = ModLocalization.empty();

        // Pass 3: initialize each buff
        for (let i = 0; i < len; i++) {
            const buff = buffs[i];
            const type = buff.Type;

            for (let s = 0; s < resizedSets.length; s++) resizedSets[s][0][type] = resizedSets[s][1];
            for (let m = 0; m < resizedMain.length; m++) resizedMain[m][0][type] = resizedMain[m][1];
            nameCache[type] = emptyText;
            descCache[type] = emptyText;

            const buffTexture = new ModTexture('Textures/' + buff.Texture);
            if (buffTexture?.exists) {
                texBuff[type] = buffTexture.asset.asset;
            }

            buff.SetDefaults();
            buff.SetStaticDefaults();

            buff.MenuCategories.push('ModIcon', 'all', Terraria.Main.debuff[type] ? 'debuff' : 'buff');
            if (Terraria.Main.meleeBuff[type]) buff.MenuCategories.push('weaponBuff');
        }
    }

    static AddToMenu(buff) {
        if (buff.MenuCategories.length > 0) {
            buff.MenuCategories = [...new Set(buff.MenuCategories)];
            for (let i = 0; i < buff.MenuCategories.length; i++) {
                const category = buff.MenuCategories[i];
                if (this.TL_Categories.includes(category)) {
                    tl.cheatMenu.addBuffToCategory(category, buff.Type);
                } else {
                    if (!this.MenuCategories[category]) {
                        const texture = `Textures/Icons/${category}.png`;
                        if (tl.file.exists(texture)) {
                            this.MenuCategories[category] = tl.cheatMenu.addBuffCategory(category, texture);
                        }
                    }
                    if (this.MenuCategories[category]) {
                        tl.cheatMenu.addBuffToCategory(this.MenuCategories[category], buff.Type);
                    }
                }
            }
        }
    }

    static SetupContent() {
        this.LoadBuffs();
        const buffs = this.Buffs;
        for (let i = 0; i < buffs.length; i++) {
            buffs[i].SetupContent();
        }
    }

    static PostSetupContent() {
        this.BuffCount = this.MAX_VANILLA_ID + ModLoader.ModData.BuffCount;
        if (this.ModTypes.size > 0) {
            this.MinBuffID = Math.min(...this.ModTypes);
            this.MaxBuffID = Math.max(...this.ModTypes);
        }

        const buffs = this.Buffs;
        for (let i = 0; i < buffs.length; i++) {
            buffs[i].PostSetupContent();
        }
    }
}