import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile, strikeNPC, markVulnerable } from './../../Sticks/StickProjectile.js';
import { KitProj, dust, light, sound, alive, buff, now } from './../../Sticks/StickKit.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { drawLine, drawBolt } from './../../Sticks/StickMoves.js';

const { Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;

/**
 * Stick marks: one small invisible-hitbox projectile stuck to an enemy that shows (and runs) a stick's
 * per-enemy effect. ai0 = npc index, ai1 = mode, ai2 = count / stacks. proj.damage = the mark's own hit.
 *   Sever   (Terra)       a green X carved by the Verdant Cross - cuts again after 0.4s, ignoring half its defense
 *   Unstable(Riftwalker)  the enemy flickers out of phase; the next Phase Thrust on it is doubled
 *   Lift    (Nebular)     telekinesis - lifted off the ground and held in the air (not bosses)
 *   Static  (Tempest)     charged by the Jolt; the Lightning Rod heavy strikes every charged enemy
 *   Pin     (Tiki Totem)  voodoo pins (up to 5); the Totem Throw pops them all
 *   Tinsel  (Evergloom)   tinsel wraps (3 = gift-wrapped: stuck for 1s, then 6s before it can be wrapped again)
 *   Crack   (Beetle)      shell cracked: +20% damage from stick hits for 5s
 *   Fear    (Gravecaller) flees from you for 1.5s (not bosses)
 *   Sigil   (Lunar Rite)  a lunar sigil; the next stick hit on it is a +40% Shock
 */
export const MARK = { Sever: 0, Unstable: 1, Lift: 2, Static: 3, Pin: 4, Tinsel: 5, Crack: 6, Fear: 7, Sigil: 8 };
const LIFE = { 0: 26, 1: 240, 2: 50, 3: 420, 4: 480, 5: 360, 6: 300, 7: 90, 8: 300 };
const MAX = { 4: 5, 5: 3 };
const SEVER_DELAY = 24, WRAP_TIME = 60, WRAP_COOLDOWN = 360;

const registry = new Map(); // 'owner:npc:mode' -> projectile index
let markType = -1;
function type() { if (markType < 0) { try { markType = ModProjectile.getTypeByName('StickMark'); } catch (e) { } } return markType; }
const key = (owner, npc, mode) => owner + ':' + npc + ':' + mode;

export function markOn(owner, npc, mode) {
    const i = registry.get(key(owner, npc.whoAmI ?? npc, mode));
    if (i === undefined) return null;
    const p = Main.projectile[i];
    if (p && p.active && p.type === type() && p.owner === owner && Math.round(p.ai.get_Item(0)) === (npc.whoAmI ?? npc) && Math.round(p.ai.get_Item(1)) === mode) return p;
    registry.delete(key(owner, npc.whoAmI ?? npc, mode));
    return null;
}
export function markCount(owner, npc, mode) { const p = markOn(owner, npc, mode); return p ? Math.round(p.ai.get_Item(2)) : 0; }
export function hasMark(owner, npc, mode) { return markOn(owner, npc, mode) !== null; }
export function clearMark(owner, npc, mode) { const p = markOn(owner, npc, mode); if (p) p.Kill(); }
// every live mark of this owner and mode: [{ proj, npc, count }]
export function marksOf(owner, mode) {
    const out = [];
    for (const [k, i] of registry) {
        const parts = k.split(':');
        if (Number(parts[0]) !== owner || Number(parts[2]) !== mode) continue;
        const n = Main.npc[Number(parts[1])], p = markOn(owner, Number(parts[1]), mode);
        if (p && alive(n)) out.push({ proj: p, npc: n, count: Math.round(p.ai.get_Item(2)) });
    }
    return out;
}

// Adds k stacks of a mark (creates it if needed). src = any projectile of the owner. Returns the new count.
export function addMark(src, npc, mode, k = 1, dmg = 0) {
    if (src.owner !== Main.myPlayer || !alive(npc)) return 0;
    const p = markOn(src.owner, npc, mode);
    if (p) {
        const ai = new ProjAI(p);
        if (mode === MARK.Tinsel && p.localAI.get_Item(1) > 0) return ai[2]; // wrapped / cooling down
        ai[2] = Math.min(MAX[mode] ?? 1, ai[2] + k);
        if (dmg > 0) p.damage = Math.max(p.damage, dmg);
        if (mode !== MARK.Sever) p.timeLeft = LIFE[mode];
        p.netUpdate = true;
        return ai[2];
    }
    try {
        const i = NewProjectile(src.GetProjectileSource_FromThis(), Vector2.new(npc.Center.X, npc.Center.Y), Vector2.new(0, 0),
            type(), dmg, 0, src.owner, npc.whoAmI, mode, Math.min(MAX[mode] ?? 1, k), null);
        if (i >= 0) registry.set(key(src.owner, npc.whoAmI, mode), i);
    } catch (e) { tl.log('[Stick] mark failed: ' + e); }
    return Math.min(MAX[mode] ?? 1, k);
}

export class StickMark extends KitProj {
    Size = 8; Life = 480; Friendly = false;

    npcOf(proj) { return Main.npc[Math.round(proj.ai.get_Item(0))]; }

    Init(proj, mode) {
        proj.timeLeft = LIFE[mode] ?? 300;
        registry.set(key(proj.owner, Math.round(proj.ai.get_Item(0)), mode), proj.whoAmI);
        const n = this.npcOf(proj);
        if (!alive(n)) return;
        const lai = new ProjAI(proj, true);
        lai[2] = n.position.Y;   // Lift: anchor height
        if (mode === MARK.Crack) markVulnerable(n, LIFE[mode], 1.2);
        if (mode === MARK.Static) buff(n, BuffID.Electrified, 120);
    }

    Tick(proj, age, mode) {
        const n = this.npcOf(proj);
        if (!alive(n)) { proj.Kill(); return; }
        this.moveTo(proj, n.Center.X, n.Center.Y);
        this.setVel(proj, 0, 0);
        const me = proj.owner === Main.myPlayer, lai = new ProjAI(proj, true), x = n.Center.X, y = n.Center.Y;
        switch (mode) {
            case MARK.Sever:
                if (age === SEVER_DELAY) {
                    sound(SoundID.Item71, x, y, 0.9, 0.5, 0);
                    sound(SoundID.Item60, x, y, 0.5, 0.6, 0);
                    if (me) try { strikeNPC(Main.player[proj.owner], n, proj.damage + Math.round(n.defense * 0.5), 3, 0); } catch (e) { }
                    for (let i = 0; i < 10; i++) {
                        const a = (i % 2 ? 0.785 : -0.785) + (i < 5 ? 0 : Math.PI), s = Rand.NextFloat(2, 6);
                        dust(x, y, 107, Math.cos(a) * s, Math.sin(a) * s, 1.3);
                    }
                }
                break;
            case MARK.Lift:
                if (me && movable(n)) {
                    const rise = Math.min(1, age / 14), wob = Math.sin(age * 0.25) * 1.5;
                    n.velocity = Vector2.new(0, 0);
                    n.position = Vector2.new(n.position.X, lai[2] - 44 * (1 - Math.pow(1 - rise, 2)) + wob);
                    n.netUpdate = true;
                }
                if (age % 3 === 0) dust(x + Rand.NextFloat(-n.width / 2, n.width / 2), n.position.Y + n.height, 242, 0, 1.5, 0.9);
                break;
            case MARK.Static:
                if (age % 60 === 0) buff(n, BuffID.Electrified, 90);
                light(x, y, 0.2, 0.3, 0.6);
                break;
            case MARK.Tinsel: {
                const wrapped = lai[1];
                if (wrapped > 0) {
                    lai[1] = wrapped + 1;
                    if (wrapped < WRAP_TIME && me && movable(n)) {
                        n.velocity = Vector2.new(0, 0);
                        n.position = Vector2.new(n.oldPosition.X, n.oldPosition.Y);
                        n.netUpdate = true;
                    }
                    if (wrapped === WRAP_TIME) new ProjAI(proj)[2] = 0;
                    if (wrapped >= WRAP_COOLDOWN) lai[1] = 0;
                    proj.timeLeft = Math.max(proj.timeLeft, 2);
                } else if (Math.round(proj.ai.get_Item(2)) >= 3) {
                    lai[1] = 1;
                    sound(SoundID.Item35, x, y, 1, 0.6, 0);
                    sound(SoundID.Item30, x, y, 0.6, 0.3, 0);
                    buff(n, BuffID.Frostburn2, 240);
                    for (let i = 0; i < 14; i++) dust(x, y, i % 2 ? 76 : 64, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.1);
                }
                break;
            }
            case MARK.Fear:
                if (me && movable(n)) {
                    const pl = Main.player[proj.owner], away = x >= pl.Center.X ? 1 : -1;
                    n.velocity = Vector2.new(away * 5.5, Math.min(n.velocity.Y, 6));
                    n.direction = away;
                    n.netUpdate = true;
                }
                break;
        }
    }

    OnKill(proj, timeLeft) {
        registry.delete(key(proj.owner, Math.round(proj.ai.get_Item(0)), Math.round(proj.ai.get_Item(1))));
    }

    PreDraw(proj, lightColor) {
        try {
            const n = this.npcOf(proj);
            if (!alive(n)) return false;
            const mode = this.mode(proj), age = this.age(proj), count = Math.round(proj.ai.get_Item(2));
            const x = n.Center.X, y = n.Center.Y, w = n.width, h = n.height, r = Math.max(w, h) * 0.5;
            const fade = Math.min(1, proj.timeLeft / 20);
            switch (mode) {
                case MARK.Sever: {
                    // two cuts carving in, then the X flares when it cuts
                    const k = Math.min(1, age / 8), s = r * 1.1, flare = age >= SEVER_DELAY ? 1 - (age - SEVER_DELAY) / 6 : 0;
                    for (const sgn of [1, -1]) {
                        const ax = x - s * k, ay = y - sgn * s * k, bx = x + s * k, by = y + sgn * s * k;
                        drawLine(ax, ay, bx, by, glow(60, 230, 110, 0.7 + 0.3 * flare), 0.45 + 0.6 * flare);
                        drawLine(ax, ay, bx, by, glow(230, 255, 230, 0.8), 0.18 + 0.3 * flare);
                    }
                    if (flare > 0) drawGlow(x, y, r * 1.6 * flare, glow(90, 255, 130, 0.5 * flare));
                    break;
                }
                case MARK.Unstable: {
                    // glitch squares: bits of the enemy slipping out of phase
                    const hex = fxTexture('Hex');
                    for (let i = 0; i < 4; i++) {
                        const s = Math.sin((Math.floor(age / 4) + i * 7) * 91.7) * 0.5 + 0.5, s2 = Math.cos((Math.floor(age / 4) + i * 3) * 53.1) * 0.5 + 0.5;
                        const gx = n.position.X + s * w, gy = n.position.Y + s2 * h;
                        if (hex) drawFX(hex, gx + 6 * Math.sin(age + i), gy, glow(60, 255, 210, 0.55 * fade), 0, 7, 7, 0.6, 0.6);
                    }
                    drawGlow(x, y, r * 1.2, glow(30, 160, 150, 0.2 * fade));
                    break;
                }
                case MARK.Lift: {
                    const ring = fxTexture('Ring');
                    if (ring) for (let i = 0; i < 2; i++) {
                        const k = ((age * 0.04 + i * 0.5) % 1);
                        drawFX(ring, x, n.position.Y + h + 4 - k * 18, glow(240, 120, 255, 0.5 * (1 - k) * fade), 0, 64, 64, r * 1.6 / 64, r * 0.4 / 64);
                    }
                    drawGlow(x, y, r * 1.3, glow(200, 80, 255, 0.25 * fade));
                    break;
                }
                case MARK.Static: {
                    const seed = Math.floor(age / 3);
                    for (let i = 0; i < 2; i++) {
                        const a = (seed * 2.4 + i * 3.1) % (Math.PI * 2);
                        drawBolt(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2,
                            glow(150, 200, 255, 0.7 * fade), 0.18, 3, 6, seed + i);
                    }
                    break;
                }
                case MARK.Pin: {
                    // voodoo pins stuck in at fixed angles, with coloured heads
                    const tex = this.tex(), heads = [[230, 60, 60], [250, 220, 60], [80, 200, 90], [90, 140, 255], [230, 120, 255]];
                    for (let i = 0; i < count; i++) {
                        const a = -Math.PI / 2 + (i - (count - 1) / 2) * 0.55 + Math.sin(age * 0.05 + i) * 0.04;
                        const px = x + Math.cos(a) * r * 0.55, py = y + Math.sin(a) * r * 0.55;
                        const ex = px + Math.cos(a) * 10, ey = py + Math.sin(a) * 10;
                        drawLine(px, py, ex, ey, Modules.Color.Multiply(lightColor, 0.9 * fade), 0.12, 'SmearBar');
                        const c = heads[i % heads.length];
                        drawGlow(ex, ey, 3.2, glow(c[0], c[1], c[2], 0.9 * fade));
                        if (tex) this.drawSelf(proj, Modules.Color.Multiply(lightColor, fade), a + Math.PI / 2, 1, false, ex, ey);
                    }
                    break;
                }
                case MARK.Tinsel: {
                    const wrapped = proj.localAI.get_Item(1), wrap = wrapped > 0 && wrapped < WRAP_TIME, n2 = wrap ? 5 : count;
                    const cols = [[240, 60, 70], [255, 210, 70], [90, 220, 120]];
                    for (let i = 0; i < n2; i++) {
                        const yy = n.position.Y + h * (0.2 + 0.6 * (i + 0.5) / n2), c = cols[i % 3];
                        const sway = Math.sin(age * 0.1 + i) * 2;
                        drawLine(n.position.X - 3, yy - 4 + sway, n.position.X + w + 3, yy + 4 - sway, glow(c[0], c[1], c[2], 0.75 * fade), 0.22, 'SmearBar');
                    }
                    if (wrap) {
                        const bow = fxTexture('Heart');
                        drawGlow(x, n.position.Y - 4, 7, glow(255, 80, 90, 0.6));
                        if (bow) drawFX(bow, x, n.position.Y - 4, glow(255, 90, 100, 0.9), Math.PI, 16, 14, 0.35, 0.3);
                    }
                    break;
                }
                case MARK.Crack: {
                    // fracture lines over the enemy
                    for (let i = 0; i < 5; i++) {
                        const a = i * 1.26 + 0.4, l = r * (0.6 + 0.3 * Math.sin(i * 7.3));
                        const mx = x + Math.cos(a) * l * 0.5 + Math.sin(i * 3.1) * 3, my = y + Math.sin(a) * l * 0.5;
                        drawLine(x, y, mx, my, glow(255, 120, 160, 0.6 * fade), 0.16, 'SmearBar');
                        drawLine(mx, my, x + Math.cos(a + 0.4) * l, y + Math.sin(a + 0.4) * l, glow(255, 160, 200, 0.5 * fade), 0.12, 'SmearBar');
                    }
                    break;
                }
                case MARK.Fear: {
                    const skull = fxTexture('Sigil'), bob = Math.sin(age * 0.3) * 2;
                    drawGlow(x, n.position.Y - 12 + bob, 8, glow(120, 255, 200, 0.45 * fade));
                    if (skull) drawFX(skull, x, n.position.Y - 12 + bob, glow(160, 255, 220, 0.8 * fade), 0, 8, 8, 0.8, 0.8);
                    break;
                }
                case MARK.Sigil: {
                    const rune = fxTexture('Rune');
                    if (rune) drawFX(rune, x, y, glow(110, 200, 255, 0.55 * fade), age * 0.03, 32, 32, r * 2.2 / 64, r * 2.2 / 64);
                    break;
                }
            }
        } catch (e) { return true; }
        return false;
    }
}
