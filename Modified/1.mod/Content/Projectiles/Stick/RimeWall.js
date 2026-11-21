import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { movable } from './../../Sticks/StickPhysics.js';
import { hostileProjectiles } from './../../Sticks/StickTarget.js';
import { drawFX, fxTexture, glow } from './../../Sticks/StickFX.js';
import { addChill } from './Frost.js';

const { Effects, Rand, Vector2, Color } = Modules;
const { Main } = Terraria;
const LIFE = 240, EVERY = 20, W = 22, H = 76;

// Permafrost "Rime Wall": a short wall of ice. Eats hostile projectiles; enemies against it are pushed back,
// chilled (+15) and cut (proj.damage) every 20 ticks. ai0 = facing.
export class RimeWall extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = W; p.height = H; p.friendly = false; p.penetrate = -1; p.timeLeft = LIFE;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    OnKill(proj) {
        if (Main.netMode === 2) return;
        Effects.PlaySound(Terraria.ID.SoundID.Item27, proj.Center.X, proj.Center.Y, 1, -0.2, 0.6);
        for (let i = 0; i < 8; i++) {
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(proj.Center.X, proj.Center.Y + Rand.NextFloat(-H / 2, H / 2)), 80, Vector2.new(Rand.NextFloat(-3, 3), Rand.NextFloat(-3, 1)), 0, Color.White, 1.1);
            d.noGravity = false;
        }
    }
    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        lai[0] = lai[0] + 1;
        const age = lai[0], player = Main.player[proj.owner];
        proj.velocity = Vector2.new(0, 0);
        const x0 = proj.position.X, y0 = proj.position.Y;
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](proj.Center, 0.1, 0.25, 0.4);
        // hostile projectiles break on it
        for (const i of hostileProjectiles()) {
            const p = Main.projectile[i];
            if (!p || !p.active || !p.hostile) continue;
            if (p.position.X > x0 + W || p.position.X + p.width < x0 || p.position.Y > y0 + H || p.position.Y + p.height < y0) continue;
            try { p.Kill(); } catch (e) { p.active = false; }
            for (let j = 0; j < 3; j++) Terraria.Dust.NewDustPerfect(p.Center, 80, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 1);
        }
        const strike = proj.owner === Main.myPlayer && age % EVERY === 1;
        if (age % 2 && !strike) return;
        for (const i of hostileNPCs()) {
            const n = Main.npc[i];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            const np = n.position, nw = n.width, nh = n.height;
            if (np.X > x0 + W + 4 || np.X + nw < x0 - 4 || np.Y > y0 + H || np.Y + nh < y0) continue;
            const side = n.Center.X >= proj.Center.X ? 1 : -1;
            if (movable(n)) n.velocity = Vector2.new(side * 3, n.velocity.Y);
            if (strike) {
                try { strikeNPC(player, n, proj.damage, 4, side); } catch (e) { }
                if (addChill(n, 15)) this.freeze(proj, n);
            }
        }
    }
    freeze(proj, n) {
        try {
            const P = Terraria.Projectile['int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)'];
            P(proj.GetProjectileSource_FromThis(), n.Center, Vector2.new(0, 0), ModProjectile.getTypeByName('FrostMark'), 0, 0, proj.owner, n.whoAmI, 0, 0, null);
        } catch (e) { }
    }
    PreDraw(proj, lightColor) {
        try {
            const age = new ProjAI(proj, true)[0], tex = fxTexture('IceWall');
            if (!tex) return false;
            const rise = Math.min(1, age / 8), fade = Math.min(1, (LIFE - age) / 20);
            const c = proj.Center, bottom = c.Y + H / 2;
            // grows up out of the ground
            drawFX(tex, c.X, bottom, Color.Multiply(Color.new(230, 245, 255, 230), fade), 0, tex.Width / 2, tex.Height, W / tex.Width * 1.2, H / tex.Height * rise);
            drawFX(tex, c.X, bottom, glow(120, 190, 255, 0.25 * fade), 0, tex.Width / 2, tex.Height, W / tex.Width * 1.5, H / tex.Height * rise * 1.04);
        } catch (e) { }
        return false;
    }
}
