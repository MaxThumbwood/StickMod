import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { npcsNear, alive, sound, dust } from './../../Sticks/StickKit.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const LIHZ = 148, FIRE = 6;
const CHAIN_OUT = 13, CHAIN_LEN = 250;     // Rocket Punch
const FLAIL_TIME = 30, FLAIL_R = 210;      // Chain Flail
const GRAB_OUT = 24, REEL_MAX = 45, REEL_SPEED = 21, SLAM_R = 120; // Grapple Slam
export const FIST = { Punch: 0, Flail: 2, Grapple: 3 };

// Where the stick's head socket is this tick (written by the Sunstone Stick every tick).
const anchors = new Map(); // owner -> { X, Y, tick }
export function setFistAnchor(owner, x, y) { anchors.set(owner, { X: x, Y: y, tick: Number(Main.GameUpdateCount) }); }
function anchorOf(player) {
    const a = anchors.get(player.whoAmI);
    if (a && Number(Main.GameUpdateCount) - a.tick <= 2) return a;
    return player.MountedCenter;
}
// This owner's fist that is off the stick in the given mode (-1 = any mode), or null.
export function fistOut(owner, mode = -1) {
    let type = -1;
    try { type = ModProjectile.getTypeByName('GolemFist'); } catch (e) { return null; }
    for (let i = 0; i < Main.maxProjectiles; i++) {
        const p = Main.projectile[i];
        if (p && p.active && p.type === type && p.owner === owner && (mode < 0 || Math.round(p.ai.get_Item(2)) === mode)) return p;
    }
    return null;
}
export function chainedFist(owner) { return fistOut(owner, FIST.Punch); }
const grabs = new Map(); // proj -> { x, y } tile point the grapple bit into

