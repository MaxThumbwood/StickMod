import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Golem stick: Femur Club + Ectoplasm + Bones + Beetle Husks.
export class GravecallerStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'GravecallerStickProjectile';
    StickDamage = 82;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 9, 0, 0);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('FemurStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.Ectoplasm, 15)
            .AddIngredient(Terraria.ID.ItemID.Bone, 30)
            .AddIngredient(Terraria.ID.ItemID.BeetleHusk, 6)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
