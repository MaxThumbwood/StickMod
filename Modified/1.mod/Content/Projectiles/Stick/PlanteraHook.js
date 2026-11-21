import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const MAX_HOOKS = 3, LIFE = 480, LEASH = 290, SQUEEZE_EVERY = 60;

// live hooks per player (projectile indices, oldest first)
const hooks = new Map();
export function hooksOf(owner) {
    const list = hooks.get(owner) ?? [], out = [];
    let type = -1;
    try { type = ModProjectile.getTypeByName('PlanteraHook'); } catch (e) { }
    for (const i of list) {
        const p = Main.projectile[i];
        if (p && p.active && p.owner === owner && p.type === type) out.push(p);
    }
    hooks.set(owner, out.map(p => p.whoAmI));
    return out;
}
// Drives a hook into npc (kills the oldest if all 3 are out). stick = the stick doing it.
export function plantHook(stick, proj, npc, squeezeDmg) {
    if (proj.owner !== Main.myPlayer) return;
    const live = hooksOf(proj.owner);
    // re-hooking the same enemy just refreshes its hook
    for (const h of live) if (Math.round(h.ai.get_Item(0)) === npc.whoAmI) { h.timeLeft = LIFE; return; }
    if (live.length >= MAX_HOOKS) try { live[0].Kill(); } catch (e) { }
    const idx = stick.shoot(proj, 'PlanteraHook', npc.Center.X, npc.Center.Y, 0, 0, squeezeDmg, 0, npc.whoAmI, 0, 0);
    if (idx >= 0) hooks.set(proj.owner, hooksOf(proj.owner).map(p => p.whoAmI).concat([idx]));
}

// Thornbloom Stick hook: one of Plantera's hooks, embedded in enemy ai0 and tethered to its owner by a
// thorny vine. Leashes light enemies, squeezes every second (direct damage = proj.damage).
// ai1 = 1: torn out (Uproot) - strikes for ai2 and yanks the enemy toward the owner, then breaks.
// localAI2 = 1: being reeled in this tick (Twirl).
export class PlanteraHook extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const n = Main.npc[Math.round(ai[0])], player = Main.player[proj.owner];
        if (!n || !n.active || n.life <= 0 || !player.active || player.dead) { proj.Kill(); return; }
        proj.position = Vector2.new(n.Center.X - proj.width / 2, n.Center.Y - proj.height / 2);
        proj.velocity = Vector2.new(0, 0);
        const c = player.MountedCenter;
        const dx = c.X - n.Center.X, dy = c.Y - n.Center.Y, d = Math.hypot(dx, dy) || 1;
        proj.rotation = Math.atan2(-dy, -dx);
        if (d > 1100) { proj.Kill(); return; }  // snapped
        const mine = proj.owner === Main.myPlayer;
        if (ai[1] >= 1) {
            // Uproot
            if (mine) {
                try { strikeNPC(player, n, Math.max(1, Math.round(ai[2])), 4, dx < 0 ? 1 : -1); } catch (e) { }
                if (movable(n)) {
                    const k = Math.min(14, 6 + d / 40) * Math.min(1, n.knockBackResist + 0.3);
                    n.velocity = Vector2.new(dx / d * k, dy / d * k - 3);
                }
            }
            Effects.PlaySound(SoundID.NPCHit18, n.Center.X, n.Center.Y, 1, -0.3, 0.8);
            this.burst(proj, 12);
            proj.Kill();
            return;
        }
        if (mine) {
            // leash / reel
            const reel = lai[2] >= 1;
            lai[2] = 0;
            if (movable(n) && (d > LEASH || reel)) {
                const k = (reel ? 1.6 : 0.6 + (d - LEASH) / 60) * Math.min(1, n.knockBackResist + 0.3);
                n.velocity = Vector2.new(n.velocity.X * 0.85 + dx / d * k, n.velocity.Y * 0.85 + dy / d * k);
            }
            if (lai[0] % SQUEEZE_EVERY === 0) {
                try { strikeNPC(player, n, proj.damage, 0, dx < 0 ? 1 : -1); n.AddBuff(BuffID.Poisoned, 240, false); } catch (e) { }
            }
        }
        if (Main.netMode !== 2 && Rand.Next(0, 10) === 0) {
            const k = Rand.NextFloat(0, 1);
            const dd = Terraria.Dust.NewDustPerfect(Vector2.new(n.Center.X + dx * k, n.Center.Y + dy * k), Rand.Next(0, 2) ? 40 : 166, Vector2.new(0, 0), 0, Color.White, 0.8);
            dd.noGravity = true;
        }
    }

    burst(proj, n) {
        if (Main.netMode === 2) return;
        for (let i = 0; i < n; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 166 : 40, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    OnKill(proj) { this.burst(proj, 4); }

    PreDraw(proj, lightColor) {
        try {
            const player = Main.player[proj.owner], c = player.MountedCenter;
            const x = proj.Center.X, y = proj.Center.Y, dx = c.X - x, dy = c.Y - y, d = Math.hypot(dx, dy) || 1;
            const tk = Number(Main.GameUpdateCount), fade = Math.min(1, proj.timeLeft / 30);
            const taut = Math.min(1, d / LEASH);
            // the vine: a sagging, writhing thorny tether
            const ray = fxTexture('Ray'), steps = Math.max(4, Math.round(d / 14));
            let px = x, py = y;
            for (let i = 1; i <= steps; i++) {
                const k = i / steps, sag = Math.sin(k * Math.PI) * (1 - taut) * 40 + Math.sin(k * 9 + tk * 0.15) * 3;
                const qx = x + dx * k, qy = y + dy * k + sag;
                if (ray) drawFX(ray, px, py, Color.Multiply(Color.new(60, 135, 50, 255), fade),
                    Math.atan2(qy - py, qx - px), 0, ray.Height / 2, (Math.hypot(qx - px, qy - py) + 1) / ray.Width, 0.28);
                if (i % 2 === 0) drawGlow(qx, qy, 2, glow(255, 120, 190, 0.5 * fade));
                px = qx; py = qy;
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            EntitySpriteDraw(tex, Vector2.new(x - Main.screenPosition.X, y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.Multiply(lightColor, fade), proj.rotation, Vector2.new(tex.Width * 0.7, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
