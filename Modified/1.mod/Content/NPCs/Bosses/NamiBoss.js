import {
    surgeBegin, surgeTick, surgeDraw,
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossCameraShake, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
import { sound, dust } from './../../Sticks/StickKit.js';

const { Vector2, Color, Rectangle, Effects } = Modules;
const { Main } = Terraria;
const NEW = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

const DUST_CLOUD = 16;
const DUST_ELECTRIC = 226;
const DUST_ICE = 135;
const DUST_FIRE = 6;

const states = new Map();
const TIPS = [[69, 66], [81, 77], [85, 77], [60, 26]];
let intro = null;
let drawError = false;

export function namiIntro() {
    if (!intro || Main.gameMenu) return null;
    const n = Main.npc[intro.id];
    return n && n.active && n.type === ModNPC.getTypeByName('NamiBoss') ? intro : null;
}

export function finishNamiIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

function mem(n) {
    let m = states.get(n.whoAmI);
    if (!m) {
        m = bossAnimInit({
            stage: 'arrival', clock: 0, age: 0, frame: 0, cooldown: 54, last: '',
            weaveT: 0, weaveSide: 1,
            mirages: [], lanceNodes: [],
        });
        states.set(n.whoAmI, m);
    }
    return m;
}

function staffTip(n, m) {
    const t = TIPS[Math.floor(m.frame / 4)] || TIPS[0];
    return {
        X: n.Center.X + (t[0] - 56) * (n.direction || 1),
        Y: n.position.Y + n.height + (m.bob || 0) + t[1] - 113,
    };
}

function spawnProj(n, type, x, y, vx, vy, damage, ai0 = 0, ai1 = 0, ai2 = 0) {
    try {
        const kb = (type === 'NamiWeatherBall' && ai1 === 3) ? 9 : 2.5;
        Terraria.Projectile[NEW](
            n.GetSpawnSource_ForProjectile(), Vector2.new(x, y), Vector2.new(vx, vy),
            ModProjectile.getTypeByName(type), damage, kb, Main.myPlayer,
            ai0, ai1, ai2, null
        );
    } catch (e) { tl.log('[Nami] attack failed: ' + e); }
}

function chooseAttack(m, phase2) {
    const pool = ['weatherCombo', 'mirageTempo', 'thunderlance', 'cycloneTempo'];
    if (phase2) pool.push('thunderstormTempo');
    const opts = pool.filter(s => s !== m.last);
    return opts[Math.floor(Math.random() * opts.length)];
}

export function namiFightReady(npc) {
    const m = states.get(npc.whoAmI);
    return !!m && !['arrival', 'dialogue'].includes(m.stage);
}

export class NamiBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 16;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 3;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 32; n.height = 54; n.aiStyle = -1; n.boss = true;
        n.lifeMax = 4200; n.defense = 11; n.damage = 0; n.knockBackResist = 0;
        n.noGravity = true; n.noTileCollide = true; n.npcSlots = 10; n.dontTakeDamage = true;
        n.HitSound = Terraria.ID.SoundID.NPCHit1; n.DeathSound = Terraria.ID.SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 4, 0, 0);
    }

    OnSpawn(n) { states.delete(n.whoAmI); if (intro && intro.id === n.whoAmI) intro = null; }
    OnKill(n) { states.delete(n.whoAmI); if (intro && intro.id === n.whoAmI) intro = null; }
    CheckActive() { return false; }
    ModifyNPCLoot(loot) { loot.Add(Terraria.GameContent.ItemDropRules.ItemDropRule.Common(ModItem.getTypeByName('ClimaTactStick'), 1, 1, 1)); }
    FindFrame(n, h) { const f = n.frame; f.Y = mem(n).frame * h; n.frame = f; }

    HitEffect(n, hitDirection, damage) {
        bossOnHit(n, states.get(n.whoAmI), hitDirection, damage, {
            dustId: DUST_ELECTRIC, r: 125, g: 215, b: 255, deathSound: Terraria.ID.SoundID.Item122
        });
    }

    PreDraw(n, sb, screen) {
        const m = mem(n);
        try {
            const tex = Terraria.GameContent.TextureAssets.Npc[n.type].Value;
            if (!tex) return true;

            // Arrival squall vortex
            if (m.stage === 'arrival') {
                const a = Math.min(1, m.clock / 20) * Math.min(1, Math.max(0, (90 - m.clock) / 18));
                const ring = fxTexture('Ring'), sw = fxTexture('Swirl');
                drawGlow(n.Center.X, n.Center.Y, 56 * a, glow(100, 185, 255, 0.5 * a));
                if (sw) drawFX(sw, n.Center.X, n.Center.Y, glow(160, 225, 255, 0.65 * a), -m.clock * 0.14, sw.Width / 2, sw.Height / 2, 0.9 * a, 0.9 * a);
                if (ring) drawFX(ring, n.Center.X, n.Center.Y, glow(180, 230, 255, 0.8 * a), m.clock * 0.04, ring.Width / 2, ring.Height / 2, 0.8 * a, 0.8 * a);
                if (m.clock < 15) return false;
            }

            // Wind-current slipstream under Nami's boots whenever airborne & moving (makes sky-surfing look natural!)
            if (namiFightReady(n)) {
                const sw = fxTexture('Swirl');
                const footX = n.Center.X, footY = n.position.Y + n.height + (m.bob || 0) - 2;
                const spd = Math.hypot(n.velocity.X, n.velocity.Y);
                if (sw && (spd > 1.2 || m.stage === 'weave' || m.stage === 'mirageTempo')) {
                    const k = Math.min(1, 0.35 + spd * 0.1);
                    drawFX(sw, footX, footY + 3, glow(175, 225, 255, 0.48 * k), m.age * 0.22 * (n.direction || 1), sw.Width / 2, sw.Height / 2, 0.62 * k, 0.20 * k);
                    drawGlow(footX, footY + 2, 18 * k, glow(140, 210, 255, 0.28 * k));
                }
            }

            // Mirage Tempo shimmering illusion decoys!
            if (m.stage === 'mirageTempo' && m.mirages && m.mirages.length > 0 && m.clock >= 10 && m.clock <= 54) {
                const fade = Math.min(1, (m.clock - 10) / 10) * Math.min(1, Math.max(0, (54 - m.clock) / 10));
                const frame = Rectangle.new(0, m.frame * 128, 112, 128);
                for (let i = 0; i < m.mirages.length; i++) {
                    const mg = m.mirages[i];
                    // Subtle heat-haze shimmer distinguishes mirages for observant players!
                    const shimmerX = Math.sin(m.clock * 0.55 + i * 2.1) * 3.5;
                    const shimmerA = fade * (0.64 + Math.sin(m.clock * 0.4 + i) * 0.12);
                    const mCol = Color.new(
                        Math.round(185 * shimmerA),
                        Math.round(225 * shimmerA),
                        Math.round(255 * shimmerA),
                        Math.round(210 * shimmerA)
                    );
                    const mPos = Vector2.new(mg.x + shimmerX - screen.X, mg.y + (m.bob || 0) - screen.Y);
                    sb[DRAW](
                        tex, mPos, frame, mCol, m.rot * 0.6,
                        Vector2.new(56, 113), Vector2.new(m.sx || 1, m.sy || 1),
                        mg.dir < 0 ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0
                    );
                    drawGlow(mg.x + shimmerX, mg.y - 24, 24 * fade, glow(140, 215, 255, 0.22 * fade));
                }
            }

            // Thunderlance Tempo electric warning filaments linking node pairs before detonation
            if (m.stage === 'thunderlance' && m.lanceNodes && m.lanceNodes.length >= 2 && m.clock >= 22 && m.clock < 56) {
                const warnFrac = (m.clock - 22) / 34;
                const seed = Math.floor(Number(Main.GameUpdateCount) / 2);
                const pulse = 0.28 + warnFrac * 0.62 + (m.clock >= 44 ? Math.sin(m.clock * 0.9) * 0.2 : 0);
                for (let i = 0; i < m.lanceNodes.length; i++) {
                    const A = m.lanceNodes[i];
                    const B = m.lanceNodes[(i + 1) % m.lanceNodes.length];
                    if (m.lanceNodes.length === 2 && i > 0) break;
                    drawBolt(A.x, A.y, B.x, B.y, glow(255, 235, 110, pulse), 0.12 + warnFrac * 0.1, 6, 8, seed + i * 7);
                }
            }

            const phase2 = n.life < n.lifeMax * 0.5 && namiFightReady(n);
            if (phase2) {
                drawGlow(n.Center.X, n.Center.Y, 26 + Math.sin(m.age * 0.2) * 4, glow(125, 205, 255, 0.22));
            }

            const arrScale = m.stage === 'arrival' ? Math.max(0.15, Math.min(1, (m.clock - 15) / 25)) : 1;
            bossDrawSprite(sb, tex, n, screen, m, {
                fw: 112, fh: 128, ox: 56, oy: 113,
                trailColor: [145, 220, 255],
                scaleX: arrScale, scaleY: arrScale,
            });

            surgeDraw(n, m, 120, 205, 255);

            // Clima-Tact tip elemental glow during attacks
            if (m.stage === 'weatherCombo' || m.stage === 'cycloneTempo' || m.stage === 'thunderlance' || m.stage === 'thunderstormTempo' || m.stage === 'mirageTempo') {
                const t = staffTip(n, m);
                const isElec = m.stage === 'thunderlance' || m.stage === 'thunderstormTempo';
                drawGlow(t.X, t.Y, isElec ? 22 : 14, glow(isElec ? 255 : 165, isElec ? 235 : 225, isElec ? 110 : 255, 0.72));
                if (m.stage === 'mirageTempo' && m.clock >= 24 && m.clock < 48) {
                    // Subtle golden glint tells observant players which Nami is real!
                    drawFlare(t.X, t.Y, 0.7, glow(255, 240, 140, 0.85), m.clock * 0.14);
                }
            }
            return false;
        } catch (e) {
            if (!drawError) { drawError = true; tl.log('[Nami] draw: ' + e); }
            return true;
        }
    }

    AI(n) {
        if (n.target < 0 || n.target >= Main.maxPlayers || !Main.player[n.target] || !Main.player[n.target].active || Main.player[n.target].dead) {
            n.TargetClosest(true);
        }
        const p = n.target >= 0 && n.target < Main.maxPlayers ? Main.player[n.target] : null;
        const m = mem(n);
        if (!p || !p.active || p.dead) {
            if (intro && intro.id === n.whoAmI) intro = null;
            n.damage = 0; n.dontTakeDamage = true;
            n.velocity = Vector2.new(0, -8); n.EncourageDespawn(10); return;
        }

        const phase2 = n.life < n.lifeMax * 0.5;
        m.age++; m.clock++;
        n.damage = 0;
        n.direction = p.Center.X >= n.Center.X ? 1 : -1;
        n.spriteDirection = -n.direction;

        // Arrival
        if (m.stage === 'arrival') {
            n.dontTakeDamage = true; n.velocity = Vector2.new(0, 0);
            m.frame = Math.floor(m.clock / 12) % 4;
            if (m.clock === 1) sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.75, 0.1, 0);
            bossAnimStep(n, m, { bankFactor: 0, targetRot: 0, bobAmp: 2.5 });
            if (m.clock >= 90) { m.stage = 'dialogue'; m.clock = 0; intro = { id: n.whoAmI, done: false }; }
            return;
        }

        if (m.stage === 'dialogue') {
            n.dontTakeDamage = true; n.velocity = Vector2.new(0, 0);
            m.frame = Math.floor(m.clock / 12) % 4;
            bossAnimStep(n, m, { bankFactor: 0, targetRot: 0, bobAmp: 2.5 });
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                intro = null; m.stage = 'weave'; m.cooldown = 48; m.clock = 0;
                m.weaveSide = n.Center.X >= p.Center.X ? 1 : -1;
            }
            return;
        }

        n.dontTakeDamage = false;

        // Phase-2 awakening surge
        surgeBegin(n, m, 'weave', DUST_ELECTRIC);
        if (m.stage === 'surge') {
            n.velocity = Vector2.new(n.velocity.X * 0.82, n.velocity.Y * 0.82);
            m.frame = 12 + Math.floor(m.clock / 9) % 4;
            surgeTick(n, m, 120, 205, 255, DUST_ELECTRIC);
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 3 });
            if (m.clock >= 62) {
                // Immediately showcase Phase-2 Rolling Thunderstorm Tempo!
                m.stage = 'thunderstormTempo'; m.last = 'thunderstormTempo'; m.clock = 0;
            }
            return;
        }

        // Breezy wind dust beneath feet during movement
        if (Math.hypot(n.velocity.X, n.velocity.Y) > 2.8 && m.age % 4 === 0 && Main.netMode !== 2) {
            try { dust(n.Center.X, n.position.Y + n.height - 2, DUST_CLOUD, -n.velocity.X * 0.25, 0.2, 0.9, true); } catch (e) { }
        }

        // ---- MOVEMENT: Breezy S-Curve Wind Surfing ----
        if (m.stage === 'weave') {
            m.weaveT += phase2 ? 0.052 : 0.04;
            const desiredX = p.Center.X + Math.sin(m.weaveT) * 275 * m.weaveSide;
            const desiredY = p.Center.Y - 120 + Math.cos(m.weaveT * 1.6) * 75;
            const maxSpd = phase2 ? 8.0 : 6.6;
            const vx = Math.max(-maxSpd, Math.min(maxSpd, (desiredX - n.Center.X) * 0.06));
            const vy = Math.max(-5.8, Math.min(5.8, (desiredY - n.Center.Y) * 0.06));
            n.velocity = Vector2.new(n.velocity.X * 0.86 + vx * 0.14, n.velocity.Y * 0.86 + vy * 0.14);

            const moving = Math.hypot(n.velocity.X, n.velocity.Y) > 1.6;
            m.frame = moving ? 4 + Math.floor(m.age / 7) % 4 : Math.floor(m.age / 10) % 4;
            bossAnimStep(n, m, {
                bankFactor: 0.036, maxBank: 0.28, bobAmp: 3.5,
                recordTrail: moving && (phase2 || Math.hypot(n.velocity.X, n.velocity.Y) > 4.5), trailRate: 3,
            });
            if (--m.cooldown <= 0) {
                const next = chooseAttack(m, phase2);
                m.stage = next; m.last = next; m.clock = 0;
                m.mirages = []; m.lanceNodes = [];
            }
            return;
        }

        // ---- ATTACK 1: True Cool + Heat Ball Storm Synthesis! ----
        if (m.stage === 'weatherCombo') {
            n.velocity = Vector2.new(n.velocity.X * 0.86, n.velocity.Y * 0.86);
            const beat = m.clock % 22;
            m.frame = beat < 7 ? 8 : beat < 12 ? 9 : beat < 17 ? 10 : 11;
            const t = staffTip(n, m);
            const aimA = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);

            // Launch Cool (blue) & Heat (orange) simultaneously on converging arcs so they ACTUALLY fuse into a Thundercloud!
            if (m.clock === 16 || (phase2 && m.clock === 44)) {
                const spread = 0.58;
                const sp = phase2 ? 8.2 : 7.4;
                // Cool ball launched high-arc with +curl; Heat ball launched low-arc with -curl -> guaranteed midair collision ~240px out!
                spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(aimA - spread) * sp, Math.sin(aimA - spread) * sp, phase2 ? 28 : 23, 0.028, 0, 0);
                spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(aimA + spread) * sp, Math.sin(aimA + spread) * sp, phase2 ? 28 : 23, -0.028, 1, 0);
                bossImpulse(m, 1.18, 0.86, -n.direction * 0.1);
                bossDustBurst(t.X, t.Y, 6, DUST_ICE, 2.8, 0.9);
                bossDustBurst(t.X, t.Y, 6, DUST_FIRE, 2.8, 0.9);
                sound(Terraria.ID.SoundID.Item85, t.X, t.Y, 0.75, 0.25, 0);
            }
            // Follow with a snappy Thunder Ball through the center lane
            if (m.clock === 34 || (phase2 && m.clock === 62)) {
                const leadA = Math.atan2(p.Center.Y + p.velocity.Y * 10 - t.Y, p.Center.X + p.velocity.X * 10 - t.X);
                spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(leadA) * (phase2 ? 10.2 : 8.8), Math.sin(leadA) * (phase2 ? 10.2 : 8.8), phase2 ? 32 : 26, 0, 2, 0);
                bossImpulse(m, 1.22, 0.84, -n.direction * 0.12);
                sound(Terraria.ID.SoundID.Item12, t.X, t.Y, 0.72, 0.2, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.02, bobAmp: 2.5 });
            if (m.clock >= (phase2 ? 78 : 56)) { m.stage = 'weave'; m.cooldown = phase2 ? 28 : 42; }
            return;
        }

        // ---- ATTACK 2: Signature Mirage Tempo (Real Nami + 2 Heat-Haze Decoys!) ----
        if (m.stage === 'mirageTempo') {
            n.velocity = Vector2.new(n.velocity.X * 0.8, n.velocity.Y * 0.8);
            if (m.clock === 8) {
                // Burst into mist and split into 3 flanking vantage spots around the player!
                bossDustBurst(n.Center.X, n.Center.Y, 14, DUST_CLOUD, 4.2, 1.35);
                sound(Terraria.ID.SoundID.Item25, n.Center.X, n.Center.Y, 0.85, 0.15, 0);
                const spots = [
                    { x: p.Center.X - 245, y: p.Center.Y - 75 },
                    { x: p.Center.X + 245, y: p.Center.Y - 75 },
                    { x: p.Center.X + (Math.random() < 0.5 ? -135 : 135), y: p.Center.Y - 195 },
                ];
                const realIdx = Math.floor(Math.random() * spots.length);
                const rs = spots[realIdx];
                n.Center = Vector2.new(
                    Math.max(96, Math.min(Main.maxTilesX * 16 - 96, rs.x)),
                    Math.max(96, Math.min(Main.maxTilesY * 16 - 96, rs.y))
                );
                n.velocity = Vector2.new(0, 0);
                m.mirages = [];
                for (let i = 0; i < spots.length; i++) {
                    if (i === realIdx) continue;
                    const s = spots[i];
                    const sx = Math.max(96, Math.min(Main.maxTilesX * 16 - 96, s.x));
                    const sy = Math.max(96, Math.min(Main.maxTilesY * 16 - 96, s.y));
                    m.mirages.push({ x: sx, y: sy + n.height / 2, dir: p.Center.X >= sx ? 1 : -1 });
                    bossDustBurst(sx, sy, 10, DUST_CLOUD, 3.5, 1.2);
                }
                bossDustBurst(n.Center.X, n.Center.Y, 10, DUST_CLOUD, 3.5, 1.2);
                bossImpulse(m, 0.78, 1.24, 0);
            }

            m.frame = m.clock < 38 ? 8 : m.clock < 45 ? 9 : m.clock < 52 ? 10 : 11;
            if (m.clock === 46) {
                // Real Nami fires a blazing Cyclone + flanking Thunder Balls while decoys puff away into steam!
                const t = staffTip(n, m);
                const a = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);
                spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a) * (phase2 ? 10.8 : 9.4), Math.sin(a) * (phase2 ? 10.8 : 9.4), phase2 ? 38 : 31, 0, 3, 0);
                if (phase2) {
                    spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a - 0.24) * 9.2, Math.sin(a - 0.24) * 9.2, 28, 0, 2, 0);
                    spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a + 0.24) * 9.2, Math.sin(a + 0.24) * 9.2, 28, 0, 2, 0);
                }
                for (const mg of m.mirages) bossDustBurst(mg.x, mg.y - 24, 12, DUST_CLOUD, 3.8, 1.3);
                bossImpulse(m, 1.25, 0.80, -n.direction * 0.14);
                sound(Terraria.ID.SoundID.Item34, t.X, t.Y, 0.85, 0.2, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 3 });
            if (m.clock >= 64) { m.mirages = []; m.stage = 'weave'; m.cooldown = phase2 ? 28 : 44; }
            return;
        }

        // ---- ATTACK 3: Thunderlance Tempo (Paired Electric Nodes -> Cross-Arena Lightning Lance!) ----
        if (m.stage === 'thunderlance') {
            n.velocity = Vector2.new(n.velocity.X * 0.85, n.velocity.Y * 0.85);
            m.frame = m.clock < 48 ? 12 + Math.floor(m.clock / 8) % 4 : 10;

            if (m.clock === 20) {
                const count = phase2 ? 3 : 2;
                m.lanceNodes = [];
                const baseA = Math.random() * Math.PI;
                for (let i = 0; i < count; i++) {
                    const a = baseA + (Math.PI * 2 * i) / count;
                    const dist = count === 2 ? 235 : 225;
                    const nx = p.Center.X + Math.cos(a) * dist;
                    const ny = p.Center.Y + Math.sin(a) * dist * 0.72;
                    m.lanceNodes.push({ x: nx, y: ny });
                    // Spawn hovering Thunder Node (NamiWeatherBall mode 4)
                    spawnProj(n, 'NamiWeatherBall', nx, ny, 0, 0, phase2 ? 26 : 22, 0, 4, 0);
                    bossDustBurst(nx, ny, 8, DUST_ELECTRIC, 3.2, 1.1);
                }
                bossImpulse(m, 0.88, 1.18, 0);
                sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.8, 0.3, 0);
            }

            if (m.clock === 56 && m.lanceNodes.length >= 2) {
                // Snap blazing electric lances directly between every pair of Thunder Nodes!
                for (let i = 0; i < m.lanceNodes.length; i++) {
                    const A = m.lanceNodes[i];
                    const B = m.lanceNodes[(i + 1) % m.lanceNodes.length];
                    if (m.lanceNodes.length === 2 && i > 0) break;
                    const ang = Math.atan2(B.y - A.y, B.x - A.x);
                    const len = Math.hypot(B.x - A.x, B.y - A.y);
                    spawnProj(n, 'NamiLightning', A.x, A.y, 0, 0, phase2 ? 42 : 34, ang, 1, len);
                }
                bossImpulse(m, 1.26, 0.80, 0);
                bossCameraShake(n.Center, 5.5, 12);
                sound(Terraria.ID.SoundID.Item122, p.Center.X, p.Center.Y, 0.95, 0.05, 0);
            }

            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 3 });
            if (m.clock >= 74) { m.lanceNodes = []; m.stage = 'weave'; m.cooldown = phase2 ? 32 : 48; }
            return;
        }

        // ---- ATTACK 4: Cyclone Tempo (Swirling Gust Pincer) ----
        if (m.stage === 'cycloneTempo') {
            // Keep drifting sideways while whipping out cyclones
            n.velocity = Vector2.new(n.velocity.X * 0.88 + m.weaveSide * 0.35, n.velocity.Y * 0.86);
            m.frame = m.clock < 20 ? 8 : m.clock < 30 ? 9 : m.clock < 42 ? 10 : 11;
            if (m.clock === 26 || (phase2 && m.clock === 44)) {
                const t = staffTip(n, m);
                const a = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);
                const sp = phase2 ? 10.2 : 9.0;
                if (phase2 && m.clock === 44) {
                    spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a - 0.22) * sp, Math.sin(a - 0.22) * sp, 36, 0.014, 3, 0);
                    spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a + 0.22) * sp, Math.sin(a + 0.22) * sp, 36, -0.014, 3, 0);
                } else {
                    spawnProj(n, 'NamiWeatherBall', t.X, t.Y, Math.cos(a) * sp, Math.sin(a) * sp, phase2 ? 38 : 31, 0, 3, 0);
                }
                bossImpulse(m, 1.24, 0.82, -n.direction * 0.14);
                sound(Terraria.ID.SoundID.Item34, t.X, t.Y, 0.85, 0.2, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.03, bobAmp: 2.5, recordTrail: m.clock >= 24 && m.clock <= 50, trailRate: 3 });
            if (m.clock >= (phase2 ? 64 : 52)) { m.stage = 'weave'; m.cooldown = phase2 ? 28 : 44; }
            return;
        }

        // ---- ATTACK 5 (Phase 2): Rolling Thunderstorm Tempo (Zeus 3-Cloud Squall Front!) ----
        if (m.stage === 'thunderstormTempo') {
            n.velocity = Vector2.new(n.velocity.X * 0.86, n.velocity.Y * 0.86);
            m.frame = 12 + Math.floor(m.clock / 8) % 4;
            if (m.clock === 22) {
                spawnProj(n, 'NamiThunderCloud', p.Center.X - 180, p.Center.Y - 185, 0, 0, 36, 0, 1, 0);
                bossImpulse(m, 0.90, 1.15, 0);
                sound(Terraria.ID.SoundID.Item8, n.Center.X, n.Center.Y, 0.7, -0.35, 0);
            }
            if (m.clock === 34) {
                // Center cloud tracks the player!
                spawnProj(n, 'NamiThunderCloud', p.Center.X, p.Center.Y - 195, 0, 0, 40, p.whoAmI + 1, 0, 0);
                bossImpulse(m, 0.86, 1.20, 0);
                sound(Terraria.ID.SoundID.Item8, n.Center.X, n.Center.Y, 0.8, -0.45, 0);
            }
            if (m.clock === 46) {
                spawnProj(n, 'NamiThunderCloud', p.Center.X + 180, p.Center.Y - 185, 0, 0, 36, 0, 1, 0);
                bossImpulse(m, 0.90, 1.15, 0);
                sound(Terraria.ID.SoundID.Item8, n.Center.X, n.Center.Y, 0.7, -0.35, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 4 });
            if (m.clock >= 72) { m.stage = 'weave'; m.cooldown = 44; }
        }
    }
}
