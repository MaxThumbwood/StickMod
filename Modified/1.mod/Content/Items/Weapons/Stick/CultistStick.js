import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Pre-lunar stick: dropped by the Lunatic Cultist (33%).
export class CultistStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'CultistStickProjectile';
    StickDamage = 90;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 9;
        this.Item.value = Terraria.Item.sellPrice(0, 12, 0, 0);
    }
}
