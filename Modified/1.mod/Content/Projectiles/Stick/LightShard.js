import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, drawFlare, fxTexture, glow } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map();

// True Caliburn light shard: drifts for ai0 ticks, then homes in on the nearest enemy. Judges on hit.
export class LightShard extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 100;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (lai[0] < ai[0]) { vx *= 0.93; vy *= 0.93; }
        else {
            const t = nearestNPC(proj.Center.X, proj.Center.Y, 600);
            if (t) {
                const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                const sp = Math.min(17, 9 + (lai[0] - ai[0]) * 0.25);
                vx += (dx / d * sp - vx) * 0.14; vy += (dy / d * sp - vy) * 0.14;
            } else { vx *= 0.98; vy *= 0.98; }
        }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation = Math.atan2(vy, vx);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 8) tr.shift();
        AddLight(proj.Center, 0.7, 0.4, 0.6);
        if (Main.netMode !== 2 && Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 2) ? 242 : 228, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) { }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 242 : 228, Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5)), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tr = trails.get(proj.whoAmI) ?? [];
            const ray = fxTexture('Ray');
            if (ray && tr.length > 1) {
                const o = tr[0], x = proj.Center.X, y = proj.Center.Y, len = Math.hypot(x - o.X, y - o.Y);
                if (len > 2) drawFX(ray, x, y, glow(255, 90, 190, 0.7), Math.atan2(o.Y - y, o.X - x), 0, ray.Height / 2, len / ray.Width, 0.4);
            }
            const pulse = 0.85 + 0.15 * Math.sin(proj.localAI.get_Item(0) * 0.5);
            drawGlow(proj.Center.X, proj.Center.Y, 9 * pulse, glow(255, 100, 200, 0.7));
            drawFlare(proj.Center.X, proj.Center.Y, 0.45 * pulse, glow(255, 240, 210, 0.9), proj.rotation);
        } catch (e) { }
        return false;
    }
}
