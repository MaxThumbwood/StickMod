import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Hardmode ore stick: 12 Mythril Bars at a Mythril / Orichalcum Anvil.
export class MythrilStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'MythrilStickProjectile';
    StickDamage = 34;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 4;
        this.Item.value = Terraria.Item.sellPrice(0, 2, 7, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.MythrilBar, 12)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
