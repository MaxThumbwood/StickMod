import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { heartTick, beatCount, takeBeatHeal, heal } from './Heartbeat.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const PULSES = 4, TRAVEL = 14;

const pulses = new Map(); // proj -> [start ticks]

// Heartstring "Lifeline": a vein tethering NPC ai0 to its owner. On every heartbeat a pulse of blood is
// squeezed out of the enemy (proj.damage) and travels down the vein to you (a small heal, once per beat).
export class Lifeline extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 4;
        this.Projectile.friendly = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 600;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const player = Main.player[proj.owner];
        const npc = Main.npc[Math.round(ai[0])];
        const list = pulses.get(proj.whoAmI) ?? [];
        pulses.set(proj.whoAmI, list);
        const now = Number(Main.GameUpdateCount);
        if (!player.active || player.dead || !npc || !npc.active || npc.life <= 0 ||
            Math.hypot(npc.Center.X - player.Center.X, npc.Center.Y - player.Center.Y) > 900) {
            if (list.every(t => now - t > TRAVEL)) { proj.Kill(); return; }
        }
        if (npc && npc.active) proj.Center = npc.Center;
        proj.velocity = Vector2.new(0, 0);
        heartTick(player);
        const b = beatCount(player);
        if (lai[1] === 0) lai[1] = b;
        if (b !== lai[1] && lai[2] < PULSES && npc && npc.active) {
            lai[1] = b;
            lai[2] = lai[2] + 1;
            list.push(now);
            if (proj.owner === Main.myPlayer) {
                try { strikeNPC(player, npc, proj.damage, 0, npc.Center.X >= player.Center.X ? 1 : -1); } catch (e) { }
            }
            Effects.PlaySound(SoundID.NPCHit13, npc.Center.X, npc.Center.Y, 1, 0.3, 0.3);
            for (let i = 0; i < 4; i++) {
                const d = Terraria.Dust.NewDustPerfect(npc.Center, 5, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 1)), 0, Color.White, 1.1);
            }
        }
        for (let i = list.length - 1; i >= 0; i--) {
            if (now - list[i] === TRAVEL) {
                if (proj.owner === Main.myPlayer && takeBeatHeal(player)) heal(player, 1);
            }
        }
        if (lai[2] >= PULSES && list.every(t => now - t > TRAVEL)) proj.Kill();
    }

    OnKill(proj) { pulses.delete(proj.whoAmI); }

    // point on the vein: f = 0 at the enemy, 1 at the player
    curve(a, b, f, wob) {
        const dx = b.X - a.X, dy = b.Y - a.Y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const sag = Math.sin(Math.PI * f) * (18 + len * 0.08) + Math.sin(f * 9 + wob) * 4 * Math.sin(Math.PI * f);
        return { X: a.X + dx * f + nx * sag, Y: a.Y + dy * f + ny * sag + Math.sin(Math.PI * f) * 10 };
    }

    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
            const player = Main.player[proj.owner];
            const npc = Main.npc[Math.round(ai[0])];
            const ray = fxTexture('Ray');
            if (!ray || !npc || !npc.active) return false;
            const a = npc.Center, b = player.MountedCenter;
            const now = Number(Main.GameUpdateCount), wob = now * 0.08;
            const list = pulses.get(proj.whoAmI) ?? [];
            const N = 14, fadeIn = Math.min(1, lai[0] / 8), end = lai[2] >= PULSES ? 0.6 : 1;
            let prev = this.curve(a, b, 0, wob);
            for (let i = 1; i <= N; i++) {
                const f = i / N, p = this.curve(a, b, f * fadeIn, wob);
                const ang = Math.atan2(p.Y - prev.Y, p.X - prev.X), len = Math.hypot(p.X - prev.X, p.Y - prev.Y) + 1;
                // a swollen spot where a pulse is passing
                let bulge = 0;
                for (const t0 of list) { const pf = (now - t0) / TRAVEL; if (pf >= 0 && pf <= 1) bulge = Math.max(bulge, Math.max(0, 1 - Math.abs(pf - f) * 6)); }
                const w = (0.14 + 0.14 * bulge) * end;
                drawFX(ray, prev.X, prev.Y, Color.new(90, 8, 16, 220), ang, 0, ray.Height / 2, len / ray.Width, w);
                drawFX(ray, prev.X, prev.Y, glow(230, 40, 50, 0.35 + 0.5 * bulge), ang, 0, ray.Height / 2, len / ray.Width, w * 0.45);
                prev = p;
            }
            for (const t0 of list) {
                const pf = (now - t0) / TRAVEL;
                if (pf < 0 || pf > 1) continue;
                const p = this.curve(a, b, pf, wob);
                drawGlow(p.X, p.Y, 8, glow(255, 40, 60, 0.8));
            }
            drawGlow(a.X, a.Y, 9, glow(200, 20, 40, 0.4));
        } catch (e) { }
        return false;
    }
}
