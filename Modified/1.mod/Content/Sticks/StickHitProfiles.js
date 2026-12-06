import { Terraria, Modules } from './../../TL/ModImports.js';
import { spawnFlash, sparkle } from './StickFX.js';
import { ImpactMode } from './../Projectiles/Stick/StickFlash.js';

const { Main } = Terraria;
const { Color, Vector2 } = Modules;
const { SoundID } = Terraria.ID;
const NewDust = Terraria.Dust['int NewDust(Vector2 Position, int Width, int Height, int Type, float SpeedX, float SpeedY, int Alpha, Color newColor, float Scale)'];
const PlaySound = Terraria.Audio.SoundEngine['SlotId PlaySound(SoundStyle style, Nullable`1 position, SoundUpdateCallback updateCallback)'];
function dust(x, y, id, vx = 0, vy = 0, scale = 1, noGrav = true) {
    const i = NewDust(Vector2.new(x - 3, y - 3), 6, 6, id, vx, vy, 0, Color.White, scale);
    const d = Main.dust[i];
    if (d) d.noGravity = noGrav;
}
function sound(style, x, y, vol = 0.5, pitch = 0, pitchVar = 0.1) {
    try {
        const s = style.WithVolumeScale(vol).WithPitchOffset(pitch + (Math.random() * 2 - 1) * pitchVar);
        PlaySound(s, Vector2.new(x, y), null);
    } catch (_) { }
}

// Shared rate limiter so rapid multi-hit spins/heavy swings stay silky smooth on mobile
let lastFxTick = -1;
let fxThisTick = 0;
const MAX_IMPACT_FX_PER_TICK = 5;

function canSpawnVisual() {
    const t = Number(Main.GameUpdateCount) || 0;
    if (t !== lastFxTick) { lastFxTick = t; fxThisTick = 0; }
    if (fxThisTick >= MAX_IMPACT_FX_PER_TICK) return false;
    fxThisTick++;
    return true;
}

// Per-stick unique enemy-hit, block-impact, and charge-milestone visual profiles.
// Fields:
//   hm: enemy hit ImpactMode      gm: ground/block ImpactMode
//   p:  StickFlash palette idx    hd: enemy hit dust IDs [primary, secondary]
//   gd: ground/block dust IDs     cd: charge milestone dust ID
//   c:  sparkle RGB (null = no sparkle, e.g. physical wood/bone!)
//   sz: base visual radius in px  gs: optional subtle block-contact sound
const M = ImpactMode;

