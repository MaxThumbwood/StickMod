import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Early hardmode stick: 2 Light Shards + 10 Souls of Light at an Anvil.
export class YangStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'YangStickProjectile';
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
            .AddIngredient(Terraria.ID.ItemID.LightShard, 2)
            .AddIngredient(Terraria.ID.ItemID.SoulofLight, 10)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
