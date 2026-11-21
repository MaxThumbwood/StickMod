import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';
import { bounceOffTiles, nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const HOPS = 5, MAX_ALIVE = 3;
const TINT = [[255, 255, 255], [255, 200, 240], [210, 190, 255]]; // blue / pink / purple slimes (like Queen Slime's)
const alive = new Map(); // player -> [proj indices, oldest first]

// Crystal Slimeling: a tiny Queen Slime minion. Hops after the nearest enemy, squashing into it,
// and pops after 5 hops (or 4s). ai1 = colour.
export class CrystalSlimeling extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = 16; this.Projectile.height = 14;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 240;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    OnSpawn(proj) {
        const list = (alive.get(proj.owner) ?? []).filter(i => { const p = Main.projectile[i]; return p && p.active && p.type === proj.type && i !== proj.whoAmI; });
        list.push(proj.whoAmI);
        while (list.length > MAX_ALIVE) { const o = Main.projectile[list.shift()]; if (o && o.active) o.timeLeft = 1; }
        alive.set(proj.owner, list);
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        let vx = proj.velocity.X, vy = Math.min(10, proj.velocity.Y + 0.35);
        proj.velocity = Vector2.new(vx, vy);
        const hit = bounceOffTiles(proj, 0.3);
        if (hit.y && vy > 0) {
            // landed: squash, then hop toward the nearest enemy
            lai[1] = 8; // squash timer
            ai[0] = ai[0] + 1;
            if (ai[0] >= HOPS) { proj.Kill(); return; }
            const t = nearestNPC(proj.Center.X, proj.Center.Y, 400);
            const up = t && t.Center.Y < proj.Center.Y - 40 ? 9 : 6.5;
            // aim the hop so it comes down on the target (air time ~ 2*up/gravity)
            const air = 2 * up / 0.35;
            const hx = t ? Math.max(-6, Math.min(6, (t.Center.X - proj.Center.X) / air)) : (vx >= 0 ? 2.5 : -2.5);
            proj.velocity = Vector2.new(hx, -up);
            if (Rand.Next(0, 2) === 0) Effects.PlaySound(SoundID.NPCHit1, proj.Center.X, proj.Center.Y, 1, 0.8, 0.25);
            for (let i = 0; i < 3; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X, proj.position.Y + proj.height), 243, Vector2.new(Rand.NextFloat(-1.5, 1.5), Rand.NextFloat(-1.5, 0)), 0, Color.White, 0.9);
                d.noGravity = false;
            }
        } else if (hit.x) proj.velocity = Vector2.new(-proj.velocity.X, proj.velocity.Y);
        if (lai[1] > 0) lai[1] = lai[1] - 1;
        proj.direction = proj.velocity.X >= 0 ? 1 : -1;
        AddLight(proj.Center, 0.3, 0.35, 0.6);
    }

    OnHitNPC(proj, npc) {
        // bounce off the enemy's head
        proj.velocity = Vector2.new(-proj.velocity.X * 0.6, -6);
        for (let i = 0; i < 4; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 243, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0)), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    OnKill(proj) {
        Effects.PlaySound(SoundID.NPCDeath1, proj.Center.X, proj.Center.Y, 1, 0.6, 0.35);
        for (let i = 0; i < 10; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 3 ? 243 : 68 + (i % 2), Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0)), 0, Color.White, 1.1);
            d.noGravity = i % 3 === 0;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            // squash & stretch: flat after landing, tall while rising
            const sq = lai[1] > 0 ? lai[1] / 8 : 0, vy = proj.velocity.Y;
            const sx = 1 + 0.35 * sq - Math.min(0.15, Math.abs(vy) * 0.015), sy = 1 - 0.35 * sq + Math.min(0.2, Math.abs(vy) * 0.02);
            const c = TINT[Math.round(ai[1]) % 3], f = Math.min(1, proj.timeLeft / 10);
            const a = Math.round(215 * f); // a little see-through, like gel
            drawGlow(proj.Center.X, proj.Center.Y, 12, glow(150, 180, 255, 0.25 * f));
            const bottom = proj.position.Y + proj.height;
            drawFX(tex, proj.Center.X, bottom, Color.new(Math.round(c[0] * a / 255), Math.round(c[1] * a / 255), Math.round(c[2] * a / 255), a),
                0, tex.Width / 2, tex.Height, sx, sy);
        } catch (e) { return true; }
        return false;
    }
}