const PROFILES = {
    // ---- Wood & Starter ----
    WoodenStickProjectile:            { hm: M.WoodChips,      gm: M.WoodChips,      p: 30, hd: [7, 0],     gd: [7, 31],    cd: 7,   c: null,            sz: 28, gs: SoundID.Dig },

    // ---- Pre-HM Metals & Ores ----
    CopperStickProjectile:            { hm: M.LightningFork,  gm: M.MetalSpark,     p: 32, hd: [226, 9],   gd: [9, 226],   cd: 226, c: [150, 235, 255], sz: 30, gs: SoundID.Tink },
    TinStickProjectile:               { hm: M.MetalSpark,     gm: M.MetalSpark,     p: 32, hd: [81, 31],   gd: [81, 31],   cd: 81,  c: [230, 220, 175], sz: 28, gs: SoundID.Tink },
    MetalStickProjectile:             { hm: M.MetalSpark,     gm: M.MetalSpark,     p: 31, hd: [8, 31],    gd: [8, 31],    cd: 8,   c: [255, 220, 150], sz: 28, gs: SoundID.Tink },
    SilverStickProjectile:            { hm: M.MetalSpark,     gm: M.MetalSpark,     p: 31, hd: [11, 63],   gd: [11, 31],   cd: 11,  c: [235, 245, 255], sz: 30, gs: SoundID.Tink },
    TungstenStickProjectile:          { hm: M.MetalSpark,     gm: M.ShockCrater,    p: 31, hd: [82, 31],   gd: [82, 31],   cd: 82,  c: [195, 235, 210], sz: 30, gs: SoundID.Tink },
    GoldStickProjectile:              { hm: M.HolyStar,       gm: M.MetalSpark,     p: 3,  hd: [246, 10],  gd: [10, 246],  cd: 246, c: [255, 225, 90],  sz: 32, gs: SoundID.Coins },
    PlatinumStickProjectile:          { hm: M.HolyStar,       gm: M.MetalSpark,     p: 31, hd: [83, 63],   gd: [83, 63],   cd: 83,  c: [240, 248, 255], sz: 32, gs: SoundID.Tink },

    // ---- Phaseblades & Lightsabers ----
    AmethystStickProjectile:          { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 0,  hd: [86, 27],   gd: [86, 31],   cd: 86,  c: [200, 110, 255], sz: 34 },
    TopazStickProjectile:             { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 3,  hd: [87, 64],   gd: [87, 31],   cd: 87,  c: [255, 215, 70],  sz: 34 },
    EmeraldStickProjectile:           { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 8,  hd: [89, 107],  gd: [89, 31],   cd: 89,  c: [70, 245, 130],  sz: 34 },
    RubyStickProjectile:              { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 1,  hd: [90, 60],   gd: [90, 31],   cd: 90,  c: [255, 65, 85],   sz: 34 },
    AmberStickProjectile:             { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 12, hd: [158, 64],  gd: [158, 31],  cd: 158, c: [255, 165, 55],  sz: 34 },
    DiamondStickProjectile:           { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 31, hd: [91, 63],   gd: [91, 31],   cd: 91,  c: [235, 248, 255], sz: 34 },
    PrismaticStickProjectile:         { hm: M.PlasmaBurn,     gm: M.CrystalShatter, p: 15, hd: [242, 66],  gd: [242, 66],  cd: 66,  c: [255, 180, 255], sz: 38 },
    LightsaberStickProjectile:        { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 14, hd: [226, 63],  gd: [226, 31],  cd: 226, c: [120, 230, 255], sz: 38 },

    // ---- Nature / Jungle / Organic ----
    GrassStickProjectile:             { hm: M.OrganicSplat,   gm: M.OrganicSplat,   p: 40, hd: [40, 3],    gd: [3, 40],    cd: 40,  c: [110, 235, 95],  sz: 30 },
    BeeStickProjectile:               { hm: M.OrganicSplat,   gm: M.SandSplash,     p: 3,  hd: [153, 228], gd: [153, 152], cd: 153, c: [255, 200, 55],  sz: 34 },
    ChlorophyteStickProjectile:       { hm: M.OrganicSplat,   gm: M.OrganicSplat,   p: 8,  hd: [75, 44],   gd: [75, 44],   cd: 75,  c: [105, 255, 95],  sz: 36 },
    PlanteraStickProjectile:          { hm: M.OrganicSplat,   gm: M.OrganicSplat,   p: 9,  hd: [75, 242],  gd: [75, 40],   cd: 242, c: [255, 110, 195], sz: 38 },
    TikiStickProjectile:              { hm: M.OrganicSplat,   gm: M.WoodChips,      p: 19, hd: [44, 7],    gd: [7, 44],    cd: 44,  c: [145, 240, 80],  sz: 34 },
    OrichalcumStickProjectile:        { hm: M.OrganicSplat,   gm: M.CrystalShatter, p: 9,  hd: [242, 71],  gd: [242, 71],  cd: 242, c: [255, 130, 225], sz: 34 },
    BeetleStickProjectile:            { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 20, hd: [173, 179], gd: [173, 31],  cd: 173, c: [185, 120, 255], sz: 40 },

    // ---- Corruption / Crimson / Evil ----
    CorruptionStickProjectile:        { hm: M.VoidRift,       gm: M.OrganicSplat,   p: 0,  hd: [14, 75],   gd: [14, 27],   cd: 27,  c: [165, 85, 255],  sz: 32 },
    CrimsonStickProjectile:           { hm: M.OrganicSplat,   gm: M.OrganicSplat,   p: 1,  hd: [5, 117],   gd: [5, 117],   cd: 5,   c: [255, 70, 75],   sz: 32 },
    EyeStickProjectile:               { hm: M.OrganicSplat,   gm: M.ShockCrater,    p: 1,  hd: [5, 60],    gd: [5, 31],    cd: 5,   c: [255, 85, 95],   sz: 34 },
    EbonchainStickProjectile:         { hm: M.VoidRift,       gm: M.ShockCrater,    p: 0,  hd: [75, 27],   gd: [75, 27],   cd: 75,  c: [120, 255, 110], sz: 36 },
    HeartstringStickProjectile:       { hm: M.OrganicSplat,   gm: M.OrganicSplat,   p: 1,  hd: [170, 5],   gd: [170, 5],   cd: 170, c: [255, 210, 90],  sz: 36 },
    NightsEdgeStickProjectile:        { hm: M.SlashArc,       gm: M.VoidRift,       p: 0,  hd: [27, 173],  gd: [27, 173],  cd: 27,  c: [185, 90, 255],  sz: 38 },
    TrueNightsEdgeStickProjectile:    { hm: M.SlashArc,       gm: M.VoidRift,       p: 6,  hd: [75, 27],   gd: [75, 27],   cd: 75,  c: [110, 255, 155], sz: 42 },
    YinStickProjectile:               { hm: M.VoidRift,       gm: M.VoidRift,       p: 0,  hd: [27, 54],   gd: [27, 54],   cd: 27,  c: [165, 95, 255],  sz: 36 },

    // ---- Dungeon / Bone / Ghost / Necro ----
    FemurStickProjectile:             { hm: M.WoodChips,      gm: M.WoodChips,      p: 37, hd: [26, 31],   gd: [26, 31],   cd: 26,  c: null,            sz: 32, gs: SoundID.Dig },
    GhostStickProjectile:             { hm: M.SpectralWisp,   gm: M.SpectralWisp,   p: 2,  hd: [180, 172], gd: [180, 31],  cd: 180, c: [120, 225, 255], sz: 34 },
    SpectreStickProjectile:           { hm: M.SpectralWisp,   gm: M.SpectralWisp,   p: 10, hd: [180, 135], gd: [180, 135], cd: 180, c: [140, 225, 255], sz: 38 },
    GravecallerStickProjectile:       { hm: M.SpectralWisp,   gm: M.ShockCrater,    p: 23, hd: [180, 26],  gd: [26, 180],  cd: 180, c: [155, 210, 255], sz: 36 },
    EclipseStickProjectile:           { hm: M.VoidRift,       gm: M.PlasmaBurn,     p: 17, hd: [6, 54],    gd: [6, 54],    cd: 6,   c: [255, 135, 55],  sz: 38 },

    // ---- Fire / Magma / Explosive / Temple ----
    VolcanoStickProjectile:           { hm: M.PlasmaBurn,     gm: M.ShockCrater,    p: 17, hd: [6, 31],    gd: [6, 31],    cd: 6,   c: [255, 135, 45],  sz: 36 },
    JackStickProjectile:              { hm: M.PlasmaBurn,     gm: M.PlasmaBurn,     p: 12, hd: [6, 158],   gd: [6, 31],    cd: 6,   c: [255, 155, 45],  sz: 32 },
    PumpkinStickProjectile:           { hm: M.SlashArc,       gm: M.PlasmaBurn,     p: 12, hd: [6, 174],   gd: [6, 31],    cd: 6,   c: [255, 165, 50],  sz: 38 },
    BetsyStickProjectile:             { hm: M.PlasmaBurn,     gm: M.ShockCrater,    p: 17, hd: [6, 174],   gd: [6, 31],    cd: 6,   c: [255, 120, 45],  sz: 42 },
    GolemStickProjectile:             { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 13, hd: [6, 228],   gd: [31, 6],    cd: 228, c: [255, 200, 80],  sz: 44 },
    TrapwardenStickProjectile:        { hm: M.MetalSpark,     gm: M.ShockCrater,    p: 22, hd: [6, 8],     gd: [31, 8],    cd: 6,   c: [255, 185, 75],  sz: 36 },
    RocketStickProjectile:            { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 25, hd: [6, 31],    gd: [31, 6],    cd: 6,   c: [255, 175, 65],  sz: 42 },

    // ---- Water / Ice / Weather / Desert ----
    CoralStickProjectile:             { hm: M.SandSplash,     gm: M.SandSplash,     p: 35, hd: [33, 172],  gd: [33, 172],  cd: 172, c: [110, 225, 255], sz: 30 },
    BobberStickProjectile:            { hm: M.SandSplash,     gm: M.SandSplash,     p: 35, hd: [33, 103],  gd: [33, 103],  cd: 33,  c: [120, 215, 255], sz: 28 },
    FishronStickProjectile:           { hm: M.SandSplash,     gm: M.SandSplash,     p: 35, hd: [172, 217], gd: [172, 33],  cd: 172, c: [105, 240, 255], sz: 40 },
    PermafrostStickProjectile:        { hm: M.FrostCrack,     gm: M.FrostCrack,     p: 33, hd: [135, 80],  gd: [80, 135],  cd: 135, c: [175, 245, 255], sz: 40 },
    SiroccoStickProjectile:           { hm: M.SandSplash,     gm: M.SandSplash,     p: 36, hd: [32, 228],  gd: [32, 31],   cd: 32,  c: [245, 215, 135], sz: 34 },
    TempestStickProjectile:           { hm: M.LightningFork,  gm: M.LightningFork,  p: 24, hd: [226, 16],  gd: [226, 31],  cd: 226, c: [170, 225, 255], sz: 38 },

    // ---- Crystal / Hallow / Light / Star ----
    StarryStickProjectile:            { hm: M.HolyStar,       gm: M.HolyStar,       p: 5,  hd: [15, 57],   gd: [57, 15],   cd: 57,  c: [255, 235, 120], sz: 34 },
    EnchantedStickProjectile:         { hm: M.HolyStar,       gm: M.CrystalShatter, p: 2,  hd: [15, 58],   gd: [15, 58],   cd: 15,  c: [150, 220, 255], sz: 34 },
    CrystalStickProjectile:           { hm: M.CrystalShatter, gm: M.CrystalShatter, p: 34, hd: [68, 70],   gd: [68, 70],   cd: 68,  c: [235, 150, 255], sz: 36 },
    QueenStickProjectile:             { hm: M.CrystalShatter, gm: M.SandSplash,     p: 34, hd: [242, 68],  gd: [242, 68],  cd: 242, c: [255, 155, 245], sz: 38 },
    YangStickProjectile:              { hm: M.HolyStar,       gm: M.HolyStar,       p: 5,  hd: [228, 63],  gd: [228, 63],  cd: 228, c: [255, 245, 180], sz: 36 },
    ExcaliburStickProjectile:         { hm: M.SlashArc,       gm: M.HolyStar,       p: 5,  hd: [57, 228],  gd: [57, 228],  cd: 57,  c: [255, 235, 115], sz: 38 },
    TrueExcaliburStickProjectile:     { hm: M.SlashArc,       gm: M.HolyStar,       p: 7,  hd: [57, 242],  gd: [242, 57],  cd: 242, c: [255, 180, 235], sz: 42 },
    LookingGlassStickProjectile:      { hm: M.CrystalShatter, gm: M.CrystalShatter, p: 34, hd: [63, 242],  gd: [63, 180],  cd: 63,  c: [220, 245, 255], sz: 42 },
    EmpressStickProjectile:           { hm: M.HolyStar,       gm: M.CrystalShatter, p: 15, hd: [242, 228], gd: [242, 66],  cd: 242, c: [255, 190, 255], sz: 44 },

    // ---- Hardmode Ores / Mech / Pirate / Tech ----
    CobaltStickProjectile:            { hm: M.SlashArc,       gm: M.MetalSpark,     p: 11, hd: [48, 172],  gd: [48, 31],   cd: 48,  c: [90, 175, 255],  sz: 34 },
    PalladiumStickProjectile:         { hm: M.HolyStar,       gm: M.MetalSpark,     p: 4,  hd: [144, 228], gd: [144, 31],  cd: 144, c: [255, 175, 80],  sz: 36 },
    MythrilStickProjectile:           { hm: M.CrystalShatter, gm: M.MetalSpark,     p: 27, hd: [49, 107],  gd: [49, 31],   cd: 49,  c: [100, 245, 215], sz: 36 },
    AdamantiteStickProjectile:        { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 41, hd: [50, 60],   gd: [50, 31],   cd: 50,  c: [255, 90, 130],  sz: 38 },
    TitaniumStickProjectile:          { hm: M.CrystalShatter, gm: M.MetalSpark,     p: 31, hd: [146, 63],  gd: [146, 31],  cd: 146, c: [225, 235, 248], sz: 38 },
    MechanicalStickProjectile:        { hm: M.MetalSpark,     gm: M.ShockCrater,    p: 4,  hd: [6, 226],   gd: [31, 6],    cd: 226, c: [255, 145, 70],  sz: 38 },
    MoonwinderStickProjectile:        { hm: M.MetalSpark,     gm: M.MetalSpark,     p: 5,  hd: [228, 15],  gd: [228, 31],  cd: 228, c: [255, 225, 110], sz: 36 },
    GaffStickProjectile:              { hm: M.MetalSpark,     gm: M.WoodChips,      p: 3,  hd: [246, 7],   gd: [7, 246],   cd: 246, c: [255, 215, 85],  sz: 36 },
    MartianStickProjectile:           { hm: M.LightningFork,  gm: M.LightningFork,  p: 14, hd: [226, 229], gd: [226, 172], cd: 226, c: [110, 250, 255], sz: 42 },
    ShroomiteStickProjectile:         { hm: M.OrganicSplat,   gm: M.SpectralWisp,   p: 11, hd: [176, 113], gd: [176, 41],  cd: 176, c: [100, 170, 255], sz: 38 },

    // ---- Holidays ----
    CandyCornStickProjectile:         { hm: M.CrystalShatter, gm: M.SandSplash,     p: 12, hd: [228, 6],   gd: [228, 63],  cd: 228, c: [255, 200, 75],  sz: 32 },
    EverscreamStickProjectile:        { hm: M.FrostCrack,     gm: M.OrganicSplat,   p: 16, hd: [107, 60],  gd: [107, 80],  cd: 107, c: [120, 240, 130], sz: 38 },

    // ---- Cultist & Lunar Pillars ----
    CultistStickProjectile:           { hm: M.RunicSeal,      gm: M.RunicSeal,      p: 18, hd: [229, 226], gd: [229, 135], cd: 229, c: [140, 185, 255], sz: 42 },
    SolarStickProjectile:             { hm: M.PlasmaBurn,     gm: M.ShockCrater,    p: 26, hd: [6, 259],   gd: [6, 259],   cd: 6,   c: [255, 165, 55],  sz: 44 },
    VortexStickProjectile:            { hm: M.LightningFork,  gm: M.VoidRift,       p: 27, hd: [229, 107], gd: [229, 226], cd: 229, c: [95, 255, 220],  sz: 44 },
    NebulaStickProjectile:            { hm: M.VoidRift,       gm: M.RunicSeal,      p: 28, hd: [242, 71],  gd: [242, 27],  cd: 242, c: [255, 125, 240], sz: 44 },
    StardustStickProjectile:          { hm: M.HolyStar,       gm: M.SpectralWisp,   p: 29, hd: [135, 180], gd: [135, 229], cd: 135, c: [130, 215, 255], sz: 44 },

    // ---- Endgame Terra / Moon Lord / Pinnacle ----
    TerraStickProjectile:             { hm: M.SlashArc,       gm: M.ShockCrater,    p: 21, hd: [107, 74],  gd: [107, 74],  cd: 107, c: [120, 255, 145], sz: 44 },
    MeowmereStickProjectile:          { hm: M.HolyStar,       gm: M.CrystalShatter, p: 15, hd: [242, 57],  gd: [242, 66],  cd: 242, c: [255, 175, 245], sz: 44 },
    StarWrathStickProjectile:         { hm: M.HolyStar,       gm: M.ShockCrater,    p: 7,  hd: [242, 58],  gd: [242, 57],  cd: 242, c: [255, 145, 215], sz: 46 },
    TerrarianStickProjectile:         { hm: M.SpectralWisp,   gm: M.RunicSeal,      p: 21, hd: [107, 229], gd: [107, 229], cd: 107, c: [120, 255, 185], sz: 46 },
    ZenithStickProjectile:            { hm: M.SlashArc,       gm: M.VoidRift,       p: 21, hd: [107, 242], gd: [107, 229], cd: 107, c: [155, 255, 225], sz: 50 },

    // ---- Legendary Boss Drops ----
    PowerPoleStickProjectile:         { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 38, hd: [228, 60],  gd: [228, 31],  cd: 228, c: [255, 225, 100], sz: 42 },
    ClimaTactStickProjectile:         { hm: M.LightningFork,  gm: M.FrostCrack,     p: 24, hd: [226, 135], gd: [135, 226], cd: 226, c: [150, 235, 255], sz: 40 },
    MoonStickProjectile:              { hm: M.HolyStar,       gm: M.HolyStar,       p: 7,  hd: [242, 228], gd: [242, 57],  cd: 242, c: [255, 190, 235], sz: 42 },
    ElderWandStickProjectile:         { hm: M.RunicSeal,      gm: M.PlasmaBurn,     p: 8,  hd: [107, 228], gd: [107, 15],  cd: 107, c: [155, 255, 165], sz: 42 },
    BoyfriendMicStickProjectile:      { hm: M.LightningFork,  gm: M.ShockCrater,    p: 39, hd: [226, 242], gd: [226, 242], cd: 226, c: [100, 240, 255], sz: 40 },
    HakureiGoheiProjectile:           { hm: M.RunicSeal,      gm: M.RunicSeal,      p: 38, hd: [60, 228],  gd: [60, 228],  cd: 60,  c: [255, 115, 135], sz: 44 },
    EaSwordStickProjectile:           { hm: M.SlashArc,       gm: M.VoidRift,       p: 38, hd: [60, 228],  gd: [60, 228],  cd: 60,  c: [255, 75, 105],  sz: 50 },
    MonkeyKingStaffProjectile:        { hm: M.ShockCrater,    gm: M.ShockCrater,    p: 3,  hd: [159, 228], gd: [159, 31],  cd: 159, c: [255, 225, 105], sz: 46 },
};

