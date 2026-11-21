import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { foresee, foresightDust } from './../../../Projectiles/Stick/NebulaStickProjectile.js';

// Lunar stick: 18 Nebula Fragments at the Ancient Manipulator.
export class NebulaStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'NebulaStickProjectile';
    StickDamage = 105;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    // Precognition: sidesteps a hit that's about to land (runs before enemies hit you this tick)
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { foresee(player); foresightDust(player); } catch (e) { }
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.FragmentNebula, 18)
            .AddTile(Terraria.ID.TileID.LunarCraftingStation)
            .Register();
    }
}
