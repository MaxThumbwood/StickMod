import { Terraria, Modules } from './../../../TL/ModImports.js';
import { KitProj, dust, sound } from './../../Sticks/StickKit.js';
import { bounceOffTiles, solidAt } from './../../Sticks/StickPhysics.js';

const { Rand, Vector2 } = Modules;
const { SoundID } = Terraria.ID;
const GRAV = 0.35, MAX_WALLS = 3;
const walls = new Map(); // proj -> wall bounces

// Trapwarden "Boulder Golf": a lihzahrd boulder chipped off the floor. Flies, bounces and ROLLS along the
// ground (its own tile physics), crushing every enemy it rolls through. Shatters after 3 wall hits, when it
// stops, or after 5s.
export class LihzahrdBoulder extends KitProj {
    Size = 28; Life = 300; Cooldown = 20;

    Init(proj, mode) { walls.set(proj.whoAmI, 0); }
    Tick(proj, age, mode) {
        let v = proj.velocity;
        proj.velocity = Vector2.new(v.X, Math.min(14, v.Y + GRAV));
        const vy0 = proj.velocity.Y;
        const hit = bounceOffTiles(proj, 0.45);
        v = proj.velocity;
        const onFloor = solidAt(proj.position.X + 2, proj.position.Y + proj.height, proj.width - 4, 3);
        if (hit.y && vy0 > 2.5) {
            sound(SoundID.Dig, proj.Center.X, proj.Center.Y, 0.8, -0.4, 0);
            for (let i = 0; i < 6; i++) dust(proj.Center.X, proj.position.Y + proj.height, 148, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 0), 1.1, false);
        }
        if (onFloor && Math.abs(v.Y) < 1.2) {
            // rolling: keep a ground speed, slow down a little
            proj.velocity = Vector2.new(v.X * 0.992, 0);
            if (age % 4 === 0) dust(proj.Center.X, proj.position.Y + proj.height, 31, -v.X * 0.2, -0.5, 0.9, false);
        }
        if (hit.x) {
            const n = (walls.get(proj.whoAmI) ?? 0) + 1;
            walls.set(proj.whoAmI, n);
            sound(SoundID.Item70, proj.Center.X, proj.Center.Y, 0.6, -0.3, 0);
            if (n >= MAX_WALLS) { proj.Kill(); return; }
        }
        proj.rotation += proj.velocity.X / 14;
        if (age > 30 && Math.abs(proj.velocity.X) < 0.6 && onFloor) proj.timeLeft = Math.min(proj.timeLeft, 2);
    }
    OnKill(proj, timeLeft) {
        walls.delete(proj.whoAmI);
        sound(SoundID.Item70, proj.Center.X, proj.Center.Y, 1, -0.2, 0);
        for (let i = 0; i < 16; i++) dust(proj.Center.X, proj.Center.Y, i % 2 ? 148 : 31, Rand.NextFloat(-4, 4), Rand.NextFloat(-5, 1), 1.3, false);
    }
    PreDraw(proj, lightColor) {
        try { this.drawSelf(proj, lightColor, proj.rotation, 1); } catch (e) { return true; }
        return false;
    }
}
