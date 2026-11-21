import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Hardmode stick: the Excalibur of sticks.
export class ExcaliburStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'ExcaliburStickProjectile';
    StickDamage = 50;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 5;
        this.Item.value = Terraria.Item.sellPrice(0, 4, 60, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.HallowedBar, 12)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
