import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Hardmode ore stick: 12 Cobalt Bars at an Anvil.
export class CobaltStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'CobaltStickProjectile';
    StickDamage = 30;   // fallback - the real value is read from the projectile
    StickKnockback = 4.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 4;
        this.Item.value = Terraria.Item.sellPrice(0, 1, 38, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.CobaltBar, 12)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
