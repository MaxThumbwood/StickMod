import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { heartTick } from './../../../Projectiles/Stick/Heartbeat.js';

// Hardmode stick: dropped by the Crimson Mimic (20%).
export class HeartstringStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'HeartstringStickProjectile';
    StickDamage = 50;   // fallback - the real value is read from the projectile
    StickKnockback = 5;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 5;
        this.Item.value = Terraria.Item.sellPrice(0, 4, 0, 0);
    }

    // the heart keeps beating while you hold the staff
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try { heartTick(player); } catch (e) { }
    }
}
