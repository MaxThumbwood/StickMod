import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { strikeLine, strikeCircle, buff } from './../../Sticks/StickKit.js';
import { drawFX, drawGlow, fxTexture, glow, sparkle } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';

const { Color, Effects, Rand, Vector2 } = Modules;
const { Main } = Terraria;
const { SoundID, BuffID } = Terraria.ID;
const AddLight = Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'];
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const MAX_LEN = 940, START = 44, WIDTH = 26;
const beams = new Map(); // proj -> { x0, y0, x1, y1, hits, endHits }

// Conduit Stick "Saucer Deathray" — FIXED live damage via manual strikeLine() (no 10x10 Mobile Colliding cull!)
// Anchored to owner, sweeps smoothly toward cursor, pierces all foes up to solid wall (max 940px),
// inflicts Electrified, and erupts in an electric plasma blast at the impact terminus!
export class MartianRay extends ModProjectile {
    constructor() {
        super();
        this.Texture = 'Projectiles/Stick/' + this.constructor.name;
    }

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = false; // Manual strikeLine handles damage reliably on Terraria Mobile!
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.timeLeft = 300;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
    }

    AI(proj) {
        const ai = new ProjAI(proj), lai = new ProjAI(proj, true);
        const player = Main.player[proj.owner];
        if (!player || !player.active || player.dead) { proj.Kill(); return; }
        if (lai[0] === 0) {
            lai[1] = Math.atan2(proj.velocity.Y, proj.velocity.X);
            proj.timeLeft = Math.max(48, Math.round(ai[0]));
            beams.set(proj.whoAmI, { x0: 0, y0: 0, x1: 0, y1: 0, hits: new Map(), endHits: new Map() });
            Effects.PlaySound(SoundID.Item122, player.Center.X, player.Center.Y, 1, 0, 0.85);
        }
        lai[0] = lai[0] + 1;
        const age = lai[0];

        // Smooth live cursor tracking
        if (proj.owner === Main.myPlayer) {
            const c = player.MountedCenter, m = Main.MouseWorld;
            const want = Math.atan2(m.Y - c.Y, m.X - c.X);
            let d = want - lai[1];
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            lai[1] = lai[1] + Math.max(-0.095, Math.min(0.095, d));
            if (age % 6 === 0) proj.netUpdate = true;
        }

        const r = lai[1], cx = Math.cos(r), cy = Math.sin(r), c = player.MountedCenter;
        player.ChangeDir(cx >= 0 ? 1 : -1);
        player.itemRotation = Math.atan2(cy * player.direction, cx * player.direction);
        const x0 = c.X + cx * START, y0 = c.Y + cy * START;
        let len = 16;
        for (; len < MAX_LEN; len += 16) {
            let solid = false;
            try { solid = SolidCollision(Vector2.new(x0 + cx * len - 4, y0 + cy * len - 4), 8, 8); } catch (_) { break; }
            if (solid) break;
        }
        const x1 = x0 + cx * len, y1 = y0 + cy * len;
        let st = beams.get(proj.whoAmI);
        if (!st) { st = { x0, y0, x1, y1, hits: new Map(), endHits: new Map() }; beams.set(proj.whoAmI, st); }
        st.x0 = x0; st.y0 = y0; st.x1 = x1; st.y1 = y1;

        proj.position = Vector2.new(x0 - proj.width / 2, y0 - proj.height / 2);
        proj.velocity = Vector2.new(cx * 0.01, cy * 0.01);
        proj.rotation = r;

        // Manual full-length ray damage + Electrified + terminus plasma splash!
        if (proj.owner === Main.myPlayer && proj.timeLeft > 4) {
            strikeLine(proj, [{ X: x0, Y: y0 }, { X: x1, Y: y1 }], WIDTH, proj.damage, 3.5, st.hits, (npc) => {
                buff(npc, BuffID.Electrified, 240);
                sparkle(npc.Center.X, npc.Center.Y, Color.new(110, 255, 215, 0), 1.0, 0, 0, 12);
            }, 6, true);
            strikeCircle(proj, x1, y1, 68, Math.round(proj.damage * 0.55), 3, st.endHits, (npc) => {
                buff(npc, BuffID.Electrified, 180);
            }, 10, true);
        }

        for (let k = 0; k < len; k += 120) AddLight(Vector2.new(x0 + cx * k, y0 + cy * k), 0.25, 0.95, 0.72);
        if (Main.netMode !== 2) {
            const k = Rand.NextFloat(0, len);
            const d = Terraria.Dust.NewDustPerfect(Vector2.new(x0 + cx * k, y0 + cy * k), 229, Vector2.new(-cy * Rand.NextFloat(-2.5, 2.5), cx * Rand.NextFloat(-2.5, 2.5)), 0, Color.White, 1.1);
            d.noGravity = true;
            const e = Terraria.Dust.NewDustPerfect(Vector2.new(x1, y1), 226, Vector2.new(Rand.NextFloat(-4, 4), Rand.NextFloat(-4, 4)), 0, Color.White, 1.25);
            e.noGravity = true;
        }
    }

    OnKill(proj) { beams.delete(proj.whoAmI); }

    PreDraw(proj) {
        try {
            const b = beams.get(proj.whoAmI);
            if (!b) return false;
            const body = fxTexture('BeamBody') || fxTexture('Ray');
            const ring = fxTexture('Ring');
            const tk = Number(Main.GameUpdateCount);
            const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0), r = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
            const fade = Math.min(1, proj.timeLeft / 8, proj.localAI.get_Item(0) / 4);
            const w = (1 + 0.14 * Math.sin(tk * 0.85)) * fade;
            if (body) {
                drawFX(body, b.x0, b.y0, glow(40, 220, 175, 0.52 * fade), r, 0, body.Height / 2, len / body.Width, (WIDTH * 2.5 / body.Height) * w);
                drawFX(body, b.x0, b.y0, glow(125, 255, 230, 0.85 * fade), r, 0, body.Height / 2, len / body.Width, (WIDTH * 1.25 / body.Height) * w);
                drawFX(body, b.x0, b.y0, glow(245, 255, 255, 0.98 * fade), r, 0, body.Height / 2, len / body.Width, (WIDTH * 0.45 / body.Height) * w);
            }
            // Racing Saucer plasma rings & crackling Tesla arcs along the laser!
            const cx = Math.cos(r), cy = Math.sin(r);
            if (ring && len > 48) {
                for (let i = 0; i < 5; i++) {
                    const dist = ((tk * 18 + i * (len / 5)) % len);
                    drawFX(ring, b.x0 + cx * dist, b.y0 + cy * dist, glow(110, 255, 225, 0.72 * fade), r,
                        ring.Width / 2, ring.Height / 2, 0.16 * w, 0.48 * w);
                }
            }
            const segEnd = Math.min(len, 540);
            drawBolt(b.x0, b.y0, b.x0 + cx * segEnd, b.y0 + cy * segEnd, glow(140, 255, 245, 0.82 * fade), 0.22 * w, 8, 16, Math.floor(tk / 2) + proj.whoAmI);
            drawGlow(b.x0, b.y0, 26 * w, glow(120, 255, 215, 0.9));
            drawGlow(b.x1, b.y1, 34 * w, glow(90, 255, 195, 0.85));
        } catch (_) { return true; }
        return false;
    }
}
