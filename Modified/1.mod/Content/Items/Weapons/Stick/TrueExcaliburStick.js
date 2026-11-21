import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Like the original True Excalibur: Caliburn Stick + 24 Chlorophyte Bars.
export class TrueExcaliburStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TrueExcaliburStickProjectile';
    StickDamage = 50;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 8;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('ExcaliburStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.ChlorophyteBar, 24)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