const FALLBACK = { hm: M.MetalSpark, gm: M.WoodChips, p: 31, hd: [31, 63], gd: [31, 7], cd: 63, c: [235, 235, 245], sz: 30 };

export function getStickHitProfile(stick) {
    if (!stick) return FALLBACK;
    if (stick.HitFX) return stick.HitFX;
    return PROFILES[stick.constructor?.name] || FALLBACK;
}

export function getStickChargeDust(stick) {
    return getStickHitProfile(stick).cd ?? 7;
}

// Emits a distinct per-stick enemy hit effect oriented along the actual swing direction!
export function emitStickEnemyHitFX(stick, proj, player, state, npc, contact) {
    if (Main.netMode === 2 || !proj || !contact) return;
    const prof = getStickHitProfile(stick);
    // Scale intensity by move weight: Spin 0.65x, Stab 0.8x, Swing 1.0x, Wide 1.25x, Heavy 1.55x
    const stateScale = state === 5 ? 1.55 : state === 3 ? 1.25 : state === 4 ? 0.65 : state === 1 ? 0.82 : 1.0;
    const dir = player ? (player.direction || 1) : 1;
    // Swing tangent for sweeping moves; forward staff axis for stabs
    const rot = state === 1 ? Number(proj.rotation) || 0 : (Number(proj.rotation) || 0) + dir * Math.PI * 0.5;
    const x = contact.X, y = contact.Y;

    // 1. Directional stick-specific dust spray
    const count = Math.max(3, Math.round(5 * stateScale));
    for (let i = 0; i < count; i++) {
        const a = rot + (Math.random() - 0.5) * 1.45;
        const spd = (2.2 + Math.random() * 3.8) * Math.min(1.4, stateScale);
        try {
            dust(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8,
                prof.hd[i % prof.hd.length], Math.cos(a) * spd, Math.sin(a) * spd,
                (0.85 + Math.random() * 0.45) * Math.min(1.3, stateScale), prof.hm !== M.WoodChips);
        } catch (_) { break; }
    }

    // 2. Optional crisp colored sparkle (omitted on physical Wood/Bone sticks!)
    if (prof.c && state !== 4) {
        const col = Color.new(prof.c[0], prof.c[1], prof.c[2], 0);
        const spkCount = state === 5 ? 2 : 1;
        for (let i = 0; i < spkCount; i++) {
            const a = rot + (Math.random() - 0.5) * 1.2;
            sparkle(x, y, col, 0.75 * stateScale, Math.cos(a) * 2.4, Math.sin(a) * 2.4, 15);
        }
    }

    // 3. Unique geometric StickFlash animation (rate-limited for mobile smoothness)
    if (canSpawnVisual()) {
        spawnFlash(proj, x, y, Math.round(prof.sz * stateScale), prof.hm, prof.p, rot);
    }
}

