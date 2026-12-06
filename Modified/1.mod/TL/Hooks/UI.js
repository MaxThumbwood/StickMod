import { Terraria } from './../ModImports.js';
import { ItemLoader } from './../Loaders/ItemLoader.js';

export class UIHooks {
    static initialized = false;

    static HookList = {
        All: (info) => info.hasItems,
        ItemSorting: (info) => info.hasItems
    };

    static Initialize(info) {
        if (!this.HookList.All(info) || this.initialized) return;

        if (this.HookList.ItemSorting(info)) {
            Terraria.UI.ItemSorting['void Sort(bool withFeedback, Item[] inv, int[] ignoreSlots)'
            ].hook((original, withFeedback, inv, ignoreSlots) => {
                const ignored = new Set();
                for (let i = 0; i < ignoreSlots.length; i++) ignored.add(ignoreSlots[i]);

                const saved = [];
                const len = inv.length;
                const maxVanilla = ItemLoader.MAX_VANILLA_ID;
                for (let i = 0; i < len; i++) {
                    if (ignored.has(i)) continue;
                    const item = inv[i];
                    if (item && item.type >= maxVanilla && item.stack > 0 && !item.favorited) {
                        saved.push(item.Clone());
                        item.TurnToAir(false);
                    }
                }
                if (saved.length === 0) {
                    original(withFeedback, inv, ignoreSlots);
                    return;
                }
                saved.sort((a, b) => {
                    const t = a.type - b.type;
                    if (t !== 0) return t;
                    const pa = a.prefix > 0 ? 1 : 0;
                    const pb = b.prefix > 0 ? 1 : 0;
                    if (pa !== pb) return pb - pa;
                    return b.stack - a.stack;
                });
                const step = 1 / saved.length;
                original(withFeedback, inv, ignoreSlots);
                const inChest = Terraria.Main.player[Terraria.Main.myPlayer].chest !== -1;
                for (let i = 0; i < saved.length; i++) {
                    const item = saved[i];
                    let empty = -1;
                    for (let j = 0; j < len; j++) {
                        if (ignored.has(j)) continue;
                        const target = inv[j];
                        if (target && target.type > 0) {
                            if (target.stack < target.maxStack && Terraria.Item['bool CanStack(Item item1, Item item2)'](target, item)) {
                                let transfer = item.stack;
                                const space = target.maxStack - target.stack;
                                if (transfer > space) transfer = space;
                                target.stack += transfer;
                                item.stack -= transfer;
                                if (item.stack <= 0) break;
                            }
                        } else if (empty === -1) empty = j;
                    }
                    if (item.stack > 0 && empty !== -1) {
                        inv[empty] = item;
                        if (withFeedback) {
                            const hue = (i + 0.5) * step;
                            Terraria.UI.ItemSlot.SetGlow(empty, hue, inChest);
                        }
                    }
                }
            });
        }

        this.initialized = true;
    }
}