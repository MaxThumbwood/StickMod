import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const LIFE = 180, EVERY = 10, SHARK_EVERY = 40, W = 70, H = 170;
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';

// Maelstrom "Sharknado": a water tornado (centre ~80px above the ground). Shreds everything inside
// (proj.damage every 10 ticks, drags small enemies up) and flings a sharkron (ai0 damage) every 40 ticks.
export class Sharknado extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = W; p.height = H; p.friendly = true; p.melee = true; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = EVERY;
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], c = proj.Center, player = Main.player[proj.owner];
        proj.velocity = Vector2.new(0, 0);
        if (Main.netMode !== 2 && age % 2 === 0) {
            const y = Rand.NextFloat(-H / 2, H / 2), r = 10 + (H / 2 - y) * 0.22, a = age * 0.5;
            Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * r, c.Y + y), 33, Vector2.new(-Math.sin(a) * 4, -2), 0, Color.White, 1.2).noGravity = true;
        }
        if (age % 40 === 1 && Main.netMode !== 2) Effects.PlaySound(Terraria.ID.SoundID.Item66, c.X, c.Y, 1, -0.4, 0.5);
        if (proj.owner !== Main.myPlayer) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const np = n.position;
            if (np.X > c.X + W / 2 || np.X + n.width < c.X - W / 2 || np.Y > c.Y + H / 2 || np.Y + n.height < c.Y - H / 2) continue;
            if (movable(n)) {
                const dx = c.X - n.Center.X;
                n.velocity = Vector2.new(n.velocity.X * 0.8 + Math.sign(dx) * 1.2, Math.min(n.velocity.Y, 0) - 0.5);
            }
        }
        if (age % SHARK_EVERY === 20) {
            const t = nearestTo(c.X, c.Y, 450);
            if (t) {
                const top = Vector2.new(c.X, c.Y - H / 2 + 20), dx = t.Center.X - top.X, dy = t.Center.Y - top.Y, d = Math.hypot(dx, dy) || 1;
                try {
                    Terraria.Projectile[NEW_PROJ](proj.GetProjectileSource_FromThis(), top, Vector2.new(dx / d * 10, dy / d * 10 - 2),
                        ModProjectile.getTypeByName('Sharkron'), Math.round(ai[0]), 2, proj.owner, 0, 0, 0, null);
                } catch (e) { }
            }
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], c = proj.Center, puff = fxTexture('SandPuff'), shark = fxTexture('Shark');
            if (!puff) return false;
            const fade = Math.min(1, age / 12, (LIFE - age) / 20);
            for (let l = 0; l < 10; l++) {
                const y = c.Y + H / 2 - l * (H / 9), r = 8 + l * 3.4;
                for (let j = 0; j < 3; j++) {
                    const a = age * (0.32 - l * 0.01) + j * 2.094 + l * 0.7;
                    const front = Math.sin(a) > 0;
                    drawFX(puff, c.X + Math.cos(a) * r, y + Math.sin(a) * r * 0.2, glow(front ? 150 : 70, front ? 220 : 140, 255, 0.5 * fade), a, puff.Width / 2, puff.Height / 2, 0.6 + l * 0.08, 0.4);
                }
            }
            if (shark) for (let i = 0; i < 3; i++) {
                const a = age * 0.2 + i * 2.094, y = c.Y + H / 2 - (H * ((age * 0.01 + i / 3) % 1)), r = 10 + (c.Y + H / 2 - y) * 0.22;
                const dirX = -Math.sin(a);
                drawFX(shark, c.X + Math.cos(a) * r, y, Color.Multiply(lightColor, fade), 0, shark.Width / 2, shark.Height / 2, 0.9, 0.9, false, dirX < 0);
            }
        } catch (e) { }
        return false;
    }
}
