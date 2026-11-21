import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const trails = new Map();
const lastHeal = new Map(); // player -> tick
const HEAL = 2, HEAL_EVERY = 20;

// Spectral Stave bolt: a wisp that drifts for a moment, then homes hard through walls.
// Heals its owner a little on hit (rate limited per player).
export class SpectreBolt extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 1;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (age < 10) { vx *= 0.94; vy *= 0.94; }
        else {
            const t = nearestNPC(proj.Center.X, proj.Center.Y, 700);
            if (t) {
                const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                const sp = Math.min(15, 8 + age * 0.08);
                vx += (dx / d * sp - vx) * 0.14; vy += (dy / d * sp - vy) * 0.14;
            } else { vx *= 0.97; vy = vy * 0.97 - 0.03; }
        }
        proj.velocity = Vector2.new(vx, vy);
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 10) tr.shift();
        AddLight(proj.Center, 0.2, 0.45, 0.9);
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 180, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) {
        if (proj.owner !== Main.myPlayer) return;
        const now = Number(Main.GameUpdateCount), last = lastHeal.get(proj.owner);
        if (last !== undefined && now >= last && now - last < HEAL_EVERY) return;
        lastHeal.set(proj.owner, now);
        try { Main.player[proj.owner].Heal(HEAL); } catch (e) { }
    }

    OnKill(proj) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 180 : 15, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const fade = (255 - proj.alpha) / 255;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) {
                const k = (i + 1) / tr.length;
                drawGlow(tr[i].X, tr[i].Y, 7 * k, glow(70, 140, 255, 0.45 * k * fade));
            }
            const pulse = 0.85 + 0.15 * Math.sin(proj.localAI.get_Item(0) * 0.4);
            drawGlow(proj.Center.X, proj.Center.Y, 12 * pulse, glow(90, 170, 255, 0.6 * fade));
            drawGlow(proj.Center.X, proj.Center.Y, 5 * pulse, glow(235, 250, 255, 0.95 * fade));
        } catch (e) { return true; }
        return false;
    }
}
