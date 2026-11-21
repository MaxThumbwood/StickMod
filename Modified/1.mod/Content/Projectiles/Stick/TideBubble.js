import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs } from './../../Sticks/StickProjectile.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow, spawnBlast } from './../../Sticks/StickFX.js';

const { Effects, Vector2 } = Modules;
const { Main } = Terraria;
const LIFE = 100, SIZE = 70;

// Maelstrom "Bubble Barrage": a detonating bubble. Drifts onto the nearest enemy and bursts (proj.damage,
// SIZE px) on touch or when it times out.
export class TideBubble extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 22; p.height = 22; p.friendly = false; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    pop(proj) {
        if (new ProjAI(proj, true)[1]) return;
        new ProjAI(proj, true)[1] = 1;
        Effects.PlaySound(Terraria.ID.SoundID.Item54, proj.Center.X, proj.Center.Y, 1, 0, 0.8);
        spawnBlast(proj, proj.Center.X, proj.Center.Y, SIZE, proj.damage, 4, 19);
        proj.Kill();
    }
    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], v = proj.velocity;
        if (proj.owner !== Main.myPlayer) return;
        if (age > 8) {
            const t = nearestTo(proj.Center.X, proj.Center.Y, 300);
            if (t) {
                const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
                proj.velocity = Vector2.new(v.X * 0.93 + dx / d * 0.6, v.Y * 0.93 + dy / d * 0.6);
            } else proj.velocity = Vector2.new(v.X * 0.97, v.Y * 0.97 - 0.02);
        }
        if (age >= LIFE - 1) { this.pop(proj); return; }
        const p = proj.position;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            if (p.X > n.position.X + n.width || p.X + proj.width < n.position.X || p.Y > n.position.Y + n.height || p.Y + proj.height < n.position.Y) continue;
            this.pop(proj); return;
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const tex = fxTexture('Bubble'), age = new ProjAI(proj, true)[0];
            if (!tex) return false;
            const wob = 1 + Math.sin(age * 0.3) * 0.08, k = Math.min(1, age / 6);
            drawFX(tex, proj.Center.X, proj.Center.Y, glow(170, 230, 255, 0.85), 0, tex.Width / 2, tex.Height / 2, k * wob, k / wob);
        } catch (e) { }
        return false;
    }
}
