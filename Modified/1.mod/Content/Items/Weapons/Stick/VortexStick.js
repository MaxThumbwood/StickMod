import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Lunar stick: 18 Vortex Fragments at the Ancient Manipulator.
export class VortexStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'VortexStickProjectile';
    StickDamage = 105;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 10;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.FragmentVortex, 18)
            .AddTile(Terraria.ID.TileID.LunarCraftingStation)
            .Register();
    }
}
