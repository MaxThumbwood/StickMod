import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const LIFE = 180, SIZE = 84;
const moteOf = new Map(); // player -> their current mote

// Palladium Sun Mote: drifts to a stop and hovers, scorching enemies within its glow every 0.5s.
// When it sets (runs out) it leaves 2 life sparks. A new mote replaces the old one (no sparks then).
export class PalladiumMote extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = SIZE;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 30;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        if (lai[0] === 0) {
            lai[0] = 1;
            const old = moteOf.get(proj.owner);
            const o = old !== undefined ? Main.projectile[old] : null;
            if (o && o.active && o.type === proj.type && o.whoAmI !== proj.whoAmI) { o.timeLeft = 2; new ProjAI(o)[2] = 1; } // replaced: set quietly
            moteOf.set(proj.owner, proj.whoAmI);
        }
        proj.velocity = Vector2.new(proj.velocity.X * 0.92, proj.velocity.Y * 0.92);
        const k = Math.min(1, proj.timeLeft / 20);
        AddLight(proj.Center, 1.0 * k, 0.6 * k, 0.2 * k);
        if (Rand.Next(0, 3) === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(6, SIZE / 2);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Math.cos(a) * r, proj.Center.Y + Math.sin(a) * r), Rand.Next(0, 2) ? 64 : 6,
                Vector2.new(0, -0.6), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 4; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, 6, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0)), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        if (moteOf.get(proj.owner) === proj.whoAmI) moteOf.delete(proj.owner);
        const ai = new ProjAI(proj);
        if (ai[2] === 1) return; // replaced by a newer mote
        for (let i = 0; i < 10; i++) {
            const a = i / 10 * Math.PI * 2;
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 64, Vector2.new(Math.cos(a) * 3, Math.sin(a) * 3), 0, Color.White, 1.2);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer) return;
        const heal = ai[0];
        for (let i = 0; i < 2; i++) {
            try {
                Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, -1)),
                    ModProjectile.getTypeByName('PalladiumSpark'), 0, 0, proj.owner, heal || 3, 0, 0, null);
            } catch (e) { }
        }
    }

    PreDraw(proj) {
        try {
            const x = proj.Center.X, y = proj.Center.Y, tk = Number(Main.GameUpdateCount) + proj.whoAmI * 5;
            const age = LIFE - proj.timeLeft;
            const k = Math.min(1, age / 8) * Math.min(1, proj.timeLeft / 20);
            const pulse = 1 + 0.08 * Math.sin(tk * 0.2);
            // heat haze of its scorching range
            drawGlow(x, y, SIZE * 0.55 * pulse, glow(255, 110, 20, 0.22 * k));
            const ray = fxTexture('Ray');
            if (ray) for (let i = 0; i < 6; i++) {
                const a = tk * 0.05 + i * Math.PI / 3, len = (i % 2 ? 22 : 32) * pulse;
                drawFX(ray, x, y, glow(255, 170, 60, 0.75 * k), a, 0, ray.Height / 2, len / ray.Width, i % 2 ? 0.45 : 0.7);
            }
            drawGlow(x, y, 13 * pulse, glow(255, 160, 50, 0.9 * k));
            drawGlow(x, y, 6, glow(255, 250, 225, k));
        } catch (e) { }
        return false;
    }
}
