import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const LIFE = 600, SHATTER = 24;

// ---- one floating mirror per player ----
const mirrors = new Map(); // player -> projectile index
const targets = new Map(); // proj -> { X, Y } where it is gliding to
export function mirrorOf(player) {
    const i = mirrors.get(player.whoAmI);
    if (i === undefined) return null;
    const p = Main.projectile[i];
    if (!p || !p.active || p.type !== ModProjectile.getTypeByName('LookingGlass') || p.owner !== player.whoAmI || Math.round(p.ai.get_Item(1)) === 1) return null;
    return p;
}
// Places (or moves) the mirror. source = any projectile of the owner.
export function placeMirror(source, player, x, y) {
    const m = mirrorOf(player);
    if (m) { m.Center = Vector2.new(x, y); targets.delete(m.whoAmI); new ProjAI(m, true)[0] = 1; m.timeLeft = LIFE; return m; }
    if (source.owner !== Main.myPlayer) return null;
    try {
        const i = NewProjectile(source.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(0, 0),
            ModProjectile.getTypeByName('LookingGlass'), 0, 0, source.owner, 0, 0, 0, null);
        mirrors.set(player.whoAmI, i);
        return Main.projectile[i];
    } catch (e) { return null; }
}
export function glideMirror(player, x, y) { const m = mirrorOf(player); if (m) targets.set(m.whoAmI, { X: x, Y: y }); }
export function shatterMirror(player) {
    const m = mirrorOf(player);
    if (!m) return;
    new ProjAI(m)[1] = 1;
    new ProjAI(m, true)[0] = 0;
    m.timeLeft = SHATTER;
}

// Looking-Glass Stick mirror: a floating pane that reflects the staff's attacks across itself.
// ai1 = 0 standing, 1 shattering.
export class LookingGlass extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = 26;
        this.Projectile.height = 56;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        if (!player.active || player.dead) { proj.Kill(); return; }
        const shattering = Math.round(ai[1]) === 1;
        const tg = targets.get(proj.whoAmI);
        if (tg && !shattering) {
            const x = proj.Center.X + (tg.X - proj.Center.X) * 0.12, y = proj.Center.Y + (tg.Y - proj.Center.Y) * 0.12;
            proj.Center = Vector2.new(x, y);
        }
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 1 && Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item29, proj.Center.X, proj.Center.Y, 1, 0.6, 0.5);
            for (let i = 0; i < 10; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X, proj.Center.Y + Rand.NextFloat(-28, 28)), i % 2 ? 254 : 242, Vector2.new(Rand.NextFloat(-2, 2), 0), 0, Color.White, 1);
                d.noGravity = true;
            }
        }
        if (shattering && lai[0] === 1 && Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, -0.1, 1);
            for (let i = 0; i < 24; i++) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X + Rand.NextFloat(-12, 12), proj.Center.Y + Rand.NextFloat(-28, 28)),
                    i % 3 === 0 ? 242 : 254, Vector2.new(Rand.NextFloat(-5, 5), Rand.NextFloat(-5, 2)), 0, Color.White, 1.3);
                d.noGravity = i % 2 === 0;
            }
        }
        if (!shattering && proj.timeLeft === 1 && Main.netMode !== 2) Effects.PlaySound(SoundID.Item27, proj.Center.X, proj.Center.Y, 1, 0.5, 0.4);
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.35, 0.4, 0.6);
    }

    OnKill(proj) { targets.delete(proj.whoAmI); }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), age = new ProjAI(proj, true)[0];
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const ray = fxTexture('Ray');
            const x = proj.Center.X, y = proj.Center.Y + Math.sin(Number(Main.GameUpdateCount) * 0.05) * 2;
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const shattering = Math.round(ai[1]) === 1;
            const appear = Math.min(1, age / 10);
            if (!shattering) {
                // the reflection plane: a faint vertical line of light through the mirror
                if (ray) {
                    const k = 0.18 * appear;
                    drawFX(ray, x, y - 360, glow(170, 190, 255, k), Math.PI / 2, 0, ray.Height / 2, 720 / ray.Width, 0.06);
                }
                const fade = proj.timeLeft < 60 ? proj.timeLeft / 60 : 1;
                const flick = proj.timeLeft < 60 && (proj.timeLeft % 8) < 3 ? 0.5 : 1;
                const c = Color.Multiply(Color.White, appear * fade * flick);
                EntitySpriteDraw(tex, Vector2.new(x - sx, y - sy), Rectangle.new(0, 0, tex.Width, tex.Height), c, 0,
                    Vector2.new(tex.Width / 2, tex.Height / 2), appear, Effects.SpriteEffects.None, 0);
                // a shine sweeps across the glass now and then
                const sweep = (age % 120) / 30;
                if (ray && sweep < 1) drawFX(ray, x - 8 + sweep * 16, y - 20 + sweep * 30, glow(255, 255, 255, 0.5 * Math.sin(Math.PI * sweep)), -Math.PI / 3, ray.Width / 2, ray.Height / 2, 22 / ray.Width, 0.15);
                drawGlow(x, y, 26, glow(150, 170, 255, 0.15 * appear));
            } else {
                // shards fly apart from the frame
                const u = age / SHATTER, k = 1 - u;
                for (let i = 0; i < 7; i++) {
                    const a = i / 7 * Math.PI * 2 + 0.4, r = 4 + 40 * u;
                    const w = Math.round(6 + (i % 3) * 3);
                    EntitySpriteDraw(tex, Vector2.new(x + Math.cos(a) * r - sx, y + Math.sin(a) * r * 1.5 + u * u * 30 - sy),
                        Rectangle.new(5 + (i * 3) % 12, 8 + (i * 7) % 36, w, w), Color.Multiply(Color.White, k), a * 3 + u * 6,
                        Vector2.new(w / 2, w / 2), 1, Effects.SpriteEffects.None, 0);
                }
                drawGlow(x, y, 40 * k, glow(200, 210, 255, 0.5 * k));
            }
        } catch (e) { }
        return false;
    }
}
