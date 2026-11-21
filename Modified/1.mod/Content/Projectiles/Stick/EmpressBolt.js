import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';
import { prismColor } from './EmpressStickProjectile.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map();
const SPIRAL = 22;

// Prismatic Staff "Everlasting Rainbow" bolt: curls outward (ai0 = curl direction) for SPIRAL ticks,
// then homes in. ai2 = hue.
export class EmpressBolt extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 160;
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
        const age = lai[0];
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (age < SPIRAL) {
            const turn = 0.11 * (ai[0] || 1), cs = Math.cos(turn), sn = Math.sin(turn);
            const nx = vx * cs - vy * sn, ny = vx * sn + vy * cs;
            vx = nx * 0.98; vy = ny * 0.98;
        } else {
            const t = nearestNPC(proj.Center.X, proj.Center.Y, 700);
            if (t) {
                const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                vx += (dx / d * 16 - vx) * 0.12; vy += (dy / d * 16 - vy) * 0.12;
            }
        }
        proj.velocity = Vector2.new(vx, vy);
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 12) tr.shift();
        const c = prismColor(ai[2] + age * 0.01);
        AddLight(proj.Center, c[0] / 320, c[1] / 320, c[2] / 320);
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const c = prismColor(Rand.NextFloat(0, 1), 0.2);
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 267, Vector2.new(Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5)), 0, Color.new(c[0], c[1], c[2], 255), 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const fade = (255 - proj.alpha) / 255, age = proj.localAI.get_Item(0), h = proj.ai.get_Item(2);
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) {
                const k = (i + 1) / tr.length, c = prismColor(h + (age - tr.length + i) * 0.01 + i * 0.03);
                drawGlow(tr[i].X, tr[i].Y, 7 * k, glow(c[0], c[1], c[2], 0.5 * k * fade));
            }
            const c = prismColor(h + age * 0.01);
            drawGlow(proj.Center.X, proj.Center.Y, 12, glow(c[0], c[1], c[2], 0.65 * fade));
            drawGlow(proj.Center.X, proj.Center.Y, 4.5, glow(255, 255, 255, 0.95 * fade));
        } catch (e) { return true; }
        return false;
    }
}
