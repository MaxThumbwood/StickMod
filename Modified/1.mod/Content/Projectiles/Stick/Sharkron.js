import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture } from './../../Sticks/StickFX.js';

const { Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const hit = new Map(); // proj -> Set of npcs

// Maelstrom Stick: a little sharkron. Homes on the nearest enemy and bites up to 2 of them.
export class Sharkron extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 22; p.height = 22; p.friendly = true; p.melee = true; p.penetrate = 2; p.timeLeft = 90;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = -1;
    }
    OnSpawn(proj) { hit.delete(proj.whoAmI); }
    OnKill(proj) {
        hit.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 5; i++) Terraria.Dust.NewDustPerfect(proj.Center, 33, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1.1);
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], v = proj.velocity;
        let set = hit.get(proj.whoAmI);
        if (!set) { set = new Set(); hit.set(proj.whoAmI, set); }
        if (age % 6 === 1 || !ai[1]) { const t = nearestTo(proj.Center.X, proj.Center.Y, 420, set); ai[1] = t ? t.whoAmI + 1 : 0; }
        const t = ai[1] ? Main.npc[Math.round(ai[1]) - 1] : null;
        if (t && t.active && t.life > 0 && age > 4) {
            const dx = t.Center.X - proj.Center.X, dy = t.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            proj.velocity = Vector2.new(v.X * 0.88 + dx / d * 1.8, v.Y * 0.88 + dy / d * 1.8);
        }
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        if (Main.netMode !== 2 && age % 3 === 0) Terraria.Dust.NewDustPerfect(proj.Center, 33, Vector2.new(0, 0), 0, Color.White, 0.8).noGravity = true;
    }
    // damage is dealt by the game's own projectile hit (penetrate 2 = two bites)
    OnHitNPC(proj, npc) {
        let set = hit.get(proj.whoAmI);
        if (!set) { set = new Set(); hit.set(proj.whoAmI, set); }
        set.add(npc.whoAmI);
        new ProjAI(proj)[1] = 0;
    }
    PreDraw(proj, lightColor) {
        try {
            const tex = fxTexture('Shark');
            if (tex) drawFX(tex, proj.Center.X, proj.Center.Y, lightColor, proj.rotation, tex.Width / 2, tex.Height / 2, 1, 1, Math.cos(proj.rotation) < 0);
        } catch (e) { }
        return false;
    }
}
