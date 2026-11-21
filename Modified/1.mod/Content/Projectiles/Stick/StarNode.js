import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { polylineHitsRect, strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitProj, dust, light, sound, alive, now } from './../../Sticks/StickKit.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { drawLine } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
export const STAR_MAX = 6;
const LIFE = 300, STITCH_TIME = 40, ORBIT_R = 72;

// Starweaver stars, per owner, oldest first: [projectile index]
const stars = new Map();
const orbit = new Map();  // owner -> last tick the twirl asked the stars to orbit
const stitch = new Map(); // owner -> { npc, tick, dmg }
let starType = -1;
function type() { if (starType < 0) { try { starType = ModProjectile.getTypeByName('StarNode'); } catch (e) { } } return starType; }
function valid(owner, i) { const p = Main.projectile[i]; return !!p && p.active && p.type === type() && p.owner === owner; }
export function starsOf(owner) {
    const l = (stars.get(owner) ?? []).filter(i => valid(owner, i));
    stars.set(owner, l);
    return l;
}
export function holdOrbit(owner) { orbit.set(owner, now()); }
function orbiting(owner) { const t = orbit.get(owner); return t !== undefined && now() - t <= 2 && now() >= t; }
// every star dives through the npc, back and forth (dmg per pass)
export function stitchStars(owner, npc, dmg) {
    if (starsOf(owner).length === 0) return false;
    stitch.set(owner, { npc: npc.whoAmI, tick: now(), dmg });
    return true;
}
function stitching(owner) { const s = stitch.get(owner); return s && now() - s.tick < STITCH_TIME && now() >= s.tick ? s : null; }

// Starweaver Stick star. Left where a tap attack ends. Each star is joined to the one before it by a
// THREAD of starlight that cuts enemies crossing it (every 1/2s). ai0 = 0, proj.damage = thread damage.
export class StarNode extends KitProj {
    Size = 14; Life = LIFE; Cooldown = 30;

    Init(proj, mode) {
        const l = starsOf(proj.owner);
        l.push(proj.whoAmI);
        while (l.length > STAR_MAX) { const o = Main.projectile[l.shift()]; if (o) o.timeLeft = Math.min(o.timeLeft, 12); }
        stars.set(proj.owner, l);
        sound(SoundID.Item9, proj.Center.X, proj.Center.Y, 0.5, 0.4, 0.1);
        new ProjAI(proj, true)[1] = proj.Center.X; new ProjAI(proj, true)[2] = proj.Center.Y;
    }
    order(proj) { return starsOf(proj.owner).indexOf(proj.whoAmI); }
    prev(proj) {
        const l = starsOf(proj.owner), i = l.indexOf(proj.whoAmI);
        return i > 0 ? Main.projectile[l[i - 1]] : null;
    }

    Tick(proj, age, mode) {
        const owner = proj.owner, pl = Main.player[owner], i = Math.max(0, this.order(proj));
        const st = stitching(owner);
        if (st) {
            const n = Main.npc[st.npc];
            if (!alive(n)) { proj.Kill(); return; }
            // a needle through the target: out one side, back through, three passes
            const t = (now() - st.tick) / STITCH_TIME, passes = 3, u = (t * passes) % 1, pass = Math.floor(t * passes);
            const a = i * 0.9 + pass * 0.5, R = Math.max(n.width, n.height) * 0.5 + 46;
            const s = (pass % 2 ? 1 : -1) * Math.cos(u * Math.PI);
            this.moveTo(proj, n.Center.X + Math.cos(a) * R * s, n.Center.Y + Math.sin(a) * R * s);
            this.setVel(proj, 0, 0);
            if (u > 0.45 && Math.round(proj.ai.get_Item(0)) !== pass + 1 && owner === Main.myPlayer) {
                new ProjAI(proj)[0] = pass + 1;
                try { strikeNPC(pl, n, st.dmg, 1, 0); } catch (e) { }
                sound(SoundID.Item9, n.Center.X, n.Center.Y, 0.5, 0.6, 0.2);
                for (let k = 0; k < 4; k++) dust(n.Center.X, n.Center.Y, 88, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
            }
            if (t > 0.97) proj.timeLeft = Math.min(proj.timeLeft, 8);
            return;
        }
        if (orbiting(owner)) {
            const a = now() * 0.07 + i * Math.PI * 2 / Math.max(1, starsOf(owner).length), c = pl.MountedCenter;
            const tx = c.X + Math.cos(a) * ORBIT_R, ty = c.Y + Math.sin(a) * ORBIT_R * 0.8;
            this.moveTo(proj, proj.Center.X + (tx - proj.Center.X) * 0.25, proj.Center.Y + (ty - proj.Center.Y) * 0.25);
            proj.timeLeft = Math.max(proj.timeLeft, 90);
        } else {
            this.setVel(proj, 0, 0);
        }
        light(proj.Center.X, proj.Center.Y, 0.3, 0.5, 0.9);
        if (age % 8 === 0) dust(proj.Center.X, proj.Center.Y, 88, 0, 0, 0.8);
        if (proj.timeLeft < 12) proj.alpha = Math.min(255, proj.alpha + 22);
    }

    Colliding(proj, myRect, targetRect) {
        if (stitching(proj.owner)) return false; // the stitches strike directly
        const p = this.prev(proj);
        const pts = p ? [{ X: proj.Center.X, Y: proj.Center.Y }, { X: p.Center.X, Y: p.Center.Y }] : [{ X: proj.Center.X, Y: proj.Center.Y }, { X: proj.Center.X + 1, Y: proj.Center.Y }];
        return polylineHitsRect(pts, 7, targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
    }

    OnKill(proj, timeLeft) {
        for (let k = 0; k < 6; k++) dust(proj.Center.X, proj.Center.Y, 88, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 0.9);
    }

    PreDraw(proj, lightColor) {
        try {
            const f = this.fade(proj), x = proj.Center.X, y = proj.Center.Y, tick = now(), p = this.prev(proj);
            if (p) {
                const pf = (255 - p.alpha) / 255, k = Math.min(f, pf);
                drawLine(x, y, p.Center.X, p.Center.Y, glow(80, 160, 255, 0.45 * k), 0.45);
                drawLine(x, y, p.Center.X, p.Center.Y, glow(230, 245, 255, 0.7 * k), 0.15);
            }
            const tw = 0.8 + 0.2 * Math.sin(tick * 0.2 + proj.whoAmI);
            drawGlow(x, y, 14 * tw, glow(90, 170, 255, 0.45 * f));
            this.drawSelf(proj, glow(240, 250, 255, f), tick * 0.03, tw);
        } catch (e) { return true; }
        return false;
    }
}
