import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { mechHoldTick } from './../../../Projectiles/Stick/MechanicalStickProjectile.js';

// Sold by the Mechanic during a Blood Moon.
export class MechanicalStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'MechanicalStickProjectile';
    StickDamage = 32;   // fallback - the real value is read from the projectile
    StickKnockback = 6;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 3;
        this.Item.value = Terraria.Item.buyPrice(0, 15, 0, 0);
    }

    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { mechHoldTick(player); } catch (e) { }
    }
}
