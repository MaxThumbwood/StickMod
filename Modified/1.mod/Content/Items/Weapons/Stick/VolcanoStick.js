import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class VolcanoStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'VolcanoStickProjectile';
    StickDamage = 49;   // fallback - the real value is read from the projectile
    StickKnockback = 7.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 3;
        this.Item.value = Terraria.Item.sellPrice(0, 1, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('MetalStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.HellstoneBar, 20)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
