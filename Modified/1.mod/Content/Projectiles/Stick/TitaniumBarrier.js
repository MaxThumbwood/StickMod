import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ModItem } from './../../../TL/ModItem.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';
import { shardCount, shardDamage, barrierOf, barrierRadius } from './TitaniumStickProjectile.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const RADIUS = 44, SPEED = 0.07, HIT_CD = 30, SHARD_R = 9;
const cooldowns = new Map(); // proj -> Map(npc -> tick)
const shown = new Map();     // proj -> smoothed shard count (for growing / shrinking)

// The Titanium Barrier: the owner's shards orbiting them. Lives while the Titanium stick is held
// and shards remain. Shards cut enemies they touch (each enemy at most every 0.5s).
export class TitaniumBarrier extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 8;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 10;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { cooldowns.delete(proj.whoAmI); shown.delete(proj.whoAmI); }
    OnKill(proj) { cooldowns.delete(proj.whoAmI); shown.delete(proj.whoAmI); }

    holding(player) {
        try { return player.HeldItem.type === ModItem.getTypeByName('TitaniumStick'); } catch (e) { }
        return true;
    }

    AI(proj) {
        const player = Main.player[proj.owner];
        const now = Number(Main.GameUpdateCount);
        const n = player && player.active && !player.dead ? shardCount(player) : 0;
        if (n <= 0 || !this.holding(player)) { proj.Kill(); return; }
        // only one barrier per player
        const mine = barrierOf.get(proj.owner);
        if (mine !== proj.whoAmI) {
            const other = mine !== undefined ? Main.projectile[mine] : null;
            if (other && other.active && other.type === proj.type && other.owner === proj.owner) { proj.Kill(); return; }
            barrierOf.set(proj.owner, proj.whoAmI);
        }
        proj.timeLeft = 10;
        proj.position = Vector2.new(player.Center.X - proj.width / 2, player.Center.Y - proj.height / 2);
        proj.velocity = Vector2.new(0, 0);
        const s = shown.get(proj.whoAmI) ?? 0;
        shown.set(proj.whoAmI, s + (n - s) * 0.15);
        AddLight(player.Center, 0.15 + n * 0.04, 0.17 + n * 0.04, 0.22 + n * 0.05);
        if (proj.owner !== Main.myPlayer) return;
        // shard contact damage
        let cd = cooldowns.get(proj.whoAmI);
        if (!cd) { cd = new Map(); cooldowns.set(proj.whoAmI, cd); }
        const c = player.Center, dmg = shardDamage(player), R = barrierRadius(player, RADIUS);
        for (let i = 0; i < n; i++) {
            const a = now * SPEED + i / n * Math.PI * 2;
            const sx = c.X + Math.cos(a) * R, sy = c.Y + Math.sin(a) * R;
            for (const idx of hostileNPCs()) {
                const npc = Main.npc[idx];
                if (!npc || !npc.active || npc.dontTakeDamage || npc.life <= 0 || npc.friendly) continue;
                if (sx + SHARD_R < npc.position.X || sx - SHARD_R > npc.position.X + npc.width || sy + SHARD_R < npc.position.Y || sy - SHARD_R > npc.position.Y + npc.height) continue;
                const last = cd.get(idx);
                if (last !== undefined && now - last < HIT_CD && now >= last) continue;
                cd.set(idx, now);
                try { strikeNPC(player, npc, dmg, 2, npc.Center.X >= c.X ? 1 : -1); } catch (e) { }
                Effects.PlaySound(SoundID.Item37, sx, sy, 1, 0.6, 0.3);
                for (let k = 0; k < 4; k++) {
                    const d = Terraria.Dust.NewDustPerfect(Vector2.new(sx, sy), k % 2 ? 146 : 279, Vector2.new(Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2)), 0, Color.White, 0.9);
                    d.noGravity = true;
                }
            }
        }
    }

    PreDraw(proj) {
        try {
            const player = Main.player[proj.owner];
            const tex = fxTexture('TiShard');
            const vis = shown.get(proj.whoAmI) ?? 0;
            const n = shardCount(player);
            if (!tex || n <= 0) return false;
            const c = player.Center, tk = Number(Main.GameUpdateCount), R = barrierRadius(player, RADIUS);
            drawGlow(c.X, c.Y, R + 10, glow(120, 140, 180, 0.06 * vis));
            for (let i = 0; i < n; i++) {
                const a = tk * SPEED + i / n * Math.PI * 2;
                const grow = Math.max(0, Math.min(1, vis - i + 1));  // the newest shard grows in
                const sx = c.X + Math.cos(a) * R, sy = c.Y + Math.sin(a) * R;
                // a glint sweeps around the ring
                const glint = Math.max(0, Math.cos(a - tk * 0.03 * 3));
                drawGlow(sx, sy, 8, glow(150, 190, 255, 0.25 + 0.35 * glint));
                const v = Math.round(255 * grow);
                drawFX(tex, sx, sy, Color.new(v, v, v, v), a + Math.PI / 2, tex.Width / 2, tex.Height / 2, grow, grow);
                if (glint > 0.92) drawGlow(sx, sy, 3, glow(255, 255, 255, 0.9));
            }
        } catch (e) { }
        return false;
    }
}

