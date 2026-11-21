import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { ripBrands } from './LightBrand.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 44, REACH = 9, BREAK = 36;

// True Caliburn "Oath of Binding": a chain of light from the planted staff (this projectile's spawn point)
// to NPC ai0. It shoots out, drags the enemy to the staff (non-bosses), then the enemy's brands are torn
// out all at once and the chain snaps. Damage = proj.damage (already scaled by the brand count ai1).
export class OathChain extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false; // damage is dealt by hand when it snaps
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
        const npc = Main.npc[Math.round(ai[0])];
        if (!npc || !npc.active || npc.life <= 0) { if (age < BREAK) { lai[0] = BREAK; } }
        const ax = proj.Center.X, ay = proj.Center.Y;
        if (npc && npc.active) {
            lai[1] = npc.Center.X; lai[2] = npc.Center.Y; // remember the end for the snap visual
            if (age > REACH && age < BREAK && movable(npc)) {
                const dx = ax - npc.Center.X, dy = ay - 30 - npc.Center.Y, d = Math.hypot(dx, dy) || 1;
                const sp = d > 50 ? Math.min(11, 3 + (age - REACH) * 0.5) : 0;
                npc.velocity = Vector2.new(dx / d * sp, dy / d * sp);
            }
            if (age === REACH && Main.netMode !== 2) Effects.PlaySound(SoundID.Item37, npc.Center.X, npc.Center.Y, 1, -0.3, 0.5);
            if (age === BREAK) {
                const player = Main.player[proj.owner];
                if (proj.owner === Main.myPlayer) {
                    try { strikeNPC(player, npc, proj.damage, 4, npc.Center.X >= ax ? 1 : -1); } catch (e) { }
                }
                ripBrands(npc, null);
                if (Main.netMode !== 2) {
                    Effects.PlaySound(SoundID.Item27, npc.Center.X, npc.Center.Y, 1, 0.4, 0.6);
                    for (let i = 0; i < 4; i++) sparkle(npc.Center.X, npc.Center.Y, Color.new(255, 230, 170, 0), 1.4, Math.cos(i * 1.57 + 0.78) * 4, Math.sin(i * 1.57 + 0.78) * 4, 20);
                }
            }
        }
        if (age === BREAK && Main.netMode !== 2) {
            // the chain shatters into falling links
            const ex = lai[1], ey = lai[2];
            for (let i = 0; i < 10; i++) {
                const f = i / 9, x = ax + (ex - ax) * f, y = ay + (ey - ay) * f;
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), 228, Vector2.new(Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1.5)), 0, Color.White, 1);
                d.noGravity = false;
            }
        }
        AddLight(Vector2.new(ax, ay), 0.5, 0.42, 0.2);
    }

    PreDraw(proj, lightColor) {
        try {
            const lai = new ProjAI(proj, true), age = lai[0];
            const link = fxTexture('ChainLink');
            if (!link || age >= BREAK) return false;
            const ax = proj.Center.X, ay = proj.Center.Y, ex = lai[1], ey = lai[2];
            if (!ex && !ey) return false;
            const reach = Math.min(1, age / REACH);
            const dx = ex - ax, dy = ey - ay, len = Math.hypot(dx, dy) * reach, a = Math.atan2(dy, dx);
            const step = link.Height * 0.8;
            const taut = age > REACH ? 1 : 0;
            const n = Math.max(1, Math.floor(len / step));
            for (let i = 0; i <= n; i++) {
                const f = i / Math.max(1, n);
                // slack while it flies, straight once it bites
                const sag = (1 - taut) * Math.sin(Math.PI * f) * 14;
                const x = ax + Math.cos(a) * len * f + Math.cos(a + Math.PI / 2) * sag;
                const y = ay + Math.sin(a) * len * f + Math.sin(a + Math.PI / 2) * sag;
                const tw = i % 2 ? 0 : Math.PI / 2; // alternating links
                const k = 0.75 + 0.25 * Math.sin(age * 0.5 - i * 0.7);
                drawFX(link, x, y, glow(255, 200, 90, 0.85 * k), a + Math.PI / 2 + tw * 0, link.Width / 2, link.Height / 2, i % 2 ? 1 : 0.55, 1);
            }
            drawGlow(ax + dx * reach, ay + dy * reach, 12, glow(255, 230, 150, 0.5));
        } catch (e) { }
        return false;
    }
}
