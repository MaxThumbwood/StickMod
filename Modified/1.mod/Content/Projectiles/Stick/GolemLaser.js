import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map();

// Sunstone Stick eye beam: a fast lihzahrd laser that pierces 2 enemies and burns them.
export class GolemLaser extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 60;
        this.Projectile.extraUpdates = 2;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 6) tr.shift();
        AddLight(proj.Center, 0.9, 0.5, 0.1);
    }

    OnHitNPC(proj, npc) { try { npc.AddBuff(BuffID.OnFire, 180, false); } catch (e) { } }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 6, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const tr = trails.get(proj.whoAmI) ?? [];
            const ray = fxTexture('Ray');
            if (ray && tr.length > 1) {
                const o = tr[0], x = proj.Center.X, y = proj.Center.Y;
                const len = Math.hypot(x - o.X, y - o.Y) + 10, a = Math.atan2(o.Y - y, o.X - x);
                drawFX(ray, x, y, glow(255, 110, 20, 0.85), a, 0, ray.Height / 2, len / ray.Width, 0.5);
                drawFX(ray, x, y, glow(255, 240, 180, 0.9), a, 0, ray.Height / 2, len * 0.7 / ray.Width, 0.18);
            }
        } catch (e) { return true; }
        return false;
    }
}
