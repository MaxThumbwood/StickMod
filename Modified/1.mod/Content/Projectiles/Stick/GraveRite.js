import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitProj, dust, light, sound, npcsNear, buff } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
export const GRAVE_MAX = 5;
const GRAVE_LIFE = 600, SPIKES = 8, GAP = 26, EVERY = 3, SPIKE_UP = 5, SPIKE_HOLD = 16, SPIKE_H = 52;
const rows = new Map(); // proj -> [{ x, y, t }] spikes that have erupted

let graveType = -1;
function type() { if (graveType < 0) { try { graveType = ModProjectile.getTypeByName('GraveRite'); } catch (e) { } } return graveType; }
// the owner's gravestones, oldest first
export function gravesOf(owner) {
    const out = [];
    for (let i = 0; i < Main.maxProjectiles; i++) {
        const p = Main.projectile[i];
        if (p && p.active && p.type === type() && p.owner === owner && Math.round(p.ai.get_Item(1)) === 0) out.push(p);
    }
    out.sort((a, b) => a.timeLeft - b.timeLeft);
    return out;
}

// Gravecaller ground effects. ai1 = mode.
//  Grave (0): a gravestone where the stick killed an enemy (10s). Raise the Dead calls a hand from each.
//  Row   (1): Bone Row - 8 bone spikes erupt one after another along the floor in direction ai0,
//             each striking what stands on it (proj.damage).
export class GraveRite extends KitProj {
    Size = 16; Life = GRAVE_LIFE; Cooldown = 30;

    Init(proj, mode) {
        proj.friendly = false;
        if (mode === 1) { proj.timeLeft = SPIKES * EVERY + SPIKE_UP + SPIKE_HOLD + 4; rows.set(proj.whoAmI, []); }
        else for (let i = 0; i < 8; i++) dust(proj.Center.X, proj.position.Y + proj.height, 0, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, -1), 1, false);
    }
    Colliding(proj, myRect, targetRect) { return false; }

    Tick(proj, age, mode) {
        proj.velocity = Vector2.new(0, 0);
        if (mode === 0) {
            if (age % 20 === 0) dust(proj.Center.X + Rand.NextFloat(-6, 6), proj.position.Y, 59, 0, -0.6, 0.9);
            light(proj.Center.X, proj.Center.Y, 0.05, 0.12, 0.25);
            if (proj.timeLeft < 30) proj.alpha = Math.min(255, proj.alpha + 9);
            return;
        }
        // Bone Row
        if (age % EVERY !== 1) return;
        const i = Math.floor(age / EVERY);
        if (i >= SPIKES) return;
        const dir = proj.ai.get_Item(0) >= 0 ? 1 : -1;
        const x = proj.Center.X + dir * i * GAP;
        let y = proj.Center.Y;
        for (let k = 0; k < 6 && solidAt(x - 2, y - 4, 4, 4); k++) y -= 8;
        for (let k = 0; k < 8 && !solidAt(x - 2, y, 4, 4); k++) y += 8;
        if (!solidAt(x - 2, y, 4, 4)) return; // the floor ran out
        const row = rows.get(proj.whoAmI) ?? [];
        row.push({ x, y, t: age, h: SPIKE_H * (0.8 + 0.4 * (i / SPIKES)) });
        rows.set(proj.whoAmI, row);
        sound(SoundID.NPCHit2, x, y, 0.45, -0.5 + i * 0.08, 0);
        for (let k = 0; k < 5; k++) dust(x, y, k % 2 ? 26 : 0, Rand.NextFloat(-2, 2), Rand.NextFloat(-4, -1), 1.1, false);
        if (proj.owner !== Main.myPlayer) return;
        const player = Main.player[proj.owner], h = row[row.length - 1].h;
        for (const n of npcsNear(x, y - h / 2, h / 2 + 10)) {
            if (n.position.X > x + 12 || n.position.X + n.width < x - 12) continue;
            try { strikeNPC(player, n, proj.damage, 4, dir); } catch (e) { }
            if (n.knockBackResist > 0 && !n.boss) n.velocity = Vector2.new(n.velocity.X, -7 * n.knockBackResist - 2);
            buff(n, BuffID.Bleeding, 240);
        }
    }

    OnKill(proj, timeLeft) {
        rows.delete(proj.whoAmI);
        if (this.mode(proj) === 0) for (let i = 0; i < 8; i++) dust(proj.Center.X, proj.Center.Y, i % 2 ? 1 : 59, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.1, i % 2 === 1);
    }

    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), age = this.age(proj);
            if (mode === 0) {
                const f = this.fade(proj), rise = Math.min(1, age / 10);
                const x = proj.Center.X, y = proj.position.Y + proj.height + 4 - 24 * rise * 0.5;
                this.drawSelf(proj, Color.Multiply(lightColor, f), 0, 1, false, x, y - 4);
                drawGlow(x, y - 6, 7, glow(100, 190, 255, 0.25 * f * (0.7 + 0.3 * Math.sin(age * 0.1))));
                return false;
            }
            const seg = fxTexture('BoneSeg');
            for (const s of rows.get(proj.whoAmI) ?? []) {
                const u = age - s.t;
                const k = u < SPIKE_UP ? u / SPIKE_UP : u < SPIKE_UP + SPIKE_HOLD ? 1 : Math.max(0, 1 - (u - SPIKE_UP - SPIKE_HOLD) / 6);
                const h = s.h * k;
                if (h < 2 || !seg) continue;
                // a bone spike: stacked vertebrae that narrow to a point
                const n = Math.max(1, Math.ceil(h / 9));
                for (let j = 0; j < n; j++) {
                    const f = j / n, w = 1.4 * (1 - f) + 0.4;
                    drawFX(seg, s.x, s.y - j * 9, lightColor, 0, seg.Width / 2, seg.Height, w, 1);
                }
                drawGlow(s.x, s.y - h, 6, glow(120, 200, 255, 0.3 * k));
            }
        } catch (e) { return true; }
        return false;
    }
}
