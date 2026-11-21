import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { solidAt } from './../../Sticks/StickPhysics.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const PATCH_LIFE = 120;

// Gnashing Coffer Stick "Gorge": cursed bile. ai1 = 0 glob (arcs and falls) / 1 patch - when a glob
// lands it spreads into a burning cursed puddle for 2s that hurts enemies standing in it.
export class CursedBile extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 12;
        this.Projectile.friendly = true;
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 150;
        this.Projectile.tileCollide = false; // manual floor check (see land)
        this.Projectile.ignoreWater = false;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 20;
    }

    isPatch(proj) { return Math.round(proj.ai.get_Item(1)) === 1; }

    AI(proj) {
        const lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        if (this.isPatch(proj)) {
            proj.velocity = Vector2.new(0, 0);
            const k = Math.min(1, proj.timeLeft / 30);
            AddLight(proj.Center, 0.35 * k, 0.8 * k, 0.1 * k);
            if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
                const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.position.X + Rand.NextFloat(0, proj.width), proj.position.Y + proj.height - 4),
                    75, Vector2.new(Rand.NextFloat(-0.4, 0.4), Rand.NextFloat(-2.2, -0.8)), 0, Color.White, Rand.NextFloat(1, 1.6));
                d.noGravity = true;
            }
            return;
        }
        proj.velocity = Vector2.new(proj.velocity.X * 0.995, Math.min(14, proj.velocity.Y + 0.28));
        if (this.land(proj)) return;
        proj.rotation = Math.atan2(proj.velocity.Y, proj.velocity.X);
        AddLight(proj.Center, 0.3, 0.7, 0.1);
        if (Main.netMode !== 2 && Rand.Next(0, 2) === 0) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, Rand.Next(0, 3) === 0 ? 14 : 75, Vector2.new(proj.velocity.X * 0.1, proj.velocity.Y * 0.1), 0, Color.White, 1.1);
            d.noGravity = true;
        }
    }

    // Manual tile check: falling onto a floor spreads a puddle; hitting a wall or ceiling just drops it.
    land(proj) {
        const v = proj.velocity, w = proj.width, h = proj.height;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(v.X), Math.abs(v.Y)) / 4));
        for (let i = 1; i <= steps; i++) {
            const x = proj.position.X + v.X * i / steps, y = proj.position.Y + v.Y * i / steps;
            if (!solidAt(x, y, w, h)) continue;
            const px = proj.position.X + v.X * (i - 1) / steps, py = proj.position.Y + v.Y * (i - 1) / steps;
            if (v.Y > 0 && solidAt(px, py + 4, w, h)) { this.spread(proj, px + w / 2, py + h); return true; }
            proj.position = Vector2.new(px, py);
            proj.velocity = Vector2.new(0, Math.max(0, v.Y));
            return false;
        }
        return false;
    }

    spread(proj, cx, bottom) {
        const ai = new ProjAI(proj);
        ai[1] = 1;
        proj.width = 56; proj.height = 18;
        proj.position = Vector2.new(cx - 28, bottom - 18);
        proj.velocity = Vector2.new(0, 0);
        proj.timeLeft = PATCH_LIFE;
        if (Main.netMode !== 2) Effects.PlaySound(SoundID.Item85, cx, bottom, 1, 0.2, 0.5);
    }

    OnHitNPC(proj, npc) { try { npc.AddBuff(BuffID.CursedInferno, 180, false); } catch (e) { } }

    PreDraw(proj, lightColor) {
        try {
            const x = proj.Center.X, y = proj.Center.Y;
            if (this.isPatch(proj)) {
                const k = Math.min(1, proj.timeLeft / 30) * Math.min(1, (PATCH_LIFE - proj.timeLeft + 1) / 6);
                const tk = Number(Main.GameUpdateCount);
                for (let i = -2; i <= 2; i++) {
                    const px = x + i * 11, py = y + 4 - Math.abs(Math.sin(tk * 0.2 + i)) * 3;
                    drawGlow(px, py, 12, glow(90, 220, 20, 0.45 * k));
                    drawGlow(px, py - 4, 6, glow(200, 255, 120, 0.4 * k));
                }
                return false;
            }
            drawGlow(x, y, 12, glow(100, 230, 30, 0.7));
            drawGlow(x, y, 5, glow(230, 255, 170, 0.9));
            drawGlow(x - proj.velocity.X, y - proj.velocity.Y, 8, glow(80, 40, 120, 0.5));
        } catch (e) { }
        return false;
    }
}
