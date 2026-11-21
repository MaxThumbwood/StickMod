import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Golem stick: Rocket IIIs + Nanites + Shroomite Bars + Beetle Husks.
export class RocketStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'RocketStickProjectile';
    StickDamage = 85;   // fallback - the real value is read from the projectile
    StickKnockback = 7;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.RocketIII, 50)
            .AddIngredient(Terraria.ID.ItemID.Nanites, 20)
            .AddIngredient(Terraria.ID.ItemID.ShroomiteBar, 10)
            .AddIngredient(Terraria.ID.ItemID.BeetleHusk, 8)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
