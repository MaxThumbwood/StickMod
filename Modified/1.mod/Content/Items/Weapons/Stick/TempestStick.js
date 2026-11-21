import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Golem stick: Sirocco + Permafrost + Maelstrom Sticks fused with Beetle Husks.
export class TempestStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TempestStickProjectile';
    StickDamage = 88;   // fallback - the real value is read from the projectile
    StickKnockback = 5.5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 15, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('SiroccoStick'), 1)
            .AddIngredient(ModItem.getTypeByName('PermafrostStick'), 1)
            .AddIngredient(ModItem.getTypeByName('FishronStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.BeetleHusk, 10)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
