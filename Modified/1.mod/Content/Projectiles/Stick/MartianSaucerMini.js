import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { solidAt, movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const LIFE = 120, BEAM_FROM = 22, BEAM_TO = 106, BEAM_W = 34, MAX_BEAM = 440, HOVER = 230;
const beams = new Map(); // proj -> beam length

// Saucer Conduit "Abduction Ray": a little martian saucer that hovers over enemy ai0 (or the point
// ai1 = ground height) and fires a deathray straight down, hitting every 1/6s and lifting light enemies.
export class MartianSaucerMini extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = 40;
        this.Projectile.height = 18;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 10;
    }

    beaming(proj) { const a = proj.localAI.get_Item(0); return a >= BEAM_FROM && a <= BEAM_TO; }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        const n = ai[0] >= 0 ? Main.npc[Math.round(ai[0])] : null;
        const alive = n && n.active && n.life > 0;
        if (alive) ai[1] = n.Center.Y;
        const tx = alive ? n.Center.X : proj.Center.X, ty = ai[1] - HOVER;
        const x = proj.Center.X + (tx - proj.Center.X) * 0.12, y = proj.Center.Y + (ty - proj.Center.Y) * 0.12 + Math.sin(age * 0.15) * 0.6;
        proj.position = Vector2.new(x - proj.width / 2, y - proj.height / 2);
        proj.velocity = Vector2.new(0, 0);
        proj.rotation = Math.max(-0.25, Math.min(0.25, (tx - x) * 0.01));
        // beam length: down to the first solid block
        let len = MAX_BEAM;
        for (let d = 16; d < MAX_BEAM; d += 16) if (solidAt(x - 4, y + d, 8, 8)) { len = d; break; }
        beams.set(proj.whoAmI, len);
        if (age === BEAM_FROM) Effects.PlaySound(SoundID.Item15, x, y, 1, -0.6, 1);
        if (this.beaming(proj)) {
            AddLight(Vector2.new(x, y + len * 0.5), 0.3, 0.9, 1.0);
            if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(x + Rand.NextFloat(-BEAM_W / 2, BEAM_W / 2), y + Rand.NextFloat(10, len)), 226,
                    Vector2.new(0, -Rand.NextFloat(1, 3)), 0, Color.White, 0.9);
                d.noGravity = true;
            }
            if (proj.owner === Main.myPlayer && age % 5 === 0) {
                // abduct: lift light enemies caught in the beam
                const max = Main.maxNPCs ?? 200;
                for (let i = 0; i < max; i++) {
                    const e = Main.npc[i];
                    if (!e || !e.active || e.friendly || e.life <= 0 || !movable(e)) continue;
                    if (Math.abs(e.Center.X - x) > BEAM_W / 2 + e.width / 2 || e.Center.Y < y || e.Center.Y > y + len) continue;
                    e.velocity = Vector2.new(e.velocity.X * 0.6 + (x - e.Center.X) * 0.03, Math.max(-5, e.velocity.Y - 2.2 * Math.min(1, e.knockBackResist + 0.2)));
                }
            }
        }
        AddLight(proj.Center, 0.3, 0.8, 0.6);
    }

    Colliding(proj, myRect, t) {
        if (!this.beaming(proj)) return false;
        const x = proj.Center.X, y = proj.Center.Y, len = beams.get(proj.whoAmI) ?? MAX_BEAM;
        return t.X < x + BEAM_W / 2 && t.X + t.Width > x - BEAM_W / 2 && t.Y < y + len && t.Y + t.Height > y;
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 3; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, 226, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        beams.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 10; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 226 : 229, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const age = proj.localAI.get_Item(0);
            const fadeIn = Math.min(1, age / 10), fadeOut = Math.min(1, proj.timeLeft / 10), fade = fadeIn * fadeOut;
            const x = proj.Center.X, y = proj.Center.Y;
            const ray = fxTexture('Ray'), len = beams.get(proj.whoAmI) ?? MAX_BEAM;
            if (ray) {
                if (this.beaming(proj)) {
                    const k = Math.min(1, (age - BEAM_FROM) / 5, (BEAM_TO - age) / 5 + 0.2), w = 0.9 + 0.1 * Math.sin(age * 0.8);
                    drawFX(ray, x, y + 6, glow(40, 200, 255, 0.75 * k), Math.PI / 2, 0, ray.Height / 2, len / ray.Width, BEAM_W / ray.Height * 1.4 * w);
                    drawFX(ray, x, y + 6, glow(160, 255, 240, 0.8 * k), Math.PI / 2, 0, ray.Height / 2, len / ray.Width, BEAM_W / ray.Height * 0.7 * w);
                    drawFX(ray, x, y + 6, glow(255, 255, 255, 0.9 * k), Math.PI / 2, 0, ray.Height / 2, len / ray.Width, BEAM_W / ray.Height * 0.25 * w);
                    drawGlow(x, y + len, 26 * w, glow(90, 230, 255, 0.6 * k));
                } else if (age < BEAM_FROM) {
                    // targeting line
                    drawFX(ray, x, y + 6, glow(90, 255, 200, 0.25 * fade), Math.PI / 2, 0, ray.Height / 2, len / ray.Width, 0.12);
                }
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            drawGlow(x, y + 4, 18, glow(90, 255, 200, 0.35 * fade));
            EntitySpriteDraw(tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.Multiply(Color.White, fade), proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
