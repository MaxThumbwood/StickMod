import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-mech stick: a living chlorophyte stave.
export class ChlorophyteStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'ChlorophyteStickProjectile';
    StickDamage = 50;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 7;
        this.Item.value = Terraria.Item.sellPrice(0, 5, 52, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.ChlorophyteBar, 12)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
