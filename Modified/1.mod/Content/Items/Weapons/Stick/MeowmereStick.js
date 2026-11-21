import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';

export class MeowmereStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'MeowmereStickProjectile';
    StickDamage = 200;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 10;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    // Dropped by the Moon Lord (one of the three Moon Lord sticks, see StickLoot)
}
