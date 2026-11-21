import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModLocalization } from './../../TL/ModLocalization.js';
import { WorldDB } from './../../TL/WorldDB.js';
import { NPCHappiness, AffectionLevel } from './../../TL/NPCHappiness.js';
import { StickItem } from './../Sticks/StickItem.js';
import { STICK_GEAR } from './../Items/Accessories/Stick/StickAccessories.js';
import { StickCodex } from './../UI/StickCodex.js';
import { ModTexture } from './../../TL/ModTexture.js';

let guideTex;
function guideIcon() {
    if (guideTex === undefined) {
        try { const t = new ModTexture('Textures/UI/StickGuideIcon'); guideTex = t.exists ? t.texture : null; } catch (e) { guideTex = null; }
    }
    return guideTex;
}

const { Vector2 } = Modules;
const { SoundID, NPCID, ProjectileID } = Terraria.ID;
const { BestiaryDatabaseNPCsPopulator, FlavorTextBestiaryInfoElement } = Terraria.GameContent.Bestiary;
const NewProjectile = Terraria.Projectile['int NewProjectile(IEntitySource spawnSource, float X, float Y, float SpeedX, float SpeedY, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)'];

const NAMES = ['Hazel', 'Rowan', 'Birch', 'Alder', 'Oakley', 'Ash', 'Linden', 'Cedar', 'Hawthorn', 'Elm', 'Bramble', 'Twiggs'];
const CHAT = ['Stickwright_1', 'Stickwright_2', 'Stickwright_3', 'Stickwright_4', 'Stickwright_5', 'Stickwright_6'];
const STICK_FLAG = 'stickwright_stickObtained';
const DAY_FLAG = 'stickwright_firstDayPassed';

// ---- first-day tracking: remember (per world) when a night turns into morning ----
let lastNight = false, lastTime = 0;
function trackDawn() {
    try {
        const Main = Terraria.Main;
        if (Main.gameMenu) { lastNight = false; return; }
        const day = !!Main.dayTime, t = +Main.time;
        // previous sample was the very end of a night and now it is early morning -> a dawn happened
        if (day && lastNight && lastTime > 32400 - 3000 && t < 3000 && !WorldDB.get(DAY_FLAG)) WorldDB.set(DAY_FLAG, true);
        lastNight = !day; lastTime = t;
    } catch (e) { }
}
let dawnHooked = false;
export function InitStickwrightDayTracker() {
    if (dawnHooked) return;
    dawnHooked = true;
    try {
        Terraria.Main['void UpdateTime()'].hook((original, ...args) => { original(...args); trackDawn(); });
    } catch (e) { try { tl.log('[Stickwright] day tracker hook failed: ' + e); } catch (e2) { } }
}

function hasStick(player) {
    for (let i = 0; i < 58; i++) {
        const it = player.inventory[i];
        if (!it || it.type <= 0 || !ModItem.isModType(it.type)) continue;
        if (ModItem.getModItem(it.type) instanceof StickItem) return true;
    }
    return false;
}

// Stickwright - a whittler who sells accessories that only boost sticks, and keeps a guide to every stick.
// Moves in once any player has obtained a stick (remembered per world).
export class Stickwright extends ModNPC {
    constructor() {
        super();
        this.Texture = 'NPCs/Town/' + this.constructor.name;
    }

    SetStaticDefaults() {
        Terraria.Main.npcFrameCount[this.Type] = 25;
        NPCID.Sets.ExtraFramesCount[this.Type] = 9;
        NPCID.Sets.AttackFrameCount[this.Type] = 4;
        NPCID.Sets.DangerDetectRange[this.Type] = 600;
        NPCID.Sets.AttackType[this.Type] = 0;        // throws whittling knives
        NPCID.Sets.AttackTime[this.Type] = 40;
        NPCID.Sets.AttackAverageChance[this.Type] = 30;
        NPCID.Sets.HatOffsetY[this.Type] = 4;
        NPCID.Sets.ShimmerTownTransform[this.Type] = false;
        NPCID.Sets.NPCBestiaryDrawOffset.Add(this.Type, NPCID.Sets.NPCBestiaryDrawOffset.get_Item(NPCID.Guide));
        this.BestiaryRarityStars = 2;
        new NPCHappiness(this.Type)
            .SetBiomeAffection(Terraria.ID.BiomeID.Forest, AffectionLevel.Love)
            .SetBiomeAffection(Terraria.ID.BiomeID.Jungle, AffectionLevel.Like)
            .SetBiomeAffection(Terraria.ID.BiomeID.Desert, AffectionLevel.Dislike)
            .SetNPCAffection(NPCID.Dryad, AffectionLevel.Love)
            .SetNPCAffection(NPCID.Guide, AffectionLevel.Like)
            .SetNPCAffection(NPCID.Demolitionist, AffectionLevel.Dislike)  // keeps blowing up the woodpile
            .SetNPCAffection(NPCID.Cyborg, AffectionLevel.Hate);
    }

