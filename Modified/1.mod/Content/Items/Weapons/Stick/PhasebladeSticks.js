import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { StickItem } from './../../../Sticks/StickItem.js';
import { phasebladeOut, phasebladeJustReturned, requestPhasebladeRecall } from './../../../Projectiles/Stick/PhasebladeThrown.js';

const { ItemID, TileID } = Terraria.ID;

// Phaseblade Sticks (turn 29) - replace the old gem sticks; the blue one is the existing LightsaberStick.
// [class name, phaseblade ItemID name]
const ROWS = [
    ['AmethystStick', 'PurplePhaseblade'],
    ['TopazStick', 'YellowPhaseblade'],
    ['EmeraldStick', 'GreenPhaseblade'],
    ['RubyStick', 'RedPhaseblade'],
    ['AmberStick', 'OrangePhaseblade'],
    ['DiamondStick', 'WhitePhaseblade'],
];

/** shared by every phaseblade stick (also LightsaberStick): pressing attack while the blade is thrown recalls it */
export function phasebladeCanUse(player) {
    if (phasebladeJustReturned(player.whoAmI)) return false;
    if (phasebladeOut(player.whoAmI)) { requestPhasebladeRecall(player); return false; }
    return true;
}

class PhasebladeStick extends StickItem {
    constructor() {
        super();
        this.Texture = 'Items/Weapons/Stick/' + this.constructor.name;
        this.StickProjectileName = this.constructor.name + 'Projectile';
    }
    StickDamage = 21; StickKnockback = 3.5; StickCrit = 6;
    Rare = 3; Gold = 1;
    SetDefaults() {
        this.Item.width = this.Item.height = 50;
        super.SetDefaults();
        this.Item.rare = this.Rare;
        this.Item.value = Terraria.Item.sellPrice(0, this.Gold, 0, 0);
    }
    CanUseItem(item, player) {
        if (!phasebladeCanUse(player)) return false;
        return super.CanUseItem(item, player);
    }
    recipe(r) { return r; }
    AddRecipes() {
        try {
            this.recipe(this.CreateRecipe(1)).Register();
        } catch (e) { tl.log('[Stick] recipe ' + this.constructor.name + ' failed: ' + e); }
    }
}

export const PHASEBLADE_STICKS = ROWS.map(([name, blade]) =>
    ({ [name]: class extends PhasebladeStick {
        recipe(r) {
            return r.AddIngredient(ModItem.getTypeByName('MetalStick'), 1).AddIngredient(ItemID[blade], 1)
                .AddIngredient(ItemID.MeteoriteBar, 10).AddTile(TileID.Anvils);
        }
    } })[name]);

export class PrismaticStick extends PhasebladeStick {
    StickDamage = 30; StickCrit = 8; Rare = 4; Gold = 3;
    recipe(r) {
        for (const n of ['LightsaberStick', ...ROWS.map(x => x[0])]) r = r.AddIngredient(ModItem.getTypeByName(n), 1);
        return r.AddIngredient(ItemID.HellstoneBar, 10).AddTile(TileID.Anvils);
    }
}
PHASEBLADE_STICKS.push(PrismaticStick);
