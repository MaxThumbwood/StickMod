import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { ModProjectile } from './../../../../TL/ModProjectile.js';
import { canCastExplosion, notifyCooldownIfNeeded } from './../../../Explosion/ExplosionSystem.js';

// Crimson Archmage's Staff — uncraftable / cheat menu only for now.
// 1 signature spell: full dramatic chant followed by a colossal 5,000 base-damage EXPLOSION,
// followed by a face-plant collapse and 1-minute cooldown.
export class CrimsonArchmageStaff extends ModItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/CrimsonArchmageStaff';
    }

    SetDefaults() {
        this.Item.width = 36;
        this.Item.height = 36;
        this.Item.magic = true;
        this.Item.melee = false;
        this.Item.noMelee = true;
        this.Item.noUseGraphic = true;
        this.Item.channel = true;
        this.Item.mana = 0; // Enforced strictly by CanUseItem & CrimsonArchmageStaffProjectile: 150 MP (Wide) / 200 MP (Heavy)
        this.SetWeaponValues(5000, 14, 0);
        this.SetDefaultWeaponStyle(30, false);
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.Shoot;
        this.Item.shoot = ModProjectile.getTypeByName('CrimsonArchmageStaffProjectile');
        this.Item.shootSpeed = 1;
        this.Item.rare = 10;
        this.Item.value = Terraria.Item.sellPrice(0, 25, 0, 0);
    }

    CanUseItem(item, player) {
        if (!canCastExplosion(player)) {
            notifyCooldownIfNeeded(player);
            return false;
        }
        return true;
    }
}
