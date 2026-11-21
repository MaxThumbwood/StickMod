import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { hostileNPCs, strikeNPC } from './../../Sticks/StickProjectile.js';
import { drawFX, drawGlow, fxTexture, glow } from './../../Sticks/StickFX.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const LIFE = 90, R = 64, BITE = 15;
const cds = new Map();

// Harmony (Yin + Yang): a giant spinning Taijitu that grinds every enemy it covers every 0.25s.
export class Taijitu extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = false;
        this.Projectile.hostile = false;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = LIFE;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    OnSpawn(proj) { cds.delete(proj.whoAmI); }
    OnKill(proj) {
        cds.delete(proj.whoAmI);
        for (let i = 0; i < 24; i++) {
            const a = i / 24 * 6.28;
            const d = Terraria.Dust.NewDustPerfect(proj.Center, i % 2 ? 27 : 63, Vector2.new(Math.cos(a) * 5, Math.sin(a) * 5), 0, Color.White, 1.3);
            d.noGravity = true;
        }
    }

    scale(proj) {
        const age = LIFE - proj.timeLeft;
        return (1 - Math.pow(1 - Math.min(1, age / 12), 3)) * Math.min(1, proj.timeLeft / 12);
    }

    AI(proj) {
        proj.velocity = Vector2.new(0, 0);
        const c = proj.Center, s = this.scale(proj);
        AddLight(c, 0.6 * s, 0.5 * s, 0.6 * s);
        if ((LIFE - proj.timeLeft) % 20 === 0) Effects.PlaySound(SoundID.Item7, c.X, c.Y, 1, -0.4, 0.5);
        if (proj.owner !== Main.myPlayer || s < 0.5) return;
        let cd = cds.get(proj.whoAmI);
        if (!cd) { cd = new Map(); cds.set(proj.whoAmI, cd); }
        const now = Number(Main.GameUpdateCount), player = Main.player[proj.owner];
        for (const idx of hostileNPCs()) {
            const n = Main.npc[idx];
            if (!n || !n.active || n.dontTakeDamage || n.life <= 0) continue;
            if (Math.hypot(n.Center.X - c.X, n.Center.Y - c.Y) > R * s + n.width / 2) continue;
            const last = cd.get(idx);
            if (last !== undefined && now - last < BITE && now >= last) continue;
            cd.set(idx, now);
            try { strikeNPC(player, n, proj.damage, 2, n.Center.X >= c.X ? 1 : -1); } catch (e) { }
        }
    }

    PreDraw(proj) {
        try {
            const tex = fxTexture('Taijitu');
            const c = proj.Center, s = this.scale(proj), age = LIFE - proj.timeLeft;
            drawGlow(c.X, c.Y, R * 1.5 * s, glow(200, 170, 255, 0.35 * s));
            drawGlow(c.X, c.Y, R * 1.25 * s, glow(255, 220, 130, 0.3 * s));
            if (!tex) return false;
            const v = Math.round(240 * Math.min(1, s * 1.5));
            const sc = R * 2 / tex.Width * s;
            drawFX(tex, c.X, c.Y, Color.new(v, v, v, v), age * 0.18, tex.Width / 2, tex.Height / 2, sc, sc);
        } catch (e) { }
        return false;
    }
}
