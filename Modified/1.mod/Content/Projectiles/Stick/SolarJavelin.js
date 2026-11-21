import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { KitProj, dust, light, sound, alive, buff, spawnVanilla, spawnFX } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { heatUp } from './SolarHeatHaze.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID, ProjectileID } = Terraria.ID;
const OUT = 40, STUCK = 56; // (updates - it runs 2 per tick)

export function javelinOut(owner) {
    let type = -1;
    try { type = ModProjectile.getTypeByName('SolarJavelin'); } catch (e) { return false; }
    for (let i = 0; i < Main.maxProjectiles; i++) {
        const p = Main.projectile[i];
        if (p && p.active && p.type === type && p.owner === owner) return true;
    }
    return false;
}

// Flarecrest "Daybreak": the stick itself, hurled like a javelin. It impales the first enemy it hits and
// PINS it where it stands (not bosses) with Daybreak, then tears out and flies back to your hand,
// cutting everything on the way. ai1 = damage on the way back.
// localAI1 = phase (0 out, 1 stuck, 2 returning), localAI2 = impaled npc + 1 / stuck ticks.
export class SolarJavelin extends KitProj {
    Size = 22; Life = 400; Updates = 1; Cooldown = 40;

    Tick(proj, age, mode) {
        const lai = new ProjAI(proj, true), player = this.owner(proj);
        if (!player.active || player.dead) { proj.Kill(); return; }
        const x = proj.Center.X, y = proj.Center.Y;
        light(x, y, 1, 0.55, 0.15);
        if (age % 2 === 0) dust(x - proj.velocity.X, y - proj.velocity.Y, Rand.Next(0, 3) ? 259 : 6, -proj.velocity.X * 0.1, -proj.velocity.Y * 0.1, 1.4);
        if (lai[1] === 0) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            if (age >= OUT || solidAt(x - 4, y - 4, 8, 8)) this.tearOut(proj, lai);
            return;
        }
        if (lai[1] === 1) {
            const n = Main.npc[Math.round(proj.ai.get_Item(2))];
            lai[2] = lai[2] + 1;
            if (!alive(n) || lai[2] >= STUCK) { this.tearOut(proj, lai); return; }
            this.setVel(proj, 0, 0);
            if (movable(n) && proj.owner === Main.myPlayer) {
                // pinned: it can't go anywhere while the stick is in it
                n.velocity = Vector2.new(0, 0);
                n.position = Vector2.new(n.oldPosition.X, n.oldPosition.Y);
                n.netUpdate = true;
            }
            this.moveTo(proj, n.Center.X - Math.cos(proj.rotation) * 10, n.Center.Y - Math.sin(proj.rotation) * 10);
            if (lai[2] % 6 === 0) dust(n.Center.X, n.Center.Y, 259, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, -1), 1.3);
            return;
        }
        // flying home
        const c = player.MountedCenter, dx = c.X - x, dy = c.Y - y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(17, 9 + lai[2] * 0.3);
        lai[2] = lai[2] + 1;
        this.setVel(proj, dx / d * sp, dy / d * sp);
        proj.rotation = Math.atan2(-dy, -dx);
        if (d < 30) { sound(SoundID.Item10, c.X, c.Y, 0.6, 0.4, 0); proj.Kill(); }
    }

    tearOut(proj, lai) {
        lai[1] = 2; lai[2] = 0;
        proj.damage = Math.max(1, Math.round(proj.ai.get_Item(1)));
        sound(SoundID.Item71, proj.Center.X, proj.Center.Y, 0.8, 0.3, 0.1);
        try { heatUp(proj, Main.player[proj.owner], 0.9); } catch (e) { }
        // ripping it out detonates the wound (vanilla Solar Eruption burst)
        spawnVanilla(proj, ProjectileID.SolarWhipSwordExplosion, proj.Center.X, proj.Center.Y, 0, 0, proj.damage * 0.6, 4, 0, 1.4, 0);
    }

    OnHitNPC(proj, npc) {
        const lai = new ProjAI(proj, true);
        buff(npc, BuffID.Daybreak, 300);
        if (lai[1] !== 0) return;
        // impaled
        lai[1] = 1; lai[2] = 0;
        new ProjAI(proj)[2] = npc.whoAmI;
        sound(SoundID.Item74, npc.Center.X, npc.Center.Y, 0.7, 0.2, 0.1);
        for (let i = 0; i < 14; i++) dust(npc.Center.X, npc.Center.Y, i % 2 ? 259 : 6, Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 5), 1.5);
        this.flash(proj, npc.Center.X, npc.Center.Y, 50, 2, 26);
        spawnVanilla(proj, ProjectileID.DaybreakExplosion, npc.Center.X, npc.Center.Y, 0, 0, proj.damage * 0.4, 3);
        spawnFX(proj, 'SolarFlareFX', npc.Center.X, npc.Center.Y, proj.rotation, 0.8, 0, false, npc);
    }

    // only the throw and the return cut - not while it's hanging in the enemy
    Colliding(proj, myRect, targetRect) { return proj.localAI.get_Item(1) === 1 ? false : null; }

    PreDraw(proj, lightColor) {
        try {
            const tex = this.tex(), x = proj.Center.X, y = proj.Center.Y, r = proj.rotation;
            const ray = fxTexture('Ray');
            if (ray && proj.localAI.get_Item(1) !== 1) drawFX(ray, x, y, glow(255, 140, 30, 0.55), r + Math.PI, 0, ray.Height / 2, 1.4, 0.9);
            drawGlow(x, y, 26, glow(255, 140, 30, 0.35));
            // the sprite is drawn diagonally (tip to the top right): turn it onto the flight line
            drawFX(tex, x, y, Modules.Color.White, r + Math.PI / 4, tex.Width / 2, tex.Height / 2, 1.3, 1.3);
        } catch (e) { return true; }
        return false;
    }
}
