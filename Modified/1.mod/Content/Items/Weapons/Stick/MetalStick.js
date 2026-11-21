import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class MetalStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'MetalStickProjectile';
    StickDamage = 16;   // fallback - the real value is read from the projectile
    StickKnockback = 6.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 1;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 30, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('WoodenStick'), 1)
            .AddRecipeGroup('IronBar')
            .AddIngredient(Terraria.ID.ItemID.IronBar, 8)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
