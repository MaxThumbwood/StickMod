import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const hits = new Map();

// Totality "Solar Flare": a flare that pierces up to 3 enemies (proj.damage) and sets them on fire.
export class EclipseFlare extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 20; p.height = 20; p.friendly = true; p.melee = true; p.penetrate = 3; p.timeLeft = 45;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
        p.usesLocalNPCImmunity = true; p.localNPCHitCooldown = -1;
    }
    OnSpawn(proj) { hits.delete(proj.whoAmI); }
    OnKill(proj) {
        hits.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        for (let i = 0; i < 6; i++) Terraria.Dust.NewDustPerfect(proj.Center, 6, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.4).noGravity = true;
    }
    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        if (Main.netMode !== 2) Terraria.Dust.NewDustPerfect(proj.Center, lai[0] % 3 ? 6 : 27, Vector2.new(-proj.velocity.X * 0.2, -proj.velocity.Y * 0.2), 0, Color.White, 1.3).noGravity = true;
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.9, 0.5, 0.1);
        if (solidAt(proj.position.X + 4, proj.position.Y + 4, 8, 8)) { proj.Kill(); return; }
    }
    OnHitNPC(proj, npc) { try { npc.AddBuff(24, 240, false); } catch (e) { } }
    PreDraw(proj, lightColor) {
        try {
            drawGlow(proj.Center.X, proj.Center.Y, 14, glow(255, 120, 30, 0.6));
            drawGlow(proj.Center.X, proj.Center.Y, 6, glow(255, 240, 200, 0.9));
        } catch (e) { }
        return false;
    }
}
