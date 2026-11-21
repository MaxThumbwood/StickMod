import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { eyeHoldTick } from './../../../Projectiles/Stick/EyeStickProjectile.js';

// Dropped by the Eye of Cthulhu (25%).
export class EyeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'EyeStickProjectile';
    StickDamage = 17;   // fallback - the real value is read from the projectile
    StickKnockback = 5.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 1;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 60, 0);
    }

    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { eyeHoldTick(player); } catch (e) { }
    }
}
