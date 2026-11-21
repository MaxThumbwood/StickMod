import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, drawFlare, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { nearestNPC } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

const trails = new Map(); // proj -> [{X, Y, r}]
// palette: 0 Excalibur gold, 1 True Excalibur pink-gold, 2 Terra Stick sun-gold
const COLORS = [
    { outer: [255, 190, 60], core: [255, 250, 220], dust: [228, 297], light: [0.9, 0.75, 0.3] },
    { outer: [255, 90, 190], core: [255, 240, 230], dust: [242, 228], light: [0.9, 0.45, 0.7] },
    { outer: [200, 255, 110], core: [255, 255, 225], dust: [228, 107], light: [0.75, 0.95, 0.4] },  // 2 Terra (day side)
];

// Spectral holy blade (Caliburn / True Caliburn sticks).
// ai0 = delay / hover ticks, ai1 = mode + 10 * palette, ai2 = mode data:
//   mode 0 "Judgement"  - falls from the sky; ai2 = the ground height (Y) it starts colliding at
//   mode 1 "Vigil"      - hovers behind the player for ai0 ticks, then launches at the nearest enemy
//                         (ai2 = fallback angle)
//   mode 2 "Execution"  - falls onto NPC ai2, steering over it
export class HolySword extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 18;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 120;
        this.Projectile.extraUpdates = 1;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    mode(proj) { return Math.round(proj.ai.get_Item(1)) % 10; }
    pal(proj) { return COLORS[Math.floor(Math.round(proj.ai.get_Item(1)) / 10)] ?? COLORS[0]; }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const mode = this.mode(proj), P = this.pal(proj);
        lai[0] = lai[0] + 0.5; // age in ticks (2 updates per tick)
        const age = lai[0];
        if (mode === 1) {
            if (age < ai[0]) {
                // hover: drift with the owner, bob, point at the target
                const player = Main.player[proj.owner];
                if (lai[1] === 0) { lai[1] = proj.Center.X - player.Center.X; lai[2] = proj.Center.Y - player.Center.Y; }
                const bob = Math.sin(age * 0.15 + proj.whoAmI) * 3;
                const tx = player.Center.X + lai[1], ty = player.Center.Y + lai[2] + bob;
                proj.velocity = Vector2.new((tx - proj.Center.X) * 0.25, (ty - proj.Center.Y) * 0.25);
                const target = nearestNPC(proj.Center.X, proj.Center.Y, 700);
                const want = target ? Math.atan2(target.Center.Y - proj.Center.Y, target.Center.X - proj.Center.X) : ai[2];
                proj.rotation = proj.rotation + wrap(want - proj.rotation) * 0.2;
                proj.friendly = false;
                this.trail(proj);
                return;
            }
            if (proj.penetrate === -1) {
                proj.friendly = true;
                const target = nearestNPC(proj.Center.X, proj.Center.Y, 700);
                const a = target ? Math.atan2(target.Center.Y - proj.Center.Y, target.Center.X - proj.Center.X) : ai[2];
                proj.velocity = Vector2.new(Math.cos(a) * 11, Math.sin(a) * 11);
                proj.penetrate = 2;
                proj.timeLeft = 80;
                if (Main.netMode !== 2) Effects.PlaySound(SoundID.Item105, proj.Center.X, proj.Center.Y, 1, 0.4, 0.5);
            }
        } else if (mode === 2) {
            const npc = Main.npc[Math.round(ai[2])];
            if (npc && npc.active && npc.life > 0) {
                const dx = npc.Center.X - proj.Center.X;
                proj.velocity = Vector2.new(proj.velocity.X + (dx * 0.04 - proj.velocity.X) * 0.25, Math.min(14, proj.velocity.Y + 0.35));
            } else proj.velocity = Vector2.new(proj.velocity.X * 0.95, Math.min(14, proj.velocity.Y + 0.35));
        } else {
            proj.velocity = Vector2.new(proj.velocity.X, Math.min(15, proj.velocity.Y + 0.3));
            if (!proj.tileCollide && proj.Center.Y > ai[2] - 8) proj.tileCollide = true;
        }
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        this.trail(proj);
        AddLight(proj.Center, ...P.light);
        if (Main.netMode !== 2 && Rand.Next(0, 4) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, P.dust[Rand.Next(0, 2)], Vector2.new(-proj.velocity.X * 0.1, -proj.velocity.Y * 0.1), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    trail(proj) {
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y, r: proj.rotation });
        if (tr.length > 12) tr.shift();
    }

    OnHitNPC(proj, npc) {
        if (Main.netMode === 2) return;
        const P = this.pal(proj);
        sparkle(npc.Center.X, npc.Center.Y, Color.new(P.core[0], P.core[1], P.core[2], 0), 1.4, 0, 0, 24);
    }

    OnKill(proj, timeLeft) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        const P = this.pal(proj);
        if (this.mode(proj) !== 1) Effects.PlaySound(SoundID.Item10, proj.Center.X, proj.Center.Y, 1, 0.3, 0.6);
        for (let i = 0; i < 12; i++) {
            const a = i / 12 * Math.PI * 2, s = Rand.NextFloat(1.5, 4);
            const d = Terraria.Dust.NewDustPerfect(proj.Center, P.dust[i % 2], Vector2.new(Math.cos(a) * s, Math.sin(a) * s), 0, Color.White, 1.3);
            d.noGravity = true;
        }
        sparkle(proj.Center.X, proj.Center.Y, Color.new(P.core[0], P.core[1], P.core[2], 0), 1.8, 0, 0, 28);
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!tex) return true;
            const P = this.pal(proj);
            const age = proj.localAI.get_Item(0);
            const fade = Math.min(1, age / 6) * (proj.timeLeft < 10 ? proj.timeLeft / 10 : 1);
            const ox = tex.Width / 2, oy = tex.Height / 2;
            const ray = fxTexture('Ray');
            const tr = trails.get(proj.whoAmI) ?? [];
            // light streak along the path
            if (ray && tr.length > 2) {
                const o = tr[0], x = proj.Center.X, y = proj.Center.Y;
                const len = Math.hypot(x - o.X, y - o.Y);
                if (len > 6) drawFX(ray, x, y, glow(...P.outer, 0.55 * fade), Math.atan2(o.Y - y, o.X - x), 0, ray.Height / 2, len / ray.Width, 0.7);
            }
            drawGlow(proj.Center.X, proj.Center.Y, 22, glow(...P.outer, 0.35 * fade));
            // the blade: sprite points up (tip at the top), so add PI/2
            const r = proj.rotation + Math.PI / 2;
            const pos = Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y);
            for (let k = 2; k >= 1; k--) {
                const p = tr[Math.max(0, tr.length - 1 - k * 3)];
                if (!p) continue;
                drawFX(tex, p.X, p.Y, glow(...P.outer, 0.3 * fade / k), p.r + Math.PI / 2, ox, oy, 1.05, 1.05);
            }
            EntitySpriteDraw(tex, pos, Rectangle.new(0, 0, tex.Width, tex.Height), Color.Multiply(Color.White, fade), r, Vector2.new(ox, oy), 1, Effects.SpriteEffects.None, 0);
            drawFX(tex, proj.Center.X, proj.Center.Y, glow(...P.core, 0.4 * fade), r, ox, oy, 1, 1);
            if (this.mode(proj) === 1 && age < proj.ai.get_Item(0)) {
                const tip = 16;
                drawFlare(proj.Center.X + Math.cos(proj.rotation) * tip, proj.Center.Y + Math.sin(proj.rotation) * tip, 0.5 + 0.2 * Math.sin(age * 0.4), glow(...P.core, 0.7 * fade), age * 0.05);
            }
        } catch (e) { return true; }
        return false;
    }
}

function wrap(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}
