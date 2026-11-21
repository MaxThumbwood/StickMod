import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { gliding } from './../../../Projectiles/Stick/BetsyStickProjectile.js';

const { Vector2 } = Modules;

// Old One's Army stick: dropped by Betsy (25%).
export class BetsyStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
    }

    StickProjectileName = 'BetsyStickProjectile';
    StickDamage = 85;   // fallback - the real value is read from the projectile
    StickKnockback = 6.5;
    StickCrit = 6;

    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = 8;
        this.Item.value = Terraria.Item.sellPrice(0, 10, 0, 0);
    }

    // Wingbeat: glide on dragon wings - slow fall, no fall damage
    HoldItem(item, player) {
        super.HoldItem(item, player);
        try {
            if (!gliding(player)) return;
            const g = player.gravDir, vy = player.velocity.Y * g;
            if (vy > 1.5) player.velocity = Vector2.new(player.velocity.X, 1.5 * g);
            player.fallStart = Math.floor(player.position.Y / 16);
        } catch (e) { }
    }
}
