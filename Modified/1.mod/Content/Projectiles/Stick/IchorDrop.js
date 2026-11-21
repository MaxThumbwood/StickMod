import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

// Fleshmaw Coffer Stick. ai1 = mode:
//   0 ichor - a golden ichor drop thrown up by the geyser; falls back down, Ichor on hit
//   1 blood - a drop of stolen life that flies back to its owner and heals ai0 HP (harmless)
export class IchorDrop extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    blood(proj) { return Math.round(proj.ai.get_Item(1)) === 1; }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (this.blood(proj)) {
            proj.friendly = false;
            proj.tileCollide = false;
            const player = Main.player[proj.owner];
            if (!player.active || player.dead) { proj.Kill(); return; }
            const dx = player.Center.X - proj.Center.X, dy = player.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (lai[0] < 10) { vx *= 0.9; vy *= 0.9; }
            else { const sp = Math.min(16, 5 + lai[0] * 0.25); vx += (dx / d * sp - vx) * 0.18; vy += (dy / d * sp - vy) * 0.18; }
            if (d < 20) {
                if (proj.owner === Main.myPlayer) {
                    const room = player.statLifeMax2 - player.statLife;
                    const h = Math.min(Math.max(1, Math.round(proj.ai.get_Item(0) || 1)), room);
                    if (h > 0) { player.statLife = player.statLife + h; try { player.HealEffect(h, true); } catch (e) { } }
                }
                proj.Kill();
                return;
            }
            AddLight(proj.Center, 0.6, 0.05, 0.05);
        } else {
            vy = Math.min(13, vy + 0.3);
            AddLight(proj.Center, 0.7, 0.55, 0.1);
            if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
                const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 2) ? 170 : 169, Vector2.new(0, 0), 0, Color.White, 1);
                d.noGravity = true;
            }
        }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation = Math.atan2(vy, vx);
    }

    OnHitNPC(proj, npc) { try { npc.AddBuff(BuffID.Ichor, 300, false); } catch (e) { } }

    OnKill(proj) {
        if (Main.netMode === 2) return;
        const b = this.blood(proj);
        for (let i = 0; i < 6; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, b ? 5 : 170, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0)), 0, Color.White, 1.1);
            d.noGravity = b;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const x = proj.Center.X, y = proj.Center.Y;
            if (this.blood(proj)) {
                drawGlow(x, y, 9, glow(220, 20, 30, 0.7));
                drawGlow(x, y, 4, glow(255, 170, 160, 0.9));
            } else {
                drawGlow(x - proj.velocity.X * 0.6, y - proj.velocity.Y * 0.6, 7, glow(230, 160, 20, 0.4));
                drawGlow(x, y, 9, glow(255, 200, 30, 0.75));
                drawGlow(x, y, 4, glow(255, 250, 200, 0.95));
            }
        } catch (e) { }
        return false;
    }
}
