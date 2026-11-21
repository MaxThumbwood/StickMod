import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModBuff } from './../../../TL/ModBuff.js';
import { KitProj, dust, light, sound, strikeCircle, spawnFX, spawnVanilla, now } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';
import { hostileNPCs } from './../../Sticks/StickProjectile.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, ProjectileID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

export const DRAGON_LIFE = 1800;   // 30 s
export const DRAGON_REST = 1200;   // 20 s cooldown after it leaves
const BODIES = 6, GAP = 18, HIT_EVERY = 12;
const baseDamage = new Map(); // proj -> the stick's base damage (summon damage scales it)
const targets = new Map();    // proj -> { npc, t } (re-picked every 10 ticks)
const bodies = new Map();   // proj -> [{X, Y, r}] head first
const hits = new Map();     // proj -> Map(npc -> tick)
const ready = new Map();    // player -> tick the dragon can be called again
const live = new Map();     // player -> proj index

export function dragonReady(player) {
    const r = ready.get(player.whoAmI);
    if (r !== undefined && now() < r && now() > r - 100000) return false;
    const i = live.get(player.whoAmI);
    if (i !== undefined) { const p = Main.projectile[i]; if (p && p.active && p.type === ModProjectile_type()) return false; }
    return true;
}
let dragonType = -1;
function ModProjectile_type() { return dragonType; }
export function markDragon(player, idx) {
    live.set(player.whoAmI, idx);
    ready.set(player.whoAmI, now() + DRAGON_LIFE + DRAGON_REST);
    try { const b = ModBuff.getTypeByName('StarDragonCall'); if (b > 0) player.AddBuff(b, DRAGON_LIFE, true); } catch (e) { }
}

