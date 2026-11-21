import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { titaniumHoldTick } from './../../../Projectiles/Stick/TitaniumStickProjectile.js';

// Hardmode ore stick: 12 Titanium Bars at a Mythril / Orichalcum Anvil.
export class TitaniumStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TitaniumStickProjectile';
    StickDamage = 40;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 4;
        this.Item.value = Terraria.Item.sellPrice(0, 3, 22, 0);
    }

    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { titaniumHoldTick(player, item); } catch (e) { }
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.TitaniumBar, 12)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
