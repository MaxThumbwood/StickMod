import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class CorruptionStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'CorruptionStickProjectile';
    StickDamage = 15;   // fallback - the real value is read from the projectile
    StickKnockback = 4;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 2;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 80, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('MetalStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.DemoniteBar, 10)
            .AddIngredient(Terraria.ID.ItemID.ShadowScale, 5)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
