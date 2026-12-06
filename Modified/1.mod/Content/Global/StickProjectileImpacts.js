import { Terraria, Modules } from './../../TL/ModImports.js';
import { GlobalProjectile } from './../../TL/GlobalProjectile.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ProjAI } from './../../TL/ProjAI.js';
import { sparkle, spawnFlash } from './../Sticks/StickFX.js';
import { dust, sound, registerStrikeHitFX } from './../Sticks/StickKit.js';
import { ImpactMode } from './../Projectiles/Stick/StickFlash.js';

const { Color } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;

// Rate-limit animated StickFlash spawns per game tick so multi-hit piercing swarms
// never flood the projectile pool on mobile.
const MAX_FLASH_PER_TICK = 4;
let flashTick = -1;
let flashCount = 0;

function tryFlash(proj, x, y, size, mode, pal, rot = 0) {
    if (Main.netMode === 2 || !proj) return;
    if (proj.friendly && proj.owner !== Main.myPlayer) return;
    const t = Number(Main.GameUpdateCount);
    if (t !== flashTick) { flashTick = t; flashCount = 0; }
    if (flashCount >= MAX_FLASH_PER_TICK) return;
    flashCount++;
    spawnFlash(proj, x, y, size, mode, pal, rot);
}

const PROFILES = {
    // ---- Missing / Boss Drop Side Projectiles ----
    GobWeaponProj:      { d: [228, 60],   c: [255, 224, 112], p: 38, hm: ImpactMode.SlashArc,       gm: ImpactMode.MetalSpark,     ks: SoundID.Tink, kd: 8, hd: 7, sz: 30 },
    EaPlayerSlash:      { d: [60, 228],   c: [255, 68, 96],   p: 38, hm: ImpactMode.SlashArc,       gm: ImpactMode.VoidRift,       ks: null,         kd: 9, hd: 8, sz: 36 },
    EaPlayerBeam:       { d: [60, 228],   c: [255, 60, 92],   p: 38, hm: ImpactMode.VoidRift,       gm: ImpactMode.ShockCrater,    ks: null,         kd: 0, hd: 6, sz: 36, skipExpiry: true },
    FnfSoundNote:       { d: [226, 242],  c: [100, 245, 255], p: 39, hm: ImpactMode.LightningFork,  gm: ImpactMode.ShockCrater,    ks: null,         kd: 8, hd: 7, sz: 28 },
    MonkeyElementBolt:  { d: [159, 135],  c: [255, 220, 120], p: 3,  hm: ImpactMode.ShockCrater,    gm: ImpactMode.SandSplash,     ks: null,         kd: 8, hd: 7, sz: 32 },
    MoonHealingBeam:    { d: [242, 57],   c: [255, 185, 235], p: 7,  hm: ImpactMode.HolyStar,       gm: ImpactMode.HolyStar,       ks: null,         kd: 0, hd: 5, sz: 30, skipExpiry: true },
    AdamantiteFissure:  { d: [50, 60],    c: [255, 95, 135],  p: 41, hm: ImpactMode.ShockCrater,    gm: ImpactMode.ShockCrater,    ks: null,         kd: 0, hd: 7, sz: 32, skipExpiry: true },
    ChloroVine:         { d: [75, 44],    c: [110, 250, 95],  p: 8,  hm: ImpactMode.OrganicSplat,   gm: ImpactMode.OrganicSplat,   ks: null,         kd: 6, hd: 6, sz: 26 },
    CobaltWake:         { d: [48, 172],   c: [95, 180, 255],  p: 11, hm: ImpactMode.SlashArc,       gm: ImpactMode.MetalSpark,     ks: null,         kd: 5, hd: 6, sz: 26, skipExpiry: true },
    LightBrand:         { d: [57, 228],   c: [255, 238, 120], p: 5,  hm: ImpactMode.HolyStar,       gm: ImpactMode.HolyStar,       ks: null,         kd: 6, hd: 7, sz: 28 },
    MythrilLink:        { d: [49, 107],   c: [100, 245, 215], p: 27, hm: ImpactMode.CrystalShatter, gm: ImpactMode.CrystalShatter, ks: null,         kd: 6, hd: 6, sz: 26 },
    TideBubble:         { d: [172, 33],   c: [110, 230, 255], p: 35, hm: ImpactMode.SandSplash,     gm: ImpactMode.SandSplash,     ks: null,         kd: 8, hd: 6, sz: 28 },
    TitaniumBarrier:    { d: [146, 63],   c: [225, 235, 250], p: 31, hm: ImpactMode.CrystalShatter, gm: ImpactMode.MetalSpark,     ks: null,         kd: 0, hd: 6, sz: 26, skipExpiry: true },
    YinSeal:            { d: [27, 54],    c: [170, 95, 255],  p: 0,  hm: ImpactMode.VoidRift,       gm: ImpactMode.VoidRift,       ks: null,         kd: 6, hd: 6, sz: 28 },
    // ---- Pre-Hardmode & Early Sticks ----
    GrassLeafBlade:     { d: [3, 61],     c: [120, 235, 95],  p: 8,  ks: SoundID.Grass,  kd: 9,  hd: 7,  sz: 24 },
    FemurBone:          { d: [26, 31],    c: [235, 225, 195], p: 23, ks: SoundID.Dig,    kd: 6,  hd: 7,  sz: 24 },
    HoneyGlob:          { d: [152, 147],  c: [255, 200, 50],  p: 3,  ks: null,           kd: 0,  hd: 7,  sz: 26 },
    IchorDrop:          { d: [170, 169],  c: [255, 230, 75],  p: 3,  ks: SoundID.Splash, kd: 4,  hd: 7,  sz: 24 },
    MoltenRock:         { d: [6, 31],     c: [255, 140, 40],  p: 4,  ks: null,           kd: 0,  hd: 8,  sz: 34 },
    CursedBile:         { d: [75, 14],    c: [145, 255, 70],  p: 6,  ks: SoundID.Splash, kd: 8,  hd: 7,  sz: 26 },
    NightCrescent:      { d: [27, 62],    c: [195, 110, 255], p: 0,  ks: SoundID.Item10, kd: 4,  hd: 5,  sz: 28 },
    NightmareRift:      { d: [27, 62],    c: [185, 95, 255],  p: 0,  ks: null,           kd: 4,  hd: 5,  sz: 30, skipExpiry: true },
    PhasebladeThrown:   { d: [59, 226],   c: [155, 230, 255], p: 14, ks: SoundID.Item10, kd: 8,  hd: 7,  sz: 26 },
    LightsaberStickThrown: { d: [59, 226], c: [155, 230, 255], p: 14, ks: SoundID.Item10, kd: 8, hd: 7,  sz: 28 },
    SaberLightning:     { d: [226, 59],   c: [150, 235, 255], p: 14, ks: null,           kd: 6,  hd: 5,  sz: 24, skipExpiry: true },

    // ---- Early Hardmode Ores & Mimics ----
    CobaltBolt:         { d: [59, 48],    c: [95, 190, 255],  p: 10, ks: SoundID.Item10, kd: 6,  hd: 7,  sz: 24 },
    PalladiumSpark:     { d: [6, 64],     c: [255, 195, 75],  p: 5,  ks: SoundID.Item10, kd: 5,  hd: 7,  sz: 24 },
    PalladiumMote:      { d: [6, 64],     c: [255, 210, 95],  p: 5,  ks: null,           kd: 4,  hd: 5,  sz: 22 },
    MythrilShard:       { d: [89, 49],    c: [110, 245, 195], p: 27, ks: SoundID.Item27, kd: 6,  hd: 7,  sz: 24 },
    OrichalcumPetal:    { d: [242, 166],  c: [255, 130, 220], p: 9,  ks: SoundID.Grass,  kd: 6,  hd: 7,  sz: 24 },
    AdamantiteSpike:    { d: [50, 60],    c: [255, 75, 95],   p: 1,  ks: SoundID.Dig,    kd: 6,  hd: 4,  sz: 26 },
    TitaniumBlade:      { d: [279, 146],  c: [215, 230, 245], p: 24, ks: SoundID.Item10, kd: 6,  hd: 7,  sz: 26 },
    CrystalFragment:    { d: [68, 69],    c: [215, 135, 255], p: 15, ks: SoundID.Item27, kd: 5,  hd: 6,  sz: 24 },
    CrystalPrism:       { d: [68, 69],    c: [225, 155, 255], p: 15, ks: null,           kd: 0,  hd: 6,  sz: 30 },
    CrystalSlimeling:   { d: [243, 68],   c: [235, 135, 255], p: 15, ks: null,           kd: 0,  hd: 4,  sz: 24 },
    QueenSpike:         { d: [68, 243],   c: [235, 125, 255], p: 15, ks: SoundID.Item54, kd: 5,  hd: 7,  sz: 24 },
    GelWave:            { d: [243, 14],   c: [225, 130, 255], p: 15, ks: SoundID.Splash, kd: 8,  hd: 4,  sz: 26 },
    YangDisc:           { d: [228, 63],   c: [255, 240, 175], p: 5,  ks: SoundID.Item25, kd: 8,  hd: 5,  sz: 26 },
    Taijitu:            { d: [228, 27],   c: [245, 235, 255], p: 5,  ks: null,           kd: 4,  hd: 6,  sz: 28 },
    Cogsaw:             { d: [6, 31],     c: [255, 165, 65],  p: 4,  ks: SoundID.Dig,    kd: 8,  hd: 7,  sz: 26 },
    GaffHook:           { d: [31, 246],   c: [225, 200, 135], p: 5,  ks: SoundID.Dig,    kd: 7,  hd: 6,  sz: 24 },
    RicochetCoin:       { d: [246, 228],  c: [255, 225, 90],  p: 5,  ks: SoundID.Item10, kd: 6,  hd: 5,  sz: 22 },
    RimeWall:           { d: [80, 135],   c: [155, 230, 255], p: 10, ks: SoundID.Item27, kd: 6,  hd: 6,  sz: 28 },
    Quicksand:          { d: [32, 228],   c: [235, 195, 115], p: 3,  ks: null,           kd: 8,  hd: 5,  sz: 26 },
    SandBlast:          { d: [32, 228],   c: [235, 195, 115], p: 3,  ks: null,           kd: 6,  hd: 6,  sz: 24, skipExpiry: true },
    DustDevil:          { d: [32, 16],    c: [235, 205, 140], p: 3,  ks: null,           kd: 8,  hd: 6,  sz: 28 },
    OathChain:          { d: [75, 27],    c: [145, 255, 100], p: 6,  ks: null,           kd: 6,  hd: 6,  sz: 24, skipExpiry: true },
    Heartstop:          { d: [5, 60],     c: [255, 80, 95],   p: 1,  ks: null,           kd: 6,  hd: 6,  sz: 26, skipExpiry: true },
    Lifeline:           { d: [5, 60],     c: [255, 95, 110],  p: 1,  ks: null,           kd: 6,  hd: 5,  sz: 24, skipExpiry: true },
    LookingGlass:       { d: [68, 242],   c: [210, 235, 255], p: 15, ks: SoundID.Item27, kd: 8,  hd: 5,  sz: 28 },

    // ---- Mid/Late Hardmode (Mechs -> Plantera -> Golem -> Events) ----
    HolyArrow:          { d: [254, 242],  c: [255, 230, 140], p: 5,  ks: SoundID.Item10, kd: 4,  hd: 7,  sz: 26 },
    HolySword:          { d: [254, 228],  c: [255, 235, 150], p: 5,  ks: SoundID.Item10, kd: 4,  hd: 4,  sz: 28 },
    LightShard:         { d: [228, 242],  c: [255, 220, 165], p: 7,  ks: SoundID.Item25, kd: 4,  hd: 5,  sz: 24 },
    LightPillar:        { d: [228, 242],  c: [255, 225, 155], p: 7,  ks: null,           kd: 8,  hd: 6,  sz: 30 },
    ChloroSpore:        { d: [157, 61],   c: [120, 245, 95],  p: 8,  ks: SoundID.Grass,  kd: 4,  hd: 7,  sz: 26 },
    ChloroBulb:         { d: [157, 2],    c: [145, 255, 115], p: 8,  ks: null,           kd: 6,  hd: 6,  sz: 28 },
    PlanteraThornBall:  { d: [166, 2],    c: [255, 110, 195], p: 9,  ks: SoundID.Grass,  kd: 4,  hd: 5,  sz: 28 },
    PlanteraHook:       { d: [2, 166],    c: [150, 235, 95],  p: 9,  ks: SoundID.Grass,  kd: 6,  hd: 6,  sz: 24 },
    ShroomiteMushroom:  { d: [41, 59],    c: [95, 165, 255],  p: 11, ks: SoundID.Item10, kd: 4,  hd: 7,  sz: 28 },
    SoulWisp:           { d: [180, 59],   c: [125, 225, 255], p: 10, ks: SoundID.Item25, kd: 4,  hd: 7,  sz: 26 },
    SpectreEcho:        { d: [180, 59],   c: [130, 230, 255], p: 10, ks: null,           kd: 6,  hd: 5,  sz: 24, skipExpiry: true },
    PumpkinBomb:        { d: [6, 174],    c: [255, 145, 35],  p: 12, ks: null,           kd: 0,  hd: 7,  sz: 34 },
    PumpkinScythe:      { d: [6, 174],    c: [255, 150, 40],  p: 12, ks: SoundID.Item10, kd: 0,  hd: 5,  sz: 28 },
    PineNeedle:         { d: [3, 76],     c: [175, 235, 195], p: 16, ks: SoundID.Grass,  kd: 0,  hd: 5,  sz: 22 },
    EclipseFlare:       { d: [6, 27],     c: [255, 130, 45],  p: 12, ks: SoundID.Item20, kd: 4,  hd: 7,  sz: 28 },
    BlackSun:           { d: [6, 27],     c: [255, 115, 45],  p: 12, ks: SoundID.Item14, kd: 10, hd: 6,  sz: 34 },
    BlackHole:          { d: [27, 62],    c: [180, 95, 255],  p: 0,  ks: null,           kd: 0,  hd: 6,  sz: 32 },
    GolemFist:          { d: [148, 6],    c: [255, 180, 55],  p: 13, ks: SoundID.Dig,    kd: 8,  hd: 6,  sz: 30 },
    LihzahrdBoulder:    { d: [148, 31],   c: [255, 170, 55],  p: 22, ks: null,           kd: 0,  hd: 8,  sz: 32 },
    LihzahrdTrap:       { d: [148, 6],    c: [255, 180, 60],  p: 22, ks: SoundID.Dig,    kd: 4,  hd: 4,  sz: 26 },
    StickDart:          { d: [46, 61],    c: [155, 240, 95],  p: 19, ks: SoundID.Dig,    kd: 8,  hd: 7,  sz: 22, dynamic: 'dart' },
    TikiTotem:          { d: [61, 46],    c: [155, 235, 90],  p: 19, ks: SoundID.Dig,    kd: 6,  hd: 5,  sz: 26 },
    GraveHand:          { d: [180, 31],   c: [135, 210, 255], p: 23, ks: SoundID.Dig,    kd: 8,  hd: 5,  sz: 26 },
    GraveRite:          { d: [180, 59],   c: [135, 215, 255], p: 23, ks: null,           kd: 4,  hd: 6,  sz: 28 },
    MartianArc:         { d: [226, 59],   c: [95, 240, 255],  p: 14, ks: SoundID.Item10, kd: 8,  hd: 7,  sz: 26 },
    MartianRay:         { d: [226, 59],   c: [95, 245, 255],  p: 14, ks: null,           kd: 6,  hd: 6,  sz: 28, skipExpiry: true },
    EmpressLance:       { d: [267, 242],  c: [255, 185, 245], p: 15, ks: SoundID.Item25, kd: 8,  hd: 7,  sz: 28 },
    DragonFlame:        { d: [6, 31],     c: [255, 125, 35],  p: 17, ks: null,           kd: 6,  hd: 6,  sz: 24, skipExpiry: true },
    ExhaustJet:         { d: [6, 31],     c: [255, 145, 45],  p: 25, ks: null,           kd: 5,  hd: 5,  sz: 22, skipExpiry: true },
    Sharkron:           { d: [33, 172],   c: [95, 205, 255],  p: 10, ks: SoundID.Splash, kd: 4,  hd: 7,  sz: 28 },
    Sharknado:          { d: [33, 16],    c: [120, 215, 255], p: 10, ks: SoundID.Splash, kd: 8,  hd: 5,  sz: 30 },
    TempestStrike:      { d: [226, 76],   c: [165, 215, 255], p: 24, ks: null,           kd: 4,  hd: 4,  sz: 28 },
    LunarSigil:         { d: [229, 62],   c: [135, 175, 255], p: 18, ks: SoundID.Item25, kd: 8,  hd: 5,  sz: 30 },
    Severance:          { d: [27, 228],   c: [185, 120, 255], p: 6,  ks: null,           kd: 6,  hd: 6,  sz: 26, skipExpiry: true },
    PhantomEcho:        { d: [180, 62],   c: [155, 215, 255], p: 10, ks: null,           kd: 6,  hd: 5,  sz: 24, skipExpiry: true },

    // ---- Endgame (Terra, Pillars, Moon Lord, Zenith) ----
    TerraBeam:          { d: [107, 228],  c: [125, 255, 155], p: 21, ks: SoundID.Item10, kd: 5,  hd: 5,  sz: 30 },
    CursedHolySword:    { d: [75, 228],   c: [155, 255, 120], p: 21, ks: null,           kd: 0,  hd: 5,  sz: 30 },
    SunlightBeam:       { d: [228, 6],    c: [255, 225, 110], p: 5,  ks: null,           kd: 6,  hd: 6,  sz: 30 },
    TwilightCrescent:   { d: [27, 62],    c: [195, 115, 255], p: 0,  ks: SoundID.Item10, kd: 8,  hd: 4,  sz: 28 },
    ShadeStorm:         { d: [27, 62],    c: [175, 95, 255],  p: 0,  ks: null,           kd: 8,  hd: 5,  sz: 30 },
    SolarJavelin:       { d: [259, 6],    c: [255, 165, 45],  p: 26, ks: SoundID.Item10, kd: 8,  hd: 0,  sz: 30 },
    SolarTrail:         { d: [259, 6],    c: [255, 155, 40],  p: 26, ks: null,           kd: 5,  hd: 5,  sz: 22, skipExpiry: true },
    VortexSingularity:  { d: [229, 59],   c: [85, 255, 220],  p: 27, ks: SoundID.Item25, kd: 10, hd: 6,  sz: 32 },
    StarNode:           { d: [88, 59],    c: [115, 215, 255], p: 29, ks: SoundID.Item25, kd: 5,  hd: 6,  sz: 28 },
    StarweaverDragon:   { d: [88, 228],   c: [135, 225, 255], p: 29, ks: null,           kd: 4,  hd: 6,  sz: 26 },
    NyanComet:          { d: [242, 59],   c: [255, 175, 240], p: 15, ks: SoundID.Item10, kd: 8,  hd: 6,  sz: 30 },
    WrathComet:         { d: [242, 228],  c: [255, 165, 215], p: 7,  ks: null,           kd: 6,  hd: 6,  sz: 32 },
    TerrarianYoyo:      { d: [107, 228],  c: [120, 255, 165], p: 21, ks: null,           kd: 6,  hd: 6,  sz: 26 },
    ZenithPhantom:      { d: [242, 228],  c: [235, 215, 255], p: 15, ks: null,           kd: 6,  hd: 6,  sz: 28, skipExpiry: true },

    // ---- Legendary Sticks & Boss Projectiles ----
    MoonCrescent:       { d: [242, 228],  c: [255, 195, 230], p: 7,  ks: SoundID.Item25, kd: 9,  hd: 5,  sz: 26 },
    WandSpell:          { d: [60, 228],   c: [255, 125, 75],  p: 18, ks: null,           kd: 0,  hd: 4,  sz: 28, dynamic: 'wand' },
    WeatherBall:        { d: [135, 226],  c: [155, 230, 255], p: 24, ks: SoundID.Item54, kd: 6,  hd: 5,  sz: 26, dynamic: 'weather' },
    ReimuOfuda:         { d: [60, 228],   c: [255, 115, 115], p: 1,  ks: SoundID.Item25, kd: 9,  hd: 8,  sz: 24 },
    ReimuFantasyOrb:    { d: [242, 228],  c: [255, 200, 140], p: 15, ks: SoundID.Item25, kd: 11, hd: 9,  sz: 30 },
    ReimuYinYang:       { d: [60, 63],    c: [255, 155, 155], p: 1,  ks: SoundID.Item25, kd: 8,  hd: 7,  sz: 26 },
    ReimuBarrier:       { d: [60, 228],   c: [255, 145, 145], p: 1,  ks: null,           kd: 8,  hd: 6,  sz: 26 },
    MoonBossStar:       { d: [242, 228],  c: [255, 195, 230], p: 7,  ks: SoundID.Item25, kd: 9,  hd: 8,  sz: 26 },
    NamiWeatherBall:    { d: [135, 226],  c: [155, 230, 255], p: 24, ks: SoundID.Item54, kd: 9,  hd: 8,  sz: 26, dynamic: 'weather' },
    NamiLightning:      { d: [226, 228],  c: [255, 240, 130], p: 24, ks: null,           kd: 0,  hd: 8,  sz: 28, skipExpiry: true },
    GokuKiBlast:        { d: [59, 226],   c: [105, 215, 255], p: 29, ks: SoundID.Item10, kd: 6,  hd: 8,  sz: 26, dynamic: 'goku' },
    DumbledoreBolt:     { d: [60, 228],   c: [255, 120, 75],  p: 18, ks: SoundID.Item10, kd: 4,  hd: 8,  sz: 28, dynamic: 'wand' },
};

