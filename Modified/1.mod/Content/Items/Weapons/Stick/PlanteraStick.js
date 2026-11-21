import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Post-Plantera stick: Dropped by Plantera (25%).
export class PlanteraStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'PlanteraStickProjectile';
    StickDamage = 62;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 7;
        this.Item.value = Terraria.Item.sellPrice(0, 6, 0, 0);
    }
}
