import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ProjAI } from './../../TL/ProjAI.js';
import { ComboStickProjectile } from './StickCombo.js';
import { NewProjectile, hostileNPCs, polylineHitsRect, strikeNPC } from './StickProjectile.js';
import { aimTarget, nearestTo } from './StickTarget.js';
import { recordSmear, forgetSmear, drawStickSmear, drawFX, fxTexture } from './StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

/**
 * Stick class - shared kit for the post-Golem / lunar sticks (less copy-paste per stick).
 *   Meter      - a per-player counter (0..max) that drains after some idle time.
 *   KitStick   - ComboStickProjectile + once-per-attack events, smear, cleanup and layered drawing.
 *   KitProj    - a plain side projectile with an age counter, init / tick hooks and draw helpers.
 */
export const now = () => Number(Main.GameUpdateCount);
const pid = (p) => (typeof p === 'number' ? p : p.whoAmI);

export class Meter {
    // idle: ticks without a gain before it starts to drain; every: ticks per point drained (0 = never drains)
    constructor(max, idle = 180, every = 45) { this.max = max; this.idle = idle; this.every = every; this.m = new Map(); }
    get(p) {
        const h = this.m.get(pid(p));
        if (!h) return 0;
        const idle = now() - h.last;
        if (!this.every || idle < 0 || idle < this.idle) return h.n;
        return Math.max(0, h.n - Math.floor((idle - this.idle) / this.every) - 1);
    }
    set(p, n) { const v = Math.max(0, Math.min(this.max, n)); this.m.set(pid(p), { n: v, last: now() }); return v; }
    add(p, k = 1) { return this.set(p, this.get(p) + k); }
    full(p) { return this.get(p) >= this.max; }
    frac(p) { return this.get(p) / this.max; }
}

export function buff(npc, id, time) { try { npc.AddBuff(id, time, false); } catch (e) { } }
export function sound(id, x, y, vol = 1, pitch = 0, vary = 0) { try { const pt = Math.max(-1, Math.min(1, pitch + (Math.random() * 2 - 1) * vary)); Effects.PlaySound(id, x, y, 1, pt, Math.max(0, vol)); } catch (e) { } }
export function dust(x, y, type, vx = 0, vy = 0, scale = 1, noGravity = true) {
    if (Main.netMode === 2) return null;
    const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), type, Vector2.new(vx, vy), 0, Color.White, scale);
    d.noGravity = noGravity;
    return d;
}
export function light(x, y, r, g, b) { AddLight(Vector2.new(x, y), r, g, b); }
export function alive(npc) { return !!npc && npc.active && npc.life > 0 && !npc.dontTakeDamage && !npc.friendly; }
export function npcsNear(x, y, r) {
    const out = [];
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (!alive(n)) continue;
        const dx = Math.max(n.position.X - x, 0, x - n.position.X - n.width), dy = Math.max(n.position.Y - y, 0, y - n.position.Y - n.height);
        if (dx * dx + dy * dy <= r * r) out.push(n);
    }
    return out;
}
// draws an fx texture (Textures/Effects) centred on (x, y)
export function drawCentered(name, x, y, color, rot = 0, scale = 1, flipH = false) {
    const t = fxTexture(name);
    if (t) drawFX(t, x, y, color, rot, t.Width / 2, t.Height / 2, scale, scale, false, flipH);
    return t;
}
export function tint(lightColor, r, g, b, a = 255) {
    // a lit colour (r,g,b multiplied by the tile light)
    return Color.new(Math.round(Number(lightColor.R) * r / 255), Math.round(Number(lightColor.G) * g / 255), Math.round(Number(lightColor.B) * b / 255), a);
}

const kitEvents = new Set();
const sigClock = new Map(); // proj -> last progress seen by Signature()
const sigSpin = new Map();  // proj -> { prev, cur } tip angle around the player

