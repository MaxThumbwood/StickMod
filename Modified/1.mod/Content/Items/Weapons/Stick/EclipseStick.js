import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Hardmode stick: dropped by Mothron (25%) during a Solar Eclipse.
export class EclipseStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'EclipseStickProjectile';
    StickDamage = 70;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }
}
