import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { KitProj, dust, light, sound, npcsNear, buff, now } from './../../Sticks/StickKit.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2, Rectangle } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const LIFE = 900, COOLDOWN = 50, FIRE_TIME = 18;
const SPEAR_REACH = 150, FLAME_REACH = 170;

// Trapwarden "Pressure Plate": owner -> { tick, mult } - every trap of that owner fires once, stronger.
const triggers = new Map();
const handled = new Map(); // trap -> trigger tick it already answered
export function triggerTraps(owner, mult) { triggers.set(owner, { tick: now(), mult }); }
// Trapwarden "Ratchet": every trap of that owner is ready to fire again right away
const rearms = new Map();
export function rearmTraps(owner) { rearms.set(owner, now()); }

// Trapwarden Stick trap, sitting on the floor. ai1 = 0 Spear Trap / 1 Flame Trap / 2 Super Dart Trap.
// Fires when an enemy is in reach (cooldown 50 ticks). localAI1 = tick of the last firing, localAI2 = base damage.
export class LihzahrdTrap extends KitProj {
    Size = 18; Life = LIFE; Cooldown = FIRE_TIME + 2; // one hit per firing (firings are 50 ticks apart)

    Init(proj, mode) {
        const lai = new ProjAI(proj, true);
        lai[1] = -999; lai[2] = proj.damage; // localAI2 = base damage
        proj.friendly = false;
    }

    firing(proj) { return this.age(proj) - proj.localAI.get_Item(1) < FIRE_TIME; }

    inReach(proj, mode) {
        const x = proj.Center.X, y = proj.Center.Y;
        if (mode === 0) return npcsNear(x, y - SPEAR_REACH / 2, SPEAR_REACH / 2).some(n => Math.abs(n.Center.X - x) < 40 + n.width / 2);
        if (mode === 1) return npcsNear(x, y, FLAME_REACH).some(n => Math.abs(n.Center.Y - y) < 50 + n.height / 2);
        return !!nearestTo(x, y, 520);
    }

    Tick(proj, age, mode) {
        const lai = new ProjAI(proj, true);
        proj.velocity = Vector2.new(0, 0);
        light(proj.Center.X, proj.Center.Y, 0.35, 0.22, 0.05);
        const tr = triggers.get(proj.owner);
        const forced = !!tr && now() - tr.tick <= 1 && now() >= tr.tick && handled.get(proj.whoAmI) !== tr.tick && age > 1;
        if (forced) handled.set(proj.whoAmI, tr.tick);
        const ra = rearms.get(proj.owner);
        if (ra !== undefined && now() - ra <= 1 && now() >= ra && !this.firing(proj)) lai[1] = Math.min(lai[1], age - COOLDOWN);
        const ready = age - lai[1] >= COOLDOWN && age > 15;
        if (forced || (ready && this.inReach(proj, mode))) this.fire(proj, mode, forced ? tr.mult : 1);
        proj.friendly = this.firing(proj) && mode !== 2;
        if (this.firing(proj) && mode === 1) {
            for (const side of [-1, 1]) {
                const s = Rand.NextFloat(8, 12);
                dust(proj.Center.X + side * 10, proj.Center.Y, Rand.Next(0, 3) ? 6 : 174, side * s, Rand.NextFloat(-1, 1), 1.6);
            }
        }
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
    }

    fire(proj, mode, mult) {
        const lai = new ProjAI(proj, true);
        lai[1] = this.age(proj);
        proj.damage = Math.round(lai[2] * mult);
        const x = proj.Center.X, y = proj.Center.Y;
        if (mode === 0) sound(SoundID.Item1, x, y, 1, -0.3, 0);
        if (mode === 1) sound(SoundID.Item34, x, y, 1, -0.1, 0);
        if (mode === 2 && proj.owner === Main.myPlayer) {
            sound(SoundID.Item63, x, y, 1, -0.3, 0);
            const n = nearestTo(x, y, 600);
            const a = n ? Math.atan2(n.Center.Y - y, n.Center.X - x) : -Math.PI / 2;
            const shots = mult > 1 ? 3 : 1;
            for (let i = 0; i < shots; i++) {
                const b = a + (i - (shots - 1) / 2) * 0.12;
                this.spawn(proj, 'StickDart', x, y - 4, Math.cos(b) * 15, Math.sin(b) * 15, proj.damage, 3, 0, 1, 0);
            }
        }
        if (mult > 1) this.flash(proj, x, y, 30, 0, 22);
    }

    Colliding(proj, myRect, targetRect) {
        if (!this.firing(proj)) return false;
        const mode = this.mode(proj), x = proj.Center.X, y = proj.Center.Y;
        const t = (this.age(proj) - proj.localAI.get_Item(1)) / FIRE_TIME;
        let rx, ry, rw, rh;
        if (mode === 0) { const h = SPEAR_REACH * Math.sin(Math.min(1, t * 2) * Math.PI / 2); rx = x - 10; ry = y - 8 - h; rw = 20; rh = h; }
        else if (mode === 1) { rx = x - FLAME_REACH; ry = y - 18; rw = FLAME_REACH * 2; rh = 30; }
        else return false;
        return targetRect.X < rx + rw && targetRect.X + targetRect.Width > rx && targetRect.Y < ry + rh && targetRect.Y + targetRect.Height > ry;
    }

    OnHitNPC(proj, npc) {
        if (this.mode(proj) === 1) buff(npc, BuffID.OnFire3, 240);
        else buff(npc, BuffID.Poisoned, 240);
    }

    OnKill(proj, timeLeft) {
        for (let i = 0; i < 8; i++) dust(proj.Center.X, proj.Center.Y, 148, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 0), 1.1, false);
    }

    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), x = proj.Center.X, y = proj.Center.Y, t = this.tex(), fade = this.fade(proj);
            const fh = t.Height / 3;
            if (mode === 0 && this.firing(proj)) {
                const k = (this.age(proj) - proj.localAI.get_Item(1)) / FIRE_TIME;
                const h = SPEAR_REACH * Math.sin(Math.min(1, k * 2) * Math.PI / 2) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
                const spear = fxTexture('TrapSpear');
                if (spear) drawFX(spear, x, y - 6, lightColor, -Math.PI / 2, 0, spear.Height / 2, h / spear.Width, 1);
            }
            if (mode === 1 && this.firing(proj)) {
                drawGlow(x - 60, y, 26, glow(255, 120, 30, 0.35)); drawGlow(x + 60, y, 26, glow(255, 120, 30, 0.35));
            }
            this.drawSelf(proj, Modules.Color.Multiply(lightColor, fade), 0, 1, false, x, y, Rectangle.new(0, mode * fh, t.Width, fh));
            const ready = this.age(proj) - proj.localAI.get_Item(1) >= COOLDOWN;
            drawGlow(x, y - 2, 4, glow(255, 170, 40, (ready ? 0.7 : 0.25) * fade));
        } catch (e) { return true; }
        return false;
    }
}
