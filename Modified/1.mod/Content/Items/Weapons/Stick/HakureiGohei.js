import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Standalone, craftable prototype; Reimu's boss encounter is a separate update.
export class HakureiGohei extends StickItem {
    constructor() { super(); this.Texture = 'Items/Weapons/Stick/HakureiGohei'; }
    StickProjectileName = 'HakureiGoheiProjectile';
    StickDamage = 40;
    StickKnockback = 4;
    StickCrit = 8;
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 7;
        this.Item.value = Terraria.Item.sellPrice(0, 8, 0, 0);
    }
    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.HallowedBar, 16)
            .AddIngredient(Terraria.ID.ItemID.SoulofLight, 8)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
