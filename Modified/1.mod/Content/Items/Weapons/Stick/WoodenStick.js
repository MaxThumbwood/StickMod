import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class WoodenStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'WoodenStickProjectile';
    StickDamage = 8;   // fallback - the real value is read from the projectile
    StickKnockback = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 0;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 0, 20);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddRecipeGroup('Wood')
            .AddIngredient(Terraria.ID.ItemID.Wood, 16)
            .AddTile(Terraria.ID.TileID.WorkBenches)
            .Register();
    }
}