let typeTable = null;
function getProfile(proj) {
    if (!proj) return null;
    if (!typeTable) {
        typeTable = new Map();
        for (const [name, cfg] of Object.entries(PROFILES)) {
            try {
                const t = Number(ModProjectile.getTypeByName(name));
                if (t > 0) typeTable.set(t, cfg);
            } catch (e) { }
        }
    }
    const base = typeTable.get(proj.type);
    if (!base) return null;
    if (!base.dynamic) return base;

    const ai = new ProjAI(proj, false);
    const m = Math.round(ai[1]);
    if (base.dynamic === 'goku') {
        // Skip Kamehameha beam mode (ai1 === 1); it manages its own impact dust
        if (m === 1) return null;
        return base;
    }
    if (base.dynamic === 'dart') {
        if (m === 1) return { ...base, d: [148, 61], c: [255, 185, 75], p: 22 };
        return base;
    }
    if (base.dynamic === 'wand') {
        if (m === 0) return { ...base, d: [60, 242], c: [255, 70, 60],  p: 1 };
        if (m === 1) return { ...base, d: [6, 228],  c: [255, 150, 55], p: 4 };
        if (m === 2) return { ...base, d: [61, 75],  c: [75, 255, 110], p: 8, sz: 34 };
        if (m === 3) return { ...base, d: [6, 228],  c: [255, 175, 50], p: 13 };
        if (m === 4) return { ...base, d: [59, 180], c: [155, 220, 255], p: 10 };
        return base;
    }
    if (base.dynamic === 'weather') {
        if (m === 0) return { ...base, d: [135, 33], c: [110, 195, 255], p: 10 };
        if (m === 1) return { ...base, d: [6, 31],   c: [255, 135, 50],  p: 4 };
        if (m === 2 || m === 4) return { ...base, d: [226, 228], c: [255, 240, 100], p: 5 };
        if (m === 3) return { ...base, d: [16, 135], c: [200, 235, 255], p: 24, sz: 32 };
        return base;
    }
    return base;
}