// Emits a distinct per-stick block/ground collision effect!
export function emitStickGroundHitFX(stick, proj, player, state, point) {
    if (Main.netMode === 2 || !proj || !point) return;
    const prof = getStickHitProfile(stick);
    const heavy = state === 5;
    const wide = state === 3;
    const scale = heavy ? 1.45 : wide ? 1.15 : 0.8;
    const x = point.X, y = point.Y;
    // Spray rebound debris upward & back from the struck block
    const upAngle = -Math.PI * 0.5 + (player ? -player.direction * 0.35 : 0);

    const count = Math.max(4, Math.round(6 * scale));
    for (let i = 0; i < count; i++) {
        const a = upAngle + (Math.random() - 0.5) * 1.75;
        const spd = (1.8 + Math.random() * 3.4) * scale;
        try {
            dust(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 6,
                prof.gd[i % prof.gd.length], Math.cos(a) * spd, Math.sin(a) * spd,
                (0.85 + Math.random() * 0.4) * Math.min(1.3, scale), prof.gm !== M.WoodChips && prof.gm !== M.SandSplash);
        } catch (_) { break; }
    }

    if (canSpawnVisual()) {
        spawnFlash(proj, x, y, Math.round(prof.sz * 0.92 * scale), prof.gm, prof.p, upAngle);
    }
    if (prof.gs !== undefined && prof.gs !== null && (heavy || wide)) {
        sound(prof.gs, x, y, 0.34, heavy ? -0.15 : 0.1, 0.12);
    }
}
