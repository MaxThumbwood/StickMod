import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Guaranteed legendary drop for enduring the Tyrant King's World Sunder!
export class EaSwordStick extends StickItem {
    constructor() { super(); this.Texture = 'Items/Weapons/Stick/EaSwordStick'; }
    StickProjectileName = 'EaSwordStickProjectile';
    StickDamage = 135;
    StickKnockback = 7;
    StickCrit = 16;
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 20, 0, 0);
    }
}
