import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { solidAt } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const Mode = { Fly: 0, Npc: 1, Wall: 2, Back: 3 };
const RANGE = 420, PULL_SPEED = 15, PULL_TICKS = 30;

// Fleshmaw Coffer Stick "Tendon Hook": a barbed tendon thrown at the cursor. It latches onto the first
// enemy (Ichor) or wall it touches and yanks its owner there. ai1 = mode, ai2 = latched NPC.
export class TendonHook extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 14;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 120;
        this.Projectile.tileCollide = false; // manual check, so it can latch instead of dying
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        const mode = Math.round(ai[1]);
        const dx = proj.Center.X - player.Center.X, dy = proj.Center.Y - player.Center.Y, dist = Math.hypot(dx, dy) || 1;
        if (mode === Mode.Fly) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            if (dist > RANGE) { ai[1] = Mode.Back; return; }
            const v = proj.velocity;
            if (solidAt(proj.position.X + v.X, proj.position.Y + v.Y, proj.width, proj.height)) {
                proj.position = Vector2.new(proj.position.X + v.X * 0.5, proj.position.Y + v.Y * 0.5);
                this.latch(proj, Mode.Wall);
            }
            return;
        }
        if (mode === Mode.Back) {
            proj.friendly = false;
            proj.velocity = Vector2.new(-dx / dist * 18, -dy / dist * 18);
            if (dist < 24) proj.Kill();
            return;
        }
        // latched: hold on, pull the owner in
        if (mode === Mode.Npc) {
            const npc = Main.npc[Math.round(ai[2])];
            if (!npc || !npc.active || npc.life <= 0) { ai[1] = Mode.Back; return; }
            proj.position = Vector2.new(npc.Center.X - proj.width / 2, npc.Center.Y - proj.height / 2);
        }
        proj.velocity = Vector2.new(0, 0);
        lai[0] = lai[0] + 1;
        if (proj.owner === Main.myPlayer) {
            const stop = mode === Mode.Npc ? 56 : 30;
            if (dist > stop && lai[0] < PULL_TICKS) {
                player.velocity = Vector2.new(dx / dist * PULL_SPEED, dy / dist * PULL_SPEED);
                try { player.fallStart = Math.floor(player.position.Y / 16); } catch (e) { }
            } else {
                // arrive with a little hop so you don't faceplant into the enemy
                player.velocity = Vector2.new(player.velocity.X * 0.3, Math.min(player.velocity.Y, -3 * player.gravDir));
                player.immune = true;
                player.immuneTime = Math.max(player.immuneTime, 12);
                ai[1] = Mode.Back;
            }
        }
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 5, Vector2.new(Rand.NextFloat(-1, 1), Rand.NextFloat(-1, 1)), 0, Color.White, 1);
            d.noGravity = false;
        }
    }

    latch(proj, mode, npc = null) {
        const ai = new ProjAI(proj);
        ai[1] = mode;
        if (npc) ai[2] = npc.whoAmI;
        proj.friendly = false;
        proj.velocity = Vector2.new(0, 0);
        if (Main.netMode !== 2) Effects.PlaySound(mode === Mode.Npc ? SoundID.NPCHit18 : SoundID.Item52, proj.Center.X, proj.Center.Y, 1, 0, 0.7);
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.Ichor, 300, false); } catch (e) { }
        if (Math.round(proj.ai.get_Item(1)) === Mode.Fly) this.latch(proj, Mode.Npc, npc);
    }

    PreDraw(proj, lightColor) {
        try {
            const player = Main.player[proj.owner];
            const ray = fxTexture('Ray');
            const sx = player.MountedCenter.X, sy = player.MountedCenter.Y, ex = proj.Center.X, ey = proj.Center.Y;
            const len = Math.hypot(ex - sx, ey - sy), a = Math.atan2(ey - sy, ex - sx);
            if (ray && len > 4) {
                // the tendon: a dark red cord with a lighter core, slightly wavy
                const n = Math.max(2, Math.ceil(len / 24));
                let px = sx, py = sy;
                for (let i = 1; i <= n; i++) {
                    const u = i / n, wob = Math.sin(u * Math.PI * 3 + Number(Main.GameUpdateCount) * 0.3) * 3 * (1 - u) * u * 4;
                    const x = sx + (ex - sx) * u - Math.sin(a) * wob, y = sy + (ey - sy) * u + Math.cos(a) * wob;
                    const l = Math.hypot(x - px, y - py), r = Math.atan2(y - py, x - px);
                    drawFX(ray, px, py, Color.new(150, 30, 35, 255), r, 0, ray.Height / 2, l / ray.Width * 1.1, 0.35);
                    drawFX(ray, px, py, glow(200, 30, 40, 0.5), r, 0, ray.Height / 2, l / ray.Width * 1.1, 0.15);
                    px = x; py = y;
                }
            }
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            EntitySpriteDraw(tex, Vector2.new(ex - Main.screenPosition.X, ey - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                lightColor, a + Math.PI / 4, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
            drawGlow(ex, ey, 6, glow(255, 200, 40, 0.3));
        } catch (e) { return true; }
        return false;
    }
}
