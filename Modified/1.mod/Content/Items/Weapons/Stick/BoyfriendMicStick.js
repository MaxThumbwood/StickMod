import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Legendary reward for clearing Boyfriend's Blammed (Hard) FNF challenge with 0 misses!
export class BoyfriendMicStick extends StickItem {
    constructor() { super(); this.Texture = 'Items/Weapons/Stick/' + this.constructor.name; }
    StickProjectileName = 'BoyfriendMicStickProjectile';
    StickDamage = 68;
    StickKnockback = 5;
    StickCrit = 10;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 12, 0, 0);
    }
}
