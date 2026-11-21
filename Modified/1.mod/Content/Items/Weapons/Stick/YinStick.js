import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Early hardmode stick: 2 Dark Shards + 10 Souls of Night at an Anvil.
export class YinStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'YinStickProjectile';
    StickDamage = 36;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 4;
        this.Item.value = Terraria.Item.sellPrice(0, 2, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.DarkShard, 2)
            .AddIngredient(Terraria.ID.ItemID.SoulofNight, 10)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
