import { Terraria } from './../../../../TL/ModImports.js';
import { ModItem } from './../../../../TL/ModItem.js';
import { addStickStats } from './../../../Sticks/StickStats.js';

const { BuffID } = Terraria.ID;
const NPC = () => Terraria.NPC;

/**
 * Stickwright accessories (sold by the Stickwright town NPC). Every bonus only works with sticks.
 * STICK_GEAR rows: [class name, rarity, buy price (gold), stats, shop condition (null = drop only, see StickLoot)]
 * Stats: see Content/Sticks/StickStats.js. Tooltips live in Localization/en-US.json.
 */
export const STICK_GEAR = [
    // ---- pre-hardmode ----
    ['SapGrip', 1, 1, { damage: 0.06 }, () => true],
    ['TwineWrap', 1, 1, { reach: 0.1 }, () => true],
    ['BarkBracer', 1, 1.5, { speed: 0.08 }, () => true],
    ['FlintTip', 2, 2.5, { crit: 5, pen: 4 }, () => NPC().downedSlimeKing || NPC().downedBoss1],
    ['WhittlersCharm', 2, 3, { damage: 0.05, kb: 0.15, reach: 0.05 }, () => NPC().downedBoss1],
    ['EmberKnot', 3, 4, { damage: 0.06, inflict: [[BuffID.OnFire, 180]] }, () => NPC().downedBoss2],
    ['HoneycombGrip', 3, 4, { speed: 0.06, heal: 1, inflict: [[BuffID.Poisoned, 180]] }, null], // Queen Bee,
    ['BoneFerrule', 3, 5, { crit: 6, pen: 6, kb: 0.1 }, null], // Skeletron / Angry Bones,
    // ---- hardmode ----
    ['SoulLacquer', 4, 10, { damage: 0.1, crit: 4 }, () => Terraria.Main.hardMode],
    ['FrostFiberWrap', 4, 12, { reach: 0.12, speed: 0.05, inflict: [[BuffID.Frostburn, 180]] }, () => Terraria.Main.hardMode],
    ['IchorVarnish', 5, 15, { speed: 0.08, inflict: [[BuffID.Ichor, 240]] }, () => NPC().downedMechBossAny],
    ['CursedFerrule', 5, 15, { pen: 10, kb: 0.15, inflict: [[BuffID.CursedInferno, 180]] }, () => NPC().downedMechBossAny],
    ['MechanistsSpring', 5, 20, { speed: 0.12, reach: 0.1 }, () => NPC().downedMechBoss1 && NPC().downedMechBoss2 && NPC().downedMechBoss3],
    ['HeartwoodCore', 7, 25, { damage: 0.12, heal: 3, inflict: [[BuffID.Venom, 180]] }, () => NPC().downedPlantBoss],
    ['LihzahrdIdol', 8, 30, { damage: 0.1, crit: 8, pen: 15 }, null], // Golem / Lihzahrds,
    ['CelestialLattice', 10, 50, { damage: 0.15, speed: 0.1, reach: 0.15, crit: 8, heal: 2 }, () => NPC().downedMoonlord],
];

class StickAccessory extends ModItem {
    Stats = {};
    Rare = 1;
    Price = 1;
    constructor() {
        super();
        this.Texture = 'Items/Accessories/Stick/' + this.constructor.name;
    }
    SetDefaults() {
        this.Item.width = this.Item.height = 28;
        this.Item.accessory = true;
        this.Item.rare = this.Rare;
        // sells back for 1/5 of the shop price, like vanilla
        this.Item.value = Math.round(this.Price * 10000);
    }
    UpdateAccessory(item, player, vanity) {
        if (vanity) return;
        addStickStats(player, this.Stats);
    }
}

function make(name, rare, price, stats) {
    const C = { [name]: class extends StickAccessory { Stats = stats; Rare = rare; Price = price; } }[name];
    return C;
}
export const STICK_ACCESSORIES = STICK_GEAR.map(([n, r, p, s]) => make(n, r, p, s));

// ---- Tinkerer's Workshop combinations ----
// [class name, rarity, sell value (gold), ingredients]. Stats are the sum of the ingredients' stats.
export const STICK_COMBOS = [
    ['WoodsmansWrap', 2, 1, ['SapGrip', 'TwineWrap', 'BarkBracer']],
    ['FlintcarversKit', 3, 2, ['FlintTip', 'WhittlersCharm']],
    ['SmolderingComb', 3, 2, ['EmberKnot', 'HoneycombGrip']],
    ['GrandWhittlersEmblem', 4, 4, ['WoodsmansWrap', 'FlintcarversKit', 'SmolderingComb', 'BoneFerrule']],
    ['FrostsoulLacquer', 5, 5, ['SoulLacquer', 'FrostFiberWrap']],
    ['BlightVarnish', 6, 6, ['IchorVarnish', 'CursedFerrule']],
    ['ClockworkWhittlersEmblem', 6, 8, ['GrandWhittlersEmblem', 'MechanistsSpring']],
    ['TempleheartIdol', 8, 10, ['HeartwoodCore', 'LihzahrdIdol']],
    ['StickmastersInsignia', 10, 20, ['CelestialLattice', 'TempleheartIdol', 'BlightVarnish']],
];

const statsOf = {};
for (const [n, , , st] of STICK_GEAR) statsOf[n] = st;
function sumStats(list) {
    const out = { inflict: [] };
    for (const n of list) {
        const st = statsOf[n];
        for (const k in st) {
            if (k === 'inflict') { for (const b of st.inflict) if (!out.inflict.some(x => x[0] === b[0])) out.inflict.push(b); }
            else out[k] = Math.round(((out[k] ?? 0) + st[k]) * 1000) / 1000;
        }
    }
    if (!out.inflict.length) delete out.inflict;
    return out;
}
for (const [n, , , parts] of STICK_COMBOS) statsOf[n] = sumStats(parts);

function makeCombo(name, rare, gold, parts) {
    return { [name]: class extends StickAccessory {
        Stats = statsOf[name]; Rare = rare; Price = gold;
        SetDefaults() { super.SetDefaults(); this.Item.value = Terraria.Item.sellPrice(0, gold, 0, 0); }
        AddRecipes() {
            const r = this.CreateRecipe(1);
            for (const p of parts) r.AddIngredient(ModItem.getTypeByName(p), 1);
            r.AddTile(Terraria.ID.TileID.TinkerersWorkbench).Register();
        }
    } }[name];
}
export const STICK_COMBO_ACCESSORIES = STICK_COMBOS.map(([n, r, g, p]) => makeCombo(n, r, g, p));
export const STICK_COMBO_STATS = statsOf;
