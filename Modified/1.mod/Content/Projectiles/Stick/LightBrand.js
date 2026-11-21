import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];

// ---- Light Brands (True Caliburn): golden needles of light driven into enemies by Dawn stance ----
export const MAX_BRANDS = 5;
const BRAND_LIFE = 480;
const brands = new Map();   // npc -> { list: [{ a, off }], last, holder, rips: [{ a, off, t, to }] }

export function brandCount(npc) {
    const b = brands.get(npc.whoAmI);
    if (!b) return 0;
    if (Number(Main.GameUpdateCount) - b.last > BRAND_LIFE) { b.list.length = 0; }
    return b.list.length;
}
export function brandedNPCs() {
    const out = [];
    for (const [i] of brands) { const n = Main.npc[i]; if (n && n.active && brandCount(n) > 0) out.push(n); }
    return out;
}
// Drives a brand in along `angle` (the stab direction). source = any projectile of the owner.
export function addBrand(source, npc, angle) {
    let b = brands.get(npc.whoAmI);
    if (!b) { b = { list: [], last: 0, holder: -1, rips: [] }; brands.set(npc.whoAmI, b); }
    if (b.list.length >= MAX_BRANDS) b.list.shift();
    b.list.push({ a: angle + Rand.NextFloat(-0.25, 0.25), off: Rand.NextFloat(-0.35, 0.35) });
    b.last = Number(Main.GameUpdateCount);
    const h = b.holder >= 0 ? Main.projectile[b.holder] : null;
    if ((!h || !h.active || h.type !== ModProjectile.getTypeByName('LightBrand')) && source.owner === Main.myPlayer) {
        try {
            b.holder = NewProjectile(source.GetProjectileSource_FromThis(), npc.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('LightBrand'), 0, 0, source.owner, npc.whoAmI, 0, 0, null);
        } catch (e) { }
    }
    return b.list.length;
}
// Pulls every brand out (they fly to `to`). Returns how many there were.
export function ripBrands(npc, to) {
    const b = brands.get(npc.whoAmI);
    const n = brandCount(npc);
    if (!b || n === 0) return 0;
    const now = Number(Main.GameUpdateCount);
    for (const br of b.list) b.rips.push({ a: br.a, off: br.off, t: now, to: to ? { X: to.X, Y: to.Y } : null });
    b.list.length = 0;
    return n;
}

// Holder projectile: draws the brands stuck in NPC ai0 (and the ones being ripped out).
export class LightBrand extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = BRAND_LIFE + 60;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const idx = Math.round(new ProjAI(proj)[0]);
        const npc = Main.npc[idx], b = brands.get(idx);
        const now = Number(Main.GameUpdateCount);
        if (b) b.rips = b.rips.filter(r => now - r.t < 14);
        if (!npc || !npc.active || !b || (brandCount(npc) === 0 && b.rips.length === 0)) {
            if (b && (!npc || !npc.active)) brands.delete(idx);
            proj.Kill();
            return;
        }
        proj.timeLeft = 30;
        proj.Center = npc.Center;
        proj.velocity = Vector2.new(0, 0);
        const n = b.list.length;
        if (n > 0 && Main.netMode !== 2 && Rand.Next(0, 12 - n) === 0) {
            const d = Terraria.Dust.NewDustPerfect(npc.Center, 228, Vector2.new(Rand.NextFloat(-1, 1), Rand.NextFloat(-1.5, 0)), 0, Color.White, 0.8);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const idx = Math.round(new ProjAI(proj)[0]);
            const npc = Main.npc[idx], b = brands.get(idx);
            if (!npc || !b) return false;
            const tex = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            const now = Number(Main.GameUpdateCount), sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const R = Math.max(npc.width, npc.height) * 0.35 + 4;
            const draw = (x, y, rot, k) => {
                EntitySpriteDraw(tex, Vector2.new(x - sx, y - sy), Rectangle.new(0, 0, tex.Width, tex.Height), Color.new(255, 245, 210, 0),
                    rot, Vector2.new(tex.Width / 2, 2), k, Effects.SpriteEffects.None, 0);
                drawGlow(x - Math.cos(rot - Math.PI / 2) * 10 * k, y - Math.sin(rot - Math.PI / 2) * 10 * k, 6 * k, glow(255, 200, 80, 0.5));
            };
            for (const br of b.list) {
                // stuck in: the point is inside the enemy, the tail sticks out against the stab direction
                const px = npc.Center.X - Math.cos(br.a) * R * 0.4 + Math.cos(br.a + Math.PI / 2) * br.off * R;
                const py = npc.Center.Y - Math.sin(br.a) * R * 0.4 + Math.sin(br.a + Math.PI / 2) * br.off * R;
                draw(px, py, br.a + Math.PI / 2 + Math.PI, 0.9 + 0.1 * Math.sin(now * 0.2 + br.off * 9));
            }
            for (const r of b.rips) {
                const u = (now - r.t) / 14;
                const x0 = npc.Center.X, y0 = npc.Center.Y, to = r.to ?? { X: x0 - Math.cos(r.a) * 80, Y: y0 - Math.sin(r.a) * 80 };
                const x = x0 + (to.X - x0) * u * u, y = y0 + (to.Y - y0) * u * u;
                const rot = Math.atan2(to.Y - y0, to.X - x0) + Math.PI / 2;
                draw(x, y, rot, 1 - u * 0.6);
            }
        } catch (e) { }
        return false;
    }
}
