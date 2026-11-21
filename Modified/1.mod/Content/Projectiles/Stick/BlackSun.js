import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const LIFE = 90, CORE = 100, BITE = 15, FLARES = 8;

// Totality "Black Sun": an eclipsed sun hanging over the target. Everything under it is scorched (proj.damage
// every 15 ticks) and lost in the dark (Confused). When it sets, it sheds its corona as 8 flares
// (ai0 damage each, 12 in totality). ai1 = 1 when cast in totality.
export class BlackSun extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = CORE * 2; p.friendly = true; p.melee = true; p.penetrate = -1; p.timeLeft = LIFE + 2;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = BITE;
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], c = proj.Center, big = ai[1] === 1;
        proj.velocity = Vector2.new(0, 0);
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](c, 0.9, 0.45, 0.1);
        if (Main.netMode !== 2 && age % 2 === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2), r = Rand.NextFloat(30, CORE);
            Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * r, c.Y + Math.sin(a) * r), age % 4 ? 6 : 27, Vector2.new(Math.cos(a) * 1.5, Math.sin(a) * 1.5), 0, Color.White, 1.2).noGravity = true;
        }
        if (age === LIFE) {
            Effects.PlaySound(Terraria.ID.SoundID.Item20, c.X, c.Y, 1, -0.4, 1.1);
            if (proj.owner === Main.myPlayer) {
                const n = big ? FLARES + 4 : FLARES, type = ModProjectile.getTypeByName('EclipseFlare');
                for (let i = 0; i < n; i++) {
                    const a = i / n * Math.PI * 2 + age * 0.08;
                    NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(c.X + Math.cos(a) * 30, c.Y + Math.sin(a) * 30),
                        Vector2.new(Math.cos(a) * 11, Math.sin(a) * 11), type, Math.round(ai[0]), 3, proj.owner, 0, 0, 0, null);
                }
            }
            proj.Kill();
            return;
        }
        if (Main.netMode !== 2 && age % 3 === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2);
            Terraria.Dust.NewDustPerfect(Vector2.new(c.X + Math.cos(a) * CORE, c.Y + Math.sin(a) * CORE), 27, Vector2.new(-Math.sin(a) * 2, Math.cos(a) * 2), 0, Color.White, 1.1).noGravity = true;
        }
    }
    OnHitNPC(proj, npc) {
        try { npc.AddBuff(Terraria.ID.BuffID.Confused, 120, false); npc.AddBuff(Terraria.ID.BuffID.OnFire3, 180, false); } catch (e) { }
    }
    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], c = proj.Center, disc = fxTexture('Disc'), ring = fxTexture('Ring');
            const grow = Math.min(1, age / 15), swell = age > LIFE - 15 ? 1 + (age - (LIFE - 15)) / 15 * 0.5 : 1;
            const R = 30 * grow * swell;
            drawGlow(c.X, c.Y, R * 2.4, glow(255, 110, 30, 0.5));
            if (ring) drawFX(ring, c.X, c.Y, glow(255, 200, 120, 0.7), age * 0.08, ring.Width / 2, ring.Height / 2, R * 2.6 / ring.Width, R * 2.6 / ring.Height);
            if (disc) drawFX(disc, c.X, c.Y, Color.new(8, 4, 14, 255), 0, disc.Width / 2, disc.Height / 2, R * 2 / disc.Width, R * 2 / disc.Height);
        } catch (e) { }
        return false;
    }
}
