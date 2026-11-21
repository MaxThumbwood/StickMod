import { Terraria, Modules } from './../../../TL/ModImports.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { KitProj, dust, light, sound, buff, npcsNear, drawCentered } from './../../Sticks/StickKit.js';
import { drawGlow, glow, fxTexture, drawFX } from './../../Sticks/StickFX.js';
import { drawLine, drawBolt } from './../../Sticks/StickMoves.js';
import { addMark, MARK } from './StickMark.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const MODE = { Phantasm: 0, Ritual: 1 };
const FIRE = 12, ICE = 30, LIGHTS = [44, 52, 60], RITE_LIFE = 76;
const trail = new Map();   // proj -> [{X,Y}] phantasm body
const lights = new Map();  // proj -> [{x,y,tick}] ancient light strike points

// Lunar Rite Stick side effects. ai1 = mode.
//  Phantasm (0): a ghostly lunar dragon that bursts out of the drawn sigil and lunges in a line, piercing,
//                branding every enemy with a Lunar Sigil.
//  Ritual   (1): the Lunar Rite on the ground at the target - a pillar of fire, a spike of ice, then three
//                ancient lights striking from the sky. Each is one strike of proj.damage on what it covers.
export class LunarSigil extends KitProj {
    Size = 34; Life = 44; Cooldown = 60;

    Init(proj, mode) {
        trail.delete(proj.whoAmI); lights.delete(proj.whoAmI);
        if (mode === MODE.Ritual) { proj.timeLeft = RITE_LIFE; this.resize(proj, 8); }
    }
    Colliding(proj, myRect, targetRect) {
        if (this.mode(proj) === MODE.Ritual) return false;
        return null;
    }

    Tick(proj, age, mode) {
        if (mode === MODE.Phantasm) return this.phantasm(proj, age);
        this.ritual(proj, age);
    }

    phantasm(proj, age) {
        const v = proj.velocity, sp = Math.hypot(v.X, v.Y) || 1;
        const s = Math.min(22, sp + 0.35);
        // a slow serpentine weave
        const a = Math.atan2(v.Y, v.X) + Math.sin(age * 0.35) * 0.05;
        proj.velocity = Vector2.new(Math.cos(a) * s, Math.sin(a) * s);
        proj.rotation = a;
        const h = trail.get(proj.whoAmI) ?? [];
        h.push({ X: proj.Center.X, Y: proj.Center.Y });
        while (h.length > 14) h.shift();
        trail.set(proj.whoAmI, h);
        proj.alpha = age > 32 ? Math.round(255 * (age - 32) / 12) : 0;
        light(proj.Center.X, proj.Center.Y, 0.2, 0.55, 0.8);
        if (Rand.Next(0, 2) === 0) dust(proj.Center.X + Rand.NextFloat(-10, 10), proj.Center.Y + Rand.NextFloat(-10, 10), 229, -v.X * 0.1, -v.Y * 0.1, 1.1);
    }
    OnHitNPC(proj, npc) {
        if (this.mode(proj) !== MODE.Phantasm) return;
        addMark(proj, npc, MARK.Sigil, 1, 0);
        buff(npc, BuffID.Frostburn2, 120);
        for (let i = 0; i < 8; i++) dust(npc.Center.X, npc.Center.Y, 229, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.3);
    }

    // strikes every enemy overlapping the box (owner only)
    strikeBox(proj, x, y, w, h, kb, onHit) {
        if (proj.owner !== Main.myPlayer) return;
        const player = Main.player[proj.owner];
        for (const n of npcsNear(x + w / 2, y + h / 2, Math.max(w, h))) {
            if (n.position.X > x + w || n.position.X + n.width < x || n.position.Y > y + h || n.position.Y + n.height < y) continue;
            try { strikeNPC(player, n, proj.damage, kb, n.Center.X >= x + w / 2 ? 1 : -1); } catch (e) { }
            onHit(n);
        }
    }

