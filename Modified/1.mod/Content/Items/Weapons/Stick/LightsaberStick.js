import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { phasebladeCanUse } from './PhasebladeSticks.js';

export class LightsaberStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'LightsaberStickProjectile';
    StickDamage = 21;   // fallback - the real value is read from the projectile
    StickKnockback = 3.5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 3;
        this.Item.value = Terraria.Item.sellPrice(0, 1, 0, 0);
    }

    // Can't attack while the blade is thrown / stuck in the ground - pressing attack recalls it instead,
    // and not for a moment after it comes back (turn 29: shared with every Phaseblade Stick).
    CanUseItem(item, player) {
        if (!phasebladeCanUse(player)) return false;
        return super.CanUseItem(item, player);
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(ModItem.getTypeByName('MetalStick'), 1)
            .AddIngredient(Terraria.ID.ItemID.BluePhaseblade, 1)
            .AddIngredient(Terraria.ID.ItemID.MeteoriteBar, 10)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