function getVel(proj) {
    let vx = 0, vy = 0;
    try {
        vx = Number(proj.oldVelocity?.X) || Number(proj.velocity?.X) || 0;
        vy = Number(proj.oldVelocity?.Y) || Number(proj.velocity?.Y) || 0;
    } catch (e) { }
    return { vx, vy, sp: Math.hypot(vx, vy) };
}

function emitDirectionalBurst(x, y, baseAngle, spread, count, dusts, col, speed, scale, sparkles = 2) {
    if (Main.netMode === 2) return;
    for (let i = 0; i < count; i++) {
        const a = baseAngle + (Math.random() - 0.5) * spread;
        const sp = speed * (0.45 + Math.random() * 0.85);
        try {
            dust(
                x + (Math.random() - 0.5) * 6,
                y + (Math.random() - 0.5) * 6,
                dusts[i % dusts.length],
                Math.cos(a) * sp,
                Math.sin(a) * sp,
                scale * (0.8 + Math.random() * 0.45),
                true
            );
        } catch (e) { break; }
    }
    const sc = Color.new(col[0], col[1], col[2], 0);
    for (let i = 0; i < sparkles; i++) {
        const a = baseAngle + (Math.random() - 0.5) * (spread * 1.15);
        const sp = speed * (0.35 + Math.random() * 0.55);
        sparkle(x, y, sc, 0.75 + Math.random() * 0.45, Math.cos(a) * sp, Math.sin(a) * sp, 16 + Math.floor(Math.random() * 8));
    }
}

