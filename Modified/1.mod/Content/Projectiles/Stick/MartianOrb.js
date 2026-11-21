import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { nearestTo } from './../../Sticks/StickTarget.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const ZAP_EVERY = 15, ZAP_RANGE = 230;

// Saucer Conduit "Electrosphere": a slow crackling sphere (harmless itself) that fires a lightning arc
// at the nearest enemy every 1/4s for 2.5s.
export class MartianOrb extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 24;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0];
        proj.velocity = Vector2.new(proj.velocity.X * 0.95, proj.velocity.Y * 0.95);
        proj.rotation += 0.1;
        AddLight(proj.Center, 0.3, 0.8, 1.0);
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Math.cos(a) * 14, proj.Center.Y + Math.sin(a) * 14), 226, Vector2.new(0, 0), 0, Color.White, 0.7);
            d.noGravity = true;
        }
        if (age % ZAP_EVERY !== 0 || proj.owner !== Main.myPlayer) return;
        const n = nearestTo(proj.Center.X, proj.Center.Y, ZAP_RANGE);
        if (!n) return;
        Effects.PlaySound(SoundID.Item94, proj.Center.X, proj.Center.Y, 1, 0.5, 0.3);
        NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0), ModProjectile.getTypeByName('MartianArc'),
            proj.damage, 1, proj.owner, n.whoAmI, 0, Rand.Next(1, 1000000), null);
    }

    PreDraw(proj, lightColor) {
        try {
            const age = proj.localAI.get_Item(0), fade = Math.min(1, proj.timeLeft / 15) * Math.min(1, age / 6);
            const pulse = 0.85 + 0.15 * Math.abs(Math.sin(age * 0.7));
            drawGlow(proj.Center.X, proj.Center.Y, 22 * pulse, glow(60, 190, 255, 0.5 * fade));
            drawGlow(proj.Center.X, proj.Center.Y, 9 * pulse, glow(220, 255, 255, 0.9 * fade));
            const ring = fxTexture('Ring');
            if (ring) drawFX(ring, proj.Center.X, proj.Center.Y, glow(110, 230, 255, 0.5 * fade), proj.rotation, ring.Width / 2, ring.Height / 2, 0.22 * pulse, 0.22 * pulse);
        } catch (e) { return true; }
        return false;
    }
}
