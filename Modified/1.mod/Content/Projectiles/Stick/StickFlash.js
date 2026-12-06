import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, glow, drawFlare } from './../../Sticks/StickFX.js';

const { Color } = Modules;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

export const ImpactMode = {
    Glow: 0,
    Ring: 1,
    Flare: 2,
    WoodChips: 3,      // Flying wood/bone splinters + warm dust puff (no neon glow!)
    MetalSpark: 4,     // Crisp hot directional ricochet sparks & streak cross
    SlashArc: 5,       // Razor-sharp oriented VfxSlash crescent along swing angle
    PlasmaBurn: 6,     // Searing energy slash + sizzling snap arcs (Phaseblades/Fire/Solar)
    CrystalShatter: 7, // Flying angular crystal/gem shards + prism hex glint
    OrganicSplat: 8,   // Directional splat + spinning leaves/petals/droplets
    VoidRift: 9,       // Dark abyssal vortex core + neon outer rupture ring
    HolyStar: 10,      // Crisp rotating VfxImpact sunburst + 4-pt radiant cross
    ShockCrater: 11,   // Ground/heavy VfxCrack fracture + double shockwave ring + smoke
    LightningFork: 12, // 3 jagged branching electric bolts + snap core
    SpectralWisp: 13,  // Spiraling ghostly swirl + trailing wisp strands
    FrostCrack: 14,    // Spinning crystalline snowflake + radiating ice needles
    SandSplash: 15,    // Billowing sand/water/honey impact splash plume
    RunicSeal: 16,     // Rotating sacred rune + geometric hex seal
};

