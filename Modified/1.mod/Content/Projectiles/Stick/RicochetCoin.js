import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { bounceOffTiles } from './../../Sticks/StickPhysics.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const hits = new Map(); // proj -> Set of npc indices

// Plunderer's Gaff "Pieces of Eight": a flung doubloon. Damage is dealt by the game's own projectile hits
// (each enemy once); after a hit it ricochets to the next enemy, ai0 more times. ai1 = target + 1.
export class RicochetCoin extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 18; p.height = 18; p.friendly = true; p.melee = true; p.penetrate = -1; p.timeLeft = 120;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = -1;
    }
    OnSpawn(proj) { hits.delete(proj.whoAmI); }
    OnKill(proj) {
        hits.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 4; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 246, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }
    set(proj) { let s = hits.get(proj.whoAmI); if (!s) { s = new Set(); hits.set(proj.whoAmI, s); } return s; }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.rotation += 0.4;
        bounceOffTiles(proj, 0.7);
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 246, Vector2.new(0, 0), 0, Color.White, 0.7);
            d.noGravity = true;
        }
        if (proj.owner !== Main.myPlayer) return;
        const set = this.set(proj), v = proj.velocity;
        // home in on the current target, picking a new one when it's gone
        let t = ai[1] > 0 ? Main.npc[Math.round(ai[1]) - 1] : null;
        if (!t || !t.active || t.life <= 0 || set.has(t.whoAmI)) {
            t = lai[0] > 4 ? nearestTo(proj.Center.X, proj.Center.Y, 450, set) : null;
            ai[1] = t ? t.whoAmI + 1 : 0;
        }
        if (t && lai[0] > 3) {
            const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            const sp = Math.min(13, Math.max(10, Math.hypot(v.X, v.Y)));
            proj.velocity = Vector2.new(v.X * 0.75 + dx / d * sp * 0.25, v.Y * 0.75 + dy / d * sp * 0.25);
        }
    }
    OnHitNPC(proj, npc) {
        const ai = new ProjAI(proj), set = this.set(proj);
        set.add(npc.whoAmI);
        Effects.PlaySound(18, npc.Center.X, npc.Center.Y, 1, 0.4, 0.5);
        if (proj.owner !== Main.myPlayer) return;
        if (ai[0] <= 0) { proj.Kill(); return; }
        ai[0] = ai[0] - 1;
        const next = nearestTo(proj.Center.X, proj.Center.Y, 300, set);
        if (!next) { proj.Kill(); return; }
        ai[1] = next.whoAmI + 1;
        const dx = next.Center.X - proj.Center.X, dy = next.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
        proj.velocity = Vector2.new(dx / d * 13, dy / d * 13);
        proj.netUpdate = true;
    }
    PreDraw(proj, lightColor) {
        try {
            const coin = fxTexture('Doubloon'), age = new ProjAI(proj, true)[0];
            if (!coin) return false;
            drawGlow(proj.Center.X, proj.Center.Y, 6, glow(255, 210, 80, 0.4));
            drawFX(coin, proj.Center.X, proj.Center.Y, Color.White, 0, coin.Width / 2, coin.Height / 2, 0.15 + 0.85 * Math.abs(Math.cos(age * 0.5)), 1);
        } catch (e) { }
        return false;
    }
}
