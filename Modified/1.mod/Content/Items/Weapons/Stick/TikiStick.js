import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Golem stick: sold by the Witch Doctor once Golem has been defeated.
export class TikiStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'TikiStickProjectile';
    StickDamage = 80;   // fallback - the real value is read from the projectile
    StickKnockback = 5.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.buyPrice(0, 45, 0, 0);
    }
}
