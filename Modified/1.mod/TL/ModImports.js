// Enums
import { BiomeID } from './Enums/BiomeID.js';
import { ItemRarityID } from './Enums/ItemRarityID.js';
import { MusicID } from './Enums/MusicID.js';

// Modules
import { Color } from './Modules/Color.js';
import { Effects } from './Modules/Effects.js';
import { Rand } from './Modules/Rand.js';
import { Rectangle } from './Modules/Rectangle.js';
import { TileData } from './Modules/TileData.js';
import { Vector2 } from './Modules/Vector2.js';

export const Modules = {
    Color,
    Effects,
    Rand,
    Rectangle,
    TileData,
    Vector2
};

const Get = (namespace, className) => new NativeClass(namespace, className);

export const Terraria = {
    Player: Get('Terraria', 'Player'),
    Item: Get('Terraria', 'Item'),
    Projectile: Get('Terraria', 'Projectile'),
    NPC: Get('Terraria', 'NPC'),
    Main: Get('Terraria', 'Main'),
    WorldGen: Get('Terraria', 'WorldGen'),
    Lang: Get('Terraria', 'Lang'),
    Lighting: Get('Terraria', 'Lighting'),
    Recipe: Get('Terraria', 'Recipe'),
    RecipeGroup: Get('Terraria', 'RecipeGroup'),
    TileData: Get('Terraria', 'TileData'),
    Utils: Get('Terraria', 'Utils'),
    InventoryStorage: Get('Terraria', 'InventoryStorage'),
    Dust: Get('Terraria', 'Dust'),
    Gore: Get('Terraria', 'Gore'),
    CombatText: Get('Terraria', 'CombatText'),
    Collision: Get('Terraria', 'Collision'),
    Wiring: Get('Terraria', 'Wiring'),
    NetMessage: Get('Terraria', 'NetMessage'),
    ShoppingSettings: Get('Terraria', 'ShoppingSettings'),

    ID: {
        BiomeID: BiomeID,
        BuffID: Get('Terraria.ID', 'BuffID'),
        ContentSamples: Get('Terraria.ID', 'ContentSamples'),
        DustID: Get('Terraria.ID', 'DustID'),
        ItemID: Get('Terraria.ID', 'ItemID'),
        ItemRarityID: ItemRarityID,
        ItemUseStyleID: Get('Terraria.ID', 'ItemUseStyleID'),
        MusicID: MusicID,
        NPCHeadID: Get('Terraria.ID', 'NPCHeadID'),
        NPCID: Get('Terraria.ID', 'NPCID'),
        ProjectileID: Get('Terraria.ID', 'ProjectileID'),
        RecipeGroups: Get('Terraria.ID', 'RecipeGroups'),
        SoundID: Get('Terraria.ID', 'SoundID'),
        TileID: Get('Terraria.ID', 'TileID')
    },

    Localization: {
        Language: Get('Terraria.Localization', 'Language'),
        LocalizedText: Get('Terraria.Localization', 'LocalizedText'),
        NetworkText: Get('Terraria.Localization', 'NetworkText')
    },

    UI: {
        ItemSlot: Get('Terraria.UI', 'ItemSlot'),
        ItemTooltip: Get('Terraria.UI', 'ItemTooltip'),
        ItemSorting: Get('Terraria.UI', 'ItemSorting')
    },

    GameContent: {
        Bestiary: {
            BestiaryDatabase: Get('Terraria.GameContent.Bestiary', 'BestiaryDatabase'),
            BestiaryEntry: Get('Terraria.GameContent.Bestiary', 'BestiaryEntry'),
            BestiaryDatabaseNPCsPopulator: Get('Terraria.GameContent.Bestiary', 'BestiaryDatabaseNPCsPopulator'),
            FlavorTextBestiaryInfoElement: Get('Terraria.GameContent.Bestiary', 'FlavorTextBestiaryInfoElement')
        },
        Creative: {
            CreativeItemSacrificesCatalog: Get('Terraria.GameContent.Creative', 'CreativeItemSacrificesCatalog')
        },
        Drawing: {
            ParticleOrchestraSettings: Get('Terraria.GameContent.Drawing', 'ParticleOrchestraSettings'),
            ParticleOrchestrator: Get('Terraria.GameContent.Drawing', 'ParticleOrchestrator'),
            ParticleOrchestraType: Get('Terraria.GameContent.Drawing', 'ParticleOrchestraType')
        },
        FontAssets: Get('Terraria.GameContent', 'FontAssets'),
        Items: {
            ItemVariant: Get('Terraria.GameContent.Items', 'ItemVariant')
        },
        ItemDropRules: {
            CommonCode: Get('Terraria.GameContent.ItemDropRules', 'CommonCode'),
            ItemDropRule: Get('Terraria.GameContent.ItemDropRules', 'ItemDropRule')
        },
        Personalities: {
            AllPersonalitiesModifier: Get('Terraria.GameContent.Personalities', 'AllPersonalitiesModifier'),
            HelperInfo: Get('Terraria.GameContent.Personalities', 'HelperInfo')
        },
        Prefixes: {
            PrefixLegacy: Get('Terraria.GameContent.Prefixes', 'PrefixLegacy')
        },
        ShopHelper: Get('Terraria.GameContent', 'ShopHelper'),
        TextureAssets: Get('Terraria.GameContent', 'TextureAssets'),
        QuickStacking: Get('Terraria.GameContent', 'QuickStacking'),
        ShimmerTransforms: Get('Terraria.GameContent', 'ShimmerTransforms'),
        TownNPCProfiles: Get('Terraria.GameContent', 'TownNPCProfiles'),
        TownRoomManager: Get('Terraria.GameContent', 'TownRoomManager'),
        UI: {
            EmoteBubble: Get('Terraria.GameContent.UI', 'EmoteBubble')
        }
    },

    DataStructures: {
        ArmorSetBonuses: Get('Terraria.DataStructures', 'ArmorSetBonuses'),
        ArmorSetBonus: Get('Terraria.DataStructures', 'ArmorSetBonus'),
        GameDifficultyLevel: Get('Terraria.DataStructures', 'GameDifficultyLevel'),
        PlayerDrawSet: Get('Terraria.DataStructures', 'PlayerDrawSet'),
        PlayerDeathReason: Get('Terraria.DataStructures', 'PlayerDeathReason')
    },

    Audio: {
        SoundEngine: Get('Terraria.Audio', 'SoundEngine')
    },

    Chat: {
        ChatCommandProcessor: Get('Terraria.Chat', 'ChatCommandProcessor')
    },

    Graphics: {
        CameraModifiers: {
            PunchCameraModifier: Get('Terraria.Graphics.CameraModifiers', 'PunchCameraModifier')
        },
        Shaders: {
            GameShaders: Get('Terraria.Graphics.Shaders', 'GameShaders')
        }
    },

    Utilities: {
        UnifiedRandom: Get('Terraria.Utilities', 'UnifiedRandom')
    }
};

