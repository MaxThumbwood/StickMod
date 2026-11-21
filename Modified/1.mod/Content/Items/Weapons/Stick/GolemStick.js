import { Terraria } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { stoneskin, STONESKIN_DEF } from './../../../Projectiles/Stick/GolemStickProjectile.js';

// Post-Plantera stick: Dropped by Golem (25%).
export class GolemStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'GolemStickProjectile';
    StickDamage = 90;   // fallback - the real value is read from the projectile
    StickKnockback = 8;
    StickCrit = 4;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 9, 0, 0);
    }

    // Stoneskin (the twirl): +25 defense and no knockback while it spins
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try {
            if (stoneskin(player)) { player.statDefense += STONESKIN_DEF; player.noKnockback = true; }
        } catch (e) { }
    }
}
