import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

const nightBoost = new Map(); // player -> tick the night speed was applied

// Like the original Terra Blade: True Caliburn Stick + True Shade Stick + Broken Hero Sword.
export class TerraStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TerraStickProjectile';
    StickDamage = 90;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 8;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 20, 0, 0);
    }

    // True Shade side: +10% movement speed at night while the stick is anywhere in your inventory
    UpdateInventory(item, player) {
        if (Terraria.Main.dayTime) return;
        const t = Number(Terraria.Main.GameUpdateCount);
        if (nightBoost.get(player.whoAmI) === t) return;   // only once even with several sticks
        nightBoost.set(player.whoAmI, t);
        player.moveSpeed += 0.1;
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('TrueExcaliburStick'), 1)
            .AddIngredient(ModItem.getTypeByName('TrueNightsEdgeStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.BrokenHeroSword, 1)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
