import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { marksOn, MARK_LIFE, resonance } from './MythrilStickProjectile.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const shown = new Map(); // proj -> smoothed ring count

// Harmless: follows NPC ai0 and draws its Mythril resonance rings (1-3 counter-rotating runes).
export class MythrilMark extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = MARK_LIFE + 30;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { shown.delete(proj.whoAmI); }
    OnKill(proj) { shown.delete(proj.whoAmI); }

    AI(proj) {
        const idx = Math.round(new ProjAI(proj)[0]);
        const npc = Main.npc[idx];
        const n = npc && npc.active && npc.life > 0 ? marksOn(idx) : 0;
        const s = shown.get(proj.whoAmI) ?? 0;
        const next = s + (n - s) * 0.2;
        shown.set(proj.whoAmI, next);
        if (n === 0 && next < 0.05) { proj.Kill(); return; }
        proj.timeLeft = 10;
        if (npc && npc.active) proj.position = Vector2.new(npc.Center.X - proj.width / 2, npc.Center.Y - proj.height / 2);
        proj.velocity = Vector2.new(0, 0);
        AddLight(proj.Center, 0.1 * next, 0.35 * next, 0.25 * next);
    }

    PreDraw(proj) {
        try {
            const rune = fxTexture('Rune');
            if (!rune) return false;
            const idx = Math.round(new ProjAI(proj)[0]);
            const npc = Main.npc[idx];
            const s = shown.get(proj.whoAmI) ?? 0;
            const m = resonance.get(idx);
            const left = m ? 1 - (Number(Main.GameUpdateCount) - m.last) / MARK_LIFE : 0;
            const blink = left < 0.25 ? 0.6 + 0.4 * Math.sin(Number(Main.GameUpdateCount) * 0.6) : 1;
            const base = Math.max(40, Math.max(npc?.width ?? 30, npc?.height ?? 30) * 1.25);
            const tk = Number(Main.GameUpdateCount), x = proj.Center.X, y = proj.Center.Y;
            for (let i = 0; i < 3; i++) {
                const vis = Math.max(0, Math.min(1, s - i));
                if (vis <= 0.01) continue;
                const size = base * (1 + i * 0.32) * (1.25 - 0.25 * vis);
                const rot = tk * (i % 2 ? -0.03 : 0.04) + i;
                const sc = size / rune.Width;
                drawFX(rune, x, y, glow(80, 240, 170, 0.75 * vis * blink), rot, rune.Width / 2, rune.Height / 2, sc, sc * 0.92);
            }
            drawGlow(x, y, base * 0.3, glow(60, 200, 150, 0.15 * s * blink));
        } catch (e) { }
        return false;
    }
}
