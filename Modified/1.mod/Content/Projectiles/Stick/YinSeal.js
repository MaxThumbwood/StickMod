import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { movable } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const FUSE = 45, RADIUS = 110;

// Yin Seal: a dark orb stuck to NPC ai0. After 0.75s it implodes - every enemy within RADIUS is
// damaged and yanked toward the centre.
export class YinSeal extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = FUSE + 14;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj);
        const age = FUSE + 14 - proj.timeLeft;
        const npc = Main.npc[Math.round(ai[0])];
        if (age < FUSE && npc && npc.active) proj.position = Vector2.new(npc.Center.X - 4, npc.Center.Y - 4);
        proj.velocity = Vector2.new(0, 0);
        const c = proj.Center;
        if (age < FUSE && Rand.Next(0, 2) === 0) {
            const a = Rand.NextFloat(0, 6.28), r = 40;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * r, c.Y + Math.sin(a) * r), 27, Vector2.new(-Math.cos(a) * 3, -Math.sin(a) * 3), 0, Color.White, 1);
            d.noGravity = true;
        }
        if (age !== FUSE) return;
        Effects.PlaySound(SoundID.Item103, c.X, c.Y, 1, -0.6, 0.9);
        for (let i = 0; i < 20; i++) {
            const a = i / 20 * 6.28;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * RADIUS, c.Y + Math.sin(a) * RADIUS), 27, Vector2.new(-Math.cos(a) * 7, -Math.sin(a) * 7), 0, Color.White, 1.4);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer) return;
        const player = Main.player[proj.owner];
        for (const idx of hostileNPCs()) {
            const n = Main.npc[idx];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const dx = c.X - n.Center.X, dy = c.Y - n.Center.Y, d = Math.hypot(dx, dy);
            if (d > RADIUS + n.width / 2) continue;
            try { strikeNPC(player, n, proj.damage, 0, dx >= 0 ? -1 : 1); } catch (e) { }
            if (movable(n) && d > 10) {
                const k = 7 * Math.min(1, n.knockBackResist);
                n.velocity = Vector2.new(dx / d * k, dy / d * k);
                n.netUpdate = true;
            }
        }
    }

    PreDraw(proj) {
        try {
            const disc = fxTexture('Disc'), swirl = fxTexture('Swirl');
            const age = FUSE + 14 - proj.timeLeft, c = proj.Center, tk = Number(Main.GameUpdateCount);
            if (age < FUSE) {
                const k = age / FUSE, r = 10 + 8 * k + Math.sin(tk * 0.5) * 1.5 * k;
                drawGlow(c.X, c.Y, r * 2.2, glow(130, 50, 220, 0.4 + 0.3 * k));
                if (swirl) drawFX(swirl, c.X, c.Y, glow(170, 90, 255, 0.8), -tk * 0.2, 32, 32, r * 2.4 / 64, r * 2.4 / 64);
                if (disc) { const v = 235; drawFX(disc, c.X, c.Y, Color.new(5, 0, 12, v), 0, 32, 32, r / 32, r / 32); }
            } else {
                // implosion: a ring rushing inward, then a small dark flash
                const t = (age - FUSE) / 14;
                const R = RADIUS * (1 - t);
                if (swirl) drawFX(swirl, c.X, c.Y, glow(170, 90, 255, 0.9 * (1 - t)), -tk * 0.4, 32, 32, R * 2 / 64, R * 2 / 64);
                drawGlow(c.X, c.Y, 30 * (1 - t) + 6, glow(200, 140, 255, 0.7 * (1 - t)));
            }
        } catch (e) { }
        return false;
    }
}
