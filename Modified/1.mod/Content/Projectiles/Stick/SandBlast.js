import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addAbrasion } from './Abrasion.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const LIFE = 30, EVERY = 6, LENGTH = 150, SPREAD = 0.45;

// Sirocco "Sandblast": a cone of scouring sand from the owner along ai0 (angle). Grinds every 6 ticks (+1 abrasion).
export class SandBlast extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 4; p.friendly = false; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], player = Main.player[proj.owner];
        proj.Center = player.MountedCenter;
        proj.velocity = Vector2.new(0, 0);
        const a = ai[0], c = proj.Center;
        if (Main.netMode !== 2) for (let i = 0; i < 3; i++) {
            const s = Rand.NextFloat(-SPREAD, SPREAD), sp = Rand.NextFloat(6, 11);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * 20, c.Y + Math.sin(a) * 20), 32, Vector2.new(Math.cos(a + s) * sp, Math.sin(a + s) * sp), 0, Modules.Color.White, 1.2);
            d.noGravity = true;
        }
        if (age % EVERY !== 1 || proj.owner !== Main.myPlayer) return;
        const reach = LENGTH * Math.min(1, age / 10);
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y, d = Math.hypot(dx, dy) - Math.max(n.width, n.height) / 2;
            if (d > reach) continue;
            const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a));
            if (Math.abs(off) > SPREAD + Math.min(0.6, 24 / Math.max(24, Math.hypot(dx, dy)))) continue;
            addAbrasion(n, 1);
            try { strikeNPC(player, n, proj.damage, 1, dx >= 0 ? 1 : -1); } catch (e) { }
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const lai = new ProjAI(proj, true), ai = new ProjAI(proj);
            const age = lai[0], a = ai[0], c = proj.Center, puff = fxTexture('SandPuff');
            if (!puff) return false;
            const fade = Math.min(1, (LIFE - age) / 10);
            for (let i = 0; i < 16; i++) {
                // each puff rides out along the cone and swells as it goes
                const u = ((age * 0.06 + i * 0.137) % 1), s = (((i * 7919) % 100) / 100 - 0.5) * 2 * SPREAD * u;
                const r = 16 + u * LENGTH;
                const x = c.X + Math.cos(a + s) * r, y = c.Y + Math.sin(a + s) * r;
                const k = 0.35 + 0.9 * u;
                drawFX(puff, x, y, glow(220, 170, 90, 0.5 * fade * (1 - u * 0.6)), i + age * 0.1, puff.Width / 2, puff.Height / 2, k, k);
            }
        } catch (e) { }
        return false;
    }
}
