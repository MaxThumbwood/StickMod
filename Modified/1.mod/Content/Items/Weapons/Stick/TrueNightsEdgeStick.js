import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Like the original True Night's Edge: Night's Edge stick + 20 Souls of Fright, Might and Sight.
export class TrueNightsEdgeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TrueNightsEdgeStickProjectile';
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
            .AddIngredient(ModItem.getTypeByName('NightsEdgeStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.SoulofFright, 20)
            .AddIngredient(Terraria.ID.ItemID.SoulofMight, 20)
            .AddIngredient(Terraria.ID.ItemID.SoulofSight, 20)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
