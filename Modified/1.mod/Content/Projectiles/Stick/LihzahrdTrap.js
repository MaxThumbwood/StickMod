import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { KitProj, dust, light, sound, npcsNear, buff, strikeLine, now } from './../../Sticks/StickKit.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2, Rectangle } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const LIFE = 900, COOLDOWN = 50, FIRE_TIME = 18;
const SPEAR_REACH = 150, FLAME_REACH = 170;

const triggers = new Map();
const handled = new Map();
const trapHits = new Map(); // proj.whoAmI -> Set of npc indices hit during current firing
export function triggerTraps(owner, mult) { triggers.set(owner, { tick: now(), mult }); }
const rearms = new Map();
export function rearmTraps(owner) { rearms.set(owner, now()); }

export class LihzahrdTrap extends KitProj {
    Size = 18; Life = LIFE; Cooldown = FIRE_TIME + 2;

    Init(proj, mode) {
        const lai = new ProjAI(proj, true);
        lai[1] = -999; lai[2] = proj.damage;
        proj.friendly = false;
        trapHits.set(proj.whoAmI, new Set());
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
        proj.friendly = false;
        if (this.firing(proj)) {
            const x = proj.Center.X, y = proj.Center.Y;
            const t = (age - lai[1]) / FIRE_TIME;
            if (mode === 1) {
                for (const side of [-1, 1]) {
                    const s = Rand.NextFloat(8, 12);
                    dust(x + side * 10, y, Rand.Next(0, 3) ? 6 : 174, side * s, Rand.NextFloat(-1, 1), 1.6);
                }
            }
            if (proj.owner === Main.myPlayer && mode !== 2) {
                let hitSet = trapHits.get(proj.whoAmI);
                if (!hitSet) { hitSet = new Set(); trapHits.set(proj.whoAmI, hitSet); }
                if (mode === 0) {
                    const h = SPEAR_REACH * Math.sin(Math.min(1, t * 2) * Math.PI / 2);
                    strikeLine(proj, [{ X: x, Y: y - 8 }, { X: x, Y: y - 8 - h }], 14, proj.damage, 4, hitSet,
                        (npc) => buff(npc, BuffID.Poisoned, 240), 0, true);
                } else if (mode === 1) {
                    strikeLine(proj, [{ X: x - FLAME_REACH, Y: y }, { X: x + FLAME_REACH, Y: y }], 18, proj.damage, 3, hitSet,
                        (npc) => buff(npc, BuffID.OnFire3, 240), 0, true);
                }
            }
        }
        if (proj.timeLeft < 20) proj.alpha = Math.min(255, proj.alpha + 13);
    }

    fire(proj, mode, mult) {
        const lai = new ProjAI(proj, true);
        lai[1] = this.age(proj);
        proj.damage = Math.round(lai[2] * mult);
        trapHits.set(proj.whoAmI, new Set());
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

    OnKill(proj) {
        trapHits.delete(proj.whoAmI);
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
