import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';

const { Color, Rand, Vector2 } = Modules;
const { DustID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// Invisible fiery explosion (Volcano Stick eruption / molten rock burst).
// ai0 = size in pixels, ai1 = 0 fire (sets enemies On Fire!) / 1 shockwave (Metal Stick, no fire)
// / 2 night burst (Night's Edge eclipse, Shadowflame) / 3 blood shock (EoC) / 4 honey burst (Bee, Poisoned)
// / 5 spectral burst (Ghost) / 6 steam blast (Mechanical) / 7 sun (Palladium) / 8 crystal (Mythril)
// / 9 petals (Orichalcum) / 10 crimson rock (Adamantite) / 11 royal gel (Queen Quarter Stick)
// / 12 cursed / 13 ichor / 14 holy / 15 chlorophyte / 16 true night / 17 true excalibur / 18 hallowed crystal
// / 19 water (Fishron) / 20 eclipse corona / 21 quicksand / 22 plantera / 23 shroomite / 24 pumpkin
// / 25 golem / 26 empress / 27 evergloom / 28 betsy / 29 ancient doom / 34 grave / 35 storm / 36 rocket
// / 37 solar / 38 vortex / 39 nebula.
const STYLED = {
    3: { dust: [5, 5, 31], light: [1.0, 0.15, 0.1], buff: -1 },
    4: { dust: [152, 147, 152], light: [0.9, 0.6, 0.1], buff: 20 },
    5: { dust: [180, 15, 180], light: [0.3, 0.6, 1.0], buff: -1 },
    6: { dust: [6, 31, 303], light: [1.0, 0.5, 0.15], buff: -1 },
    7: { dust: [6, 64, 169], light: [1.0, 0.6, 0.2], buff: -1, n: 16 },   // Palladium sunburst
    8: { dust: [61, 89, 49], light: [0.3, 0.9, 0.6], buff: -1, n: 12 },   // Mythril shatter
    9: { dust: [242, 69, 145], light: [0.9, 0.35, 0.8], buff: -1, n: 14 }, // Orichalcum bloom
    10: { dust: [60, 50, 5], light: [1.0, 0.2, 0.25], buff: -1, n: 10 },  // Adamantite impact
    11: { dust: [243, 68, 69], light: [0.9, 0.5, 0.9], buff: -1, n: 20 }, // Queen Slime gel
    15: { dust: [157, 107, 61], light: [0.3, 0.9, 0.3], buff: 20, n: 18 },  // chlorophyte - Poisoned
    19: { dust: [33, 172, 33], light: [0.2, 0.5, 0.9], buff: -1, n: 14 },  // Fishron bubble pop
    20: { dust: [6, 27, 6], light: [1.0, 0.5, 0.15], buff: 24, n: 16 },   // eclipse corona - On Fire!
    21: { dust: [32, 32, 138], light: [0.6, 0.45, 0.15], buff: -1, n: 18 }, // Sirocco quicksand swallow
    22: { dust: [166, 167, 40], light: [0.8, 0.25, 0.55], buff: 20, n: 20 },  // Plantera overgrowth - Poisoned
    23: { dust: [41, 113, 41], light: [0.15, 0.35, 0.9], buff: -1, n: 12 },  // Shroomite mushroom pop
    24: { dust: [6, 174, 31], light: [1.0, 0.55, 0.1], buff: 323, n: 16 },  // Hollowjack pumpkin - Hellfire
    25: { dust: [6, 259, 148], light: [1.0, 0.6, 0.2], buff: 24, n: 18 },   // Golem sunfire - On Fire!
    26: { dust: [68, 69, 70], light: [0.8, 0.6, 1.0], buff: -1, n: 24 },    // Empress sun dance
    27: { dust: [60, 61, 64], light: [0.8, 0.6, 0.3], buff: 324, n: 18 },     // Evergloom bauble - Frostbite
    28: { dust: [6, 259, 174], light: [1.0, 0.5, 0.15], buff: 203, n: 18 },   // Betsy fire - Betsy's Curse
    29: { dust: [62, 27, 135], light: [0.6, 0.4, 1.0], buff: 153, n: 26 },    // Ancient Doom - Shadowflame
    34: { dust: [26, 59, 180], light: [0.2, 0.4, 0.8], buff: -1, n: 16 },     // Gravecaller bone crush
    35: { dust: [226, 16, 226], light: [0.6, 0.7, 1.0], buff: -1, n: 16 },    // Tempest lightning strike
    36: { dust: [6, 31, 174], light: [1.0, 0.55, 0.15], buff: 323, n: 18 },   // Afterburner explosion - Hellfire
    37: { dust: [259, 6, 174], light: [1.0, 0.6, 0.2], buff: 189, n: 18 },    // Flarecrest supernova - Daybreak
    38: { dust: [229, 229, 226], light: [0.2, 0.8, 0.7], buff: -1, n: 28 },   // Riftwalker implosion
    39: { dust: [242, 27, 242], light: [0.8, 0.3, 0.8], buff: -1, n: 20 },    // Nebula blaze
};
// Hits every enemy in the area once.
export class MagmaBlast extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 6;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
        this.Projectile.alpha = 255;
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        const lai = new ProjAI(proj, true);
        const size = ai[0] > 0 ? ai[0] : 80;
        if (proj.width !== size) {
            const cx = proj.Center.X, cy = proj.Center.Y;
            proj.width = proj.height = size;
            proj.position = Vector2.new(cx - size / 2, cy - size / 2);
        }
        proj.velocity = Vector2.new(0, 0);
        const shock = ai[1] === 1, night = ai[1] === 2, styled = STYLED[ai[1]];
        if (styled) AddLight(proj.Center, ...styled.light);
        else if (night) AddLight(proj.Center, 0.6, 0.2, 1.0);
        else if (!shock) AddLight(proj.Center, 1.2, 0.55, 0.15);
        if (lai[0] === 0) {
            lai[0] = 1;
            if (shock) {
                // ring of dust along the ground + a puff of smoke
                for (let i = 0; i < 24; i++) {
                    const side = i % 2 === 0 ? 1 : -1, sp = Rand.NextFloat(2, size / 14);
                    const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 3 === 0 ? DustID.Iron : DustID.Smoke,
                        Vector2.new(side * sp, Rand.NextFloat(-2.5, -0.5)), 0, Color.White, Rand.NextFloat(1.1, 1.7));
                    d.noGravity = i % 3 !== 0;
                }
                return;
            }
            if (styled) {
                const n = styled.n ?? (ai[1] === 3 || ai[1] === 4 ? 10 : 28);
                for (let i = 0; i < n; i++) {
                    const a = i / n * Math.PI * 2, sp = Rand.NextFloat(2.5, size / 15);
                    const d = Terraria.Dust.NewDustPerfect(proj.Center, styled.dust[i % 3],
                        Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1.2, 1.9));
                    d.noGravity = i % 3 !== 2 || ai[1] !== 3;
                }
                return;
            }
            if (night) {
                for (let i = 0; i < 30; i++) {
                    const a = i / 30 * Math.PI * 2, sp = Rand.NextFloat(3, size / 16);
                    const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 3 === 0 ? DustID.CursedTorch : DustID.Shadowflame,
                        Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp), 0, Color.White, Rand.NextFloat(1.3, 2));
                    d.noGravity = true;
                }
                return;
            }
            const n = Math.round(size / 4);
            for (let i = 0; i < n; i++) {
                const a = Rand.NextFloat(0, Math.PI * 2), s = Rand.NextFloat(1, size / 18);
                const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 4 === 0 ? DustID.Smoke : DustID.Torch,
                    Vector2.new(Math.cos(a) * s, Math.sin(a) * s), 0, Color.White, Rand.NextFloat(1.3, 2.2));
                d.noGravity = true;
            }
        }
    }

    OnHitNPC(proj, npc) {
        const mode = new ProjAI(proj)[1];
        if (mode === 1) return;
        if (STYLED[mode]) { if (STYLED[mode].buff > 0) try { npc.AddBuff(STYLED[mode].buff, 300, false); } catch (e) { } return; }
        try { npc.AddBuff(mode === 2 ? BuffID.ShadowFlame : BuffID.OnFire, 300, false); } catch (e) { }
    }

    PreDraw(proj, lightColor) { return false; }
}