// Spawns a frame-by-frame effect (StickAnimFX.js) or any projectile by type id. Owner only. Returns the index or -1.
// ---------- manual hits (side projectiles) ----------
let strikeLogged = false;
let strikeHitFX = null;
export function registerStrikeHitFX(fn) { strikeHitFX = fn; }
// Strikes every enemy touching the polyline `pts` (radius r) that isn't in `hitSet` (a Set of npc indices or a
// Map npc -> tick for re-hits every `every` ticks). Owner only. Calls onHit(npc) for each. Returns hits.
export function strikeLine(src, pts, r, dmg, kb, hitSet, onHit = null, every = 0, canCrit = true) {
    if (src.owner !== Main.myPlayer || dmg <= 0) return 0;
    const player = Main.player[src.owner], t = now();
    let n = 0;
    for (const i of hostileNPCs()) {
        const npc = Main.npc[i];
        if (!alive(npc) || npc.lifeMax <= 5 && npc.damage <= 0) continue;
        if (hitSet) {
            if (every > 0) { const last = hitSet.get(i); if (last !== undefined && t - last < every && t >= last) continue; }
            else if (hitSet.has(i)) continue;
        }
        if (polylineHitsRect(pts, r, npc.position.X, npc.position.Y, npc.width, npc.height) === null) continue;
        try {
            const dir = npc.Center.X >= pts[0].X ? 1 : -1;
            strikeNPC(player, npc, dmg, kb, dir, canCrit);
            n++;
            if (hitSet) { if (every > 0) hitSet.set(i, t); else hitSet.add(i); }
            if (onHit) onHit(npc);
            if (strikeHitFX) { try { strikeHitFX(src, npc); } catch (e) { } }
        } catch (e) { if (!strikeLogged) { strikeLogged = true; tl.log('[Stick] strike failed: ' + e); } return n; }
    }
    return n;
}
export function strikeCircle(src, x, y, r, dmg, kb, hitSet, onHit = null, every = 0, canCrit = true) {
    return strikeLine(src, [{ X: x, Y: y }, { X: x + 0.01, Y: y }], r, dmg, kb, hitSet, onHit, every, canCrit);
}
// The cursor in the world (owner only; others get the aim point), clamped to `range` from the player.
export function cursorOf(proj, player, range = 1000) {
    const c = player.MountedCenter, aim = proj.ai.get_Item(2);
    if (proj.owner === Main.myPlayer) {
        const m = Main.MouseWorld, dx = m.X - c.X, dy = m.Y - c.Y, d = Math.hypot(dx, dy);
        if (d <= range) return { X: m.X, Y: m.Y };
        return { X: c.X + dx / d * range, Y: c.Y + dy / d * range };
    }
    return { X: c.X + Math.cos(aim) * 200, Y: c.Y + Math.sin(aim) * 200 };
}

export function spawnFX(src, name, x, y, rot = 0, scale = 1, dmg = 0, mirror = false, follow = null) {
    if (src.owner !== Main.myPlayer) return -1;
    try {
        return NewProjectile(src.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(Math.cos(rot), Math.sin(rot)),
            ModProjectile.getTypeByName(name), Math.max(0, Math.round(dmg)), dmg > 0 ? 3 : 0, src.owner, scale, mirror ? 1 : 0, follow ? follow.whoAmI + 1 : 0, null);
    } catch (e) { tl.log('[Stick] fx ' + name + ' failed: ' + e); return -1; }
}
export function spawnVanilla(src, type, x, y, vx, vy, dmg, kb = 2, a0 = 0, a1 = 0, a2 = 0) {
    if (src.owner !== Main.myPlayer) return -1;
    try {
        return NewProjectile(src.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy), type, Math.max(1, Math.round(dmg)), kb, src.owner, a0, a1, a2, null);
    } catch (e) { tl.log('[Stick] vanilla ' + type + ' failed: ' + e); return -1; }
}
export class KitStick extends ComboStickProjectile {
    Colors = [[200, 200, 200], [230, 230, 230], [255, 255, 255]];
    SmearK = 0.5;
    SmearWidth = 1.3;
    SmearLen = 8;

    once(proj, tag) {
        const k = proj.whoAmI + ':' + tag;
        if (kitEvents.has(k)) return false;
        kitEvents.add(k);
        return true;
    }
    clearEvents(proj) { const p = proj.whoAmI + ':'; for (const k of Array.from(kitEvents)) if (k.startsWith(p)) kitEvents.delete(k); }

