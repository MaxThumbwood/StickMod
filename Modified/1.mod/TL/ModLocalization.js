import { Terraria } from './ModImports.js';
import { ModItem } from './ModItem.js';
import { ModBuff } from './ModBuff.js';
import { ModNPC } from './ModNPC.js';
import { ModProjectile } from './ModProjectile.js';

export class ModLocalization {
    static Translations = {
        ItemName: {},
        ItemTooltip: {},
        ProjectileName: {},
        BuffName: {},
        BuffDescription: {},
        NPCName: {},
        NPCChat: {},
        Bestiary: {},
        TownNPCMood: {}
    };

    static CurrentLanguage = null;

    static get ActiveCultureName() {
        return Terraria.Localization.Language.ActiveCulture?.Name ?? 'en-US';
    }

    static path(key) {
        return `./Localization/${key ?? this.ActiveCultureName}.json`;
    }

    static UpdateTranslations() {
        const activeCultureName = this.ActiveCultureName;
        if (activeCultureName !== this.CurrentLanguage) {
            this.CurrentLanguage = activeCultureName;
            const path = this.path();
            const parse = s => JSON.parse(s.replace(/^\s*\/\/.*$/gm, ''));
            if (tl.file.exists(path)) this.Translations = parse(tl.file.read(path));
            else if (tl.file.exists(this.path('en-US'))) this.Translations = parse(tl.file.read(this.path('en-US')));
            else tl.log(`Failed to load translations: File not found at <${tl.mod.path}/Localization/${activeCultureName}.json>`);
        }
    }

    static Translate(key, update = true, returnKey = true) {
        if (update) this.UpdateTranslations();
        const parts = key.split('.');
        let o = this.Translations;
        for (let i = 0; i < parts.length; i++) {
            if (o && o[parts[i]] !== undefined) o = o[parts[i]];
            else return returnKey ? key : '';
        }
        return o;
    }

    static TryTranslate(key) {
        return this.Translate(key, true, false);
    }

    static getTranslationItemName(type) {
        this.UpdateTranslations();
        const item = ModItem.getModItem(type);
        if (!item) return this.empty();
        const entryName = item.constructor.name;
        item.DisplayName = this.Translations?.ItemName?.[entryName] ?? 'ItemName.' + entryName;
        return this.getTranslation(item.DisplayName);
    }

    static getTranslationItemTooltip(type) {
        this.UpdateTranslations();
        const item = ModItem.getModItem(type);
        const tooltip = Terraria.UI.ItemTooltip.new();
        if (!item) return tooltip;
        const entryName = item.constructor.name;
        const text = this.Translations?.ItemTooltip?.[entryName];
        if (text) {
            tooltip._text = this.getTranslation(text);
        }
        return tooltip;
    }

    static getTranslationProjectileName(type) {
        this.UpdateTranslations();
        const proj = ModProjectile.getModProjectile(type);
        if (!proj) return this.empty();
        const entryName = proj.constructor.name;
        return this.getTranslation(this.Translations?.ProjectileName?.[entryName] ?? 'ProjectileName.' + entryName);
    }

    static getTranslationNPCName(type) {
        this.UpdateTranslations();
        const npc = ModNPC.getModNPC(type);
        if (!npc) return this.empty();
        const entryName = npc.constructor.name;
        npc.DisplayName = this.Translations?.NPCName?.[entryName] ?? 'NPCName.' + entryName;
        return this.getTranslation(npc.DisplayName);
    }

    static getTranslationBuffName(type) {
        this.UpdateTranslations();
        const buff = ModBuff.getModBuff(type);
        if (!buff) return this.empty();
        const entryName = buff.constructor.name;
        buff.DisplayName = this.Translations?.BuffName?.[entryName] ?? 'BuffName.' + entryName;
        return buff.DisplayName;
    }

    static getTranslationBuffDescription(type) {
        this.UpdateTranslations();
        const buff = ModBuff.getModBuff(type);
        if (!buff) return this.empty();
        const entryName = buff.constructor.name;
        buff.Description = this.Translations?.BuffDescription?.[entryName] ?? 'BuffDescription.' + entryName;
        return buff.Description;
    }

    static ToLocalizedText(text) {
        return Terraria.Localization.Language.GetText(text);
    }
    static GetTextValue(key) {
        return this.ToLocalizedText(key).Value;
    }

    static getTranslation(key) {
        return Terraria.Localization.Language.GetText(key);
    }

    static exists(key) {
        return Terraria.Localization.Language['bool Exists(string key)'](key);
    }

    static empty() {
        return Terraria.Localization.LocalizedText.Empty;
    }

    static getLanguageID() {
        return Terraria.Localization.Language.ActiveCulture.CultureInfo.cultureID;
    }
}