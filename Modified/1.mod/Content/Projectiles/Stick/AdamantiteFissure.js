import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const STEP = 30, EVERY = 4;

// Finds the ground surface near (x, y): the first solid tile top below a free spot, searching
// from 3 tiles above to 12 tiles below. Returns its Y or null.
export function groundBelow(x, y) {
    let wasAir = false;
    for (let yy = y - 48; yy <= y + 192; yy += 4) {
        let solid = false;
        try { solid = SolidCollision(Vector2.new(x - 2, yy), 4, 4); } catch (e) { return null; }
        if (solid && wasAir) return Math.floor(yy / 16) * 16 + (yy % 16 > 12 ? 16 : 0);
        wasAir = !solid;
    }
    return null;
}

// Invisible walker for the Adamantite "Fault Line": travels along the ground in direction ai0,
// raising ai1 spikes (one every 4 ticks, 30px apart), each growing by ai2. Stops at walls or ledges.
export class AdamantiteFissure extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.alpha = 255;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 0) {
            const g = groundBelow(proj.Center.X, proj.Center.Y);
            if (g === null) { proj.Kill(); return; }
            lai[1] = g; lai[2] = proj.Center.X;
        }
        if (lai[0] % EVERY === 0) {
            const i = lai[0] / EVERY;
            if (i >= ai[1]) { proj.Kill(); return; }
            const dir = ai[0] >= 0 ? 1 : -1;
            const x = lai[2] + dir * (i === 0 ? 10 : 10 + i * STEP);
            const g = groundBelow(x, lai[1]);
            if (g === null || Math.abs(g - lai[1]) > 40) { proj.Kill(); return; }
            lai[1] = g;
            const scale = 0.8 + i * (ai[2] || 0) + (ai[2] ? 0.15 : 0);
            if (proj.owner === Main.myPlayer) {
                try {
                    Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), Vector2.new(x, g), Vector2.new(0, 0),
                        ModProjectile.getTypeByName('AdamantiteSpike'), proj.damage, proj.knockBack, proj.owner, scale, Rand.NextFloat(-0.12, 0.12), 0, null);
                } catch (e) { }
            }
            if (i % 2 === 0) Effects.PlaySound(SoundID.Item70, x, g, 1, 0.2 + i * 0.05, 0.5);
            for (let k = 0; k < 6; k++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(x + Rand.NextFloat(-10, 10), g - 2), k % 2 ? 50 : 1, Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-3.5, -1)), 0, Color.White, 1.2);
                d.noGravity = false;
            }
        }
        lai[0] = lai[0] + 1;
    }

    PreDraw() { return false; }
}
