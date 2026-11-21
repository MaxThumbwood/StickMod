import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, fxTexture } from './../../Sticks/StickFX.js';
import { drawRope } from './GaffStickProjectile.js';
import { addDoubloon } from './Doubloons.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const RANGE = 300, HAUL = 14, HAUL_TICKS = 32;
const FLY = 0, LATCHED = 1, BACK = 2;

// Plunderer's Gaff "Grapple": the hook on its rope. Flies at the cursor; if it bites an enemy (proj.damage)
// the owner is hauled across and lands a boarding kick (ai0 damage). ai1 = phase, ai2 = bitten npc.
export class GaffHook extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = 14; p.height = 14; p.friendly = false; p.penetrate = -1; p.timeLeft = 120;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        const c = player.MountedCenter, mine = proj.owner === Main.myPlayer;
        proj.timeLeft = 2 + (ai[1] === BACK ? 30 : 60);
        if (ai[1] === FLY) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            const dx = proj.Center.X - c.X, dy = proj.Center.Y - c.Y;
            if (dx * dx + dy * dy > RANGE * RANGE || solidAt(proj.position.X + 2, proj.position.Y + 2, 10, 10)) {
                if (solidAt(proj.position.X + 2, proj.position.Y + 2, 10, 10)) Effects.PlaySound(SoundID.Dig, proj.Center.X, proj.Center.Y, 1, 0.3, 0.5);
                ai[1] = BACK; proj.netUpdate = true; return;
            }
            if (!mine) return;
            for (const i of hostileNPCs()) {
                const n = Main.npc[i];
                if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
                const p = proj.position;
                if (p.X > n.position.X + n.width || p.X + proj.width < n.position.X || p.Y > n.position.Y + n.height || p.Y + proj.height < n.position.Y) continue;
                try { strikeNPC(player, n, proj.damage, 0, proj.velocity.X >= 0 ? 1 : -1); } catch (e) { }
                Effects.PlaySound(SoundID.Item1, n.Center.X, n.Center.Y, 1, -0.5, 0.8);
                ai[1] = LATCHED; ai[2] = i; lai[1] = 0; proj.netUpdate = true;
                return;
            }
        } else if (ai[1] === LATCHED) {
            const n = Main.npc[Math.round(ai[2])];
            if (!n || !n.active || n.life <= 0) { ai[1] = BACK; return; }
            lai[1] = lai[1] + 1;
            proj.Center = n.Center;
            proj.velocity = Vector2.new(0, 0);
            const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y, d = Math.hypot(dx, dy) || 1;
            proj.rotation = Math.atan2(dy, dx);
            const reach = Math.max(n.width, n.height) / 2 + 26;
            if (d <= reach || lai[1] > HAUL_TICKS) {
                // boarding kick
                const dir = dx >= 0 ? 1 : -1;
                if (mine) {
                    try { strikeNPC(player, n, Math.round(ai[0]), 9, dir); } catch (e) { }
                    addDoubloon(player);
                    player.velocity = Vector2.new(-dir * 5, -6 * player.gravDir);
                    player.fallStart = Math.floor(player.position.Y / 16);
                }
                Effects.PlaySound(SoundID.Item70, n.Center.X, n.Center.Y, 1, 0.2, 0.7);
                for (let i = 0; i < 10; i++) {
                    const du = Terraria.Dust.NewDustPerfect(n.Center, 31, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4)), 0, Color.White, 1.2);
                    du.noGravity = true;
                }
                ai[1] = BACK; proj.netUpdate = true;
                return;
            }
            if (mine) {
                player.velocity = Vector2.new(dx / d * HAUL, dy / d * HAUL);
                player.fallStart = Math.floor(player.position.Y / 16);
            }
        } else {
            const dx = c.X - proj.Center.X, dy = c.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            if (d < 24) { proj.Kill(); return; }
            const sp = Math.min(d, 24);
            proj.velocity = Vector2.new(dx / d * sp, dy / d * sp);
            proj.rotation = Math.atan2(-dy, -dx);
        }
    }
    PreDraw(proj, lightColor) {
        try {
            const player = Main.player[proj.owner], c = player.MountedCenter;
            const tight = new ProjAI(proj)[1] === LATCHED;
            drawRope(c.X, c.Y, proj.Center.X, proj.Center.Y, lightColor, tight ? 1 : 8);
            const hook = fxTexture('Hook');
            if (hook) drawFX(hook, proj.Center.X, proj.Center.Y, lightColor, proj.rotation, hook.Width * 0.25, hook.Height / 2, 1, 1, Math.cos(proj.rotation) < 0);
        } catch (e) { }
        return false;
    }
}
