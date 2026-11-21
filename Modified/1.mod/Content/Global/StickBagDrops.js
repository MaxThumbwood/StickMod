import { Terraria } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';

// Sticks found in bags (turn 27). Crates and Goodie Bags aren't in the drop database on this version,
// so the opening methods are hooked and the stick is added on top of the normal loot.
const CRATES = [2334, 2335, 2336, 3203, 3204, 3205, 3206, 3207, 3208, 3979, 3980, 3981, 4405, 4407, 4877, 5002, // pre-hardmode + hardmode crates
    3982, 3983, 3984, 3985, 3986, 3987, 4406, 4408, 4878, 5003];
const RULES = [
    // [bag item ids, stick, 1 in N]
    [CRATES, 'BobberStick', 12],
    [[1774], 'CandyCornStick', 12],   // Goodie Bag
    [[1774], 'JackStick', 12],
];

function give(player, bagType, stick) {
    const t = Number(ModItem.getTypeByName(stick)) || 0;
    if (t <= 0) return;
    try {
        const src = player['IEntitySource GetItemSource_OpenItem(int itemType)'](bagType);
        player['void QuickSpawnItem(IEntitySource source, int item, int stack)'](src, t, 1);
    } catch (e) {
        try {
            Terraria.Item['int NewItem(int X, int Y, int Width, int Height, int Type, int Stack, bool noBroadcast, int pfix, NewItemOwnership ownership)'](
                Math.floor(player.position.X), Math.floor(player.position.Y), player.width, player.height, t, 1, false, 0, 0);
        } catch (e2) { tl.log('[Stick] bag drop failed: ' + e2); }
    }
}

function roll(player, bagType) {
    for (const [bags, stick, n] of RULES) if (bags.includes(bagType) && Math.random() * n < 1) give(player, bagType, stick);
}

let hooked = false;
export function InitStickBagDrops() {
    if (hooked) return;
    hooked = true;
    for (const sig of ['void OpenFishingCrate(int crateItemID)', 'void OpenGoodieBag(int itemType)']) {
        try {
            Terraria.Player[sig].hook((original, self, type) => {
                original(self, type);
                try { roll(self, Number(type)); } catch (e) { }
            });
        } catch (e) { tl.log('[Stick] hook ' + sig + ' failed: ' + e); }
    }
}
