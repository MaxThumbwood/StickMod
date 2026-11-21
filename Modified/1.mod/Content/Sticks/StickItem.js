import { Terraria } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { clearStickBodyIfIdle, hasLiveStick } from './StickProjectile.js';

/**
 * Stick class - shared item setup. Sticks are melee weapons that fire one
 * held StickProjectile per press; the projectile handles every attack.
 * Subclasses set StickProjectileName / StickDamage / StickKnockback and call super.SetDefaults().
 */
export class StickItem extends ModItem {
    StickProjectileName = '';
    StickDamage = 4;      // must match the projectile's BaseDamage
    StickKnockback = 4;
    StickCrit = 4;        // bonus crit chance %

    // Damage / knockback come from the stick's projectile (its DPS-balanced numbers),
    // so the item and the attacks can never get out of sync.
    syncStats() {
        try {
            const mp = ModProjectile.getByName(this.StickProjectileName);
            if (mp && mp.baseDamage) {
                this.StickDamage = mp.baseDamage();
                this.StickKnockback = mp.BaseKnockback;
            }
        } catch (e) { }
    }

    SetDefaults() {
        this.syncStats();
        this.Item.melee = true;
        this.Item.noMelee = true;
        this.Item.channel = true;
        this.Item.noUseGraphic = true;
        // (damage, knockback, crit)
        this.SetWeaponValues(this.StickDamage, this.StickKnockback, this.StickCrit);
        // (useTime, autoReuse)
        this.SetDefaultWeaponStyle(20, false);
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.Shoot;
        this.Item.shoot = ModProjectile.getTypeByName(this.StickProjectileName);
        this.Item.shootSpeed = 1;
    }

    // Only one stick action at a time: blocked while this player's stick projectile is still
    // attacking or recovering (its "use time"). Scans directly because ownedProjectileCounts
    // can lag a frame behind when one attack hands over to the next.
    hasActiveStick(item, player) {
        if (player.ownedProjectileCounts[item.shoot] > 0) return true;
        return hasLiveStick(player.whoAmI);
    }

    CanUseItem(item, player) {
        return !this.hasActiveStick(item, player);
    }

    HoldItem(item, player) {
        if (player.itemAnimation === 0) clearStickBodyIfIdle(player, false);
    }
}
