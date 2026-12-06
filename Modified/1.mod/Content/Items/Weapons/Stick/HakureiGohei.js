import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';

// Guaranteed legendary drop from the Crimson Shrine Maiden's spell-card duel!
export class HakureiGohei extends StickItem {
    constructor() { super(); this.Texture = 'Items/Weapons/Stick/HakureiGohei'; }
    StickProjectileName = 'HakureiGoheiProjectile';
    StickDamage = 78;
    StickKnockback = 4.5;
    StickCrit = 12;
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 7;
        this.Item.value = Terraria.Item.sellPrice(0, 8, 0, 0);
    }
}