export const Microsoft = {
    Xna: {
        Framework: {
            Vector2: Get('Microsoft.Xna.Framework', 'Vector2'),
            Rectangle: Get('Microsoft.Xna.Framework', 'Rectangle'),
            Point: Get('Microsoft.Xna.Framework', 'Point'),
            Matrix: Get('Microsoft.Xna.Framework', 'Matrix'),
            Graphics: {
                BlendState: Get('Microsoft.Xna.Framework.Graphics', 'BlendState'),
                Color: Get('Microsoft.Xna.Framework.Graphics', 'Color'),
                DepthStencilState: Get('Microsoft.Xna.Framework.Graphics', 'DepthStencilState'),
                RasterizerState: Get('Microsoft.Xna.Framework.Graphics', 'RasterizerState'),
                SamplerState: Get('Microsoft.Xna.Framework.Graphics', 'SamplerState'),
                SpriteBatch: Get('Microsoft.Xna.Framework.Graphics', 'SpriteBatch'),
                SpriteEffects: Get('Microsoft.Xna.Framework.Graphics', 'SpriteEffects'),
                SpriteSortMode: Get('Microsoft.Xna.Framework.Graphics', 'SpriteSortMode'),
                Texture2D: Get('Microsoft.Xna.Framework.Graphics', 'Texture2D')
            }
        }
    }
};

export const ReLogic = {
    Content: {
        Asset: Get('ReLogic.Content', 'Asset`1')
    }
};

export const System = {
    Nullable: Get('System', 'Nullable`1'),

    Boolean: Get('System', 'Boolean'),
    Byte: Get('System', 'Byte'),
    Int16: Get('System', 'Int16'),
    UInt16: Get('System', 'UInt16'),
    Int32: Get('System', 'Int32'),
    Int64: Get('System', 'Int64'),
    Single: Get('System', 'Single'),
    String: Get('System', 'String'),

    Math: Get('System', 'Math'),
    Array: Get('System', 'Array'),

    Collections: {
        Generic: {
            List: Get('System.Collections.Generic', 'List`1')
        }
    },

    IO: {
        File: Get('System.IO', 'File'),
        FileSystem: Get('System.IO', 'FileSystem'),
        Directory: Get('System.IO', 'Directory'),
        Path: Get('System.IO', 'Path'),
        BinaryReader: Get('System.IO', 'BinaryReader')
    }
};