import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class EnchantedStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'EnchantedStickProjectile';
    StickDamage = 20;   // fallback - the real value is read from the projectile
    StickKnockback = 4;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 2;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 54, 0);
    }

    // Like the Enchanted Sword: found in an Enchanted Sword shrine (bring the sword to an anvil with a Metal Stick).
    // Hardmode Enchanted Swords also drop it (see StickLoot).
    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('MetalStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.EnchantedSword, 1)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
