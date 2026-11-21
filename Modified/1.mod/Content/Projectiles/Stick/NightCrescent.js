import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, glow, drawFlare, sparkle } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { DustID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

const trails = new Map(); // whoAmI -> [{X, Y, r}]

// Night's Edge Stick energy wave. ai0 = size, ai1 = 0 crescent / 1 giant (passes through walls,
// pierces everything) / 2 lance (thin, fast, pierces 5). Gives Shadowflame.
export class NightCrescent extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 24;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = 3;
        this.Projectile.timeLeft = 50;
        this.Projectile.extraUpdates = 1;
        this.Projectile.tileCollide = true;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = -1;
    }

    OnSpawn(proj) { trails.delete(proj.whoAmI); }

    AI(proj) {
        const ai = new ProjAI(proj);
        const lai = new ProjAI(proj, true);
        const size = ai[0] > 0 ? ai[0] : 1, mode = ai[1];
        if (lai[0] === 0) {
            lai[0] = 1;
            trails.set(proj.whoAmI, []);
            const s = Math.round((mode === 2 ? 18 : 24) * size);
            const cx = proj.Center.X, cy = proj.Center.Y;
            proj.width = proj.height = s;
            proj.position = Vector2.new(cx - s / 2, cy - s / 2);
            proj.scale = size;
            if (mode === 1) { proj.penetrate = -1; proj.tileCollide = false; proj.timeLeft = 70; }
            if (mode === 2) { proj.penetrate = 5; proj.timeLeft = 34; }
        }
        lai[1] = lai[1] + 1;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        if (proj.timeLeft < 14) proj.alpha = Math.min(255, proj.alpha + 18);
        let tr = trails.get(proj.whoAmI);
        if (!tr) { tr = []; trails.set(proj.whoAmI, tr); }
        tr.push({ X: proj.Center.X, Y: proj.Center.Y, r: proj.rotation });
        if (tr.length > 10) tr.shift();

        AddLight(proj.Center, 0.4 * size, 0.1 * size, 0.6 * size);
        const fx = Main.netMode !== 2;
        if (fx && lai[1] % 2 === 0) {
            const off = Rand.NextFloat(-14, 14) * size;
            const x = proj.Center.X - Math.sin(proj.rotation) * off, y = proj.Center.Y + Math.cos(proj.rotation) * off;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), Rand.Next(0, 3) === 0 ? DustID.CursedTorch : DustID.Shadowflame,
                Vector2.new(proj.velocity.X * 0.2, proj.velocity.Y * 0.2), 0, Color.White, 1.1 * Math.min(1.6, size));
            d.noGravity = true;
        }
        if (fx && lai[1] % 9 === 0) sparkle(proj.Center.X, proj.Center.Y, Color.new(170, 90, 255, 0), 0.8 * Math.min(1.5, size), proj.velocity.X * 0.1, proj.velocity.Y * 0.1, 22);
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(BuffID.ShadowFlame, 180, false); } catch (e) { }
        sparkle(npc.Center.X, npc.Center.Y, Color.new(150, 255, 170, 0), 1.2, 0, 0, 25);
    }

    OnKill(proj, timeLeft) {
        trails.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        const size = new ProjAI(proj)[0] || 1;
        const n = Math.round(10 * Math.min(2, size));
        for (let i = 0; i < n; i++) {
            const a = Rand.NextFloat(0, Math.PI * 2), s = Rand.NextFloat(1, 3.5) * Math.min(1.6, size);
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 3 === 0 ? DustID.CursedTorch : DustID.Shadowflame,
                Vector2.new(Math.cos(a) * s, Math.sin(a) * s), 0, Color.White, 1.3);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const mode = new ProjAI(proj)[1];
            const age = new ProjAI(proj, true)[1];
            const ox = texture.Width / 2, oy = texture.Height / 2;
            const fade = ((255 - proj.alpha) / 255) * Math.min(1, age / 4);
            const pulse = 1 + 0.06 * Math.sin(age * 0.5);
            const sx = proj.scale * (mode === 2 ? 1.9 : 1) * pulse;
            const sy = proj.scale * (mode === 2 ? 0.42 : 1) * pulse;
            // afterimages from the real path
            const tr = trails.get(proj.whoAmI) ?? [];
            for (let i = 0; i < tr.length - 1; i += 1) {
                const p = tr[i], k = (i + 1) / tr.length;
                drawFX(texture, p.X, p.Y, glow(90, 30, 170, 0.45 * k * fade), p.r, ox, oy, sx * (0.7 + 0.3 * k), sy * (0.7 + 0.3 * k));
            }
            const x = proj.Center.X, y = proj.Center.Y, r = proj.rotation;
            drawFX(texture, x, y, glow(110, 40, 210, fade), r, ox, oy, sx * 1.15, sy * 1.2);  // dark purple body
            drawFX(texture, x, y, glow(90, 220, 140, 0.55 * fade), r, ox, oy, sx * 0.95, sy * 0.95); // cursed green
            drawFX(texture, x, y, glow(235, 220, 255, 0.85 * fade), r, ox - 3, oy, sx * 0.7, sy * 0.75); // hot core
            // flare at the leading edge
            const lead = 16 * proj.scale * (mode === 2 ? 1.9 : 1);
            drawFlare(x + Math.cos(r) * lead, y + Math.sin(r) * lead, 0.6 * Math.min(1.8, proj.scale) * pulse, glow(230, 200, 255, 0.7 * fade), r);
            return false;
        } catch (e) {
            return true;
        }
    }
}