    SetDefaults() {
        this.NPC.townNPC = true;
        this.NPC.friendly = true;
        this.NPC.width = 18;
        this.NPC.height = 40;
        this.NPC.aiStyle = 7;
        this.NPC.damage = 12;
        this.NPC.defense = 15;
        this.NPC.lifeMax = 250;
        this.NPC.HitSound = SoundID.NPCHit1;
        this.NPC.DeathSound = SoundID.NPCDeath1;
        this.NPC.knockBackResist = 0.5;
        this.AnimationType = NPCID.Guide;
    }

    SetBestiary(database, bestiaryEntry) {
        bestiaryEntry.Info.Add(BestiaryDatabaseNPCsPopulator.CommonTags.SpawnConditions.Biomes.Surface);
        const t = FlavorTextBestiaryInfoElement.new();
        t._key = ModLocalization.Translate('Bestiary.Stickwright');
        bestiaryEntry.Info.Add(t);
    }

    SetNPCNameList() { return NAMES; }

    // Moves in from the second day of the world: once the first night has ended (dawn seen), remembered per world.
    CanTownNPCSpawn() {
        trackDawn();
        return !!(WorldDB.get(DAY_FLAG) || WorldDB.get(STICK_FLAG)); // STICK_FLAG: worlds from older versions
    }

    GetChat(npc) {
        return ModLocalization.Translate('NPCChat.' + CHAT[Math.floor(Math.random() * CHAT.length)]);
    }

    SetChatButtons(npc, player, button1, button2) {
        button1.text = Terraria.Localization.Language.GetText('LegacyInterface.28').Value; // Shop
        button1.cost = 0;
        try { button1.texture = Terraria.GameContent.TextureAssets.NpcHead[this.NPCHeadSlot()].Value; } catch (e) { button1.texture = null; }
        // the guide button opens the Stick Codex panel (Content/UI/StickCodex.js)
        button2.text = ModLocalization.Translate('NPCChat.Stickwright_Guide');
        button2.texture = null;
        button2.texture = guideIcon(); // small 22px stick, same size as the Shop button's head icon
    }

    Option1Clicked(npc, player) { this.OpenShop(npc, player); }

    Option2Clicked(npc, player) {
        StickCodex.Open();
    }

    SetupShop(npc, player, npcShop) {
        npcShop.Clear();
        const types = [];
        for (const [name, , , , cond] of STICK_GEAR) {
            let ok = false;
            if (!cond) continue; // drop-only gear
            try { ok = cond(); } catch (e) { }
            const t = Number(ModItem.getTypeByName(name) ?? 0);
            if (ok && t > 0) types.push(t);
        }
        // the basics for getting started
        const wood = Number(ModItem.getTypeByName('WoodenStick') ?? 0);
        if (wood > 0) types.unshift(wood);
        npcShop.AddRange(types);
    }

    TownNPCAttack(npc, justStarted, attackTime) {
        if (!justStarted || Terraria.Main.netMode === 1) return;
        let target = null, best = 600 * 600;
        for (let i = 0; i < 200; i++) {
            const n = Terraria.Main.npc[i];
            if (!n || !n.active || n.friendly || n.damage <= 0 || n.lifeMax <= 5) continue;
            const dx = n.Center.X - npc.Center.X, dy = n.Center.Y - npc.Center.Y, d = dx * dx + dy * dy;
            if (d < best) { best = d; target = n; }
        }
        if (!target) return;
        const dx = target.Center.X - npc.Center.X, dy = target.Center.Y - npc.Center.Y - 12, d = Math.hypot(dx, dy) || 1;
        const dmg = Terraria.Main.hardMode ? 40 : 15;
        try {
            const i = NewProjectile(Terraria.Projectile.GetNoneSource(), npc.Center.X, npc.Center.Y - 6, dx / d * 11, dy / d * 11,
                ProjectileID.ThrowingKnife, dmg, 3, Terraria.Main.myPlayer, 0, 0, 0, null);
            const p = Terraria.Main.projectile[i];
            if (p) { p.npcProj = true; p.friendly = true; p.hostile = false; }
        } catch (e) { tl.log('[Stick] Stickwright attack failed: ' + e); }
    }

    HitEffect(npc, hitDirection, damage) {
        if (Terraria.Main.netMode > 0) return;
        for (let k = 0; k < (npc.life > 0 ? 5 : 15); k++) Modules.Effects.NewDustFromNPC(npc, Terraria.ID.DustID.Blood);
    }

    CanGoToStatue(npc, toKingStatue) { return toKingStatue; }
}