function modeForPalette(p, isGround) {
    switch (p) {
        case 0: case 6: case 20: case 28: return isGround ? ImpactMode.VoidRift : ImpactMode.VoidRift;
        case 1: return ImpactMode.OrganicSplat;
        case 2: case 10: case 23: case 29: return ImpactMode.SpectralWisp;
        case 3: case 8: case 9: case 19: return ImpactMode.OrganicSplat;
        case 4: case 22: return isGround ? ImpactMode.ShockCrater : ImpactMode.MetalSpark;
        case 5: case 7: case 15: return isGround ? ImpactMode.CrystalShatter : ImpactMode.HolyStar;
        case 11: case 33: case 34: return isGround ? ImpactMode.FrostCrack : ImpactMode.CrystalShatter;
        case 12: case 17: case 26: return isGround ? ImpactMode.ShockCrater : ImpactMode.PlasmaBurn;
        case 13: case 25: return ImpactMode.ShockCrater;
        case 14: case 24: case 27: return ImpactMode.LightningFork;
        case 16: return isGround ? ImpactMode.FrostCrack : ImpactMode.CrystalShatter;
        case 18: return ImpactMode.RunicSeal;
        case 21: return isGround ? ImpactMode.ShockCrater : ImpactMode.SlashArc;
        case 30: case 37: return ImpactMode.WoodChips;
        case 31: case 32: return ImpactMode.MetalSpark;
        case 35: case 36: return ImpactMode.SandSplash;
        case 38: return isGround ? ImpactMode.VoidRift : ImpactMode.SlashArc;
        case 39: return ImpactMode.LightningFork;
        default: return isGround ? ImpactMode.MetalSpark : ImpactMode.SlashArc;
    }
}

