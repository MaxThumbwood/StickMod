import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Golem stick: Lihzahrd Bricks + a Power Cell + Beetle Husks at the Lihzahrd Furnace.
export class TrapwardenStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TrapwardenStickProjectile';
    StickDamage = 82;   // fallback - the real value is read from the projectile
    StickKnockback = 7;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 9, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.LihzahrdBrick, 40)
            .AddIngredient(Terraria.ID.ItemID.LihzahrdPowerCell, 1)
            .AddIngredient(Terraria.ID.ItemID.BeetleHusk, 4)
            .AddTile(Terraria.ID.TileID.LihzahrdFurnace)
            .Register();
    }
}
