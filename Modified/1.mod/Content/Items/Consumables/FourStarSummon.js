import { Terraria } from './../../../TL/ModImports.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModNPC } from './../../../TL/ModNPC.js';

export class FourStarSummon extends ModItem {
    constructor() { super(); this.Texture = 'Items/Consumables/' + this.constructor.name; }
    SetDefaults() {
        this.Item.width = 32; this.Item.height = 32;
        this.Item.maxStack = 9999; this.Item.consumable = true;
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.HoldUp;
        this.Item.useTime = 30; this.Item.useAnimation = 30;
        this.Item.rare = Terraria.ID.ItemRarityID.LightRed;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 10, 0);
    }
    PostSetupContent() { this.BossType = ModNPC.getTypeByName('KidGokuBoss'); }
    CanUseItem(item, player) {
        return Terraria.Main.netMode === 0 && Terraria.Main.hardMode && this.BossType > 0 &&
            !Terraria.NPC.AnyNPCs(this.BossType);
    }
    UseItem(item, player) {
        this.didSummon = false;
        if (player.whoAmI !== Terraria.Main.myPlayer) return false;
        try {
            const p = player.Center;
            const id = Terraria.NPC.NewNPC(Terraria.NPC.GetBossSpawnSource(player.whoAmI),
                Math.floor(p.X + 300), Math.floor(p.Y - 230), this.BossType, 0, 0, 0, 0, 0, player.whoAmI);
            this.didSummon = id >= 0 && id < Terraria.Main.maxNPCs;
        } catch (e) { tl.log('[Kid Goku] summon failed: ' + e); }
        return this.didSummon;
    }
    ConsumeItem(item, player) {
        const consume = !!this.didSummon;
        this.didSummon = false;
        return consume;
    }
    AddRecipes() {
        this.CreateRecipe(1).AddIngredient(Terraria.ID.ItemID.FallenStar, 3)
            .AddIngredient(Terraria.ID.ItemID.SoulofLight, 5)
            .AddIngredient(Terraria.ID.ItemID.SoulofNight, 5)
            .AddTile(Terraria.ID.TileID.MythrilAnvil).Register();
    }
}