// Sunstone Stick fist, always on its lihzahrd chain. ai2 = mode:
//  0 "Rocket Punch": flies out up to CHAIN_LEN, stops on the first enemy it punches, then winds back.
//  2 "Chain Flail":  swung around you on the full chain - ai0 = start angle, ai1 = sweep direction.
//                    Hits each enemy once.
//  3 "Grapple Slam": shot at the aim; it grabs the first enemy (or wall) and the chain reels YOU in.
//                    Arriving lands a crushing slam (ai0 damage) on everything around the grip.
//  localAI1 = phase (punch: 1 winding back / grapple: 1 holding an enemy, 2 holding a wall, 3 winding back)
//  localAI2 = punch wind speed / grapple: grabbed npc + 1
export class GolemFist extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 26;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    mode(proj) { return Math.round(proj.ai.get_Item(2)); }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const t = lai[0], player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        const mode = this.mode(proj);
        if (mode === FIST.Flail) { this.flail(proj, player, ai, t); return; }
        if (mode === FIST.Grapple) { this.grapple(proj, player, ai, lai, t); return; }
        this.punch(proj, player, lai, t);
    }

    // ---- winding the chain back into the socket (shared) ----
    windBack(proj, player, lai) {
        const a = anchorOf(player);
        const dx = a.X - proj.Center.X, dy = a.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(28, 8 + lai[2] * 1.4);
        lai[2] = lai[2] + 1;
        if (d < sp + 6 || lai[0] > 200) {
            sound(SoundID.Item37, a.X, a.Y, 0.6, 0.3, 0.4); // clunk back into the socket
            proj.Kill();
            return;
        }
        proj.velocity = Vector2.new(dx / d * sp, dy / d * sp);
        proj.rotation = Math.atan2(-dy, -dx);
        AddLight(proj.Center, 0.6, 0.4, 0.1);
    }

    punch(proj, player, lai, t) {
        const a = anchorOf(player);
        const d = Math.hypot(a.X - proj.Center.X, a.Y - proj.Center.Y);
        if (lai[1] === 0 && (t >= CHAIN_OUT || d >= CHAIN_LEN)) {
            lai[1] = 1;
            sound(SoundID.Item52, proj.Center.X, proj.Center.Y, 1, -0.4, 0.5); // chain snaps taut
        }
        if (lai[1] === 0) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            this.exhaust(proj, -1);
            return;
        }
        this.windBack(proj, player, lai);
    }

    flail(proj, player, ai, t) {
        if (t === 1) { proj.timeLeft = FLAIL_TIME + 2; proj.localNPCHitCooldown = -1; this.resize(proj, 40); }
        const c = player.MountedCenter, k = Math.min(1, t / FLAIL_TIME);
        const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const r = FLAIL_R * Math.min(1, t / 6) * (t > FLAIL_TIME - 6 ? Math.max(0, FLAIL_TIME - t) / 6 : 1);
        const ang = ai[0] + ai[1] * 3.0 * ease;
        const x = c.X + Math.cos(ang) * r, y = c.Y + Math.sin(ang) * r;
        proj.velocity = Vector2.new(x - proj.Center.X, y - proj.Center.Y);
        proj.rotation = ang + ai[1] * Math.PI / 2;
        // set the position directly (velocity is only kept for drawing / knockback direction)
        proj.position = Vector2.new(x - proj.width / 2 - proj.velocity.X, y - proj.height / 2 - proj.velocity.Y);
        if (t % 2 === 0) dust(x, y, t % 4 ? LIHZ : FIRE, 0, 0, 1.2);
        AddLight(proj.Center, 0.7, 0.45, 0.15);
        if (t % 8 === 0) sound(SoundID.Item7, x, y, 0.7, -0.6, 0.2);
        if (t >= FLAIL_TIME) proj.Kill();
    }

    grapple(proj, player, ai, lai, t) {
        const phase = lai[1];
        if (t === 1) proj.timeLeft = 200;
        if (phase === 0) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            this.exhaust(proj, -1);
            const c = proj.Center;
            if (t > 2 && solidAt(c.X - 6, c.Y - 6, 12, 12)) {
                lai[1] = 2; grabs.set(proj.whoAmI, { x: c.X, y: c.Y });
                proj.velocity = Vector2.new(0, 0);
                sound(SoundID.Item52, c.X, c.Y, 1, -0.6, 0.2);
                for (let i = 0; i < 8; i++) dust(c.X, c.Y, LIHZ, Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3), 1.3, false);
            } else if (t >= GRAB_OUT) { lai[1] = 3; lai[2] = 0; sound(SoundID.Item52, c.X, c.Y, 1, -0.4, 0.5); }
            return;
        }
        if (phase === 3) { this.windBack(proj, player, lai); return; }
        // holding on: keep the grip where it bit and reel the owner in
        let gx, gy;
        if (phase === 1) {
            const n = Main.npc[Math.round(lai[2]) - 1];
            if (!alive(n)) { lai[1] = 3; lai[2] = 0; return; }
            gx = n.Center.X; gy = n.Center.Y;
        } else {
            const g = grabs.get(proj.whoAmI);
            if (!g) { lai[1] = 3; lai[2] = 0; return; }
            gx = g.x; gy = g.y;
        }
        proj.velocity = Vector2.new(0, 0);
        proj.position = Vector2.new(gx - proj.width / 2, gy - proj.height / 2);
        const pc = player.Center, dx = gx - pc.X, dy = gy - pc.Y, d = Math.hypot(dx, dy) || 1;
        const reel = new ProjAI(proj); // ai1 counts reel ticks
        reel[1] = reel[1] + 1;
        player.velocity = Vector2.new(dx / d * REEL_SPEED, dy / d * REEL_SPEED);
        player.fallStart = Math.floor(player.position.Y / 16);
        if (reel[1] % 3 === 0) dust(pc.X, pc.Y, FIRE, -dx / d * 3, -dy / d * 3, 1.3);
        // the chain is carrying you: enemies can't touch you on the way in
        try { if (player.immuneTime < 4) { player.SetImmuneTimeForAllTypes(4); player.immuneNoBlink = true; } } catch (e) { }
        if (d < 44 || (reel[1] >= REEL_MAX && d < 110)) this.slam(proj, player, gx, gy, dx / d, dy / d);
        else if (reel[1] >= REEL_MAX) { lai[1] = 3; lai[2] = 0; grabs.delete(proj.whoAmI); } // stuck on the way: let go
    }

    // the owner arrives: a crushing two-handed slam on everything around the grip
    slam(proj, player, x, y, ux, uy) {
        sound(SoundID.Item70, x, y, 1, -0.5, 0.1);
        sound(SoundID.Item37, x, y, 1, -0.8, 0.1);
        for (let i = 0; i < 26; i++) {
            const a = i / 26 * Math.PI * 2;
            dust(x + Math.cos(a) * 20, y + Math.sin(a) * 20, i % 3 ? LIHZ : FIRE, Math.cos(a) * 6, Math.sin(a) * 6, 1.5);
        }
        if (proj.owner === Main.myPlayer) {
            const grabbed = proj.localAI.get_Item(1) === 1 ? Math.round(proj.localAI.get_Item(2)) - 1 : -1;
            const dmg = Math.round(proj.ai.get_Item(0));
            for (const n of npcsNear(x, y, SLAM_R)) {
                const main = n.whoAmI === grabbed;
                try { strikeNPC(player, n, Math.round(dmg * (main ? 1 : 0.6)), main ? 10 : 7, n.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
                try { n.AddBuff(BuffID.BrokenArmor, 480, false); } catch (e) { }
            }
        }
        // bounce off the impact
        player.velocity = Vector2.new(-ux * 5, Math.min(-5, -uy * 5));
        try { player.SetImmuneTimeForAllTypes(30); } catch (e) { player.immune = true; player.immuneTime = 30; }
        new ProjAI(proj, true)[1] = 3;
        new ProjAI(proj, true)[2] = 0;
        grabs.delete(proj.whoAmI);
    }

    resize(proj, s) {
        const cx = proj.Center.X, cy = proj.Center.Y;
        proj.width = proj.height = s;
        proj.position = Vector2.new(cx - s / 2, cy - s / 2);
    }

    exhaust(proj, back) {
        AddLight(proj.Center, 0.8, 0.5, 0.15);
        if (Main.netMode === 2) return;
        const r = Math.atan2(proj.velocity.Y, proj.velocity.X);
        dust(proj.Center.X + Math.cos(r) * 12 * back, proj.Center.Y + Math.sin(r) * 12 * back,
            Rand.Next(0, 3) ? FIRE : 31, Math.cos(r) * 2 * back, Math.sin(r) * 2 * back, 1.4);
    }

    OnHitNPC(proj, npc) {
        const lai = new ProjAI(proj, true), mode = this.mode(proj);
        sound(SoundID.Item10, npc.Center.X, npc.Center.Y, 1, -0.4, 0.6);
        if (mode === FIST.Flail) { try { npc.AddBuff(BuffID.BrokenArmor, 240, false); } catch (e) { } return; }
        if (lai[1] !== 0) return;
        if (mode === FIST.Grapple) {
            // grab it
            lai[1] = 1; lai[2] = npc.whoAmI + 1;
            sound(SoundID.Item52, npc.Center.X, npc.Center.Y, 1, -0.5, 0.2);
            return;
        }
        // the punch lands: stop dead and wind back
        lai[1] = 1;
        sound(SoundID.Item14, npc.Center.X, npc.Center.Y, 0.7, -0.2, 0.4);
        for (let i = 0; i < 10; i++) dust(proj.Center.X, proj.Center.Y, i % 2 ? FIRE : LIHZ, Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4), 1.3);
    }

    // Only the outward flight (and the flail) hurts.
    Colliding(proj, myRect, targetRect) {
        if (this.mode(proj) !== FIST.Flail && proj.localAI.get_Item(1) >= 1) return false;
        return null;
    }

    OnKill(proj, timeLeft) { grabs.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            // the lihzahrd chain, link by link, from the stick's socket to the wrist
            const a = anchorOf(Main.player[proj.owner]), link = fxTexture('GolemLink');
            const dx = proj.Center.X - a.X, dy = proj.Center.Y - a.Y, d = Math.hypot(dx, dy) || 1, r = Math.atan2(dy, dx);
            if (link) {
                const step = link.Width - 1, n = Math.floor(d / step);
                for (let i = 0; i < n; i++) {
                    const k = (i * step) / d;
                    drawFX(link, a.X + dx * k, a.Y + dy * k, lightColor, r, 0, link.Height / 2, 1, 1, i % 2 === 1);
                }
            }
            const mode = this.mode(proj), hot = mode === FIST.Grapple && proj.localAI.get_Item(1) === 1;
            drawGlow(proj.Center.X, proj.Center.Y, hot ? 24 : 16, glow(255, 140, 30, hot ? 0.5 : 0.25));
            const scale = mode === FIST.Flail ? 1.3 : 1;
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - sx, proj.Center.Y - sy), Rectangle.new(0, 0, tex.Width, tex.Height),
                lightColor, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), scale, Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
