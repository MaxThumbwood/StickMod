import { Terraria } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';

const { Main } = Terraria;
const cache = new Map(); // player:item -> { tick, has }

// Does the player carry this mod item anywhere in their inventory? (checked at most every 30 ticks)
export function carries(player, itemName) {
    const key = player.whoAmI + ':' + itemName, now = Number(Main.GameUpdateCount);
    const c = cache.get(key);
    if (c && now - c.tick < 30 && now >= c.tick) return c.has;
    let has = false;
    try {
        const type = ModItem.getTypeByName(itemName);
        const inv = player.inventory;
        for (let i = 0; i < 58 && !has; i++) { const it = inv[i]; if (it && it.type === type && it.stack > 0) has = true; }
    } catch (e) { }
    cache.set(key, { tick: now, has });
    return has;
}
