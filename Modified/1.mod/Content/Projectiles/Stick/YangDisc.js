import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const OUT = 20;
const trails = new Map();

// Yang Disc: spinning disc of light. Flies out for OUT ticks, then returns to its owner. Pierces everything.
export class YangDisc extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 22;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 120;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 15;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }
    OnKill(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const t = lai[0], player = Main.player[proj.owner];
        let vx = proj.velocity.X, vy = proj.velocity.Y;
        if (t < OUT) { vx *= 0.95; vy *= 0.95; }
        else {
            const dx = player.Center.X - proj.Center.X, dy = player.Center.Y - proj.Center.Y, d = Math.hypot(dx, dy) || 1;
            const sp = Math.min(18, 8 + (t - OUT) * 0.4);
            vx += (dx / d * sp - vx) * 0.2; vy += (dy / d * sp - vy) * 0.2;
            if (d < 24) { proj.Kill(); return; }
        }
        proj.velocity = Vector2.new(vx, vy);
        proj.rotation += 0.45;
        if (t % 8 === 0) Effects.PlaySound(SoundID.Item7, proj.Center.X, proj.Center.Y, 1, 0.6, 0.3);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y });
        if (tr.length > 8) tr.shift();
        AddLight(proj.Center, 0.9, 0.8, 0.5);
        if (Rand.Next(0, 3) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 228, Vector2.new(0, 0), 0, Color.White, 0.9);
            d.noGravity = true;
        }
    }

    OnHitNPC(proj, npc) {
        for (let i = 0; i < 5; i++) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, 63, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    PreDraw(proj) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i++) {
                const k = (i + 1) / tr.length;
                drawFX(tex, tr[i].X, tr[i].Y, glow(255, 220, 120, 0.3 * k), proj.rotation - (tr.length - i) * 0.45, tex.Width / 2, tex.Height / 2, 1, 1);
            }
            drawGlow(proj.Center.X, proj.Center.Y, 22, glow(255, 220, 120, 0.5));
            EntitySpriteDraw(tex, Vector2.new(proj.Center.X - Main.screenPosition.X, proj.Center.Y - Main.screenPosition.Y),
                Modules.Rectangle.new(0, 0, tex.Width, tex.Height), Color.White, proj.rotation, Vector2.new(tex.Width / 2, tex.Height / 2), 1, Modules.Effects.SpriteEffects.None, 0);
        } catch (e) { return true; }
        return false;
    }
}
