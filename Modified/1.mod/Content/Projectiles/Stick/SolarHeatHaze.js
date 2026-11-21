import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { KitProj, dust } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, drawFrame, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const heat = new Map();   // player -> { cur, target, idx }
const TILE = 128, TILE_SCALE = 3;

// Flarecrest (Solar) Stick heat haze: while you fight with it the air shimmers with heat - warm screen edges,
// rising heat waves and embers drifting up. Stronger on the wide swing / twirl and strongest on the heavy.
// Only drawn on the owner's screen. level 0..1.
export function heatUp(src, player, level) {
    if (src.owner !== Main.myPlayer) return;
    let h = heat.get(player.whoAmI);
    if (!h) { h = { cur: 0, target: 0, idx: -1 }; heat.set(player.whoAmI, h); }
    h.target = Math.max(h.target, Math.min(1, level));
    const p = h.idx >= 0 ? Main.projectile[h.idx] : null;
    let ok = false;
    try { ok = !!p && p.active && p.owner === player.whoAmI && p.type === ModProjectile.getTypeByName('SolarHeatHaze'); } catch (e) { }
    if (ok) return;
    try {
        h.idx = NewProjectile(src.GetProjectileSource_FromThis(), Vector2.new(player.Center.X, player.Center.Y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('SolarHeatHaze'), 0, 0, player.whoAmI, 0, 0, 0, null);
    } catch (e) { tl.log('[Stick] heat haze failed: ' + e); }
}

export class SolarHeatHaze extends KitProj {
    Size = 4; Life = 60; Friendly = false;
    Tick(proj, age) {
        const player = this.owner(proj), h = heat.get(proj.owner);
        if (!player || !player.active || !h) { proj.Kill(); return; }
        h.idx = proj.whoAmI;
        this.moveTo(proj, player.Center.X, player.Center.Y);
        proj.velocity = Vector2.new(0, 0);
        h.target *= 0.985;
        h.cur += (h.target - h.cur) * 0.05;
        if (h.cur < 0.01 && h.target < 0.01 && age > 30) { proj.Kill(); return; }
        proj.timeLeft = 60;
        // embers rising across the screen
        if (proj.owner === Main.myPlayer && Main.netMode !== 2 && Rand.NextFloat(0, 1) < h.cur * 0.8) {
            const x = Main.screenPosition.X + Rand.NextFloat(0, Main.screenWidth), y = Main.screenPosition.Y + Main.screenHeight * Rand.NextFloat(0.4, 1.05);
            dust(x, y, Rand.Next(0, 3) ? 6 : 259, Rand.NextFloat(-0.6, 0.6), Rand.NextFloat(-3, -1.2), Rand.NextFloat(0.8, 1.4));
        }
    }
    OnKill(proj) { const h = heat.get(proj.owner); if (h && h.idx === proj.whoAmI) h.idx = -1; }
    PreDraw(proj, lightColor) {
        if (proj.owner !== Main.myPlayer) return false;
        try {
            const h = heat.get(proj.owner);
            if (!h || h.cur < 0.01) return false;
            const k = h.cur, age = this.age(proj), sx = Main.screenPosition.X, sy = Main.screenPosition.Y, W = Main.screenWidth, H = Main.screenHeight;
            // rising heat waves
            const tex = fxTexture('HeatHaze');
            if (tex) {
                const size = TILE * TILE_SCALE, scroll = (age * 1.6) % size, wob = Math.sin(age * 0.05) * 10;
                const col = glow(255, 150, 80, 0.2 * k);
                for (let x = sx - size * 0.5 + wob; x < sx + W; x += size)
                    for (let y = sy - scroll; y < sy + H; y += size)
                        drawFrame(tex, 8, Math.floor(age / 5), x, y, col, 0, TILE_SCALE, 0, 0);
            }
            // warm, burning screen edges
            const v = fxTexture('HeatVignette');
            if (v) drawFX(v, sx + W / 2, sy + H / 2, glow(255, 130, 50, 0.75 * k), 0, v.Width / 2, v.Height / 2, W * 1.15 / v.Width, H * 1.15 / v.Height);
            drawGlow(proj.Center.X, proj.Center.Y, 240, glow(255, 110, 30, 0.12 * k));
        } catch (e) { }
        return false;
    }
}
