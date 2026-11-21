import { Terraria } from './../../../TL/ModImports.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModNPC } from './../../../TL/ModNPC.js';
export class MoonBroochSummon extends ModItem {
    constructor() { super(); this.Texture = 'Items/Consumables/' + this.constructor.name; }
    SetDefaults() {
        this.Item.width = this.Item.height = 30; this.Item.maxStack = 9999; this.Item.consumable = true;
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.HoldUp; this.Item.useTime = this.Item.useAnimation = 30;
        this.Item.rare = Terraria.ID.ItemRarityID.Green; this.Item.value = Terraria.Item.sellPrice(0, 0, 10, 0);
    }
    PostSetupContent() { this.BossType = ModNPC.getTypeByName('SailorMoonBoss'); }
    CanUseItem(item, player) { return Terraria.Main.netMode === 0 && this.BossType > 0 && !Terraria.NPC.AnyNPCs(this.BossType); }
    UseItem(item, player) {
        this.didSummon = false;
        if (player.whoAmI !== Terraria.Main.myPlayer || !this.CanUseItem(item, player)) return false;
        try {
            const p = player.Center;
            const id = Terraria.NPC.NewNPC(Terraria.NPC.GetBossSpawnSource(player.whoAmI), Math.floor(p.X + 200), Math.floor(p.Y - 120), this.BossType, 0, 0, 0, 0, 0, player.whoAmI);
            this.didSummon = id >= 0 && id < Terraria.Main.maxNPCs;
        } catch (e) { tl.log('[Sailor Moon] summon failed: ' + e); }
        return this.didSummon;
    }
    ConsumeItem(item, player) { const ok = !!this.didSummon; this.didSummon = false; return ok; }
    AddRecipes() {
        this.CreateRecipe(1).AddIngredient(Terraria.ID.ItemID.FallenStar, 3).AddIngredient(Terraria.ID.ItemID.Moonglow, 2).AddTile(Terraria.ID.TileID.Anvils).Register();
    }
}
