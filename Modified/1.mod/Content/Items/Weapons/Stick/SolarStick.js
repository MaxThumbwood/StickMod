import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { javelinOut } from './../../../Projectiles/Stick/SolarJavelin.js';
import { aegisActive } from './../../../Projectiles/Stick/SolarStickProjectile.js';

// Lunar stick: 18 Solar Fragments at the Ancient Manipulator.
export class SolarStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'SolarStickProjectile';
    StickDamage = 110;   // fallback - the real value is read from the projectile
    StickKnockback = 7;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    // the stick is out as a javelin: wait for it to come back
    CanUseItem(item, player) {
        return super.CanUseItem(item, player) && !javelinOut(player.whoAmI);
    }

    // Solar Aegis: 20% less damage while the corona spins
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { if (aegisActive(player)) player.endurance += 0.2; } catch (e) { }
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.FragmentSolar, 18)
            .AddTile(Terraria.ID.TileID.LunarCraftingStation)
            .Register();
    }
}
