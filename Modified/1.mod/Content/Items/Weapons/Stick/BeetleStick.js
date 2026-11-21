import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { walling } from './../../../Projectiles/Stick/BeetleStickProjectile.js';

// Post-Golem stick: Beetle Husks + Chlorophyte Bars (like the Beetle armor).
export class BeetleStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'BeetleStickProjectile';
    StickDamage = 85;   // fallback - the real value is read from the projectile
    StickKnockback = 7;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 9, 0, 0);
    }

    // Carapace Wall: +25% damage reduction while the wall is up
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { if (walling(player)) player.endurance += 0.25; } catch (e) { }
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.BeetleHusk, 18)
            .AddIngredient(Terraria.ID.ItemID.ChlorophyteBar, 12)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
