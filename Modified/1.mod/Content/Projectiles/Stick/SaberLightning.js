import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

// Lightning bolt fired by the Phaseblade Sticks' wide swing.
// Jagged zig-zag path toward the aim direction (ai0), pierces 3 enemies.
// Turn 31: drawn with an animated bolt spritesheet (6 frames, 32x14, white -> tinted) along its path,
// coloured per stick: ai1 = 1 + gem (0 Amethyst .. 6 Diamond, 7 = Prismatic rainbow); 0 = old blue.
const FRAME_W = 32, FRAME_H = 14, FRAMES = 6;
const COLORS = [[190, 90, 255], [255, 210, 50], [70, 150, 255], [70, 240, 100], [255, 60, 60], [255, 140, 40], [230, 235, 255]];
const DUSTS = [62, 64, 59, 61, 60, 158, 63];
const TRAIL = 36;              // path points kept (one per update, ~9px apart)
const trails = new Map();      // proj.whoAmI -> [{x, y}]

function hsv(h) {
    const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6), q = 1 - f;
    const c = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i];
    return c.map(v => Math.round(80 + v * 175));
}

export class SaberLightning extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    Speed = 9;
    ZigEvery = 4;     // updates between direction changes
    ZigAngle = 0.7;   // max angle off the aim line per zig

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.extraUpdates = 4;
        this.Projectile.timeLeft = 90; // counts every update -> ~18 frames, ~800px
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
        this.Projectile.alpha = 255;
    }

    gem(proj) { const k = Math.round(new ProjAI(proj)[1]); return k >= 1 && k <= 8 ? k - 1 : 2; }
    color(proj, i = 0) {
        const g = this.gem(proj);
        if (g === 7) return hsv(((Number(Main.GameUpdateCount) * 0.02 + i * 0.06) % 1 + 1) % 1);
        return COLORS[g];
    }
    dustType(proj) { const g = this.gem(proj); return g === 7 ? DUSTS[Rand.Next(0, 7)] : DUSTS[g]; }

    AI(proj) {
        const ai = new ProjAI(proj);
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        if (lai[0] % this.ZigEvery === 1) {
            const a = ai[0] + Rand.NextFloat(-this.ZigAngle, this.ZigAngle);
            proj.velocity = Vector2.new(Math.cos(a) * this.Speed, Math.sin(a) * this.Speed);
        }
        let t = trails.get(proj.whoAmI);
        if (!t || lai[0] === 1) { t = []; trails.set(proj.whoAmI, t); }
        t.push({ x: proj.Center.X, y: proj.Center.Y });
        if (t.length > TRAIL) t.shift();

        if (Main.netMode !== 2 && Rand.Next(0, 5) === 0) {
            const s = Terraria.Dust.NewDustPerfect(proj.Center, this.dustType(proj), Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 0.8);
            s.noGravity = true;
        }
        const [r, g, b] = this.color(proj);
        AddLight(proj.Center, r / 255 * 0.9, g / 255 * 0.9, b / 255 * 0.9);
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 6; i++) {
            const s = Terraria.Dust.NewDustPerfect(npc.Center, this.dustType(proj), Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            s.noGravity = true;
        }
    }

    OnKill(proj, timeLeft) { trails.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const t = trails.get(proj.whoAmI);
            if (!t || t.length < 2) return false;
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!tex) return false;
            const sb = Main.spriteBatch, sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const anim = Math.floor(Number(Main.GameUpdateCount) / 3);
            const step = 3, n = t.length;
            for (let i = 0; i + 1 < n; i += step) {
                const a = t[i], b = t[Math.min(n - 1, i + step)];
                const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
                if (len < 1) continue;
                const fade = 0.35 + 0.65 * (i / (n - 1));                     // older end is fainter
                const frame = (anim + i / step) % FRAMES;
                const src = Rectangle.new(0, Math.floor(frame) * FRAME_H, FRAME_W, FRAME_H);
                const rot = Math.atan2(dy, dx), pos = Vector2.new(a.x - sx, a.y - sy), org = Vector2.new(0, FRAME_H / 2);
                const [r, g, bl] = this.color(proj, i / step);
                const k = fade;
                // coloured glow (wide), then a pale core (thin) - alpha 0 = additive
                sb[DRAW_V](tex, pos, src, Color.new(Math.round(r * k), Math.round(g * k), Math.round(bl * k), 0), rot, org,
                    Vector2.new(len / FRAME_W, 1.5), Effects.SpriteEffects.None, 0);
                const w = (c) => Math.round((c + (255 - c) * 0.6) * k);
                sb[DRAW_V](tex, pos, src, Color.new(w(r), w(g), w(bl), 0), rot, org,
                    Vector2.new(len / FRAME_W, 0.7), frame % 2 ? Effects.SpriteEffects.FlipVertically : Effects.SpriteEffects.None, 0);
            }
        } catch (e) { }
        return false;
    }
}
