import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { frozenOf, frozenLeft } from './Frost.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const pins = new Map(); // proj -> {X, Y}

// Permafrost: the ice an enemy (ai0) is frozen in. Holds small enemies still; bosses are only slowed.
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
        Effects.PlaySound(Terraria.ID.SoundID.Item27, proj.Center.X, proj.Center.Y, 1, 0.2, 0.6);
        for (let i = 0; i < 12; i++) {
            const d = Terraria.Dust.NewDustPerfect(proj.Center, 80, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-5, 2)), 0, Color.White, 1.2);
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
        if (movable(n)) {
            let p = pins.get(proj.whoAmI);
            if (!p) { p = { X: n.position.X, Y: n.position.Y }; pins.set(proj.whoAmI, p); }
            n.position = Vector2.new(p.X, p.Y); n.velocity = Vector2.new(0, 0);
        } else n.velocity = Vector2.new(n.velocity.X * 0.9, n.velocity.Y * 0.9);
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.15, 0.35, 0.55);
    }
    PreDraw(proj, lightColor) {
        try {
            const n = Main.npc[Math.round(new ProjAI(proj)[0])];
            if (!n || !n.active) return false;
            const ice = fxTexture('IceBlock'), left = frozenLeft(n);
            const k = Math.min(1, left / 20);
            const sx = (n.width + 14) / ice.Width, sy = (n.height + 14) / ice.Height;
            if (movable(n)) drawFX(ice, n.Center.X, n.Center.Y, Color.Multiply(Color.new(200, 230, 255, 200), 0.85 * k), 0, ice.Width / 2, ice.Height / 2, sx, sy);
            else drawGlow(n.Center.X, n.Center.Y, Math.max(n.width, n.height) * 0.6, glow(120, 190, 255, 0.35 * k));
        } catch (e) { }
        return false;
    }
}
