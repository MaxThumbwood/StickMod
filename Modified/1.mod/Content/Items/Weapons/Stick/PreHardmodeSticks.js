import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

const { ItemID, TileID } = Terraria.ID;

// Early-game sticks (turn 27; the gem sticks became Phaseblade Sticks in turn 29 - PhasebladeSticks.js). [class name, rarity, sell value (silver), crit, recipe]
// recipe: null = not craftable (see StickLoot: crates / Goodie Bag), else [tile, [ingredient, count]...]
// ingredient: a vanilla ItemID name or 'mod:ClassName'.
export const PREHM_STICK_ROWS = [
    ['CopperStick', 0, 10, 4, ['Anvils', ['mod:WoodenStick', 1], ['CopperBar', 10]]],
    ['TinStick', 0, 10, 4, ['Anvils', ['mod:WoodenStick', 1], ['TinBar', 10]]],
    ['SilverStick', 1, 20, 8, ['Anvils', ['mod:WoodenStick', 1], ['SilverBar', 10]]],
    ['TungstenStick', 1, 20, 4, ['Anvils', ['mod:WoodenStick', 1], ['TungstenBar', 10]]],
    ['GoldStick', 1, 30, 5, ['Anvils', ['mod:WoodenStick', 1], ['GoldBar', 10]]],
    ['PlatinumStick', 1, 30, 10, ['Anvils', ['mod:WoodenStick', 1], ['PlatinumBar', 10]]],
    ['CoralStick', 1, 25, 4, ['Anvils', ['mod:WoodenStick', 1], ['Coral', 8], ['Seashell', 3], ['Starfish', 3]]],
    ['BobberStick', 2, 50, 4, null],
    ['CandyCornStick', 2, 50, 6, null],
    ['JackStick', 2, 50, 6, null],
];

class PreHardmodeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
        this.StickProjectileName = this.constructor.name + 'Projectile';
    }
    StickDamage = 20; StickKnockback = 4;
    Rare = 0; Silver = 10; Recipe = null;
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = this.Rare;
        this.Item.value = Terraria.Item.sellPrice(0, 0, this.Silver, 0);
    }
    AddRecipes() {
        if (!this.Recipe) return;
        try {
            const [tile, ...ings] = this.Recipe;
            let r = this.CreateRecipe(1);
            for (const [name, n] of ings) {
                const t = name.startsWith('mod:') ? ModItem.getTypeByName(name.slice(4)) : ItemID[name];
                r = r.AddIngredient(t, n);
            }
            r.AddTile(TileID[tile]).Register();
        } catch (e) { tl.log('[Stick] recipe ' + this.constructor.name + ' failed: ' + e); }
    }
}

export const PREHM_STICKS = PREHM_STICK_ROWS.map(([name, rare, silver, crit, recipe]) =>
    ({ [name]: class extends PreHardmodeStick { Rare = rare; Silver = silver; StickCrit = crit; Recipe = recipe; } })[name]);
