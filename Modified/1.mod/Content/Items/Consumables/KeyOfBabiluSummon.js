import { Terraria } from './../../../TL/ModImports.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModNPC } from './../../../TL/ModNPC.js';

export class KeyOfBabiluSummon extends ModItem {
    constructor() { super(); this.Texture = 'Items/Consumables/' + this.constructor.name; }

    SetDefaults() {
        this.Item.width = 32;
        this.Item.height = 32;
        this.Item.maxStack = 9999;
        this.Item.consumable = true;
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.HoldUp;
        this.Item.useTime = 30;
        this.Item.useAnimation = 30;
        this.Item.rare = 9;
        this.Item.value = Terraria.Item.sellPrice(0, 3, 0, 0);
    }

    PostSetupContent() { this.BossType = ModNPC.getTypeByName('GilgameshBoss'); }

    CanUseItem(item, player) {
        return Terraria.Main.netMode === 0 && Terraria.Main.hardMode && this.BossType > 0 &&
            !Terraria.NPC.AnyNPCs(this.BossType);
    }

    UseItem(item, player) {
        this.didSummon = false;
        if (player.whoAmI !== Terraria.Main.myPlayer || !this.CanUseItem(item, player)) return false;
        try {
            const p = player.Center;
            const id = Terraria.NPC.NewNPC(
                Terraria.NPC.GetBossSpawnSource(player.whoAmI),
                Math.floor(p.X + (player.direction >= 0 ? 230 : -230)),
                Math.floor(p.Y - 150),
                this.BossType, 0, 0, 0, 0, 0, player.whoAmI
            );
            this.didSummon = id >= 0 && id < Terraria.Main.maxNPCs;
        } catch (e) { tl.log('[Gilgamesh] summon failed: ' + e); }
        return this.didSummon;
    }

    ConsumeItem(item, player) {
        const ok = !!this.didSummon;
        this.didSummon = false;
        return ok;
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddIngredient(Terraria.ID.ItemID.SoulofLight, 5)
            .AddIngredient(Terraria.ID.ItemID.SoulofNight, 5)
            .AddIngredient(Terraria.ID.ItemID.Ruby, 3)
            .AddIngredient(Terraria.ID.ItemID.GoldCoin, 5)
            .AddTile(Terraria.ID.TileID.MythrilAnvil)
            .Register();
    }
}