function emitHitImpact(proj, target) {
    if (Main.netMode === 2 || !proj || !target) return;
    const cfg = getProfile(proj);
    if (!cfg) return;

    // Contact point between projectile and struck target (clamped inside target bounds for big bosses)
    const pc = proj.Center, tc = target.Center;
    const hx = Math.max(target.position.X, Math.min(target.position.X + target.width, (pc.X + tc.X) * 0.5));
    const hy = Math.max(target.position.Y, Math.min(target.position.Y + target.height, (pc.Y + tc.Y) * 0.5));
    const { vx, vy, sp } = getVel(proj);
    const strikeAngle = sp > 0.5 ? Math.atan2(vy, vx) : Math.atan2(tc.Y - pc.Y, tc.X - pc.X);

    if (cfg.hd > 0) {
        emitDirectionalBurst(hx, hy, strikeAngle, 1.85, cfg.hd, cfg.d, cfg.c, 4.2, 1.1, 2);
    } else {
        sparkle(hx, hy, Color.new(cfg.c[0], cfg.c[1], cfg.c[2], 0), 0.95, Math.cos(strikeAngle) * 2, Math.sin(strikeAngle) * 2, 18);
    }

    if (cfg.hf !== false) {
        const hitMode = cfg.hm ?? modeForPalette(cfg.p, false);
        tryFlash(proj, hx, hy, Math.round((cfg.sz || 26) * 0.96), hitMode, cfg.p, strikeAngle);
    }
    if (cfg.hs !== null && cfg.hs !== undefined) {
        sound(cfg.hs, hx, hy, 0.38, 0.1, 0.15);
    }
}

