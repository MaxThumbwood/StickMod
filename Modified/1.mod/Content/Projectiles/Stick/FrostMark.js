import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { buff } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { frozenOf, frozenLeft } from './Frost.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const { BuffID } = Terraria.ID;
const pins = new Map(); // proj -> { X, Y }

// Permafrost FrostMark: locks mobs in solid ice & inflicts Brittle Frostbite (+35% shatter vulnerability & Frostburn2) on bosses!
export class FrostMark extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 4; p.friendly = false; p.penetrate = -1; p.timeLeft = 400;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    OnSpawn(proj) { pins.delete(proj.whoAmI); }
    OnKill(proj) {
        pins.delete(proj.whoAmI);
        if (Main.netMode === 2) return;
        Effects.PlaySound(Terraria.ID.SoundID.Item27, proj.Center.X, proj.Center.Y, 1, 0.2, 0.65);
        for (let i = 0; i < 14; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 80, Vector2.new(Rand.NextFloat(-4.5, 4.5), Rand.NextFloat(-5, 2)), 0, Color.White, 1.25);
            d.noGravity = false;
        }
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const n = Main.npc[Math.round(ai[0])];
        if (!n || !n.active || n.life <= 0 || !frozenOf(n)) { proj.Kill(); return; }
        proj.Center = n.Center;
        proj.velocity = Vector2.new(0, 0);
        proj.timeLeft = 5;
        if (lai[0] % 20 === 1) buff(n, BuffID.Frostburn2, 90);
        if (movable(n)) {
            let p = pins.get(proj.whoAmI);
            if (!p) { p = { X: n.position.X, Y: n.position.Y }; pins.set(proj.whoAmI, p); }
            n.position = Vector2.new(p.X, p.Y); n.velocity = Vector2.new(0, 0);
        } else {
            n.velocity = Vector2.new(n.velocity.X * 0.86, n.velocity.Y * 0.86);
        }
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.2, 0.45, 0.72);
    }
    PreDraw(proj) {
        try {
            const n = Main.npc[Math.round(new ProjAI(proj)[0])];
            if (!n || !n.active) return false;
            const ice = fxTexture('IceBlock'), flake = fxTexture('SnowFlake'), left = frozenLeft(n);
            const k = Math.min(1, left / 20);
            const sx = (n.width + 16) / ice.Width, sy = (n.height + 16) / ice.Height;
            if (movable(n)) {
                drawFX(ice, n.Center.X, n.Center.Y, Color.Multiply(Color.new(205, 238, 255, 215), 0.9 * k), 0, ice.Width / 2, ice.Height / 2, sx, sy);
            } else {
                // Boss Brittle Frostbite crystal aura (clearly signals Shatter readiness!)
                const r = Math.max(n.width, n.height) * 0.62;
                drawGlow(n.Center.X, n.Center.Y, r, glow(125, 215, 255, 0.48 * k));
                if (flake) {
                    const ang = Number(Main.GameUpdateCount) * 0.05;
                    for (let i = 0; i < 4; i++) {
                        const a = ang + (i * Math.PI * 0.5);
                        drawFX(flake, n.Center.X + Math.cos(a) * r * 0.75, n.Center.Y + Math.sin(a) * r * 0.75,
                            glow(200, 245, 255, 0.85 * k), a, flake.Width / 2, flake.Height / 2, 0.48, 0.48);
                    }
                }
            }
        } catch (_) { }
        return false;
    }
}
