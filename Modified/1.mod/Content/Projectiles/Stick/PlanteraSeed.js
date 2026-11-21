import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const SPROUT = 45;

// Thornbloom Staff seed. ai1 = mode:
//   0 seed  - sticks to enemy ai0 for 0.75s, then sprouts into 3 thorns that burst through it (harmless itself)
//   1 thorn - a fast thorn dart (pierces 2, poisons)
export class PlanteraSeed extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 10;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 2;
        this.Projectile.timeLeft = 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        if (Math.round(ai[1]) === 1) {
            proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
            if (age === 1) proj.timeLeft = 30;
            if (proj.timeLeft < 8) proj.alpha = Math.min(255, proj.alpha + 30);
            if (Rand.Next(0, 3) === 0) this.dust(proj.Center, 40, 0, 0, 0.8);
            return;
        }
        // seed: ride the host
        proj.friendly = false;
        proj.timeLeft = Math.max(proj.timeLeft, 5);
        const n = Main.npc[Math.round(ai[0])];
        if (!n || !n.active || n.life <= 0) { proj.Kill(); return; }
        proj.position = Vector2.new(n.Center.X - proj.width / 2, n.Center.Y - proj.height / 2 - n.height * 0.15);
        proj.velocity = Vector2.new(0, 0);
        proj.rotation = Math.sin(age * 0.4) * 0.3 * (age / SPROUT);
        AddLight(proj.Center, 0.4, 0.15, 0.3);
        if (age % 6 === 0) this.dust(proj.Center, 166, Rand.NextFloat(-1, 1), -1, 0.9);
        if (age >= SPROUT) {
            Effects.PlaySound(SoundID.Item17, proj.Center.X, proj.Center.Y, 1, 0.3, 0.6);
            if (proj.owner === Main.myPlayer) {
                const a0 = Rand.NextFloat(0, Math.PI * 2);
                for (let i = 0; i < 3; i++) {
                    const a = a0 + i * Math.PI * 2 / 3;
                    NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(Math.cos(a) * 11, Math.sin(a) * 11),
                        this.Type, proj.damage, 2, proj.owner, 0, 1, 0, null);
                }
            }
            proj.Kill();
        }
    }

    OnHitNPC(proj, npc) { try { npc.AddBuff(BuffID.Poisoned, 240, false); } catch (e) { } }

    OnKill(proj) {
        if (Main.netMode === 2) return;
        for (let i = 0; i < 5; i++) this.dust(proj.Center, i % 2 ? 166 : 40, Rand.NextFloat(-2.5, 2.5), Rand.NextFloat(-2.5, 2.5), 1);
    }

    dust(pos, type, vx, vy, scale) {
        const d = Terraria.Dust.NewDustPerfect(pos, type, Vector2.new(vx, vy), 0, Color.White, scale);
        d.noGravity = true;
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const thorn = Math.round(proj.ai.get_Item(1)) === 1, fade = (255 - proj.alpha) / 255;
            const age = proj.localAI.get_Item(0);
            if (!thorn) drawGlow(proj.Center.X, proj.Center.Y, 8 + 6 * age / SPROUT, glow(255, 80, 160, 0.3 + 0.4 * age / SPROUT));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y), Rectangle.new(0, 0, tex.Width, tex.Height),
                Color.Multiply(thorn ? lightColor : Color.White, fade), proj.rotation + (thorn ? 0 : -Math.PI / 2), Vector2.new(tex.Width / 2, tex.Height / 2), thorn ? 1 : 0.8 + 0.4 * age / SPROUT,
                Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
