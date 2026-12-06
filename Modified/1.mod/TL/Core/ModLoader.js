import { Terraria } from './../ModImports.js';
import { Prototypes } from './Prototypes.js';
import { FileManager } from './FileManager.js';

// Loaders
import { SystemLoader } from './../Loaders/SystemLoader.js';
import { ProjectileLoader } from './../Loaders/ProjectileLoader.js';
import { ItemLoader } from './../Loaders/ItemLoader.js';
import { PlayerLoader } from './../Loaders/PlayerLoader.js';
import { BuffLoader } from './../Loaders/BuffLoader.js';
import { NPCLoader } from './../Loaders/NPCLoader.js';

// ModTypes
import { ModSystem } from './../ModSystem.js';
import { ModHooks } from './../ModHooks.js';
import { ModLocalization } from './../ModLocalization.js';

// Global
import { GlobalNPC } from './../GlobalNPC.js';
import { GlobalProjectile } from './../GlobalProjectile.js';

// Other
import { WorldDB } from './../WorldDB.js';
import { PlayerDB } from './../PlayerDB.js';

export class ModLoader extends ModSystem {
    static ModData = {
        BuffCount: 0,
        ProjectileCount: 0,
        ItemCount: 0,
        NPCCount: 0
    };

    constructor() {
        super();
        this.BUFF_NAMES_COUNT = Terraria.ID.BuffID.Search.Names.Count;
        this.PROJECTILE_NAMES_COUNT = Terraria.ID.ProjectileID.Search.Names.Count;
        this.ITEM_NAMES_COUNT = Terraria.ID.ItemID.Search.Names.Count;
        this.NPC_NAMES_COUNT = Terraria.ID.NPCID.Search.Names.Count;
    }

    UpdateModData() {
        ModLoader.ModData.BuffCount = Terraria.ID.BuffID.Search.Names.Count - this.BUFF_NAMES_COUNT;
        ModLoader.ModData.ProjectileCount = Terraria.ID.ProjectileID.Search.Names.Count - this.PROJECTILE_NAMES_COUNT;
        ModLoader.ModData.ItemCount = Terraria.ID.ItemID.Search.Names.Count - this.ITEM_NAMES_COUNT;
        ModLoader.ModData.NPCCount = Terraria.ID.NPCID.Search.Names.Count - this.NPC_NAMES_COUNT;
    }

    OnModLoad() {
        FileManager._path = tl.mod.path.split('/tl_files/')[0] + '/';
        Prototypes.Initialize();

        const IntPtr = new NativeClass('System', 'IntPtr');
        tl.device.is32Bits = IntPtr.Size === 4;
        const info = {
            is64Bits: !tl.device.is32Bits,
            hasItems: ItemLoader.Items.length > 0,
            hasNPCs: NPCLoader.NPCs.length > 0,
            hasGlobalNPCs: GlobalNPC.RegisteredNPCs.length > 0,
            hasBuffs: BuffLoader.Buffs.length > 0,
            hasProjectiles: ProjectileLoader.Projectiles.length > 0,
            hasGlobalProjectiles: GlobalProjectile.RegisteredProjectiles.length > 0,
            hasPlayers: PlayerLoader.RegisteredPlayers.length > 0
        };

        // Hooks
        ModHooks.Initialize(info);
    }

    SetupContent() {
        this.UpdateModData();

        // Localizations
        ModLocalization.UpdateTranslations();
        SystemLoader.OnLocalizationsLoaded();

        // Loaders
        BuffLoader.SetupContent();
        ProjectileLoader.SetupContent();
        ItemLoader.SetupContent();
        NPCLoader.SetupContent();
    }

    PostSetupContent() {
        this.UpdateModData();

        ModHooks.PostSetupContentInitialize();

        // Loaders
        BuffLoader.PostSetupContent();
        ProjectileLoader.PostSetupContent();
        ItemLoader.PostSetupContent();
        NPCLoader.PostSetupContent();

        this.CheckFiles('Players/', '.plr');
        this.CheckFiles('Worlds/', '.wld');
    }

    AddRecipeGroups() {
        const items = ItemLoader.Items;
        for (let i = 0; i < items.length; i++) items[i]?.AddRecipeGroups();
    }

    AddRecipes() {
        const items = ItemLoader.Items;
        for (let i = 0; i < items.length; i++) items[i]?.AddRecipes();
    }

    OnWorldLoad() {
        const plrPath = Terraria.Main.ActivePlayerFileData.Path + '.bin';
        if (FileManager.IsSafe(plrPath)) {
            PlayerDB.Instance = new PlayerDB(plrPath);
            PlayerDB.Instance.Load();
        }
        const wldPath = Terraria.Main.ActiveWorldFileData.Path + '.bin';
        if (FileManager.IsSafe(wldPath)) {
            WorldDB.Instance = new WorldDB(wldPath);
            WorldDB.Instance.Load();
        }

        if (PlayerDB.Instance) {
            const savedBuffs = PlayerDB.get('modsystem:buffs')?.split('/') ?? [];
            if (savedBuffs.length > 0) {
                const player = Terraria.Main.player[Terraria.Main.myPlayer];
                for (let i = 0; i < savedBuffs.length; i++) {
                    const [name, time] = savedBuffs[i].split('|');
                    const type = BuffLoader.getTypeByName(name);
                    if (type) player.AddBuff(type, +time, false);
                }
                PlayerDB.delete('modsystem:buffs');
            }
        }

        ModHooks.OnWorldLoad();
    }

    PreSaveAndQuit() {
        if (PlayerDB.Instance) {
            const player = Terraria.Main.player[Terraria.Main.myPlayer];
            const buffTypes = player.buffType;
            const buffTimes = player.buffTime;
            const buffNoSave = Terraria.Main.buffNoSave;
            const maxBuffs = Terraria.Player.maxBuffs;
            const buffs = [];
            for (let i = 0; i < maxBuffs; i++) {
                const type = buffTypes[i];
                if (type <= 0 || buffNoSave[type]) continue;
                if (buffTimes[i] > 0 && BuffLoader.isModType(type)) {
                    const modBuff = BuffLoader.getModBuff(type);
                    if (modBuff) buffs.push(`${modBuff.constructor.name}|${buffTimes[i]}`);
                }
            }
            PlayerDB.set('modsystem:buffs', buffs.length ? buffs.join('/') : null);
            PlayerDB.Instance.Save();
        }
        if (WorldDB.Instance) WorldDB.Instance.Save();
    }

    OnWorldUnload() {
        if (PlayerDB.Instance) PlayerDB.Instance.Clear();
        if (WorldDB.Instance) WorldDB.Instance.Clear();
        ModHooks.OnWorldUnload();
    }

    CheckFiles(folder, extension) {
        const files = Array.from(FileManager.ListFiles(FileManager.path + folder));
        const suffix = extension + '.bin';
        for (let i = 0; i < files.length; i++) {
            const bin = files[i];
            if (bin.endsWith(suffix) && !FileManager.Exists(bin.slice(0, -4))) {
                FileManager.Delete(bin);
            }
        }
    }

    static DeleteDatabase(path) {
        if (path && FileManager.Exists(path + '.bin')) {
            FileManager.Delete(path + '.bin');
        }
    }
}