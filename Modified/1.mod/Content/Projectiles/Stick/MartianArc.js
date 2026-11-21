import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 12, JUMP_RANGE = 280;
const arcs = new Map();   // proj -> { x, y, pts } (origin + jagged path)
const chains = new Map(); // chain id -> { hit: Set, tick }

// Conduit Stick chain lightning. Spawned at the arc's origin; on its first tick it jumps onto enemy ai0
// and strikes it. Then it chains on to the nearest enemy this chain hasn't struck yet while ai1 > 0.
// ai2 = chain id (shared by every link of one chain).
export class MartianArc extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 20;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    chain(proj) {
        const id = Math.round(proj.ai.get_Item(2)), now = Number(Main.GameUpdateCount);
        let c = chains.get(id);
        if (!c || now - c.tick > 120 || now < c.tick) { c = { hit: new Set(), tick: now }; chains.set(id, c); }
        if (chains.size > 64) for (const [k, v] of Array.from(chains)) if (now - v.tick > 120 || now < v.tick) chains.delete(k);
        return c;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 1) {
            const n = Main.npc[Math.round(ai[0])];
            if (!n || !n.active || n.life <= 0) { proj.Kill(); return; }
            const ox = proj.Center.X, oy = proj.Center.Y, tx = n.Center.X, ty = n.Center.Y;
            // jagged path
            const len = Math.hypot(tx - ox, ty - oy), steps = Math.max(3, Math.round(len / 24));
            const nx = -(ty - oy) / (len || 1), ny = (tx - ox) / (len || 1), pts = [{ X: ox, Y: oy }];
            for (let i = 1; i < steps; i++) {
                const k = i / steps, j = Rand.NextFloat(-12, 12);
                pts.push({ X: ox + (tx - ox) * k + nx * j, Y: oy + (ty - oy) * k + ny * j });
            }
            pts.push({ X: tx, Y: ty });
            arcs.set(proj.whoAmI, pts);
            const c = this.chain(proj);
            c.hit.add(n.whoAmI);
            const from = nearestTo(ox, oy, 20);   // the enemy the arc leapt from
            if (from) c.hit.add(from.whoAmI);
            proj.position = Vector2.new(tx - proj.width / 2, ty - proj.height / 2);
            if (Main.netMode !== 2) for (const p of pts) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(p.X, p.Y), 226, Vector2.new(Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1)), 0, Color.White, 0.7);
                d.noGravity = true;
            }
        }
        if (lai[0] > 3) proj.friendly = false;
        AddLight(proj.Center, 0.3, 0.8, 1.0);
    }

    OnHitNPC(proj, npc) {
        const ai = new ProjAI(proj);
        if (npc.whoAmI !== Math.round(ai[0]) || ai[1] <= 0 || proj.owner !== Main.myPlayer) return;
        const c = this.chain(proj);
        const next = nearestTo(npc.Center.X, npc.Center.Y, JUMP_RANGE, c.hit);
        if (!next) return;
        NewProjectile(proj.GetProjectileSource_FromThis(), npc.Center, Vector2.new(0, 0), this.Type, proj.damage, proj.knockBack, proj.owner,
            next.whoAmI, ai[1] - 1, ai[2], null);
        ai[1] = 0;
    }

    OnKill(proj) { arcs.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const pts = arcs.get(proj.whoAmI), ray = fxTexture('Ray');
            if (!pts || !ray) return false;
            const fade = Math.max(0, proj.timeLeft / LIFE);
            for (let i = 0; i < pts.length - 1; i++) {
                const a = pts[i], b = pts[i + 1], len = Math.hypot(b.X - a.X, b.Y - a.Y), r = Math.atan2(b.Y - a.Y, b.X - a.X);
                drawFX(ray, a.X, a.Y, glow(60, 200, 255, 0.9 * fade), r, 0, ray.Height / 2, (len + 2) / ray.Width, 0.5);
                drawFX(ray, a.X, a.Y, glow(230, 255, 255, fade), r, 0, ray.Height / 2, (len + 1) / ray.Width, 0.18);
            }
            const end = pts[pts.length - 1];
            drawGlow(end.X, end.Y, 14 * fade, glow(90, 220, 255, 0.6 * fade));
        } catch (e) { return true; }
        return false;
    }
}
