import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Hardmode stick: dropped by the Hallowed Mimic (20%).
export class HallowedMimicStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'HallowedMimicStickProjectile';
    StickDamage = 50;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 5;
        this.Item.value = Terraria.Item.sellPrice(0, 4, 0, 0);
    }
}
