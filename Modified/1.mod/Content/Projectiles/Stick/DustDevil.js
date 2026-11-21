import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addAbrasion } from './Abrasion.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const LIFE = 240, EVERY = 12, W = 44, H = 96, PULL = 130;

// Sirocco "Dust Devil": a whirlwind that wanders after the owner's cursor, grinding (every 12 ticks, +1 abrasion)
// and dragging small enemies into it.
export class DustDevil extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = W; p.height = H; p.friendly = false; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], player = Main.player[proj.owner];
        if (proj.owner === Main.myPlayer) {
            const c = proj.Center, prey = age % 10 === 1 || !proj.localAI.get_Item(1) ? nearestTo(c.X, c.Y, 420) : null;
            if (prey) { lai[1] = prey.whoAmI + 1; }
            const t = lai[1] ? Main.npc[lai[1] - 1] : null;
            const m = t && t.active && t.life > 0 ? t.Center : Main.MouseWorld;
            const dx = m.X - c.X, dy = m.Y - c.Y, d = Math.hypot(dx, dy) || 1;
            const sp = Math.min(2.4, d * 0.05);
            proj.velocity = Vector2.new(dx / d * sp, dy / d * sp * 0.6);
            proj.netUpdate = age % 20 === 0;
        }
        const c = proj.Center;
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const y = Rand.NextFloat(-H / 2, H / 2), r = 8 + (H / 2 - y) * 0.35, a = age * 0.4;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * r, c.Y + y), 32, Vector2.new(-Math.sin(a) * 3, -1.5), 0, Modules.Color.White, 1.1);
            d.noGravity = true;
        }
        if (age % 30 === 1 && Main.netMode !== 2) Effects.PlaySound(Terraria.ID.SoundID.Item34, c.X, c.Y, 1, -0.6, 0.5);
        if (proj.owner !== Main.myPlayer) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const dx = c.X - n.Center.X, dy = c.Y - n.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (d < PULL && movable(n) && n.width * n.height <= 80 * 80) {
                n.velocity = Vector2.new(n.velocity.X * 0.9 + dx / d * 0.9, n.velocity.Y * 0.9 + dy / d * 0.6);
            }
            if (age % EVERY !== 1) continue;
            const hit = n.position.X < c.X + W / 2 && n.position.X + n.width > c.X - W / 2 && n.position.Y < c.Y + H / 2 && n.position.Y + n.height > c.Y - H / 2;
            if (!hit) continue;
            addAbrasion(n, 1);
            try { strikeNPC(player, n, proj.damage, 0, dx >= 0 ? -1 : 1); } catch (e) { }
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], c = proj.Center, puff = fxTexture('SandPuff');
            if (!puff) return false;
            const fade = Math.min(1, age / 15, (LIFE - age) / 25);
            for (let l = 0; l < 9; l++) {
                // a funnel: narrow at the ground, wide at the top, each ring spinning
                const y = c.Y + H / 2 - l * (H / 8), r = 6 + l * 3.6;
                for (let j = 0; j < 3; j++) {
                    const a = age * (0.35 - l * 0.012) + j * 2.094 + l;
                    const x = c.X + Math.cos(a) * r + Math.sin(age * 0.05 + l) * 3;
                    const front = Math.sin(a) > 0;
                    const k = 0.35 + l * 0.06;
                    drawFX(puff, x, y + Math.sin(a) * r * 0.25, glow(front ? 235 : 170, front ? 190 : 130, front ? 110 : 70, 0.55 * fade), a, puff.Width / 2, puff.Height / 2, k * 1.3, k * 0.8);
                }
            }
        } catch (e) { }
        return false;
    }
}
