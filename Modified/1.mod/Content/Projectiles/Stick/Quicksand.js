import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow, spawnBlast } from './../../Sticks/StickFX.js';
import { addAbrasion, scourAbrasion } from './Abrasion.js';

const { Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const LIFE = 150, EVERY = 15, RX = 72, RY = 36;

// Sirocco "Quicksand": a sinkhole. Enemies over it are dragged down and ground (proj.damage every 20 ticks,
// +1 abrasion); at the end it swallows them for ai0 x (1 + 18% per abrasion stack), scouring the stacks away.
export class Quicksand extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = RX * 2; p.height = RY * 2; p.friendly = true; p.melee = true; p.penetrate = -1; p.timeLeft = LIFE + 20;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = EVERY;
    }
    inside(proj, n) {
        const c = proj.Center;
        return n.position.X < c.X + RX && n.position.X + n.width > c.X - RX && n.position.Y < c.Y + RY && n.position.Y + n.height > c.Y - RY - 50;
    }
    // the grind: the game's own hit, every EVERY ticks, against the pit area (and a bit above it)
    Colliding(proj, myRect, t) {
        if (new ProjAI(proj, true)[0] > LIFE) return false;
        const c = proj.Center;
        return t.X < c.X + RX && t.X + t.Width > c.X - RX && t.Y < c.Y + RY && t.Y + t.Height > c.Y - RY - 50;
    }
    OnHitNPC(proj, npc) { addAbrasion(npc, 1); }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], player = Main.player[proj.owner], c = proj.Center;
        proj.velocity = Vector2.new(0, 0);
        if (age > LIFE) return;
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(0.3, 1);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * RX * r, c.Y + Math.sin(a) * RY * 0.4 * r), 32, Vector2.new(-Math.cos(a) * 1.5, -Math.sin(a) * 0.5), 0, Modules.Color.White, 1.1);
            d.noGravity = true;
        }
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0 || !this.inside(proj, n)) continue;
            if (movable(n)) {
                // dragged toward the middle and down
                const dx = c.X - n.Center.X;
                n.velocity = Vector2.new(n.velocity.X * 0.6 + Math.sign(dx) * Math.min(1.5, Math.abs(dx) * 0.05), Math.max(n.velocity.Y * 0.5, 0) + 0.4);
            }
            if (proj.owner !== Main.myPlayer) continue;
            if (age === LIFE) {
                // the swallow: a burst on each enemy, +18% per abrasion stack scoured
                const k = scourAbrasion(n);
                spawnBlast(proj, n.Center.X, n.Center.Y, Math.max(n.width, n.height) + 10, Math.max(1, Math.round(ai[0] * (1 + 0.18 * k))), 3, 21);
            }
        }
        if (age === LIFE && Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item14, c.X, c.Y, 1, -0.9, 0.7);
            for (let i = 0; i < 24; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Rand.NextFloat(-RX, RX), c.Y), 32, Vector2.new(Rand.NextFloat(-1, 1) * 2, -Rand.NextFloat(2, 6)), 0, Modules.Color.White, 1.4);
                d.noGravity = false;
            }
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], c = proj.Center, puff = fxTexture('SandPuff');
            if (!puff) return false;
            const open = Math.min(1, age / 15), shut = age > LIFE ? Math.max(0, 1 - (age - LIFE) / 20) : 1;
            const k = open * shut;
            drawGlow(c.X, c.Y, RX * 0.7 * k, glow(60, 35, 10, 0.6));
            for (let ring = 0; ring < 3; ring++) {
                const rr = (1 - ring * 0.3) * k;
                for (let j = 0; j < 10; j++) {
                    // sand spirals inward and sinks
                    const a = age * (0.06 + ring * 0.03) + j * 0.628 + ring;
                    const x = c.X + Math.cos(a) * RX * rr, y = c.Y + Math.sin(a) * RY * 0.35 * rr;
                    drawFX(puff, x, y, glow(200 - ring * 40, 150 - ring * 35, 80 - ring * 20, 0.6 * k), a, puff.Width / 2, puff.Height / 2, 0.55 - ring * 0.1, 0.35);
                }
            }
        } catch (e) { }
        return false;
    }
}
