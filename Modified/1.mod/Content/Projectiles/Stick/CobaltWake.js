import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addMomentum } from './CobaltStickProjectile.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 30;
const hitSets = new Map(); // proj -> Set(npc)

// Cobalt Wake: the arc of a Cobalt Quarter Stick wide swing, left hanging in the air for half a second.
// Sits where it was cut. ai0 = start angle, ai1 = signed sweep, ai2 = radius. Cuts each enemy once.
export class CobaltWake extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { hitSets.delete(proj.whoAmI); }
    OnKill(proj) { hitSets.delete(proj.whoAmI); }

    // is angle a inside the swept arc?
    inArc(a, a0, sweep) {
        let d = a - a0;
        if (sweep < 0) d = -d;
        d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        return d <= Math.abs(sweep) || Math.abs(sweep) >= Math.PI * 2;
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        proj.velocity = Vector2.new(0, 0);
        const c = proj.Center, r = ai[2] || 60;
        AddLight(c, 0.1, 0.3, 0.8);
        const age = LIFE - proj.timeLeft;
        if (Rand.Next(0, 2) === 0) {
            const a = ai[0] + ai[1] * Rand.NextFloat(0, 1), rr = r * Rand.NextFloat(0.6, 1);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * rr, c.Y + Math.sin(a) * rr), 59, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer || age < 2) return;
        let hit = hitSets.get(proj.whoAmI);
        if (!hit) { hit = new Set(); hitSets.set(proj.whoAmI, hit); }
        const player = Main.player[proj.owner];
        for (const idx of hostileNPCs()) {
            if (hit.has(idx)) continue;
            const npc = Main.npc[idx];
            if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
            const dx = npc.Center.X - c.X, dy = npc.Center.Y - c.Y, d = Math.hypot(dx, dy);
            const half = Math.max(npc.width, npc.height) / 2;
            if (d < r * 0.35 - half || d > r + half) continue;
            if (!this.inArc(Math.atan2(dy, dx), ai[0], ai[1])) continue;
            hit.add(idx);
            try { strikeNPC(player, npc, proj.damage, proj.knockBack, dx >= 0 ? 1 : -1); } catch (e) { }
            try { addMomentum(player); } catch (e) { }
            for (let i = 0; i < 4; i++) {
                const q = Terraria.Dust.NewDustPerfect(npc.Center, 59, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.1);
                q.noGravity = true;
            }
        }
    }

    PreDraw(proj) {
        try {
            const ai = new ProjAI(proj), ray = fxTexture('Ray');
            if (!ray) return false;
            const c = proj.Center, r = ai[2] || 60, t = 1 - proj.timeLeft / LIFE;
            const f = t < 0.15 ? 1 : 1 - (t - 0.15) / 0.85;
            const steps = Math.max(6, Math.ceil(Math.abs(ai[1]) / 0.12));
            // thin tangent streaks along the arc, like a blade frozen mid-cut, drifting slightly outward
            for (let i = 0; i <= steps; i++) {
                const u = i / steps, a = ai[0] + ai[1] * u;
                const tail = 0.4 + 0.6 * u;                     // brighter towards the end of the cut
                const tang = a + (ai[1] >= 0 ? -Math.PI / 2 : Math.PI / 2);
                for (const [rr, k, w] of [[1, 1, 0.45], [0.78, 0.6, 0.3], [0.56, 0.35, 0.22]]) {
                    const R = r * rr * (1 + 0.08 * t);
                    const x = c.X + Math.cos(a) * R, y = c.Y + Math.sin(a) * R;
                    drawFX(ray, x, y, glow(60, 140, 255, 0.95 * f * tail * k), tang, 0, ray.Height / 2, r * 0.32 / ray.Width, w * 1.3);
                }
                if (i % 3 === 0) {
                    const x = c.X + Math.cos(a) * r, y = c.Y + Math.sin(a) * r;
                    drawGlow(x, y, 3, glow(220, 245, 255, 0.8 * f * tail));
                }
            }
        } catch (e) { }
        return false;
    }
}
