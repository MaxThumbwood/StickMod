import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

const { ItemID, TileID } = Terraria.ID;

// Legendary (reference) sticks - turn 32. Optional, out-of-progression weapons based on famous weapons.
// [class name, rarity, sell value (gold), crit, recipes: [[tile, [ingredient, count]...]...]]
// ingredient: a vanilla ItemID name or 'mod:ClassName'.
const ROWS = [
    ['MoonStick', 2, 1, 8, []], // guaranteed drop from Sailor Moon
    ['ElderWandStick', 3, 2, 10, []],
    ['ClimaTactStick', 5, 5, 6, []],
    ['PowerPoleStick', 5, 6, 6, []], // dropped by Kid Goku, never crafted
    ['MonkeyKingStaff', 10, 15, 8, [['MythrilAnvil', ['HallowedBar', 18], ['SoulofMight', 8]]]], // temporary prototype recipe
];

class LegendaryStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
        this.StickProjectileName = this.constructor.name + 'Projectile';
    }
    StickDamage = 20; StickKnockback = 4;
    Rare = 2; Gold = 1; Recipes = [];
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        if (this.constructor.name === 'MoonStick' || this.constructor.name === 'ElderWandStick') {
            this.Item.melee = false;
            this.Item.magic = true;
            this.Item.mana = 8; // Terraria charges mana on each new cast
        }
        this.Item.rare = this.Rare;
        this.Item.value = Terraria.Item.sellPrice(0, this.Gold, 0, 0);
    }
    AddRecipes() {
        for (const [tile, ...ings] of this.Recipes) {
            try {
                let r = this.CreateRecipe(1);
                for (const [name, n] of ings) {
                    const t = name.startsWith('mod:') ? ModItem.getTypeByName(name.slice(4)) : ItemID[name];
                    r = r.AddIngredient(t, n);
                }
                r.AddTile(TileID[tile]).Register();
            } catch (e) { tl.log('[Stick] recipe ' + this.constructor.name + ' failed: ' + e); }
        }
    }
}

export const LEGENDARY_STICKS = ROWS.map(([name, rare, gold, crit, recipes]) =>
    ({ [name]: class extends LegendaryStick { Rare = rare; Gold = gold; StickCrit = crit; Recipes = recipes; } })[name]);
