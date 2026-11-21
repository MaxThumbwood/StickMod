import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 30, STEP = 34, NEXT = 4;

// Enchanted Coffer Stick "Crystal Vile": a crystal bursts out of thin air, then a moment later the
// next one appears STEP px further along ai1 (an angle) - ai0 more to go. Passes through walls.
export class VileCrystal extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 30;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 1) {
            lai[1] = ai[1] + Rand.NextFloat(-0.6, 0.6); // each crystal points a little differently
            lai[2] = Rand.NextFloat(0.8, 1.15);       // and has its own size
            if (Main.netMode !== 2) {
                Effects.PlaySound(SoundID.Item101, proj.Center.X, proj.Center.Y, 1, 0.2 + Rand.NextFloat(0, 0.3), 0.45);
                for (let i = 0; i < 6; i++) {
                    const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 254 : 242, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 3)), 0, Color.White, 1.2);
                    d.noGravity = true;
                }
            }
        }
        if (lai[0] > 12) proj.friendly = false; // only cuts while bursting out
        if (lai[0] === NEXT && ai[0] > 0 && proj.owner === Main.myPlayer) {
            const a = ai[1];
            try {
                NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(proj.Center.X + Math.cos(a) * STEP, proj.Center.Y + Math.sin(a) * STEP), Vector2.new(0, 0),
                    this.Type, proj.damage, proj.knockBack, proj.owner, ai[0] - 1, a, 0, null);
            } catch (e) { }
        }
        const k = Math.min(1, proj.timeLeft / 10);
        AddLight(proj.Center, 0.5 * k, 0.4 * k, 0.9 * k);
    }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const lai = new ProjAI(proj, true);
            const age = lai[0], grow = 1 - Math.pow(1 - Math.min(1, age / 5), 3), fade = Math.min(1, proj.timeLeft / 10);
            const s = grow * (lai[2] || 1), r = lai[1] + Math.PI / 2; // sprite points up
            const x = proj.Center.X, y = proj.Center.Y;
            drawGlow(x, y, 26 * s, glow(150, 110, 255, 0.35 * fade));
            drawFX(tex, x, y, glow(255, 130, 230, 0.5 * fade), r, tex.Width / 2, tex.Height * 0.85, s * 1.15, s * 1.15);
            drawFX(tex, x, y, Color.Multiply(Color.White, fade), r, tex.Width / 2, tex.Height * 0.85, s, s);
        } catch (e) { return true; }
        return false;
    }
}
