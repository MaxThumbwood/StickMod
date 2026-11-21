import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { yoyoOut } from './../../../Projectiles/Stick/MoonLordSides.js';

export class TerrarianStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TerrarianStickProjectile';
    StickDamage = 200;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 10;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    // can't attack while the stick is out as a yoyo
    CanUseItem(item, player) {
        return super.CanUseItem(item, player) && !yoyoOut(player.whoAmI);
    }

    // Dropped by the Moon Lord (one of the three Moon Lord sticks, see StickLoot)
}
