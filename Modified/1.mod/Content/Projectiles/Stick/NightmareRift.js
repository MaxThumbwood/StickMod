import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { NewProjectile } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];

export const MAX_RIFTS = 4;
const rifts = new Map();      // owner -> [projIndex...] oldest first
const detonateAt = new Map(); // owner -> tick the True Shade heavy swing called the collapse
const LIFE = 150;

// Open rifts of a player (cleans dead ones).
export function riftsOf(owner) {
    const list = (rifts.get(owner) ?? []).filter(i => {
        const p = Main.projectile[i];
        return p && p.active && p.type === ModProjectile.getTypeByName('NightmareRift') && p.owner === owner;
    });
    rifts.set(owner, list);
    return list;
}
// Heavy swing "Eclipse Rend": every open rift of this player collapses, one after another.
export function collapseRifts(owner) { detonateAt.set(owner, Number(Main.GameUpdateCount)); }

// True Shade Stick tear in the night. Hurts enemies inside it every 1/3s; collapses into a
// Shadowflame blast (2.5x its damage) when the heavy swing calls it. ai0 = size.
export class NightmareRift extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 70;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        proj.velocity = Vector2.new(0, 0);
        if (lai[0] === 0) {
            lai[0] = Number(Main.GameUpdateCount) + 1; // birth tick (+1 so it is never 0)
            lai[2] = Rand.NextFloat(0, Math.PI * 2); // slit angle
            const size = ai[0] > 0 ? ai[0] : 70, cx = proj.Center.X, cy = proj.Center.Y;
            proj.width = proj.height = size;
            proj.position = Vector2.new(cx - size / 2, cy - size / 2);
            const list = riftsOf(proj.owner);
            list.push(proj.whoAmI);
            while (list.length > MAX_RIFTS) {
                const old = Main.projectile[list.shift()];
                if (old && old.active) old.Kill();
            }
            rifts.set(proj.owner, list);
            if (Main.netMode !== 2) Effects.PlaySound(SoundID.Item103, cx, cy, 1, 0.3, 0.45);
        }
        lai[1] = lai[1] + 1;
        const k = Math.min(1, lai[1] / 8) * Math.min(1, proj.timeLeft / 20);
        AddLight(proj.Center, 0.35 * k, 0.7 * k, 0.45 * k);
        // collapse when called (staggered by its place in the list)
        const call = detonateAt.get(proj.owner);
        if (call !== undefined && call + 1 >= lai[0]) {
            const idx = Math.max(0, riftsOf(proj.owner).indexOf(proj.whoAmI));
            if (Number(Main.GameUpdateCount) - call >= idx * 5) { this.collapse(proj); return; }
        }
        if (Main.netMode !== 2 && Rand.Next(0, 3) === 0) {
            const a = Rand.NextFloat(0, Math.PI * 2), r = proj.width * 0.6;
            const x = proj.Center.X + Math.cos(a) * r, y = proj.Center.Y + Math.sin(a) * r;
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), Rand.Next(0, 2) ? 107 : 27,
                Vector2.new((proj.Center.X - x) / 10, (proj.Center.Y - y) / 10), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    collapse(proj) {
        if (proj.owner === Main.myPlayer) {
            try {
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                    ModProjectile.getTypeByName('MagmaBlast'), Math.round(proj.damage * 2.5), 7, proj.owner, proj.width * 1.8, 16, 0, null);
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                    ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, proj.width * 1.6, 1, 6, null);
                NewProjectile(proj.GetProjectileSource_FromThis(), proj.Center, Vector2.new(0, 0),
                    ModProjectile.getTypeByName('StickFlash'), 0, 0, proj.owner, proj.width, 2, 6, null);
            } catch (e) { }
        }
        if (Main.netMode !== 2) {
            Effects.PlaySound(SoundID.Item14, proj.Center.X, proj.Center.Y, 1, -0.4, 0.8);
            for (let i = 0; i < 6; i++) sparkle(proj.Center.X, proj.Center.Y, Color.new(i % 2 ? 120 : 190, i % 2 ? 255 : 90, i % 2 ? 160 : 255, 0), 1.6, Math.cos(i) * 3, Math.sin(i) * 3, 30);
        }
        proj.Kill();
    }

    OnHitNPC(proj, npc) {
        try { npc.AddBuff(Terraria.ID.BuffID.ShadowFlame, 120, false); } catch (e) { }
    }

    OnKill(proj) {
        if (Main.netMode === 2) return;
        for (let i = 0; i < 10; i++) {
            const a = i / 10 * Math.PI * 2;
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 107 : 27, Vector2.new(Math.cos(a) * 2.5, Math.sin(a) * 2.5), 0, Color.White, 1.2);
            d.noGravity = true;
        }
    }

    PreDraw(proj, lightColor) {
        try {
            const swirl = fxTexture('Swirl'), ray = fxTexture('Ray');
            const lai = new ProjAI(proj, true);
            const age = lai[1], k = Math.min(1, age / 8) * Math.min(1, proj.timeLeft / 20);
            const x = proj.Center.X, y = proj.Center.Y, size = proj.width;
            const open = 1 - Math.pow(1 - Math.min(1, age / 10), 3);
            if (swirl) {
                const s = size * 1.3 / swirl.Width * open;
                drawFX(swirl, x, y, glow(110, 40, 200, 0.75 * k), age * 0.08, swirl.Width / 2, swirl.Height / 2, s, s);
                drawFX(swirl, x, y, glow(80, 230, 130, 0.5 * k), -age * 0.11, swirl.Width / 2, swirl.Height / 2, s * 0.75, s * 0.75);
            }
            if (ray) {
                // the slit itself: a bright tear across the rift
                const a = lai[2], len = size * 1.1 * open;
                const sx = len / ray.Width;
                drawFX(ray, x - Math.cos(a) * len / 2, y - Math.sin(a) * len / 2, glow(140, 255, 170, 0.9 * k), a, 0, ray.Height / 2, sx, 0.5);
                drawFX(ray, x - Math.cos(a) * len / 2, y - Math.sin(a) * len / 2, glow(255, 255, 255, 0.8 * k), a, 0, ray.Height / 2, sx, 0.18);
            }
            drawGlow(x, y, size * 0.35, glow(60, 20, 110, 0.5 * k));
        } catch (e) { }
        return false;
    }
}
