import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { trackStealth } from './../../../Projectiles/Stick/ShroomiteStickProjectile.js';

// Post-Plantera stick: Crafted from Shroomite Bars.
export class ShroomiteStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'ShroomiteStickProjectile';
    StickDamage = 64;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 7, 0, 0);
    }

    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { trackStealth(player); } catch (e) { }
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.ShroomiteBar, 16)
            .AddIngredient(Terraria.ID.ItemID.GlowingMushroom, 25)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
