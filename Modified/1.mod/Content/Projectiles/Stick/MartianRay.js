import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { polylineHitsRect } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const MAX_LEN = 900, START = 44, WIDTH = 14;
const beams = new Map(); // proj -> { x0, y0, x1, y1 }

// Conduit Stick "Deathray": the martian saucer's deathray, fired from the stick's head. Anchored to its
// owner, it turns toward the owner's cursor and runs until it meets a tile (max 900px). Hits every
// 8 ticks. ai0 = lifetime in ticks. velocity = initial direction.
export class MartianRay extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 300;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 8;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        if (lai[0] === 0) {
            lai[1] = Math.atan2(proj.velocity.Y, proj.velocity.X);
            proj.timeLeft = Math.max(10, Math.round(ai[0]));
            Effects.PlaySound(SoundID.Item122, player.Center.X, player.Center.Y, 1, 0, 0.8);
        }
        lai[0] = lai[0] + 1;
        // turn toward the cursor (owner only, synced by netUpdate)
        if (proj.owner === Main.myPlayer) {
            const c = player.MountedCenter, m = Main.MouseWorld;
            const want = Math.atan2(m.Y - c.Y, m.X - c.X);
            let d = want - lai[1];
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            lai[1] = lai[1] + Math.max(-0.07, Math.min(0.07, d));
            if (lai[0] % 6 === 0) proj.netUpdate = true;
        }
        const r = lai[1], cx = Math.cos(r), cy = Math.sin(r), c = player.MountedCenter;
        player.ChangeDir(cx >= 0 ? 1 : -1);
        player.itemRotation = Math.atan2(cy * player.direction, cx * player.direction);
        const x0 = c.X + cx * START, y0 = c.Y + cy * START;
        let len = 16;
        for (; len < MAX_LEN; len += 16) {
            let solid = false;
            try { solid = SolidCollision(Vector2.new(x0 + cx * len - 4, y0 + cy * len - 4), 8, 8); } catch (e) { break; }
            if (solid) break;
        }
        const x1 = x0 + cx * len, y1 = y0 + cy * len;
        beams.set(proj.whoAmI, { x0, y0, x1, y1 });
        proj.position = Vector2.new(x0 - proj.width / 2, y0 - proj.height / 2);
        proj.velocity = Vector2.new(cx * 0.01, cy * 0.01);
        proj.rotation = r;
        for (let k = 0; k < len; k += 120) AddLight(Vector2.new(x0 + cx * k, y0 + cy * k), 0.2, 0.9, 0.6);
        if (Main.netMode !== 2) {
            const k = Rand.NextFloat(0, len);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x0 + cx * k, y0 + cy * k), 229, Vector2.new(-cy * Rand.NextFloat(-2, 2), cx * Rand.NextFloat(-2, 2)), 0, Color.White, 1);
            d.noGravity = true;
            const e = Terraria.Dust.NewDustPerfect(Vector2.new(x1, y1), 226, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.1);
            e.noGravity = true;
        }
    }

    Colliding(proj, myRect, t) {
        const b = beams.get(proj.whoAmI);
        if (!b) return false;
        return polylineHitsRect([{ X: b.x0, Y: b.y0 }, { X: b.x1, Y: b.y1 }], WIDTH, t.X, t.Y, t.Width, t.Height) !== null;
    }

    OnKill(proj) { beams.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const b = beams.get(proj.whoAmI);
            if (!b) return false;
            const ray = fxTexture('Ray'), tk = Number(Main.GameUpdateCount);
            const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0), r = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
            const fade = Math.min(1, proj.timeLeft / 8, proj.localAI.get_Item(0) / 4);
            const w = (1 + 0.12 * Math.sin(tk * 0.8)) * fade;
            if (ray) {
                drawFX(ray, b.x0, b.y0, glow(60, 255, 160, 0.5), r, 0, ray.Height / 2, len / ray.Width, (WIDTH * 2.6 / ray.Height) * w);
                drawFX(ray, b.x0, b.y0, glow(150, 255, 220, 0.8), r, 0, ray.Height / 2, len / ray.Width, (WIDTH * 1.2 / ray.Height) * w);
                drawFX(ray, b.x0, b.y0, glow(255, 255, 255, 1), r, 0, ray.Height / 2, len / ray.Width, (WIDTH * 0.45 / ray.Height) * w);
            }
            drawGlow(b.x0, b.y0, 16 * w, glow(120, 255, 200, 0.8));
            drawGlow(b.x1, b.y1, 20 * w, glow(90, 255, 180, 0.7));
        } catch (e) { return true; }
        return false;
    }
}
