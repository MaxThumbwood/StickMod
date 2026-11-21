import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const bound = new Map(); // npcIndex -> vine proj index (one vine per enemy)
export const VINE_LIFE = 180;

// Chlorophyte Stick "Vine Lash" entangle: wraps NPC ai0 for 3s. Slows enemies that can be moved,
// poisons, and squeezes for its damage every 1/2s (dealt directly, so it only ever hurts its own NPC).
export class ChloroVine extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = VINE_LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const idx = Math.round(ai[0]);
        const npc = Main.npc[idx];
        if (!npc || !npc.active || npc.life <= 0) { proj.Kill(); return; }
        if (lai[0] === 0) {
            lai[0] = 1;
            // refresh instead of stacking: an older vine on the same enemy is replaced
            const old = bound.get(idx);
            if (old !== undefined && old !== proj.whoAmI) { const o = Main.projectile[old]; if (o && o.active && o.type === proj.type) o.Kill(); }
            bound.set(idx, proj.whoAmI);
            lai[2] = Rand.NextFloat(0, Math.PI * 2);
        }
        lai[1] = lai[1] + 1;
        proj.position = Vector2.new(npc.Center.X - proj.width / 2, npc.Center.Y - proj.height / 2);
        proj.velocity = Vector2.new(0, 0);
        if (movable(npc)) npc.velocity = Vector2.new(npc.velocity.X * 0.82, npc.velocity.Y * (npc.noGravity ? 0.82 : 1));
        AddLight(proj.Center, 0.1, 0.4, 0.12);
        if (proj.owner === Main.myPlayer && lai[1] % 30 === 0) {
            const player = Main.player[proj.owner];
            try {
                strikeNPC(player, npc, proj.damage, 0, npc.Center.X >= player.Center.X ? 1 : -1);
                npc.AddBuff(BuffID.Poisoned, 180, false);
            } catch (e) { }
        }
        if (Main.netMode !== 2 && Rand.Next(0, 5) === 0) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(npc.position.X + Rand.NextFloat(0, npc.width), npc.position.Y + Rand.NextFloat(0, npc.height)),
                Rand.Next(0, 3) === 0 ? 2 : 157, Vector2.new(0, -0.5), 0, Color.White, 1);
            d.noGravity = true;
        }
    }

    OnKill(proj) {
        const idx = Math.round(proj.ai.get_Item(0));
        if (bound.get(idx) === proj.whoAmI) bound.delete(idx);
    }

    PreDraw(proj, lightColor) {
        try {
            const ray = fxTexture('Ray');
            const npc = Main.npc[Math.round(proj.ai.get_Item(0))];
            if (!ray || !npc) return false;
            const lai = new ProjAI(proj, true);
            const age = lai[1], grow = Math.min(1, age / 10), fade = Math.min(1, proj.timeLeft / 20);
            const w = npc.width * 0.65 + 6, h = npc.height * 0.55 + 6;
            // three vines spiral around the enemy
            for (let v = 0; v < 3; v++) {
                const n = 7;
                let px = null, py = null;
                for (let i = 0; i <= n; i++) {
                    const u = i / n * grow;
                    const a = lai[2] + v * 2.1 + u * Math.PI * 2.2;
                    const x = npc.Center.X + Math.cos(a) * w, y = npc.Center.Y + (u - 0.5) * h * 2 * 0.8 + Math.sin(a) * h * 0.2;
                    if (px !== null) {
                        const len = Math.hypot(x - px, y - py);
                        drawFX(ray, px, py, glow(40, 150, 40, 0.9 * fade), Math.atan2(y - py, x - px), 0, ray.Height / 2, len / ray.Width * 1.15, 0.5);
                        drawFX(ray, px, py, glow(150, 255, 120, 0.5 * fade), Math.atan2(y - py, x - px), 0, ray.Height / 2, len / ray.Width * 1.15, 0.2);
                    }
                    px = x; py = y;
                }
                drawGlow(px, py, 4, glow(170, 255, 140, 0.8 * fade));
            }
        } catch (e) { }
        return false;
    }
}