    // per-projectile state of the subclass
    cleanup(proj) { }
    // the attack is ending (before cleanup)
    OnFinish(proj) { }
    KitAI(proj, player, state) { }
    smearK(proj, player, state) { return this.SmearK; }
    smearColors(proj) { return this.Colors; }
    drawBehind(proj, player, state, lightColor) { }
    drawFront(proj, player, state, lightColor) { }
    // ---- signature effects (owner only): each stick's own frame-by-frame FX and on-hit procs ----
    Signature(proj, player, state, t, prevT) { }     // timed attacks (stab..heavy), t = progress 0..1
    SignatureSpin(proj, player, ticks) { }           // every twirl tick
    SignatureHit(proj, player, state, npc, point) { } // a staff hit
    SignatureGround(proj, player, state, point) { }   // first ground touch of an attack
    impactFX(proj, player, state, npc, point) { this.SignatureHit(proj, player, state, npc, point); }
    groundFX(proj, player, state, point) { this.SignatureGround(proj, player, state, point); }
    fx(proj, name, x, y, rot = 0, scale = 1, dmg = 0, mirror = false, follow = null) { return spawnFX(proj, name, x, y, rot, scale, dmg, mirror, follow); }
    vanilla(proj, type, x, y, vx, vy, dmg, kb = 2, a0 = 0, a1 = 0, a2 = 0) { return spawnVanilla(proj, type, x, y, vx, vy, dmg, kb, a0, a1, a2); }
    // the enemy (or point) an aimed special goes for
    targetOf(proj, player, range = 560) { const m = aimTarget(proj, player, range); return { npc: m.npc ?? null, X: m.npc ? m.npc.Center.X : m.X, Y: m.npc ? m.npc.Center.Y : m.Y }; }
    nearest(x, y, range, skip = null) { return nearestTo(x, y, range, skip); }
    feetY(player) { return player.position.Y + player.height; }
    // y of the floor under (x, y), searching down `depth` px (or y + depth if none)
    floorUnder(x, y, depth = 200) {
        for (let d = 0; d <= depth; d += 8) {
            try { if (Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'](Vector2.new(x - 2, y + d), 4, 4)) return y + d; } catch (e) { return y + depth; }
        }
        return y + depth;
    }
    facing(proj) { return new ProjAI(proj, true)[2] || 1; }
    // +1 when the tip is moving clockwise around the player (on screen), -1 anticlockwise
    spinSign(proj) {
        const h = sigSpin.get(proj.whoAmI);
        if (!h) return this.facing(proj);
        let d = h.cur - h.prev;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return d >= 0 ? 1 : -1;
    }
    // a point `k` px from the player centre towards the tip (+ its angle)
    outward(proj, player, k) {
        const c = player.MountedCenter, tip = this.tipPos(proj, 0.5), a = Math.atan2(tip.Y - c.Y, tip.X - c.X);
        return { x: c.X + Math.cos(a) * k, y: c.Y + Math.sin(a) * k, a };
    }
    runSignature(proj, player, state) {
        if (proj.owner !== Main.myPlayer) return;
        {
            const c = player.MountedCenter, tip = this.tipPos(proj, 0.5), a = Math.atan2(tip.Y - c.Y, tip.X - c.X);
            const h = sigSpin.get(proj.whoAmI);
            sigSpin.set(proj.whoAmI, { prev: h ? h.cur : a, cur: a });
        }
        if (state === 4) { this.SignatureSpin(proj, player, Math.round(proj.ai.get_Item(1))); return; }
        if (state < 1 || state > 5) return;
        const t = this.progress(proj), prev = sigClock.get(proj.whoAmI) ?? -0.0001;
        sigClock.set(proj.whoAmI, t);
        if (t > prev) this.Signature(proj, player, state, t, prev);
    }

    OnSpawn(proj) { sigClock.delete(proj.whoAmI); sigSpin.delete(proj.whoAmI); this.clearEvents(proj); forgetSmear(proj); this.cleanup(proj); super.OnSpawn(proj); }
    OnKill(proj, timeLeft) {
        try { this.OnFinish(proj); } catch (e) { tl.log('[Stick] finish failed: ' + e); }
        sigClock.delete(proj.whoAmI); sigSpin.delete(proj.whoAmI); this.clearEvents(proj); forgetSmear(proj); this.cleanup(proj); super.OnKill(proj, timeLeft);
    }
    AI(proj) {
        super.AI(proj);
        if (!proj.active) return;
        const player = Main.player[proj.owner], state = this.stateOf(proj);
        recordSmear(this, proj, player, state, this.SmearLen);
        try { this.runSignature(proj, player, state); } catch (e) { tl.log('[Stick] signature failed: ' + e); }
        this.KitAI(proj, player, state);
    }
    PreDraw(proj, lightColor) {
        this._proj = proj;
        const player = Main.player[proj.owner], state = this.stateOf(proj);
        try { drawStickSmear(proj, player, state, this.smearColors(proj), this.smearK(proj, player, state), this.SmearWidth); } catch (e) { }
        try { this.drawBehind(proj, player, state, lightColor); } catch (e) { }
        const res = super.PreDraw(proj, lightColor);
        try { this.drawFront(proj, player, state, lightColor); } catch (e) { }
        return res;
    }

    // where along the shaft (-0.5 butt .. 0.5 tip) a world point lies
    alongOf(proj, point) {
        const a = this.tipPos(proj, -0.5), b = this.tipPos(proj, 0.5);
        const dx = b.X - a.X, dy = b.Y - a.Y, L2 = dx * dx + dy * dy || 1;
        return Math.max(0, Math.min(1, ((point.X - a.X) * dx + (point.Y - a.Y) * dy) / L2)) - 0.5;
    }
    // direction of the shaft at `along`
    shaftAngle(proj, along = 0.4) {
        const a = this.tipPos(proj, along - 0.1), b = this.tipPos(proj, along + 0.1);
        return Math.atan2(b.Y - a.Y, b.X - a.X);
    }
    // draws an fx texture on the shaft at `along`, pointing along it (origin = its left-centre + ox)
    drawOnShaft(proj, name, along, color, scale = 1, ox = 0, flip = false) {
        const t = fxTexture(name);
        if (!t) return null;
        const p = this.tipPos(proj, along), r = this.shaftAngle(proj, along);
        drawFX(t, p.X, p.Y, color, r, ox, t.Height / 2, scale * proj.scale, scale * proj.scale, flip);
        return p;
    }
}

// ---------- side projectiles ----------
export class KitProj extends ModProjectile {
    Size = 16; Pierce = -1; Life = 120; Tiles = false; Cooldown = 20; Updates = 0; Friendly = true;
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = this.Size;
        p.friendly = this.Friendly;
        p.melee = true;
        p.penetrate = this.Pierce;
        p.timeLeft = this.Life;
        p.tileCollide = this.Tiles;
        p.ignoreWater = true;
        p.aiStyle = 0;
        p.extraUpdates = this.Updates;
        p.usesLocalNPCImmunity = true;
        p.localNPCHitCooldown = this.Cooldown;
    }
    mode(proj) { return Math.round(proj.ai.get_Item(1)); }
    age(proj) { return proj.localAI.get_Item(0); }
    owner(proj) { return Main.player[proj.owner]; }
    Init(proj, mode) { }
    Tick(proj, age, mode) { }
    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        if (lai[0] === 1) this.Init(proj, this.mode(proj));
        if (!proj.active) return;
        this.Tick(proj, lai[0], this.mode(proj));
    }
    resize(proj, s) {
        const cx = proj.Center.X, cy = proj.Center.Y;
        proj.width = proj.height = s;
        proj.position = Vector2.new(cx - s / 2, cy - s / 2);
    }
    setVel(proj, vx, vy) { proj.velocity = Vector2.new(vx, vy); }
    moveTo(proj, x, y) { proj.position = Vector2.new(x - proj.width / 2, y - proj.height / 2); }
    homeOn(proj, npc, speed, k) {
        const dx = npc.Center.X - proj.Center.X, dy = npc.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
        proj.velocity = Vector2.new(proj.velocity.X + (dx / d * speed - proj.velocity.X) * k, proj.velocity.Y + (dy / d * speed - proj.velocity.Y) * k);
    }
    spawn(proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0) {
        if (proj.owner !== Main.myPlayer) return -1;
        try {
            return NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy),
                ModProjectile.getTypeByName(name), dmg, kb, proj.owner, a0, a1, a2, null);
        } catch (e) { tl.log('[Stick] spawn ' + name + ' failed: ' + e); return -1; }
    }
    blast(proj, x, y, size, dmg, kb, mode) { return this.spawn(proj, 'MagmaBlast', x, y, 0, 0, dmg, kb, size, mode, 0); }
    flash(proj, x, y, size, mode, palette) { if (proj.owner === Main.myPlayer) this.spawn(proj, 'StickFlash', x, y, 0, 0, 0, 0, size, mode, palette); }
    fx(proj, name, x, y, rot = 0, scale = 1, dmg = 0, mirror = false, follow = null) { return spawnFX(proj, name, x, y, rot, scale, dmg, mirror, follow); }
    tex() { return Terraria.GameContent.TextureAssets.Projectile[this.Type].Value; }
    // draws this projectile's own texture centred on (x, y)
    drawSelf(proj, color, rot = proj.rotation, scale = proj.scale, flipH = false, x = proj.Center.X, y = proj.Center.Y, frame = null) {
        const t = this.tex();
        if (!t) return;
        const fr = frame ?? Rectangle.new(0, 0, t.Width, t.Height);
        EntitySpriteDraw(t, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), fr, color, rot,
            Vector2.new(fr.Width / 2, fr.Height / 2), scale, flipH ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0);
    }
    fade(proj) { return (255 - proj.alpha) / 255; }
}