// Starweaver Stick heavy: a stardust dragon (vanilla Stardust Dragon art) fights for you for 30 s - a SUMMON:
// its damage is the stick's base damage x your summon damage (no crits), it takes no minion slot.
// ai0 = the stick's base damage. Head first, BODIES segments, then the tail; the head and every other segment
// cut (manual hits, every HIT_EVERY ticks per enemy, checked every 2 ticks).
export class StarweaverDragon extends KitProj {
    Size = 24; Life = DRAGON_LIFE; Friendly = false;
    Init(proj) {
        dragonType = this.Type;
        const segs = [];
        for (let i = 0; i <= BODIES + 1; i++) segs.push({ X: proj.Center.X, Y: proj.Center.Y + i * GAP, r: 0 });
        bodies.set(proj.whoAmI, segs);
        hits.set(proj.whoAmI, new Map());
        proj.timeLeft = DRAGON_LIFE;
        baseDamage.set(proj.whoAmI, Math.max(1, Math.round(proj.ai.get_Item(0) || proj.damage)));
        try { proj.minion = true; proj.minionSlots = 0; proj.originalDamage = baseDamage.get(proj.whoAmI); } catch (e) { }
        try { for (const t of [625, 626, 627, 628]) Main.instance.LoadProjectile(t); } catch (e) { }
        sound(SoundID.Item44, proj.Center.X, proj.Center.Y, 1, -0.2, 0);
        sound(SoundID.Item119, proj.Center.X, proj.Center.Y, 0.8, 0, 0);
        for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; dust(proj.Center.X, proj.Center.Y, i % 2 ? 88 : 91, Math.cos(a) * 6, Math.sin(a) * 6, 1.6); }
    }
    target(proj, player, age) {
        const cached = targets.get(proj.whoAmI);
        if (cached && age - cached.t < 10 && cached.npc && cached.npc.active && cached.npc.life > 0) return cached.npc;
        const c = player.Center;
        let best = null, bd = 1000 * 1000;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.life <= 0 || n.dontTakeDamage || n.lifeMax <= 5) continue;
            const dx = n.Center.X - c.X, dy = n.Center.Y - c.Y, d = dx * dx + dy * dy;
            if (d < bd) { bd = d; best = n; }
        }
        targets.set(proj.whoAmI, { npc: best, t: age });
        return best;
    }
    damageNow(proj, player) {
        let k = 1;
        try { k = player.minionDamage || 1; } catch (e) { }
        return Math.max(1, Math.round((baseDamage.get(proj.whoAmI) ?? proj.damage) * k));
    }
    Tick(proj, age) {
        const player = this.owner(proj);
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        dragonType = this.Type;
        live.set(proj.owner, proj.whoAmI);
        const c = player.Center, x = proj.Center.X, y = proj.Center.Y;
        if (Math.hypot(c.X - x, c.Y - y) > 2200) this.moveTo(proj, c.X, c.Y - 80);
        const n = this.target(proj, player, age);
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (n) {
            // dive through the target, overshoot, loop back (like the vanilla dragon)
            const dx = n.Center.X - x, dy = n.Center.Y - y, d = Math.hypot(dx, dy) || 1, sp = 19;
            vx += (dx / d * sp - vx) * 0.07; vy += (dy / d * sp - vy) * 0.07;
        } else {
            // circle above you
            const ph = age * 0.035, tx = c.X + Math.cos(ph) * 150, ty = c.Y - 110 + Math.sin(ph) * 60;
            const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, sp = Math.min(12, 4 + d * 0.05);
            vx += (dx / d * sp - vx) * 0.08; vy += (dy / d * sp - vy) * 0.08;
        }
        const s = Math.hypot(vx, vy);
        if (s > 22) { vx *= 22 / s; vy *= 22 / s; }
        this.setVel(proj, vx, vy);
        proj.rotation = Math.atan2(vy, vx);
        // the body follows the head
        const segs = bodies.get(proj.whoAmI);
        if (segs) {
            segs[0] = { X: x + vx, Y: y + vy, r: proj.rotation };
            for (let i = 1; i < segs.length; i++) {
                const p = segs[i - 1], q = segs[i], dx = p.X - q.X, dy = p.Y - q.Y, d = Math.hypot(dx, dy) || 1;
                segs[i] = { X: p.X - dx / d * GAP, Y: p.Y - dy / d * GAP, r: Math.atan2(dy, dx) };
            }
            if (age % 2 === 0) {
                const set = hits.get(proj.whoAmI), dmg = this.damageNow(proj, player);
                proj.damage = dmg;
                for (let i = 0; i < segs.length; i += 2) strikeCircle(proj, segs[i].X, segs[i].Y, i === 0 ? 26 : 20, dmg, 3, set, null, HIT_EVERY, false);
            }
            if (age % 3 === 0) light(segs[0].X, segs[0].Y, 0.25, 0.6, 1);
            if (Rand.Next(0, 6) === 0) { const q = segs[Rand.Next(0, segs.length)]; dust(q.X, q.Y, Rand.Next(0, 2) ? 88 : 91, 0, 0, 1.1); }
        }
        if (proj.timeLeft === 60) sound(SoundID.Item8, x, y, 0.7, 0.3, 0);
    }
    OnKill(proj) {
        const segs = bodies.get(proj.whoAmI) ?? [];
        for (const q of segs) for (let k = 0; k < 4; k++) dust(q.X, q.Y, k % 2 ? 88 : 91, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.4);
        sound(SoundID.Item9, proj.Center.X, proj.Center.Y, 0.8, -0.2, 0);
        bodies.delete(proj.whoAmI); hits.delete(proj.whoAmI); baseDamage.delete(proj.whoAmI); targets.delete(proj.whoAmI);
        if (proj.owner === Main.myPlayer) {
            const player = Main.player[proj.owner];
            ready.set(proj.owner, now() + DRAGON_REST);
            try { const call = ModBuff.getTypeByName('StarDragonCall'); if (call > 0) player.ClearBuff(call); } catch (e) { }
            try { const b = ModBuff.getTypeByName('StarDragonRest'); if (b > 0) player.AddBuff(b, DRAGON_REST, true); } catch (e) { }
        }
        if (live.get(proj.owner) === proj.whoAmI) live.delete(proj.owner);
    }
    PreDraw(proj, lightColor) {
        try {
            const segs = bodies.get(proj.whoAmI);
            if (!segs) return false;
            const age = this.age(proj), fade = Math.min(1, age / 15) * Math.min(1, proj.timeLeft / 40);
            const col = Color.new(Math.round(255 * fade), Math.round(255 * fade), Math.round(255 * fade), Math.round(255 * fade));
            drawGlow(segs[0].X, segs[0].Y, 40, glow(60, 140, 255, 0.3 * fade));
            // tail first so the head is on top
            for (let i = segs.length - 1; i >= 0; i--) {
                const q = segs[i], type = i === 0 ? 625 : i === segs.length - 1 ? 628 : (i % 2 ? 626 : 627);
                const t = Terraria.GameContent.TextureAssets.Projectile[type].Value;
                if (!t) continue;
                EntitySpriteDraw(t, Vector2.new(q.X - Main.screenPosition.X, q.Y - Main.screenPosition.Y), Rectangle.new(0, 0, t.Width, t.Height), col,
                    q.r + Math.PI / 2, Vector2.new(t.Width / 2, t.Height / 2), 1, Effects.SpriteEffects.None, 0);
            }
        } catch (e) { }
        return false;
    }
}
