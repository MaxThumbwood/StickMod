import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Legendary reward for clearing the Beatbox Rival's Overdrive Beat (Hard) duel with 0 misses!
export class BoyfriendMicStick extends StickItem {
    constructor() { super(); this.Texture = 'Items/Weapons/Stick/' + this.constructor.name; }
    StickProjectileName = 'BoyfriendMicStickProjectile';
    StickDamage = 84;
    StickKnockback = 5.5;
    StickCrit = 12;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 12, 0, 0);
    }
}
