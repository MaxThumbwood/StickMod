import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Dropped by the Queen Bee (33%).
export class BeeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'BeeStickProjectile';
    StickDamage = 19;   // fallback - the real value is read from the projectile
    StickKnockback = 4;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 3;
        this.Item.value = Terraria.Item.sellPrice(0, 2, 0, 0);
    }
}
