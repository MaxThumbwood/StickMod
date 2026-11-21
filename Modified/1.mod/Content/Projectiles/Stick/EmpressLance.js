import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { prismColor } from './EmpressStickProjectile.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const RADIUS = 150;
const MODES = [
    { wait: 16, dash: 14, speed: 26 },   // 0 summoned beside enemy ai0, dashes through it
    { wait: 6, dash: 22, speed: 22 },    // 1 bursts outward from its spawn point at angle ai0
    { wait: 5, dash: 22, speed: 28 },    // 2 launched from its spawn point (a wing slot) at enemy ai0 (-1: along its velocity)
];
const setup = new Map(); // proj -> { a } dash angle

// Prismatic Stick ethereal lance. ai1 = mode (see MODES), ai2 = hue.
// Telegraphs (harmless, a faint line) for `wait` ticks, then dashes and pierces everything.
export class EmpressLance extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 14;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    mode(proj) { return MODES[Math.round(proj.ai.get_Item(1))] ?? MODES[0]; }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], m = this.mode(proj), radial = Math.round(ai[1]) === 1;
        let s = setup.get(proj.whoAmI);
        if (!s) {
            if (radial) s = { a: ai[0] };
            else if (Math.round(ai[1]) === 2) s = { a: Math.atan2(proj.velocity.Y, proj.velocity.X) };
            else {
                const a = Rand.NextFloat(0, Math.PI * 2);
                const cx = proj.Center.X, cy = proj.Center.Y;
                proj.position = Vector2.new(cx + Math.cos(a) * RADIUS - proj.width / 2, cy + Math.sin(a) * RADIUS - proj.height / 2);
                s = { a: a + Math.PI };
            }
            setup.set(proj.whoAmI, s);
            proj.timeLeft = m.wait + m.dash;
        }
        if (age <= m.wait) {
            proj.friendly = false;
            proj.velocity = Vector2.new(0, 0);
            // keep aiming at the target while telegraphing
            const n = radial || ai[0] < 0 ? null : Main.npc[Math.round(ai[0])];
            if (n && n.active && n.life > 0) s.a = Math.atan2(n.Center.Y - proj.Center.Y, n.Center.X - proj.Center.X);
            if (age === m.wait) {
                Effects.PlaySound(SoundID.Item60, proj.Center.X, proj.Center.Y, 1, 0.5, 0.35);
                proj.velocity = Vector2.new(Math.cos(s.a) * m.speed, Math.sin(s.a) * m.speed);
                proj.friendly = true;
            }
        }
        proj.rotation = s.a;
        const c = prismColor(ai[2]);
        AddLight(proj.Center, c[0] / 300, c[1] / 300, c[2] / 300);
        if (Main.netMode !== 2 && age > m.wait && Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 267, Vector2.new(0, 0), 0, Color.new(c[0], c[1], c[2], 255), 1);
            d.noGravity = true;
        }
    }

    OnKill(proj) { setup.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value, ray = fxTexture('Ray');
            const m = this.mode(proj), age = proj.localAI.get_Item(0), c = prismColor(proj.ai.get_Item(2));
            const x = proj.Center.X, y = proj.Center.Y, r = proj.rotation;
            if (age <= m.wait) {
                const k = age / m.wait;
                if (ray) drawFX(ray, x, y, glow(c[0], c[1], c[2], 0.35 * k), r, 0, ray.Height / 2, (RADIUS * 1.6) / ray.Width, 0.1);
                drawFX(tex, x, y, glow(c[0], c[1], c[2], 0.5 * k), r, tex.Width / 2, tex.Height / 2, 0.6 + 0.4 * k, 0.6 + 0.4 * k);
                return false;
            }
            const fade = Math.min(1, proj.timeLeft / 6);
            if (ray) drawFX(ray, x, y, glow(c[0], c[1], c[2], 0.6 * fade), r + Math.PI, 0, ray.Height / 2, 70 / ray.Width, 0.6);
            drawFX(tex, x, y, glow(c[0], c[1], c[2], 0.95 * fade), r, tex.Width / 2, tex.Height / 2, 1.25, 1.4);
            drawFX(tex, x, y, glow(255, 255, 250, 0.8 * fade), r, tex.Width / 2, tex.Height / 2, 1, 0.6);
            drawGlow(x + Math.cos(r) * 24, y + Math.sin(r) * 24, 9, glow(255, 255, 255, 0.6 * fade));
        } catch (e) { return true; }
        return false;
    }
}
