import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const EVERY = 6, BITES = 4;

// Moonwinder "Cogsaw": a spinning cog left biting into an enemy (ai0), offset (ai1, ai2). Grinds proj.damage
// every 6 ticks, 4 times.
export class Cogsaw extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 16; p.height = 16; p.friendly = false; p.penetrate = -1; p.timeLeft = EVERY * BITES + 4;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], n = Main.npc[Math.round(ai[0])];
        if (!n || !n.active || n.life <= 0) { proj.Kill(); return; }
        proj.Center = Vector2.new(n.Center.X + ai[1] * 0.8, n.Center.Y + ai[2] * 0.8);
        proj.velocity = Vector2.new(0, 0);
        if (Main.netMode !== 2) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 6, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-4, 0)), 0, Color.White, 0.9);
            d.noGravity = false;
        }
        if (age % EVERY !== 0 || age > EVERY * BITES) return;
        if (Main.netMode !== 2) Effects.PlaySound(Terraria.ID.SoundID.Item22, proj.Center.X, proj.Center.Y, 1, 0.6, 0.35);
        if (proj.owner === Main.myPlayer && !n.dontTakeDamage) {
            try { strikeNPC(Main.player[proj.owner], n, proj.damage, 0, ai[1] <= 0 ? 1 : -1); } catch (e) { }
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const cog = fxTexture('Gear'), age = new ProjAI(proj, true)[0];
            if (!cog) return false;
            const fade = Math.min(1, (EVERY * BITES + 4 - age) / 6);
            drawGlow(proj.Center.X, proj.Center.Y, 10, glow(255, 180, 80, 0.4 * fade));
            drawFX(cog, proj.Center.X, proj.Center.Y, Color.Multiply(lightColor, fade), age * 0.6, cog.Width / 2, cog.Height / 2, 0.5, 0.5);
        } catch (e) { }
        return false;
    }
}