// Palettes 0..29 (legacy indices preserved!) + 30..41 (distinct material/element palettes)
const PALETTES = [
    { body: [120, 40, 220], core: [200, 160, 255], ring: [150, 60, 255], ring2: [120, 255, 160], light: [0.5, 0.15, 0.8] },  // 0 night
    { body: [200, 25, 25], core: [255, 180, 160], ring: [230, 40, 40], ring2: [255, 210, 190], light: [0.8, 0.15, 0.1] },   // 1 blood
    { body: [50, 160, 255], core: [210, 245, 255], ring: [90, 200, 255], ring2: [220, 255, 255], light: [0.2, 0.5, 0.9] },  // 2 ghost
    { body: [255, 160, 20], core: [255, 235, 160], ring: [255, 190, 40], ring2: [255, 245, 180], light: [0.8, 0.55, 0.1] }, // 3 honey/gold
    { body: [255, 110, 30], core: [255, 225, 170], ring: [255, 140, 40], ring2: [255, 235, 200], light: [0.9, 0.45, 0.1] }, // 4 mech
    { body: [255, 200, 60], core: [255, 250, 220], ring: [255, 215, 90], ring2: [255, 255, 235], light: [0.9, 0.8, 0.35] }, // 5 holy (Excalibur)
    { body: [40, 200, 90], core: [215, 255, 225], ring: [150, 60, 255], ring2: [90, 255, 140], light: [0.35, 0.7, 0.45] },  // 6 true night
    { body: [255, 110, 200], core: [255, 245, 220], ring: [255, 200, 90], ring2: [255, 150, 230], light: [0.9, 0.55, 0.75] }, // 7 true excalibur
    { body: [60, 220, 80], core: [220, 255, 200], ring: [110, 240, 70], ring2: [230, 255, 160], light: [0.3, 0.85, 0.25] }, // 8 chlorophyte
    { body: [235, 60, 150], core: [255, 220, 240], ring: [255, 110, 190], ring2: [140, 230, 90], light: [0.8, 0.25, 0.55] }, // 9 plantera
    { body: [70, 140, 255], core: [230, 248, 255], ring: [120, 200, 255], ring2: [220, 245, 255], light: [0.25, 0.5, 0.95] }, // 10 spectre
    { body: [40, 90, 240], core: [200, 225, 255], ring: [70, 140, 255], ring2: [170, 210, 255], light: [0.15, 0.35, 0.9] }, // 11 shroomite
    { body: [255, 120, 20], core: [255, 235, 160], ring: [255, 150, 30], ring2: [255, 220, 120], light: [1.0, 0.55, 0.1] }, // 12 pumpkin
    { body: [255, 150, 40], core: [255, 250, 220], ring: [255, 190, 70], ring2: [255, 240, 190], light: [1.0, 0.6, 0.2] },  // 13 golem sun
    { body: [50, 200, 240], core: [230, 255, 255], ring: [90, 240, 220], ring2: [200, 255, 250], light: [0.25, 0.8, 0.95] }, // 14 martian
    { body: [230, 140, 255], core: [255, 250, 245], ring: [255, 170, 220], ring2: [150, 220, 255], light: [0.8, 0.6, 1.0] }, // 15 empress
    { body: [220, 60, 60], core: [255, 245, 200], ring: [80, 200, 100], ring2: [255, 220, 90], light: [0.8, 0.6, 0.3] },    // 16 festive
    { body: [255, 100, 30], core: [255, 235, 180], ring: [255, 140, 40], ring2: [255, 80, 40], light: [1.0, 0.45, 0.1] },   // 17 betsy
    { body: [90, 120, 255], core: [235, 240, 255], ring: [130, 160, 255], ring2: [255, 150, 60], light: [0.5, 0.55, 1.0] }, // 18 cultist
    { body: [110, 200, 50], core: [235, 255, 200], ring: [140, 220, 70], ring2: [200, 120, 50], light: [0.4, 0.75, 0.2] },  // 19 tiki
    { body: [140, 70, 220], core: [240, 225, 255], ring: [170, 110, 255], ring2: [220, 190, 255], light: [0.5, 0.3, 0.8] }, // 20 beetle
    { body: [60, 230, 100], core: [245, 255, 240], ring: [120, 255, 140], ring2: [255, 240, 140], light: [0.35, 0.9, 0.4] }, // 21 terra
    { body: [230, 140, 30], core: [255, 240, 190], ring: [255, 170, 50], ring2: [200, 110, 30], light: [0.8, 0.5, 0.15] },  // 22 lihzahrd
    { body: [80, 150, 255], core: [230, 245, 255], ring: [120, 190, 255], ring2: [220, 220, 200], light: [0.25, 0.5, 0.9] }, // 23 grave
    { body: [120, 160, 255], core: [250, 252, 255], ring: [170, 200, 255], ring2: [230, 240, 255], light: [0.5, 0.6, 1.0] }, // 24 storm
    { body: [255, 130, 30], core: [255, 245, 210], ring: [255, 170, 60], ring2: [200, 200, 200], light: [1.0, 0.55, 0.15] }, // 25 rocket
    { body: [255, 120, 20], core: [255, 250, 220], ring: [255, 180, 50], ring2: [255, 90, 20], light: [1.0, 0.6, 0.2] },    // 26 solar
    { body: [40, 220, 190], core: [230, 255, 250], ring: [80, 255, 220], ring2: [150, 255, 240], light: [0.2, 0.8, 0.7] },  // 27 vortex
    { body: [240, 80, 220], core: [255, 235, 255], ring: [255, 120, 230], ring2: [170, 120, 255], light: [0.8, 0.3, 0.8] }, // 28 nebula
    { body: [70, 160, 255], core: [240, 250, 255], ring: [120, 200, 255], ring2: [200, 240, 255], light: [0.3, 0.6, 1.0] }, // 29 stardust
    // New material & family palettes (30..41)
    { body: [170, 118, 68], core: [224, 178, 120], ring: [142, 96, 52], ring2: [205, 165, 112], light: [0.18, 0.12, 0.06] }, // 30 wood
    { body: [210, 222, 238], core: [255, 255, 255], ring: [255, 205, 130], ring2: [185, 205, 230], light: [0.45, 0.45, 0.5] }, // 31 steel/iron/silver/titanium
    { body: [235, 136, 70], core: [255, 232, 170], ring: [120, 220, 255], ring2: [255, 180, 110], light: [0.55, 0.35, 0.18] }, // 32 copper/tin
    { body: [130, 225, 255], core: [245, 252, 255], ring: [90, 195, 255], ring2: [210, 245, 255], light: [0.35, 0.72, 0.95] }, // 33 frost/ice
    { body: [232, 95, 255], core: [255, 235, 255], ring: [120, 225, 255], ring2: [255, 165, 235], light: [0.65, 0.35, 0.85] }, // 34 crystal/mirror
    { body: [65, 185, 255], core: [215, 248, 255], ring: [90, 220, 245], ring2: [185, 245, 255], light: [0.22, 0.62, 0.85] },  // 35 water/ocean/fishron
    { body: [228, 188, 112], core: [255, 238, 182], ring: [205, 152, 78], ring2: [245, 218, 150], light: [0.45, 0.36, 0.18] }, // 36 sand/desert
    { body: [225, 214, 188], core: [255, 250, 235], ring: [188, 174, 146], ring2: [235, 225, 202], light: [0.3, 0.28, 0.24] }, // 37 bone/femur
    { body: [255, 36, 72], core: [255, 236, 130], ring: [255, 58, 88], ring2: [255, 214, 96], light: [0.95, 0.22, 0.32] },     // 38 crimson-gold rupture / shrine
    { body: [75, 235, 255], core: [255, 90, 210], ring: [255, 230, 80], ring2: [90, 255, 160], light: [0.45, 0.85, 0.95] },    // 39 neon rhythm/prismatic
    { body: [85, 220, 95], core: [220, 255, 185], ring: [130, 235, 80], ring2: [255, 180, 90], light: [0.3, 0.75, 0.25] },     // 40 nature/grass
    { body: [215, 45, 95], core: [255, 175, 200], ring: [255, 75, 115], ring2: [175, 35, 75], light: [0.75, 0.2, 0.35] },      // 41 ruby/crimson/adamantite
];