export class StickProjectileImpacts extends GlobalProjectile {
    constructor() {
        super();
        registerStrikeHitFX((src, npc) => emitHitImpact(src, npc));
    }

    OnHitNPC(proj, npc) {
        emitHitImpact(proj, npc);
    }

    OnHitPlayer(proj, player) {
        emitHitImpact(proj, player);
    }

    OnKill(proj, timeLeft) {
        if (Main.netMode === 2 || !proj) return;
        const cfg = getProfile(proj);
        if (!cfg) return;

        const c = proj.Center;
        const { vx, vy, sp } = getVel(proj);
        const hitBlockOrEarly = timeLeft > 0;

        if (!hitBlockOrEarly) {
            if (cfg.skipExpiry) return;
            const count = Math.max(4, Math.min(8, cfg.kd || 5));
            emitDirectionalBurst(c.X, c.Y, 0, Math.PI * 2, count, cfg.d, cfg.c, 2.2, 0.95, 2);
            return;
        }

        // Wall / solid impact or terminal pierce hit: directional themed rebound + bespoke block impact!
        const reboundAngle = sp > 0.5 ? Math.atan2(-vy, -vx) : 0;
        const spread = sp > 0.5 ? 2.1 : Math.PI * 2;
        if (cfg.kd > 0) {
            emitDirectionalBurst(c.X, c.Y, reboundAngle, spread, cfg.kd, cfg.d, cfg.c, 3.8, 1.15, 2);
        } else {
            const sc = Color.new(cfg.c[0], cfg.c[1], cfg.c[2], 0);
            for (let i = 0; i < 2; i++) {
                const a = reboundAngle + (Math.random() - 0.5) * spread;
                sparkle(c.X, c.Y, sc, 0.9, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 18);
            }
        }

        if (cfg.kf !== false) {
            const groundMode = cfg.gm ?? modeForPalette(cfg.p, true);
            tryFlash(proj, c.X, c.Y, cfg.sz || 26, groundMode, cfg.p, reboundAngle);
        }

        if (cfg.ks !== null && cfg.ks !== undefined) {
            sound(cfg.ks, c.X, c.Y, 0.36, 0.12, 0.16);
        }
    }
}
