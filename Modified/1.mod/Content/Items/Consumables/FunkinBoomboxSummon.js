import { Terraria } from './../../../TL/ModImports.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { isFnfDuelActive } from './../../FNF/FnfRhythmUI.js';

const NEW_NPC = 'int NewNPC(IEntitySource source, int X, int Y, int Type, int Start, float ai0, float ai1, float ai2, float ai3, int Target)';

export class FunkinBoomboxSummon extends ModItem {
    constructor() { super(); this.Texture = 'Items/Consumables/' + this.constructor.name; }

    SetDefaults() {
        this.Item.width = 32;
        this.Item.height = 32;
        this.Item.maxStack = 9999;
        this.Item.consumable = true;
        this.Item.useStyle = Terraria.ID.ItemUseStyleID.HoldUp;
        this.Item.useTime = 30;
        this.Item.useAnimation = 30;
        this.Item.rare = Terraria.ID.ItemRarityID.LightRed;
        this.Item.value = Terraria.Item.sellPrice(0, 0, 15, 0);
    }

    PostSetupContent() {
        this.BossType = ModNPC.getTypeByName('BoyfriendBoss');
    }

    CanUseItem(item, player) {
        return Terraria.Main.netMode === 0 &&
            this.BossType > 0 &&
            !isFnfDuelActive() &&
            !Terraria.NPC.AnyNPCs(this.BossType);
    }

    UseItem(item, player) {
        this.didSummon = false;
        if (player.whoAmI !== Terraria.Main.myPlayer) return false;
        try {
            const p = player.Center;
            const dir = (Number(player.direction) || 1) >= 0 ? 1 : -1;
            const id = Terraria.NPC[NEW_NPC](
                Terraria.NPC.GetBossSpawnSource(player.whoAmI),
                Math.round(p.X + dir * 110),
                Math.round(player.position.Y + player.height),
                this.BossType, 0, 0, 0, 0, 0, player.whoAmI
            );
            this.didSummon = id >= 0 && id < Terraria.Main.maxNPCs;
        } catch (e) {
            tl.log('[Boyfriend] summon failed: ' + e);
        }
        return this.didSummon;
    }

    ConsumeItem(item, player) {
        const consume = !!this.didSummon;
        this.didSummon = false;
        return consume;
    }

    AddRecipes() {
        this.CreateRecipe(1)
            .AddRecipeGroup('Wood')
            .AddIngredient(Terraria.ID.ItemID.Wood, 10)
            .AddRecipeGroup('IronBar')
            .AddIngredient(Terraria.ID.ItemID.IronBar, 5)
            .AddIngredient(Terraria.ID.ItemID.FallenStar, 5)
            .AddTile(Terraria.ID.TileID.Anvils)
            .Register();
    }
}
