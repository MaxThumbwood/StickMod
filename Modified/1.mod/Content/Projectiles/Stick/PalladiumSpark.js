import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map();

// Palladium life spark: pops out of an enemy, hangs a moment, then flies back to its owner and heals ai0 HP.
export class PalladiumSpark extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 300;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (lai[0] < 18) { vx *= 0.9; vy *= 0.9; }
        else {
            const dx = player.Center.X - proj.Center.X, dy = player.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            const speed = Math.min(16, 6 + lai[0] * 0.15);
            vx += (dx / d * speed - vx) * 0.15; vy += (dy / d * speed - vy) * 0.15;
            if (d < 18 || !player.active || player.dead) {
                if (proj.owner === Main.myPlayer && player.active && !player.dead) {
                    const heal = Math.max(1, Math.round(ai[0] || 3));
                    const room = player.statLifeMax2 - player.statLife;
                    if (room > 0) {
                        const h = Math.min(heal, room);
                        player.statLife = player.statLife + h;
                        try { player.HealEffect(h, true); } catch (e) { }
                    }
                }
                proj.Kill();
                return;
            }
        }
        proj.velocity = Vector2.new(vx, vy);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 7) tr.shift();
        AddLight(proj.Center, 0.8, 0.5, 0.15);
        if (Rand.Next(0, 5) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 64, Vector2.new(0, 0), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 64, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj) {
        try {
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length; i++) {
                const k = (i + 1) / tr.length;
                drawGlow(tr[i].X, tr[i].Y, 2 + 5 * k, glow(255, 120, 30, 0.45 * k));
            }
            const x = proj.Center.X, y = proj.Center.Y, tk = Number(Main.GameUpdateCount) + proj.whoAmI * 7;
            drawGlow(x, y, 10, glow(255, 140, 40, 0.7));
            // a tiny four-ray sun that slowly turns
            const ray = fxTexture('Ray');
            if (ray) for (let i = 0; i < 4; i++) {
                drawFX(ray, x, y, glow(255, 220, 140, 0.8), tk * 0.08 + i * Math.PI / 2, 0, ray.Height / 2, 12 / ray.Width, 0.35);
            }
            drawGlow(x, y, 3.5, glow(255, 255, 230, 1));
        } catch (e) { }
        return false;
    }
}
