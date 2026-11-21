import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class ZenithStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'ZenithStickProjectile';
    StickDamage = 280;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 10;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 20, 0, 0);
    }

    // Like the Zenith: ten swords' worth of sticks at the Ancient Manipulator
    AddRecipes() {
        const r = this.CreateRecipe(1);
        for (const n of ['TerraStick', 'MeowmereStick', 'StarWrathStick', 'MartianStick', 'PumpkinStick', 'PlanteraStick',
            'StarryStick', 'BeeStick', 'EnchantedStick', 'WoodenStick']) r.AddIngredient(ModItem.getTypeByName(n), 1);
        r.AddTile(Terraria.ID.TileID.LunarCraftingStation).Register();
    }
}
