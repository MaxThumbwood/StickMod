import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { movable } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 120, PULL_R = 220, CORE_R = 46, BITE = 15;
const cds = new Map();

// Yin "Event Horizon": a small black hole. Pulls movable enemies within PULL_R toward it and bites
// everything inside its core every 0.25s, then collapses.
export class BlackHole extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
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
        Effects.PlaySound(SoundID.Item62, proj.Center.X, proj.Center.Y, 1, 0.4, 0.5);
        for (let i = 0; i < 20; i++) {
            const a = i / 20 * 6.28;
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 27, Vector2.new(Math.cos(a) * 5, Math.sin(a) * 5), 0, Color.White, 1.3);
            d.noGravity = true;
        }
    }

    strength(proj) {
        const age = LIFE - proj.timeLeft;
        return Math.min(1, age / 12) * Math.min(1, proj.timeLeft / 15);
    }

    AI(proj) {
        proj.velocity = Vector2.new(0, 0);
        const c = proj.Center, k = this.strength(proj);
        AddLight(c, 0.3 * k, 0.05 * k, 0.5 * k);
        // matter spiralling in
        for (let i = 0; i < 2; i++) {
            const a = Rand.NextFloat(0, 6.28), r = Rand.NextFloat(60, PULL_R * 0.8);
            const tang = a + 1.2;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * r, c.Y + Math.sin(a) * r), i ? 27 : 62,
                Vector2.new(Math.cos(tang + 2.2) * 5, Math.sin(tang + 2.2) * 5), 0, Color.White, 1);
            d.noGravity = true;
        }
        if ((LIFE - proj.timeLeft) % 30 === 0) Effects.PlaySound(SoundID.Item15, c.X, c.Y, 1, -0.6, 0.4);
        const player = Main.player[proj.owner], now = Number(Main.GameUpdateCount);
        let cd = cds.get(proj.whoAmI);
        if (!cd) { cd = new Map(); cds.set(proj.whoAmI, cd); }
        for (const idx of hostileNPCs()) {
            const n = Main.npc[idx];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const dx = c.X - n.Center.X, dy = c.Y - n.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (d > PULL_R) continue;
            if (movable(n) && d > 14) {
                const f = 0.55 * k * Math.min(1, n.knockBackResist + 0.3) * (1 - d / PULL_R * 0.5);
                n.velocity = Vector2.new(n.velocity.X * 0.92 + dx / d * f * 2, n.velocity.Y * 0.92 + dy / d * f * 2);
            }
            if (proj.owner !== Main.myPlayer || d > CORE_R + n.width / 2 || k < 0.3) continue;
            const last = cd.get(idx);
            if (last !== undefined && now - last < BITE && now >= last) continue;
            cd.set(idx, now);
            try { strikeNPC(player, n, proj.damage, 0, dx >= 0 ? 1 : -1); } catch (e) { }
        }
    }

    PreDraw(proj) {
        try {
            const disc = fxTexture('Disc'), swirl = fxTexture('Swirl');
            const c = proj.Center, k = this.strength(proj), tk = Number(Main.GameUpdateCount);
            drawGlow(c.X, c.Y, 90 * k, glow(90, 30, 160, 0.35 * k));
            if (swirl) {
                drawFX(swirl, c.X, c.Y, glow(150, 70, 255, 0.8 * k), -tk * 0.12, 32, 32, 130 * k / 64, 130 * k / 64);
                drawFX(swirl, c.X, c.Y, glow(255, 180, 255, 0.6 * k), -tk * 0.2 + 1, 32, 32, 80 * k / 64, 80 * k / 64);
            }
            // event horizon: bright rim, pitch black centre
            drawGlow(c.X, c.Y, 30 * k, glow(220, 160, 255, 0.8 * k));
            if (disc) drawFX(disc, c.X, c.Y, Color.new(0, 0, 0, 255), 0, 32, 32, 22 * k / 32, 22 * k / 32);
        } catch (e) { }
        return false;
    }
}
