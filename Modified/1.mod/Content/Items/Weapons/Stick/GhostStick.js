import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Dropped by Cursed Skulls in the Dungeon (10%).
export class GhostStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'GhostStickProjectile';
    StickDamage = 23;   // fallback - the real value is read from the projectile
    StickKnockback = 3.5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 2;
        this.Item.value = Terraria.Item.sellPrice(0, 1, 50, 0);
    }
}
