import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
export const SNAP = 42;
const LIFE = SNAP + 14;

// The True Shade Stick "Nightfall Iaido": a delayed cut.
//  ai1 = 0: a thin slit of night across NPC ai0 at angle ai2. It hangs there, then SNAPS shut for proj.damage.
//  ai1 = 1: the horizon line of the draw-cut (visual): length ai0 from the spawn point at angle ai2;
//           it flashes when drawn and again when every slit snaps.
export class Severance extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false; // the snap strikes by hand
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        proj.velocity = Vector2.new(0, 0);
        if (Math.round(ai[1]) === 1) return;
        const npc = Main.npc[Math.round(ai[0])];
        if (npc && npc.active) { proj.Center = npc.Center; lai[1] = Math.max(npc.width, npc.height); }
        if (age === SNAP) {
            if (npc && npc.active && npc.life > 0 && proj.owner === Main.myPlayer) {
                const player = Main.player[proj.owner];
                try { strikeNPC(player, npc, proj.damage, 3, Math.cos(ai[2]) >= 0 ? 1 : -1); } catch (e) { }
                try { npc.AddBuff(BuffID.ShadowFlame, 240, false); } catch (e) { }
            }
            if (Main.netMode !== 2) {
                Effects.PlaySound(SoundID.Item71, proj.Center.X, proj.Center.Y, 1, -0.4 + Rand.NextFloat(0, 0.3), 0.55);
                for (let i = 0; i < 10; i++) {
                    const s = Rand.NextFloat(-1, 1) * 30, a = ai[2];
                    const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Math.cos(a) * s, proj.Center.Y + Math.sin(a) * s),
                        i % 2 ? 107 : 27, Vector2.new(Math.cos(a + 1.57) * Rand.NextFloat(-3, 3), Math.sin(a + 1.57) * Rand.NextFloat(-3, 3)), 0, Color.White, 1.3);
                    d.noGravity = true;
                }
                sparkle(proj.Center.X, proj.Center.Y, Color.new(150, 255, 170, 0), 1.6, 0, 0, 18);
            }
        }
        if (age > SNAP) AddLight(proj.Center, 0.2, 0.6, 0.3);
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true), age = lai[0];
            const ray = fxTexture('Ray');
            if (!ray) return false;
            const a = ai[2], H = ray.Height;
            const line = (x, y, len, color, w) => drawFX(ray, x - Math.cos(a) * len / 2, y - Math.sin(a) * len / 2, color, a, 0, H / 2, len / ray.Width, w);
            if (Math.round(ai[1]) === 1) {
                // horizon: drawn from the spawn point
                const len = ai[0], x = proj.Center.X, y = proj.Center.Y;
                const drawK = Math.max(0, 1 - age / 10), snapK = age >= SNAP ? Math.max(0, 1 - (age - SNAP) / 12) : 0;
                const k = Math.max(drawK, snapK, 0.12);
                drawFX(ray, x, y, glow(70, 220, 110, 0.7 * k), a, 0, H / 2, len / ray.Width, 0.16 * (0.5 + k));
                drawFX(ray, x, y, glow(230, 255, 235, k), a, 0, H / 2, len / ray.Width, 0.05 * (0.5 + k));
                return false;
            }
            const x = proj.Center.X, y = proj.Center.Y, size = (lai[1] || 30) + 36;
            if (age < SNAP) {
                const grow = Math.min(1, age / 6), jit = Math.sin(age * 1.7) * 0.3;
                const w = 0.06 + 0.1 * (age / SNAP);
                // the slit: a dark core with a green rim
                drawFX(ray, x - Math.cos(a) * size * grow / 2, y - Math.sin(a) * size * grow / 2,
                    Color.new(10, 0, 18, 220), a, 0, H / 2, size * grow / ray.Width, w * 1.6);
                line(x, y + jit, size * grow, glow(80, 230, 120, 0.55 + 0.3 * (age / SNAP)), w);
                drawGlow(x, y, 6 + 10 * (age / SNAP), glow(60, 200, 100, 0.25));
            } else {
                // snapped: the cut flares out far past the enemy and fades
                const u = (age - SNAP) / (LIFE - SNAP), k = 1 - u;
                line(x, y, size * (1.2 + 2.2 * u), glow(90, 255, 140, k), 0.3 * k);
                line(x, y, size * (1.2 + 2.2 * u), glow(255, 255, 255, k), 0.1 * k);
                drawGlow(x, y, 24 * k, glow(120, 255, 160, 0.6 * k));
            }
        } catch (e) { }
        return false;
    }
}