const pal = (proj) => PALETTES[Math.round(new ProjAI(proj)[2]) || 0] ?? PALETTES[0];
const rgba = (r, g, b, a) => {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
};

export class StickFlash extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Life = 18;

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = this.Life;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        proj.velocity = Modules.Vector2.new(proj.velocity.X * 0.85, proj.velocity.Y * 0.85);
        const ai = new ProjAI(proj);
        const size = ai[0] || 40, mode = Math.round(ai[1]) || 0;
        // WoodChips / Bone splinters emit minimal light (realistic physical impact, not neon glow!)
        const dim = mode === ImpactMode.WoodChips || mode === ImpactMode.SandSplash ? 0.25 : 1;
        const k = (proj.timeLeft / this.Life) * dim;
        const L = pal(proj).light, f = k * size / 40;
        AddLight(proj.Center, L[0] * f, L[1] * f, L[2] * f);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj);
            const size = Math.max(12, ai[0] || 40);
            const mode = Math.round(ai[1]) || 0;
            const t = 1 - proj.timeLeft / this.Life; // 0 -> 1
            const fade = t < 0.18 ? 1 : Math.max(0, 1 - (t - 0.18) / 0.82);
            const ease = 1 - Math.pow(1 - t, 2.5);
            const x = proj.Center.X, y = proj.Center.Y;
            const rot = Number(proj.rotation) || 0;
            const seed = (proj.whoAmI * 1.6180339) % 6.283;
            const P = pal(proj);

            // ---- MODE 3: WOOD / BONE CHIPS (opaque physical splinters + warm puff, zero neon orb) ----
            if (mode === ImpactMode.WoodChips) {
                const puff = fxTexture('SandPuff');
                const shard = fxTexture('TiShard') || fxTexture('SmearBar');
                if (puff) {
                    const ps = (size * (0.45 + 0.75 * ease)) / puff.Width;
                    drawFX(puff, x, y, rgba(P.body[0], P.body[1], P.body[2], 170 * fade), seed + t * 0.6, puff.Width / 2, puff.Height / 2, ps, ps);
                }
                if (shard) {
                    for (let i = 0; i < 5; i++) {
                        const a = rot + (i - 2) * 0.55 + Math.sin(seed + i * 2.1) * 0.28;
                        const dist = size * (0.18 + 0.92 * ease) * (0.7 + (i % 3) * 0.2);
                        const sc = (size / 42) * (1.0 - t * 0.45);
                        drawFX(shard, x + Math.cos(a) * dist, y + Math.sin(a) * dist + t * t * 14,
                            rgba(i % 2 === 0 ? P.body[0] : P.core[0], i % 2 === 0 ? P.body[1] : P.core[1], i % 2 === 0 ? P.body[2] : P.core[2], 235 * fade),
                            a + t * (i % 2 ? 4.5 : -4.5), shard.Width / 2, shard.Height / 2, sc * 0.9, sc * 0.55);
                    }
                }
                return false;
            }

            // ---- MODE 4: METAL SPARK (crisp ricochet spark needles + hot snap flash) ----
            if (mode === ImpactMode.MetalSpark) {
                const ray = fxTexture('Ray');
                const snap = fxTexture('Snap');
                if (snap && t < 0.55) {
                    const sf = 1 - t / 0.55;
                    const sc = (size * (0.7 + 0.6 * t)) / snap.Width;
                    drawFX(snap, x, y, glow(...P.core, sf * 0.95), rot, snap.Width / 2, snap.Height / 2, sc, sc * 0.8);
                }
                if (ray) {
                    for (let i = 0; i < 6; i++) {
                        const a = rot + (i - 2.5) * 0.48 + (i % 2 ? 0.14 : -0.14);
                        const dist = size * (0.15 + 0.95 * ease) * (0.65 + (i % 3) * 0.22);
                        const len = (size * (0.55 - 0.35 * t)) / ray.Width;
                        const col = i % 2 === 0 ? glow(...P.core, fade) : glow(...P.ring, fade * 0.9);
                        drawFX(ray, x + Math.cos(a) * dist, y + Math.sin(a) * dist, col, a, ray.Width / 2, ray.Height / 2, len, 0.32 * fade);
                    }
                }
                return false;
            }

            // ---- MODE 5: SLASH ARC (razor-sharp oriented VfxSlash crescent along swing tangent) ----
            if (mode === ImpactMode.SlashArc) {
                const slash = fxTexture('VfxSlash');
                const ray = fxTexture('Ray');
                const arcRot = rot + Math.PI * 0.5; // VfxSlash convex arc faces UP (-PI/2) -> +PI/2 aligns forward
                if (slash) {
                    const sc = (size * (1.2 + 0.75 * ease)) / slash.Width;
                    drawFX(slash, x, y, rgba(14, 4, 16, 175 * fade), arcRot, slash.Width / 2, slash.Height / 2, sc * 1.08, sc * 0.88);
                    drawFX(slash, x, y, glow(...P.body, fade * 0.95), arcRot, slash.Width / 2, slash.Height / 2, sc, sc * 0.82);
                    drawFX(slash, x, y, glow(...P.core, fade * 0.9), arcRot, slash.Width / 2, slash.Height / 2, sc * 0.76, sc * 0.56);
                }
                if (ray && t < 0.65) {
                    const rf = 1 - t / 0.65;
                    drawFX(ray, x, y, glow(...P.core, rf), rot, ray.Width / 2, ray.Height / 2, (size * 1.9) / ray.Width, 0.38 * rf);
                }
                return false;
            }

            // ---- MODE 6: PLASMA BURN (searing X-slash + snap scorch — Phaseblades/Solar/Fire) ----
            if (mode === ImpactMode.PlasmaBurn) {
                const ray = fxTexture('Ray'), snap = fxTexture('Snap');
                const s = size * (0.85 + 0.65 * ease);
                if (ray) {
                    const lw = (s * 1.95) / ray.Width;
                    drawFX(ray, x, y, glow(...P.body, fade * 0.95), rot, ray.Width / 2, ray.Height / 2, lw, 0.52 * fade);
                    drawFX(ray, x, y, glow(...P.core, fade), rot, ray.Width / 2, ray.Height / 2, lw * 0.82, 0.24 * fade);
                    drawFX(ray, x, y, glow(...P.ring, fade * 0.8), rot + 1.15, ray.Width / 2, ray.Height / 2, lw * 0.62, 0.28 * fade);
                }
                if (snap) {
                    const sc = (s * 1.05) / snap.Width;
                    drawFX(snap, x, y, glow(...P.core, fade * 0.9), rot + t * 0.9, snap.Width / 2, snap.Height / 2, sc, sc);
                }
                return false;
            }

            // ---- MODE 7: CRYSTAL SHATTER (faceted shards + prism hex burst) ----
            if (mode === ImpactMode.CrystalShatter) {
                const shard = fxTexture('IceShard') || fxTexture('TiShard');
                const hex = fxTexture('Hex');
                if (hex) {
                    const hs = (size * (0.45 + 1.1 * ease)) / hex.Width;
                    drawFX(hex, x, y, glow(...P.ring, fade * 0.82), seed + t * 0.8, hex.Width / 2, hex.Height / 2, hs, hs);
                }
                if (shard) {
                    for (let i = 0; i < 6; i++) {
                        const a = seed + (i * Math.PI * 2) / 6 + rot * 0.3;
                        const dist = size * (0.2 + 0.95 * ease);
                        const sc = (size / 22) * (1 - t * 0.4);
                        const col = i % 2 === 0 ? glow(...P.core, fade) : glow(...P.body, fade * 0.92);
                        drawFX(shard, x + Math.cos(a) * dist, y + Math.sin(a) * dist, col, a, shard.Width / 2, shard.Height / 2, sc, sc * 0.72);
                    }
                }
                return false;
            }

            // ---- MODE 8: ORGANIC SPLAT (splatter burst + fluttering leaves/petals) ----
            if (mode === ImpactMode.OrganicSplat) {
                const splat = fxTexture('Splat');
                const leaf = fxTexture('Leaf');
                if (splat) {
                    const sc = (size * (0.65 + 0.9 * ease)) / splat.Width;
                    drawFX(splat, x, y, rgba(P.body[0], P.body[1], P.body[2], 210 * fade), rot, splat.Width / 2, splat.Height / 2, sc, sc * 0.85);
                    drawFX(splat, x, y, glow(...P.core, fade * 0.55), rot + 0.4, splat.Width / 2, splat.Height / 2, sc * 0.65, sc * 0.65);
                }
                if (leaf) {
                    for (let i = 0; i < 5; i++) {
                        const a = rot + (i - 2) * 0.65 + Math.sin(seed + i) * 0.25;
                        const dist = size * (0.22 + 0.95 * ease);
                        const sc = (size / 26) * (1 - t * 0.35);
                        drawFX(leaf, x + Math.cos(a) * dist, y + Math.sin(a) * dist + t * 8,
                            rgba(P.ring[0], P.ring[1], P.ring[2], 235 * fade), a + t * 3.5, leaf.Width / 2, leaf.Height / 2, sc, sc);
                    }
                }
                return false;
            }

            // ---- MODE 9: VOID RIFT (abyssal dark vortex + neon rupture ring) ----
            if (mode === ImpactMode.VoidRift) {
                const vort = fxTexture('VfxVortex') || fxTexture('Swirl');
                const ring = fxTexture('Ring');
                const r = size * (0.55 + 0.85 * ease);
                if (vort) {
                    const vs = (r * 2.1) / vort.Width;
                    drawFX(vort, x, y, rgba(10, 2, 18, 225 * fade), rot + t * 2.4, vort.Width / 2, vort.Height / 2, vs, vs);
                    drawFX(vort, x, y, glow(...P.body, fade * 0.9), rot - t * 3.2, vort.Width / 2, vort.Height / 2, vs * 0.82, vs * 0.82);
                }
                if (ring) {
                    const rs = (r * 2.2) / ring.Width;
                    drawFX(ring, x, y, glow(...P.ring2, fade * 0.85), 0, ring.Width / 2, ring.Height / 2, rs, rs);
                }
                return false;
            }

            // ---- MODE 10: HOLY STAR (rotating VfxImpact starburst + crisp 4-pt radiant cross) ----
            if (mode === ImpactMode.HolyStar) {
                const imp = fxTexture('VfxImpact');
                if (imp) {
                    const sc = (size * (0.9 + 1.1 * ease)) / imp.Width;
                    drawFX(imp, x, y, glow(...P.body, fade * 0.92), rot + t * 0.7, imp.Width / 2, imp.Height / 2, sc, sc);
                    drawFX(imp, x, y, glow(...P.core, fade * 0.88), -rot - t * 0.9, imp.Width / 2, imp.Height / 2, sc * 0.65, sc * 0.65);
                }
                drawFlare(x, y, (size / 36) * (1.25 - t * 0.6), glow(...P.core, fade), rot + t * 0.5);
                return false;
            }

            // ---- MODE 11: SHOCK CRATER (ground fracture VfxCrack + shockwave ring + debris smoke) ----
            if (mode === ImpactMode.ShockCrater) {
                const crack = fxTexture('VfxCrack');
                const ring = fxTexture('Ring');
                const puff = fxTexture('SandPuff');
                if (crack) {
                    const cs = (size * (1.1 + 0.55 * ease)) / crack.Width;
                    drawFX(crack, x, y, rgba(18, 12, 16, 200 * fade), seed, crack.Width / 2, crack.Height / 2, cs, cs);
                    drawFX(crack, x, y, glow(...P.ring, fade * 0.85), seed, crack.Width / 2, crack.Height / 2, cs * 0.95, cs * 0.95);
                }
                if (ring) {
                    const rs = (size * (0.35 + 1.45 * ease) * 2) / ring.Width;
                    drawFX(ring, x, y, glow(...P.body, fade * 0.85), 0, ring.Width / 2, ring.Height / 2, rs, rs * 0.62);
                }
                if (puff) {
                    const ps = (size * (0.6 + 0.85 * ease)) / puff.Width;
                    drawFX(puff, x, y - ease * 10, rgba(P.core[0], P.core[1], P.core[2], 125 * fade), seed + t, puff.Width / 2, puff.Height / 2, ps, ps * 0.75);
                }
                return false;
            }

            // ---- MODE 12: LIGHTNING FORK (jagged branching electric rays + snap core) ----
            if (mode === ImpactMode.LightningFork) {
                const ray = fxTexture('Ray'), snap = fxTexture('Snap');
                if (snap) {
                    const sc = (size * (0.8 + 0.5 * ease)) / snap.Width;
                    drawFX(snap, x, y, glow(...P.core, fade), seed + Math.floor(t * 6) * 1.1, snap.Width / 2, snap.Height / 2, sc, sc);
                }
                if (ray) {
                    for (let i = 0; i < 4; i++) {
                        const a1 = rot + (i - 1.5) * 0.95 + Math.sin(seed + i * 3 + Math.floor(t * 8)) * 0.35;
                        const seg1 = size * (0.45 + 0.4 * ease);
                        const mx = x + Math.cos(a1) * seg1 * 0.5, my = y + Math.sin(a1) * seg1 * 0.5;
                        drawFX(ray, mx, my, glow(...P.body, fade), a1, ray.Width / 2, ray.Height / 2, seg1 / ray.Width, 0.38 * fade);
                        const a2 = a1 + (i % 2 ? 0.65 : -0.65);
                        const seg2 = seg1 * 0.7;
                        const ex = x + Math.cos(a1) * seg1, ey = y + Math.sin(a1) * seg1;
                        drawFX(ray, ex + Math.cos(a2) * seg2 * 0.5, ey + Math.sin(a2) * seg2 * 0.5,
                            glow(...P.core, fade * 0.9), a2, ray.Width / 2, ray.Height / 2, seg2 / ray.Width, 0.24 * fade);
                    }
                }
                return false;
            }

            // ---- MODE 13: SPECTRAL WISP (swirling phantom vortex + ghost wisps) ----
            if (mode === ImpactMode.SpectralWisp) {
                const swirl = fxTexture('Swirl'), wisp = fxTexture('VfxWispTrail');
                if (swirl) {
                    const sc = (size * (0.75 + 0.9 * ease)) / swirl.Width;
                    drawFX(swirl, x, y - ease * 8, glow(...P.body, fade * 0.88), seed + t * 3.0, swirl.Width / 2, swirl.Height / 2, sc, sc);
                    drawFX(swirl, x, y - ease * 12, glow(...P.core, fade * 0.72), seed - t * 2.2, swirl.Width / 2, swirl.Height / 2, sc * 0.62, sc * 0.62);
                }
                if (wisp) {
                    for (let i = 0; i < 2; i++) {
                        const a = rot + (i === 0 ? -0.35 : 0.35);
                        const sc = (size * (0.8 + 0.7 * ease)) / wisp.Width;
                        drawFX(wisp, x + Math.cos(a) * size * 0.35 * ease, y + Math.sin(a) * size * 0.35 * ease,
                            glow(...P.ring, fade * 0.75), a, wisp.Width / 2, wisp.Height / 2, sc, sc * 0.55);
                    }
                }
                return false;
            }

            // ---- MODE 14: FROST CRACK (rotating snowflake crystal + radiating ice shards) ----
            if (mode === ImpactMode.FrostCrack) {
                const flake = fxTexture('SnowFlake'), shard = fxTexture('IceShard');
                if (flake) {
                    const fs = (size * (0.65 + 0.85 * ease)) / flake.Width;
                    drawFX(flake, x, y, glow(...P.core, fade * 0.95), seed + t * 1.4, flake.Width / 2, flake.Height / 2, fs, fs);
                    drawFX(flake, x, y, glow(...P.body, fade * 0.75), seed - t * 0.9, flake.Width / 2, flake.Height / 2, fs * 1.25, fs * 1.25);
                }
                if (shard) {
                    for (let i = 0; i < 4; i++) {
                        const a = rot + (i * Math.PI * 0.5) + 0.4;
                        const dist = size * (0.25 + 0.85 * ease);
                        const sc = (size / 22) * (1 - t * 0.35);
                        drawFX(shard, x + Math.cos(a) * dist, y + Math.sin(a) * dist,
                            glow(...P.ring, fade * 0.9), a, shard.Width / 2, shard.Height / 2, sc, sc * 0.75);
                    }
                }
                return false;
            }

            // ---- MODE 15: SAND / WATER SPLASH (billowing plume spraying off surface) ----
            if (mode === ImpactMode.SandSplash) {
                const puff = fxTexture('SandPuff'), splat = fxTexture('Splat');
                for (let i = 0; i < 4; i++) {
                    const a = rot + (i - 1.5) * 0.55;
                    const dist = size * (0.18 + 0.85 * ease) * (0.75 + (i % 2) * 0.3);
                    const tex = i % 2 === 0 ? (puff || splat) : (splat || puff);
                    if (!tex) continue;
                    const sc = (size * (0.45 + 0.55 * ease)) / tex.Width;
                    drawFX(tex, x + Math.cos(a) * dist, y + Math.sin(a) * dist - ease * 6,
                        rgba(P.body[0], P.body[1], P.body[2], 195 * fade), a + t * 1.4, tex.Width / 2, tex.Height / 2, sc, sc);
                }
                return false;
            }

            // ---- MODE 16: RUNIC SEAL (sacred geometric Rune + Hex expanding seal) ----
            if (mode === ImpactMode.RunicSeal) {
                const rune = fxTexture('Rune'), hex = fxTexture('Hex');
                if (hex) {
                    const hs = (size * (0.65 + 1.05 * ease)) / hex.Width;
                    drawFX(hex, x, y, glow(...P.body, fade * 0.9), rot + t * 1.2, hex.Width / 2, hex.Height / 2, hs, hs);
                }
                if (rune) {
                    const rs = (size * (0.55 + 0.85 * ease)) / rune.Width;
                    drawFX(rune, x, y, glow(...P.core, fade * 0.95), -rot - t * 1.6, rune.Width / 2, rune.Height / 2, rs, rs);
                }
                return false;
            }

            // ---- LEGACY MODE 1: EXPANDING RING ----
            if (mode === 1) {
                const tex = fxTexture('Ring');
                if (!tex) return false;
                const r = size * (0.25 + 0.75 * ease);
                const s = r * 2 / tex.Width, f1 = 1 - t;
                drawFX(tex, x, y, glow(...P.ring, f1), 0, tex.Width / 2, tex.Height / 2, s, s);
                drawFX(tex, x, y, glow(...P.ring2, f1 * 0.6), 0, tex.Width / 2, tex.Height / 2, s * 0.92, s * 0.92);
                return false;
            }

            // ---- LEGACY MODE 0 / 2: SOFT FLASH (+ FLARE) ----
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!tex) return false;
            const grow = 0.6 + 0.4 * Math.sin(Math.min(1, t * 2) * Math.PI / 2);
            const s = size * 2 * grow / tex.Width;
            drawFX(tex, x, y, glow(...P.body, fade), 0, tex.Width / 2, tex.Height / 2, s, s);
            drawFX(tex, x, y, glow(...P.core, fade), 0, tex.Width / 2, tex.Height / 2, s * 0.45, s * 0.45);
            if (mode === 2) drawFlare(x, y, size / 40 * (1.5 - t), glow(...P.core, fade), t * 0.6);
            return false;
        } catch (e) {
            return false;
        }
    }
}
