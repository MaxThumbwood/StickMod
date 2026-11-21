import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Plantera stick: Crafted from Spectre Bars and Ectoplasm.
export class SpectreStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'SpectreStickProjectile';
    StickDamage = 64;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 7, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.SpectreBar, 16)
            .AddIngredient(Terraria.ID.ItemID.Ectoplasm, 6)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
