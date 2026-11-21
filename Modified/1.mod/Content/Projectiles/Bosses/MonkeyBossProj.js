import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { fxTexture, drawFX, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';
import { bossDrawSightline } from './../../NPCs/Bosses/BossSurge.js';

const { Main } = Terraria;
const { Vector2, Color, Rectangle, Effects } = Modules;
const { SoundID } = Terraria.ID;
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

// Verified numeric dust IDs (avoid missing mobile DustID static fields!)
const DUST_CLOUD = 16;
const DUST_WATER = 33;
const DUST_GOLD = 159;
const DUST_WATER2 = 172;
const DUST_GOLD2 = 228;

export const MK_PROJ_SHOCKWAVE = 0;
export const MK_PROJ_CLOUD_ORB = 1;
export const MK_PROJ_WATER_DRILL = 2;
export const MK_PROJ_GALE_CYCLONE = 3;
export const MK_PROJ_MIRAGE_CLONE = 4;
export const MK_PROJ_THUNDER = 5;

const meta = new Map();

function buildBoltPts(x0, y0, x1, y1) {
    const pts = [{ X: x0, Y: y0 }];
    const segs = 7;
    for (let i = 1; i < segs; i++) {
        const f = i / segs;
        pts.push({ X: x0 + (x1 - x0) * f + (Math.random() - 0.5) * 26, Y: y0 + (y1 - y0) * f });
    }
    pts.push({ X: x1, Y: y1 });
    return pts;
}

function nearestPlayer(x, y) {
    let best = null, bd = Infinity;
    for (let i = 0; i < 255; i++) {
        const p = Main.player[i];
        if (!p || !p.active || p.dead) continue;
        const d = (p.Center.X - x) ** 2 + (p.Center.Y - y) ** 2;
        if (d < bd) { bd = d; best = p; }
    }
    return best;
}

export class MonkeyBossProj extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 24;
        p.hostile = true;
        p.friendly = false;
        p.penetrate = -1;
        p.timeLeft = 120;
        p.tileCollide = false;
        p.ignoreWater = true;
        p.aiStyle = 0;
    }

    AI(p) {
        const kind = Math.round(p.ai.get_Item(0));
        const a1 = Number(p.ai.get_Item(1)) || 0;
        const a2 = Number(p.ai.get_Item(2)) || 0;
        let m = meta.get(p.whoAmI);
        if (!m) {
            m = { age: 0, kind, x0: p.Center.X, y0: p.Center.Y, bolts: null, dashed: false, launched: false };
            meta.set(p.whoAmI, m);
        }
        m.age++;

        // ---- 0: Giant Pillar Ground Shockwave ----
        if (kind === MK_PROJ_SHOCKWAVE) {
            if (m.age === 1) { p.timeLeft = 48; p.width = 28; p.height = 46; }
            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            if (m.age % 2 === 0) {
                dust(p.Center.X + (Math.random() - 0.5) * 14, p.Center.Y + 12, DUST_GOLD2, p.velocity.X * 0.2, -2.2 - Math.random() * 1.6, 1.35, true);
            }
            light(p.Center.X, p.Center.Y, 0.75, 0.52, 0.14);
            return;
        }

        // ---- 1: Golden Cloud Blitz Burst Orb ----
        if (kind === MK_PROJ_CLOUD_ORB) {
            if (m.age === 1) { p.timeLeft = 58; p.hostile = false; }
            p.velocity = Vector2.new(p.velocity.X * 0.92, p.velocity.Y * 0.92);
            if (m.age === 26) {
                p.hostile = true;
                sound(SoundID.Item14, p.Center.X, p.Center.Y, 0.55, 0.25, 0.08);
                for (let i = 0; i < 10; i++) {
                    const ang = (Math.PI * 2 * i) / 10;
                    dust(p.Center.X, p.Center.Y, DUST_GOLD, Math.cos(ang) * 3.8, Math.sin(ang) * 3.8, 1.25, true);
                }
            }
            if (m.age > 34) p.hostile = false;
            light(p.Center.X, p.Center.Y, 0.65, 0.48, 0.12);
            return;
        }

        // ---- 2: Spinning Triangular Water Drill (Anticipation Particle Gather -> High-Speed Launch) ----
        if (kind === MK_PROJ_WATER_DRILL) {
            const gather = Math.max(12, Math.round(a1) || 18);
            if (m.age < gather) {
                p.hostile = false;
                p.timeLeft = 100;
                p.velocity = Vector2.new(0, 0);
                // Pull water particles inward during anticipation!
                for (let i = 0; i < 2; i++) {
                    const ang = m.age * 0.42 + i * Math.PI + (Math.random() - 0.5) * 0.5;
                    const r = 34 * (1 - m.age / (gather + 4));
                    const sx = p.Center.X + Math.cos(ang) * r;
                    const sy = p.Center.Y + Math.sin(ang) * r;
                    dust(sx, sy, i === 0 ? DUST_WATER2 : DUST_WATER, (p.Center.X - sx) * 0.18, (p.Center.Y - sy) * 0.18, 1.15, true);
                }
                const target = nearestPlayer(p.Center.X, p.Center.Y);
                if (target) p.rotation = Math.atan2(target.Center.Y - p.Center.Y, target.Center.X - p.Center.X) + a2;
                light(p.Center.X, p.Center.Y, 0.12, 0.4, 0.72);
                return;
            }
            if (!m.launched) {
                m.launched = true;
                p.hostile = true;
                p.timeLeft = 90;
                const target = nearestPlayer(p.Center.X, p.Center.Y);
                const ang = target ? Math.atan2(target.Center.Y - p.Center.Y, target.Center.X - p.Center.X) + a2 : p.rotation;
                const speed = 15.5;
                p.velocity = Vector2.new(Math.cos(ang) * speed, Math.sin(ang) * speed);
                p.rotation = ang;
                sound(SoundID.Item21, p.Center.X, p.Center.Y, 0.85, 0.3, 0.05);
            }
            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            const perpX = -Math.sin(p.rotation), perpY = Math.cos(p.rotation);
            const helix = Math.sin(m.age * 0.7) * 7;
            dust(p.Center.X + perpX * helix, p.Center.Y + perpY * helix, DUST_WATER2, -p.velocity.X * 0.12, -p.velocity.Y * 0.12, 1.1, true);
            light(p.Center.X, p.Center.Y, 0.15, 0.48, 0.85);
            return;
        }

        // ---- 3: Drifting Gale Cyclone ----
        if (kind === MK_PROJ_GALE_CYCLONE) {
            if (m.age === 1) { p.timeLeft = 115; p.width = 40; p.height = 64; }
            const target = nearestPlayer(p.Center.X, p.Center.Y);
            if (target && m.age < 85) {
                const dx = target.Center.X - p.Center.X, dy = target.Center.Y - p.Center.Y;
                const d = Math.max(1, Math.hypot(dx, dy));
                p.velocity = Vector2.new(p.velocity.X * 0.96 + (dx / d) * 0.34, p.velocity.Y * 0.96 + (dy / d) * 0.24);
            }
            if (m.age % 2 === 0) {
                const ang = m.age * 0.38;
                dust(p.Center.X + Math.cos(ang) * 24, p.Center.Y + (Math.random() - 0.5) * 44, DUST_CLOUD, -Math.sin(ang) * 3.2, -1.4, 1.15, true);
            }
            light(p.Center.X, p.Center.Y, 0.24, 0.55, 0.42);
            return;
        }

        // ---- 4: Pluck-a-Hair Golden Mirage Clone Dash-Slash ----
        if (kind === MK_PROJ_MIRAGE_CLONE) {
            if (m.age === 1) {
                p.timeLeft = 56;
                p.width = 30; p.height = 46;
                p.hostile = false;
                for (let i = 0; i < 10; i++) {
                    const ang = (Math.PI * 2 * i) / 10;
                    dust(p.Center.X, p.Center.Y, DUST_CLOUD, Math.cos(ang) * 2.5, Math.sin(ang) * 2.5, 1.2, true);
                    dust(p.Center.X, p.Center.Y, DUST_GOLD, Math.cos(ang) * 3.2, Math.sin(ang) * 3.2, 1.1, true);
                }
            }
            if (m.age < 22) {
                // Telegraph wind-up aiming at player before dashing!
                p.velocity = Vector2.new(0, 0);
                const target = nearestPlayer(p.Center.X, p.Center.Y);
                if (target) {
                    p.rotation = Math.atan2(target.Center.Y - p.Center.Y, target.Center.X - p.Center.X);
                    p.direction = target.Center.X >= p.Center.X ? 1 : -1;
                }
            } else if (!m.dashed) {
                m.dashed = true;
                p.hostile = true;
                const ang = p.rotation;
                p.velocity = Vector2.new(Math.cos(ang) * 16.5, Math.sin(ang) * 16.5);
                sound(SoundID.Item71, p.Center.X, p.Center.Y, 0.75, 0.2, 0.05);
            } else if (m.age > 42) {
                p.hostile = false;
                p.velocity = Vector2.new(p.velocity.X * 0.85, p.velocity.Y * 0.85);
            }
            if (m.age >= 22 && m.age % 2 === 0) {
                dust(p.Center.X, p.Center.Y, DUST_GOLD, -p.velocity.X * 0.15, -p.velocity.Y * 0.15, 1.1, true);
            }
            light(p.Center.X, p.Center.Y, 0.7, 0.5, 0.15);
            return;
        }

        // ---- 5: Somersault Thundercloud Lightning Strike ----
        if (kind === MK_PROJ_THUNDER) {
            p.velocity = Vector2.new(0, 0);
            if (m.age === 1) { p.timeLeft = 48; p.hostile = false; p.width = 40; p.height = 40; }
            if (m.age < 22) {
                // Telegraph cloud overhead with warning dust
                if (m.age % 3 === 0) dust(p.Center.X + (Math.random() - 0.5) * 36, p.Center.Y + 8, DUST_GOLD, 0, 1.8, 1.0, true);
                return;
            }
            if (m.age === 22) {
                const strikeY = a1 || (p.Center.Y + 260);
                m.bolts = buildBoltPts(p.Center.X, p.Center.Y + 12, p.Center.X, strikeY);
                p.hostile = true;
                // Expand hitbox down the lightning column for clean vanilla collision
                const len = Math.max(80, Math.min(340, strikeY - p.Center.Y));
                p.width = 34;
                p.height = Math.round(len);
                p.position = Vector2.new(m.x0 - p.width / 2, m.y0);
                sound(SoundID.Item122, m.x0, strikeY, 0.9, -0.1, 0.05);
                for (let i = 0; i < 14; i++) {
                    const ang = (Math.PI * 2 * i) / 14;
                    dust(m.x0, strikeY, DUST_GOLD2, Math.cos(ang) * 4.5, Math.sin(ang) * 3.5, 1.35, true);
                }
            }
            if (m.age > 30) p.hostile = false;
            light(m.x0, m.y0 + 90, 0.85, 0.7, 0.25);
        }
    }

    OnKill(p) { meta.delete(p.whoAmI); }

    PreDraw(p) {
        try {
            const kind = Math.round(p.ai.get_Item(0));
            const m = meta.get(p.whoAmI) || { age: 1, kind, x0: p.Center.X, y0: p.Center.Y };
            const cx = p.Center.X, cy = p.Center.Y;

            // ---- 0: Giant Pillar Ground Shockwave ----
            if (kind === MK_PROJ_SHOCKWAVE) {
                const edge = fxTexture('TerraEdge'), ray = fxTexture('Ray');
                const fade = Math.min(1, p.timeLeft / 12);
                const hScale = 1.0 + Math.sin(m.age * 0.25) * 0.15;
                drawGlow(cx, cy, 34 * fade, glow(255, 195, 55, 0.55 * fade));
                if (edge) {
                    drawFX(edge, cx, cy, glow(255, 185, 45, 0.92 * fade), -Math.PI / 2, edge.Width / 2, edge.Height / 2, 1.05 * hScale, 1.35 * fade);
                    drawFX(edge, cx, cy - 4, glow(255, 240, 150, 0.95 * fade), -Math.PI / 2, edge.Width / 2, edge.Height / 2, 0.82 * hScale, 0.7 * fade);
                }
                if (ray) {
                    drawFX(ray, cx, cy + 12, glow(220, 60, 40, 0.65 * fade), p.rotation, ray.Width / 2, ray.Height / 2, 0.95, 0.75 * fade);
                }
                return false;
            }

            // ---- 1: Golden Cloud Burst Orb ----
            if (kind === MK_PROJ_CLOUD_ORB) {
                const cloud = fxTexture('StormCloud'), ring = fxTexture('Ring');
                const bursting = m.age >= 26;
                const k = bursting ? Math.max(0, (44 - m.age) / 18) : Math.min(1, m.age / 24);
                const rad = bursting ? (28 + (m.age - 26) * 2.2) : (16 + k * 8);
                drawGlow(cx, cy, rad, glow(255, 200, 60, 0.65 * (bursting ? k : 0.75)));
                if (ring) {
                    const rSc = (rad * 2) / ring.Width;
                    drawFX(ring, cx, cy, glow(255, 225, 105, (bursting ? 0.9 : 0.55) * k), m.age * 0.12, ring.Width / 2, ring.Height / 2, rSc, rSc);
                }
                if (cloud && !bursting) {
                    drawFX(cloud, cx, cy, Color.new(255, 220, 110, 235), 0, cloud.Width / 2, cloud.Height / 2, 1.8, 1.8);
                }
                return false;
            }

            // ---- 2: Spinning Triangular Water Drill ----
            if (kind === MK_PROJ_WATER_DRILL) {
                const gather = Math.max(12, Math.round(p.ai.get_Item(1)) || 18);
                const form = m.age < gather ? Math.max(0.22, m.age / gather) : 1.0;
                const rot = p.rotation;
                const spin = m.age * (m.age < gather ? 0.35 : 0.52);
                const edge = fxTexture('TerraEdge'), swirl = fxTexture('Swirl'), ring = fxTexture('Ring');
                if (m.age < gather && ring) {
                    const rSc = (42 * (1.15 - form * 0.7)) / ring.Width;
                    drawFX(ring, cx, cy, glow(75, 200, 255, 0.55 * form), spin, ring.Width / 2, ring.Height / 2, rSc, rSc);
                }
                drawGlow(cx, cy, 24 * form, glow(45, 165, 255, 0.55 * form));
                if (edge) {
                    const ox = edge.Width / 2, oy = edge.Height / 2;
                    const fwdX = Math.cos(rot), fwdY = Math.sin(rot);
                    const perpX = -fwdY, perpY = fwdX;
                    for (let k = 0; k < 3; k++) {
                        const phase = spin + (k * Math.PI * 2) / 3;
                        const s = Math.sin(phase), c = Math.cos(phase);
                        const bx = cx + perpX * s * 7.5 * form - fwdX * 3 * form;
                        const by = cy + perpY * s * 7.5 * form - fwdY * 3 * form;
                        const col = c >= 0 ? glow(135, 235, 255, 0.92 * form) : glow(40, 135, 235, 0.72 * form);
                        drawFX(edge, bx, by, col, rot - s * 0.24, ox, oy, 0.72 * form, 0.54 * (0.65 + 0.35 * c) * form);
                    }
                    drawFX(edge, cx + fwdX * 4 * form, cy + fwdY * 4 * form, glow(220, 250, 255, 0.95 * form), rot, ox, oy, 0.76 * form, 0.38 * form);
                }
                if (swirl) {
                    drawFX(swirl, cx - Math.cos(rot) * 10 * form, cy - Math.sin(rot) * 10 * form,
                        glow(80, 205, 255, 0.7 * form), spin * 1.3, swirl.Width / 2, swirl.Height / 2, 0.3 * form, 0.48 * form);
                }
                return false;
            }

            // ---- 3: Gale Cyclone ----
            if (kind === MK_PROJ_GALE_CYCLONE) {
                const swirl = fxTexture('Swirl'), ring = fxTexture('Ring');
                const fade = Math.min(1, p.timeLeft / 20);
                drawGlow(cx, cy, 42 * fade, glow(135, 255, 200, 0.4 * fade));
                for (let i = 0; i < 6; i++) {
                    const f = i / 5;
                    const ly = cy + (26 - f * 54);
                    const lw = 0.45 + f * 0.65, lh = lw * 0.48;
                    const wobble = Math.sin(m.age * 0.26 + i * 1.1) * 4;
                    if (swirl) drawFX(swirl, cx + wobble, ly, glow(155, 255, 215, (0.5 + 0.35 * f) * fade), m.age * 0.3 + i * 0.7, swirl.Width / 2, swirl.Height / 2, lw, lh);
                    if (ring && i % 2 === 1) drawFX(ring, cx + wobble, ly, glow(235, 255, 235, 0.45 * fade), -m.age * 0.24, ring.Width / 2, ring.Height / 2, lw * 0.55, lh * 0.55);
                }
                return false;
            }

            // ---- 4: Pluck-a-Hair Golden Mirage Clone ----
            if (kind === MK_PROJ_MIRAGE_CLONE) {
                const fade = Math.min(1, p.timeLeft / 12) * Math.min(1, m.age / 6);
                if (m.age < 22) {
                    bossDrawSightline(cx, cy, p.rotation, 240, 255, 205, 70, 0.42 * (m.age / 22), 0.14);
                }
                drawGlow(cx, cy, 34 * fade, glow(255, 200, 65, 0.42 * fade));
                const bossType = ModNPC.getTypeByName('MonkeyKingBoss');
                const tex = bossType ? Terraria.GameContent.TextureAssets.Npc[bossType]?.Value : null;
                if (tex) {
                    const frameIdx = m.age < 22 ? 10 : (m.age < 38 ? 11 : 12);
                    const flip = (p.direction || 1) < 0;
                    const col = Color.new(255, 215, 105, Math.round(210 * fade));
                    Main.spriteBatch[DRAW](
                        tex,
                        Vector2.new(cx - Main.screenPosition.X, p.position.Y + p.height - Main.screenPosition.Y),
                        Rectangle.new(0, frameIdx * 112, 96, 112),
                        col,
                        m.age >= 22 ? (flip ? -0.18 : 0.18) : 0,
                        Vector2.new(48, 95),
                        Vector2.new(0.95, 0.95),
                        flip ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None,
                        0
                    );
                }
                return false;
            }

            // ---- 5: Somersault Thundercloud Lightning ----
            if (kind === MK_PROJ_THUNDER) {
                const cloud = fxTexture('StormCloud'), ray = fxTexture('Ray');
                const fade = Math.min(1, p.timeLeft / 12);
                const ox = m.x0, oy = m.y0;
                const strikeY = Number(p.ai.get_Item(1)) || (oy + 260);
                if (m.age < 22) {
                    const warn = m.age / 22;
                    bossDrawSightline(ox, oy + 12, Math.PI / 2, Math.max(40, strikeY - oy - 12), 255, 215, 80, 0.35 * warn, 0.14);
                } else if (m.age <= 38 && ray && m.bolts) {
                    const bFade = Math.max(0, 1 - (m.age - 22) / 16);
                    for (let i = 0; i < m.bolts.length - 1; i++) {
                        const A = m.bolts[i], B = m.bolts[i + 1];
                        const dx = B.X - A.X, dy = B.Y - A.Y, len = Math.hypot(dx, dy);
                        const ang = Math.atan2(dy, dx);
                        drawFX(ray, (A.X + B.X) * 0.5, (A.Y + B.Y) * 0.5, glow(255, 195, 55, 0.92 * bFade), ang, ray.Width / 2, ray.Height / 2, (len + 6) / ray.Width, 1.45 * bFade);
                        drawFX(ray, (A.X + B.X) * 0.5, (A.Y + B.Y) * 0.5, glow(255, 252, 210, 0.95 * bFade), ang, ray.Width / 2, ray.Height / 2, (len + 4) / ray.Width, 0.65 * bFade);
                    }
                    drawFlare(ox, strikeY, 1.15 * bFade, glow(255, 235, 120, 0.95 * bFade), m.age * 0.3);
                }
                drawGlow(ox, oy, 42 * fade, glow(255, 200, 70, 0.55 * fade));
                if (cloud) {
                    const cox = cloud.Width / 2, coy = cloud.Height / 2;
                    drawFX(cloud, ox - 16, oy + 3, Color.new(205, 150, 50, Math.round(235 * fade)), 0, cox, coy, 2.4, 2.2);
                    drawFX(cloud, ox + 16, oy + 3, Color.new(205, 150, 50, Math.round(235 * fade)), 0, cox, coy, 2.4, 2.2);
                    drawFX(cloud, ox, oy - 2, Color.new(255, 228, 125, Math.round(250 * fade)), 0, cox, coy, 2.9, 2.5);
                }
                return false;
            }
            return false;
        } catch (_) {
            return true;
        }
    }
}
