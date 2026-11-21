import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class NightsEdgeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'NightsEdgeStickProjectile';
    StickDamage = 40;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 3;
        this.Item.value = Terraria.Item.sellPrice(0, 4, 0, 0);
    }

    // Like the vanilla Night's Edge: evil stick + jungle stick + dungeon stick + hell stick, at a Demon / Crimson Altar
    AddRecipes() {
        for (const evil of ['CorruptionStick', 'CrimsonStick']) {
            this.CreateRecipe(1)
                .AddIngredient(ModItem.getTypeByName(evil), 1)
                .AddIngredient(ModItem.getTypeByName('GrassStick'), 1)
                .AddIngredient(ModItem.getTypeByName('FemurStick'), 1)
                .AddIngredient(ModItem.getTypeByName('VolcanoStick'), 1)
                .AddTile(Terraria.ID.TileID.DemonAltar)
                .Register();
        }
    }
}
