import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const LIFE = 60, GROW = 10, BEAMS = 6, LEN = 150, HIT_EVERY = 10;
const RAINBOW = [[255, 80, 80], [255, 190, 60], [240, 255, 90], [80, 255, 140], [80, 170, 255], [200, 100, 255]];
const cds = new Map();

// Crystallized Stick "Prism": a giant crystal grows, then fires 6 rainbow beams that slowly turn.
export class CrystalPrism extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 20;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { cds.delete(proj.whoAmI); }
    OnKill(proj) {
        cds.delete(proj.whoAmI);
        Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, 0, 0.8);
        for (let i = 0; i < 18; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 68 + i % 3, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4)), 0, Color.White, 1.2);
            d.noGravity = true;
        }
    }

    age(proj) { return LIFE - proj.timeLeft; }
    beamLen(proj) {
        const a = this.age(proj);
        if (a < GROW) return 0;
        return LEN * Math.min(1, (a - GROW) / 6) * Math.min(1, proj.timeLeft / 8);
    }
    beamAngle(proj, i) { return this.age(proj) * 0.035 + i / BEAMS * Math.PI * 2 - Math.PI / 2; }

    AI(proj) {
        proj.velocity = Vector2.new(0, this.age(proj) < GROW ? -0.6 : 0);
        AddLight(proj.Center, 0.6, 0.6, 0.9);
        const len = this.beamLen(proj);
        if (len <= 0 || proj.owner !== Main.myPlayer) return;
        if (this.age(proj) === GROW) Effects.PlaySound(SoundID.Item67, proj.Center.X, proj.Center.Y, 1, 0.4, 0.6);
        let cd = cds.get(proj.whoAmI);
        if (!cd) { cd = new Map(); cds.set(proj.whoAmI, cd); }
        const now = Number(Main.GameUpdateCount), c = proj.Center, player = Main.player[proj.owner];
        const beams = [];
        for (let i = 0; i < BEAMS; i++) {
            const a = this.beamAngle(proj, i);
            beams.push([{ X: c.X + Math.cos(a) * 12, Y: c.Y + Math.sin(a) * 12 }, { X: c.X + Math.cos(a) * len, Y: c.Y + Math.sin(a) * len }]);
        }
        for (const idx of hostileNPCs()) {
            const npc = Main.npc[idx];
            if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0) continue;
            const last = cd.get(idx);
            if (last !== undefined && now - last < HIT_EVERY && now >= last) continue;
            for (const b of beams) {
                if (!polylineHitsRect(b, 6, npc.position.X, npc.position.Y, npc.width, npc.height)) continue;
                cd.set(idx, now);
                try { strikeNPC(player, npc, proj.damage, proj.knockBack, npc.Center.X >= c.X ? 1 : -1); } catch (e) { }
                break;
            }
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const ray = fxTexture('Ray'), x = proj.Center.X, y = proj.Center.Y;
            const a0 = this.age(proj), grow = Math.min(1, a0 / GROW), len = this.beamLen(proj);
            const fade = Math.min(1, proj.timeLeft / 8);
            if (ray && len > 0) {
                for (let i = 0; i < BEAMS; i++) {
                    const a = this.beamAngle(proj, i), c = RAINBOW[i];
                    const flick = 0.85 + 0.15 * Math.sin(a0 * 0.8 + i);
                    drawFX(ray, x, y, glow(c[0], c[1], c[2], 0.9 * flick), a, 0, ray.Height / 2, len / ray.Width * 1.35, 0.7);
                    drawFX(ray, x, y, glow(255, 255, 255, 0.6 * flick), a, 0, ray.Height / 2, len * 0.8 / ray.Width * 1.35, 0.22);
                }
            }
            drawGlow(x, y, 26 * grow, glow(200, 220, 255, 0.5 * fade));
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const sc = 1.6 * (1 - Math.pow(1 - grow, 3)), v = Math.round(255 * fade);
            EntitySpriteDraw(tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), Modules.Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.new(v, v, v, v), Math.sin(a0 * 0.05) * 0.1, Vector2.new(tex.Width / 2, tex.Height / 2), sc, Modules.Effects.SpriteEffects.None, 0);
            drawGlow(x, y, 6, glow(255, 255, 255, 0.8 * fade));
        } catch (e) { }
        return false;
    }
}