    ritual(proj, age) {
        const x = proj.Center.X, y = proj.Center.Y;
        light(x, y - 20, 0.3, 0.45, 0.7);
        if (age % 3 === 0) { const a = Rand.NextFloat(0, Math.PI * 2); dust(x + Math.cos(a) * 46, y - 2, 229, 0, -0.8, 0.9); }
        if (age === FIRE) {
            sound(SoundID.Item74, x, y, 1, -0.2, 0);
            this.strikeBox(proj, x - 34, y - 170, 68, 170, 3, (n) => buff(n, BuffID.OnFire3, 300));
            for (let i = 0; i < 26; i++) dust(x + Rand.NextFloat(-24, 24), y - Rand.NextFloat(0, 160), 6, Rand.NextFloat(-1, 1), Rand.NextFloat(-6, -2), 2);
        }
        if (age === ICE) {
            sound(SoundID.Item28, x, y, 1, -0.5, 0);
            sound(SoundID.Item27, x, y, 0.8, 0.2, 0);
            this.strikeBox(proj, x - 28, y - 100, 56, 100, 8, (n) => { buff(n, BuffID.Frostburn2, 300); buff(n, BuffID.Slow, 180); });
            for (let i = 0; i < 18; i++) dust(x + Rand.NextFloat(-18, 18), y - Rand.NextFloat(0, 90), 135, Rand.NextFloat(-2, 2), Rand.NextFloat(-3, 0), 1.4);
        }
        const li = LIGHTS.indexOf(age);
        if (li >= 0) {
            // each light falls on a different enemy around the rite (or around its centre)
            const near = npcsNear(x, y - 40, 240);
            const n = near.length ? near[li % near.length] : null;
            const tx = n ? n.Center.X : x + (li - 1) * 50, ty = n ? n.position.Y + n.height : y;
            const L = lights.get(proj.whoAmI) ?? [];
            L.push({ x: tx, y: ty, tick: age });
            lights.set(proj.whoAmI, L);
            sound(SoundID.Item122, tx, ty, 0.8, 0.1 * li, 0);
            this.strikeBox(proj, tx - 22, ty - 400, 44, 400, 2, (m) => buff(m, BuffID.Electrified, 120));
            for (let i = 0; i < 14; i++) dust(tx + Rand.NextFloat(-8, 8), ty - Rand.NextFloat(0, 60), 226, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1), 1.3);
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const mode = this.mode(proj), age = this.age(proj), tick = Number(Main.GameUpdateCount);
            if (mode === MODE.Phantasm) {
                const f = this.fade(proj), h = trail.get(proj.whoAmI) ?? [];
                for (let i = 0; i < h.length - 1; i++) {
                    const k = (i + 1) / h.length, r = 4 + 10 * k;
                    const wob = Math.sin(i * 0.9 + tick * 0.3) * 4 * k;
                    drawGlow(h[i].X, h[i].Y + wob, r * 1.6, glow(40, 140, 255, 0.25 * f * k));
                    drawGlow(h[i].X, h[i].Y + wob, r * 0.7, glow(170, 235, 255, 0.4 * f * k));
                }
                drawGlow(proj.Center.X, proj.Center.Y, 30, glow(60, 170, 255, 0.35 * f));
                const flip = Math.cos(proj.rotation) < 0;
                this.drawSelf(proj, glow(190, 240, 255, 0.9 * f), proj.rotation + (flip ? Math.PI : 0), 1.2, flip);
                return false;
            }
            const x = proj.Center.X, y = proj.Center.Y, k = Math.min(1, age / 10), end = Math.max(0, (age - (RITE_LIFE - 12)) / 12);
            const a = 1 - end;
            // the ritual circle, flattened onto the ground
            this.drawFlat('Rune', x, y, glow(110, 200, 255, 0.6 * a), age * 0.04, 1.5 * k);
            this.drawFlat('Ring', x, y, glow(80, 170, 255, 0.45 * a), 0, 0.78 * k);
            // the sigil itself, hovering over the circle
            drawCentered('Sigil', x, y - 34 + Math.sin(age * 0.15) * 3, glow(170, 230, 255, 0.85 * a), age * 0.05, 1.6 * k);
            // fire pillar
            if (age >= FIRE && age < FIRE + 16) {
                const u = (age - FIRE) / 16, w = (1 - u) * 1.4 + 0.3;
                drawLine(x, y, x, y - 170, glow(255, 110, 30, 0.6 * (1 - u)), w, 'SmearBar');
                drawLine(x, y, x, y - 170, glow(255, 230, 150, 0.7 * (1 - u)), w * 0.4, 'SmearBar');
            }
            // ice spike: grows out of the circle, shatters
            if (age >= ICE - 4 && age < ICE + 14) {
                const g = Math.min(1, (age - ICE + 4) / 4), u = Math.max(0, (age - ICE) / 14);
                drawCentered('IceShard', x, y - 45 * g, glow(170, 235, 255, 0.9 * (1 - u)), -Math.PI / 2, 0, false);
                this.drawSpike(x, y, 95 * g, glow(150, 225, 255, 0.85 * (1 - u)));
            }
            // ancient lights
            for (const L of lights.get(proj.whoAmI) ?? []) {
                const u = (age - L.tick) / 12;
                if (u < 0 || u >= 1) continue;
                drawBolt(L.x, L.y - 420, L.x, L.y, glow(150, 200, 255, 0.8 * (1 - u)), 0.45 * (1 - u) + 0.1, 7, 10, L.tick);
                drawLine(L.x, L.y - 420, L.x, L.y, glow(255, 255, 255, 0.5 * (1 - u)), 0.25, 'Ray');
                drawGlow(L.x, L.y, 26 * (1 - u) + 8, glow(170, 210, 255, 0.6 * (1 - u)));
            }
        } catch (e) { return true; }
        return false;
    }
    drawFlat(name, x, y, color, rot, scale) {
        // a ring "lying" on the ground: squashed vertically
        const t = fxTextureOf(name);
        if (!t) return;
        drawFXFlat(t, x, y, color, rot, scale);
    }
    drawSpike(x, y, h, color) {
        // a tapered ice spike: stacked shards from wide to thin
        for (let i = 0; i < 6; i++) {
            const f = i / 6;
            drawLine(x - 12 * (1 - f), y - h * f, x, y - h * (f + 1 / 6) - 6, color, 0.3, 'SmearBar');
            drawLine(x + 12 * (1 - f), y - h * f, x, y - h * (f + 1 / 6) - 6, color, 0.3, 'SmearBar');
        }
    }
    OnKill(proj, timeLeft) { trail.delete(proj.whoAmI); lights.delete(proj.whoAmI); }
}

function fxTextureOf(name) { return fxTexture(name); }
function drawFXFlat(t, x, y, color, rot, scale) {
    drawFX(t, x, y, color, 0, t.Width / 2, t.Height / 2, scale * Math.abs(Math.cos(rot)) * 0.3 + scale * 0.7, scale * 0.3);
}
