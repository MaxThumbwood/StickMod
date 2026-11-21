import {
    surgeBegin, surgeTick, surgeDraw,
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossCameraShake, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow, sparkle } from './../../Sticks/StickFX.js';
import { sound, dust } from './../../Sticks/StickKit.js';

const { Vector2, Color } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const SOLID = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];

const DUST_PINK = 242;
const DUST_GOLD = 228;

const memories = new Map();
let intro = null;
let drawError = false;

export function sailorIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('SailorMoonBoss') ? intro : null;
}

export function finishSailorIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

function memory(npc) {
    let m = memories.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            stage: 'portal', clock: 0, age: 0, cooldown: 58, last: '', serial: 0,
            angle: 0, sweepRate: 0, dir: 1, frame: 0,
            orbitAngle: -0.6, orbitDir: 1, danceSide: 1, healed: 0,
        });
        memories.set(npc.whoAmI, m);
    }
    return m;
}

// Frame-local wand-tip pixels relative to the 96x112 sprite and its bottom anchor.
const WAND_TIPS = [
    [59,49],[59,49],[59,49],[59,49],[59,49],[59,48],[59,47],[59,48],
    [71,62],[71,61],[71,60],[71,61],[77,42],[75,38],[73,36],[71,35],
    [79,55],[79,56],[79,59],[79,60]
];

function wandTip(npc, m) {
    const tip = WAND_TIPS[m.frame] || WAND_TIPS[4];
    const dir = npc.direction || 1;
    return {
        X: npc.Center.X + (tip[0] - 48) * dir,
        Y: npc.position.Y + npc.height + (m.bob || 0) + tip[1] - (95 + (m.anchorShift || 0)),
    };
}

export function moonBeamPose(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return null;
    const npc = Main.npc[id], m = memories.get(id);
    if (!npc || !npc.active || npc.type !== ModNPC.getTypeByName('SailorMoonBoss') || !m || m.stage !== 'beam' || m.serial !== serial) return null;
    const a = m.angle, tip = wandTip(npc, m), x0 = tip.X, y0 = tip.Y;
    let length = 580;
    for (let d = 8; d <= 580; d += 8) {
        try {
            if (SOLID(Vector2.new(x0 + Math.cos(a) * d - 2, y0 + Math.sin(a) * d - 2), 4, 4)) {
                length = Math.max(0, d - 8);
                break;
            }
        } catch (e) { length = 0; break; }
    }
    return {
        x0, y0,
        x1: x0 + Math.cos(a) * length,
        y1: y0 + Math.sin(a) * length,
        angle: a, length,
        active: m.clock >= 44 && m.clock <= 78,
        locked: m.clock >= 30 && m.clock < 44,
        clock: m.clock,
    };
}

// Beam hits heal Sailor Moon up to 16 HP per cast, echoing the Moon Stick.
export function moonBossBeamHit(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return;
    const npc = Main.npc[id], m = memories.get(id);
    if (!npc || !npc.active || npc.life <= 0 || npc.type !== ModNPC.getTypeByName('SailorMoonBoss') || !m || m.stage !== 'beam' || m.serial !== serial || m.clock < 44 || m.clock > 78) return;
    const heal = Math.max(0, Math.min(2, 16 - (m.healed || 0), npc.lifeMax - npc.life));
    if (!heal) return;
    npc.life += heal;
    m.healed = (m.healed || 0) + heal;
    try { npc.HealEffect(heal, true); } catch (e) { }
}

function spawnStar(npc, x, y, vx, vy, damage, ai0, ai1 = 0, ai2 = 0) {
    try {
        Terraria.Projectile[NEW_PROJ](
            npc.GetSpawnSource_ForProjectile(), Vector2.new(x, y), Vector2.new(vx, vy),
            ModProjectile.getTypeByName('MoonBossStar'), damage, 2, Main.myPlayer,
            ai0, ai1, ai2, null
        );
    } catch (e) { tl.log('[Sailor Moon] star attack failed: ' + e); }
}

function fireCrescent(npc, player, m, offset, speed, damage, small) {
    const p = player.Center, tip = wandTip(npc, m);
    const leadX = Math.max(-75, Math.min(75, player.velocity.X * 9));
    const leadY = Math.max(-60, Math.min(60, player.velocity.Y * 9));
    const angle = Math.atan2(p.Y + leadY - tip.Y, p.X + leadX - tip.X) + offset;
    spawnStar(npc, tip.X, tip.Y, Math.cos(angle) * speed, Math.sin(angle) * speed, damage, small ? 1 : 0, 0, 0);
}

function beginMove(npc, player, m, next, phase2) {
    m.stage = next;
    m.last = next;
    m.clock = 0;
    m.dir = player.Center.X >= npc.Center.X ? 1 : -1;
    m.danceSide = npc.Center.X >= player.Center.X ? 1 : -1;

    if (next === 'beam') {
        npc.direction = m.dir;
        m.frame = 12;
        m.healed = 0;
        const p = wandTip(npc, m);
        m.angle = Math.atan2(player.Center.Y - p.Y, player.Center.X - p.X);
        m.sweepRate = 0;
        m.serial++;
        try {
            Terraria.Projectile[NEW_PROJ](
                npc.GetSpawnSource_ForProjectile(), npc.Center, Vector2.new(0, 0),
                ModProjectile.getTypeByName('MoonBossBeam'),
                phase2 ? 46 : 38, 2, Main.myPlayer, npc.whoAmI, m.serial, 0, null
            );
        } catch (e) { tl.log('[Sailor Moon] beam attack failed: ' + e); }
        bossImpulse(m, 0.88, 1.16, 0);
    } else if (next === 'tiara') {
        bossImpulse(m, 0.90, 1.14, -m.dir * 0.12);
    } else if (next === 'starlightRing') {
        bossImpulse(m, 0.86, 1.18, 0);
        sound(Terraria.ID.SoundID.Item29, npc.Center.X, npc.Center.Y, 0.75, 0.35, 0);
    }
}

function chooseMove(m, phase2) {
    const pool = ['crescentDance', 'tiara', 'starlightRing', 'beam'];
    const opts = pool.filter(v => v !== m.last);
    if (phase2 && m.last !== 'tiara') opts.push('tiara');
    return opts[Math.floor(Math.random() * opts.length)];
}

export function sailorFightReady(npc) {
    const m = memories.get(npc.whoAmI);
    return !!m && !['portal', 'dialogue'].includes(m.stage);
}

export class SailorMoonBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 20;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 2;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 30; n.height = 50; n.aiStyle = -1; n.boss = true;
        n.lifeMax = 3000; n.defense = 10; n.damage = 0; n.knockBackResist = 0;
        n.noGravity = true; n.noTileCollide = true; n.npcSlots = 10; n.dontTakeDamage = true;
        n.HitSound = Terraria.ID.SoundID.NPCHit1; n.DeathSound = Terraria.ID.SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 2, 0, 0);
    }

    OnSpawn(npc) { memories.delete(npc.whoAmI); if (intro && intro.id === npc.whoAmI) intro = null; }
    OnKill(npc) { memories.delete(npc.whoAmI); if (intro && intro.id === npc.whoAmI) intro = null; }
    CheckActive(npc) { return false; }
    ModifyNPCLoot(loot) { loot.Add(ItemDropRule.Common(ModItem.getTypeByName('MoonStick'), 1, 1, 1)); }
    FindFrame(npc, frameHeight) { const f = npc.frame; f.Y = memory(npc).frame * frameHeight; npc.frame = f; }

    HitEffect(npc, hitDirection, damage) {
        bossOnHit(npc, memories.get(npc.whoAmI), hitDirection, damage, {
            dustId: DUST_PINK, r: 255, g: 150, b: 220, deathSound: Terraria.ID.SoundID.Item29
        });
    }

    PreDraw(npc, spriteBatch, screenPos) {
        const m = memory(npc);
        try {
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;

            if (m.stage === 'portal') {
                const ring = fxTexture('Ring'), c = npc.Center;
                const appear = Math.min(1, m.clock / 20);
                const vanish = Math.min(1, Math.max(0, (100 - m.clock) / 18));
                const alpha = appear * vanish;
                drawGlow(c.X, c.Y, 58 * alpha, glow(255, 120, 220, 0.45 * alpha));
                if (ring) {
                    drawFX(ring, c.X, c.Y, glow(255, 165, 235, 0.9 * alpha), m.clock * 0.045, ring.Width / 2, ring.Height / 2, 0.85 * alpha, 0.85 * alpha);
                    drawFX(ring, c.X, c.Y, glow(255, 225, 150, 0.6 * alpha), -m.clock * 0.035, ring.Width / 2, ring.Height / 2, 0.60 * alpha, 0.60 * alpha);
                }
                if (m.clock < 16) return false;
            }

            // Lunar magic sigil behind her during Silver Crystal Bloom
            if (m.stage === 'starlightRing') {
                const sigil = fxTexture('Sigil'), c = npc.Center;
                const fade = Math.min(1, m.clock / 14) * Math.min(1, Math.max(0, (66 - m.clock) / 14));
                if (sigil) {
                    const sc = 0.55 + 0.35 * Math.min(1, m.clock / 30);
                    drawFX(sigil, c.X, c.Y, glow(255, 165, 230, 0.55 * fade), m.clock * 0.04, sigil.Width / 2, sigil.Height / 2, sc, sc);
                }
                drawGlow(c.X, c.Y, 42 * fade, glow(255, 210, 140, 0.35 * fade));
            }

            const phase2 = npc.life < npc.lifeMax * 0.5 && sailorFightReady(npc);
            if (phase2) {
                drawGlow(npc.Center.X, npc.Center.Y, 26 + Math.sin(m.age * 0.2) * 4, glow(255, 155, 225, 0.22));
            }

            const portalScale = m.stage === 'portal' ? Math.max(0.15, Math.min(1, (m.clock - 16) / 25)) : 1;
            bossDrawSprite(spriteBatch, texture, npc, screenPos, m, {
                fw: 96, fh: 112, ox: 48, oy: 95,
                trailColor: [255, 170, 230],
                scaleX: portalScale, scaleY: portalScale,
            });

            surgeDraw(npc, m, 255, 150, 215);

            if (m.stage === 'crescentDance' || m.stage === 'tiara' || m.stage === 'starlightRing' || m.stage === 'beam') {
                const tip = wandTip(npc, m);
                const rad = m.stage === 'beam' ? 24 : m.stage === 'starlightRing' ? 20 : 13;
                drawGlow(tip.X, tip.Y, rad, glow(255, 165, 215, 0.6));
                if (m.stage === 'tiara' && m.clock < 26) {
                    drawFlare(tip.X, tip.Y, 0.55 + (m.clock / 26) * 0.7, glow(255, 225, 110, 0.9), m.clock * 0.14);
                }
            }
            return false;
        } catch (e) {
            if (!drawError) { drawError = true; tl.log('[Sailor Moon] draw unavailable: ' + e); }
            return true;
        }
    }

    AI(npc) {
        if (npc.target < 0 || npc.target >= Main.maxPlayers || !Main.player[npc.target] || !Main.player[npc.target].active || Main.player[npc.target].dead) {
            npc.TargetClosest(true);
        }
        const player = npc.target >= 0 && npc.target < Main.maxPlayers ? Main.player[npc.target] : null;
        const m = memory(npc);
        if (!player || !player.active || player.dead) {
            if (intro && intro.id === npc.whoAmI) intro = null;
            npc.damage = 0; npc.dontTakeDamage = true;
            npc.velocity = Vector2.new(0, -8); npc.EncourageDespawn(10); return;
        }

        const phase2 = npc.life < npc.lifeMax * 0.5;
        m.age++; m.clock++;
        npc.damage = 0;
        npc.direction = m.stage === 'beam' ? m.dir : (player.Center.X >= npc.Center.X ? 1 : -1);
        npc.spriteDirection = -npc.direction;

        // Arrival portal
        if (m.stage === 'portal') {
            npc.dontTakeDamage = true; npc.velocity = Vector2.new(0, 0);
            m.frame = Math.min(3, Math.floor(m.clock / 22));
            if (m.clock === 1) sound(Terraria.ID.SoundID.Item29, npc.Center.X, npc.Center.Y, 0.8, 0.25, 0);
            if (m.clock % 4 === 0) sparkle(npc.Center.X + (Math.random() - 0.5) * 44, npc.Center.Y + (Math.random() - 0.5) * 56, Color.new(255, 195, 235, 0), 0.75, 0, -0.8, 22);
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0, bobAmp: 2 });
            if (m.clock >= 100) { m.stage = 'dialogue'; m.clock = 0; intro = { id: npc.whoAmI, done: false }; }
            return;
        }

        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true; npc.velocity = Vector2.new(0, 0);
            m.frame = 4 + Math.floor(m.clock / 12) % 4;
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0, bobAmp: 3.5 });
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                if (!intro.rendered) tl.log('[Sailor Moon] dialogue UI unavailable; starting fight');
                intro = null; m.stage = 'orbit'; m.clock = 0; m.cooldown = 52;
                m.orbitAngle = Math.atan2(npc.Center.Y - player.Center.Y, npc.Center.X - player.Center.X);
            }
            return;
        }

        npc.dontTakeDamage = false;

        // Phase-2 awakening surge
        surgeBegin(npc, m, 'orbit', DUST_PINK);
        if (m.stage === 'surge') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.82, npc.velocity.Y * 0.82);
            m.frame = 12 + Math.floor(m.clock / 9) % 4;
            surgeTick(npc, m, 255, 150, 215, DUST_PINK);
            bossAnimStep(npc, m, { bankFactor: 0.015, bobAmp: 3 });
            if (m.clock >= 62) { m.stage = 'orbit'; m.clock = 0; m.cooldown = 28; }
            return;
        }

        // Gentle starlight trail while flying fast
        if (Math.hypot(npc.velocity.X, npc.velocity.Y) > 3.5 && m.age % 4 === 0) {
            sparkle(npc.Center.X, npc.Center.Y + 6, Color.new(255, 185, 230, 0), 0.6, -npc.velocity.X * 0.15, -npc.velocity.Y * 0.15, 18);
        }

        // ---- MOVEMENT: Graceful Lunar Figure-8 / Orbital Arc ----
        if (m.stage === 'orbit') {
            const angSpeed = (phase2 ? 0.036 : 0.027) * m.orbitDir;
            m.orbitAngle += angSpeed;
            // Smooth upper-hemisphere figure-8 arc above the player (never sits below or locks to a box!)
            const rx = Math.cos(m.orbitAngle) * 265;
            const ry = -135 + Math.sin(m.orbitAngle * 2) * 72;
            const desiredX = player.Center.X + rx, desiredY = player.Center.Y + ry;
            const maxSpd = phase2 ? 7.8 : 6.4;
            const vx = Math.max(-maxSpd, Math.min(maxSpd, (desiredX - npc.Center.X) * 0.06));
            const vy = Math.max(-5.8, Math.min(5.8, (desiredY - npc.Center.Y) * 0.06));
            npc.velocity = Vector2.new(npc.velocity.X * 0.86 + vx * 0.14, npc.velocity.Y * 0.86 + vy * 0.14);

            const moving = Math.hypot(npc.velocity.X, npc.velocity.Y) > 1.8;
            m.frame = moving ? 8 + Math.floor(m.age / 7) % 4 : 4 + Math.floor(m.age / 10) % 4;
            bossAnimStep(npc, m, {
                bankFactor: 0.034, maxBank: 0.26, bobAmp: 4,
                recordTrail: moving && (phase2 || Math.hypot(npc.velocity.X, npc.velocity.Y) > 4.2),
                trailRate: 3, targetAnchorShift: moving ? -4 : 0,
            });
            if (--m.cooldown <= 0) {
                if (Math.random() < 0.45) m.orbitDir = -m.orbitDir;
                beginMove(npc, player, m, chooseMove(m, phase2), phase2);
            }
            return;
        }

        // ---- ATTACK 1: Orbital Crescent Dance (glides while fanning crescents!) ----
        if (m.stage === 'crescentDance') {
            const u = m.clock / (phase2 ? 84 : 72);
            const targetX = player.Center.X + Math.cos(u * Math.PI) * 250 * m.danceSide;
            const targetY = player.Center.Y - 155 - Math.sin(u * Math.PI) * 45;
            npc.velocity = Vector2.new(
                npc.velocity.X * 0.84 + Math.max(-7.5, Math.min(7.5, (targetX - npc.Center.X) * 0.075)) * 0.16,
                npc.velocity.Y * 0.84 + Math.max(-5.5, Math.min(5.5, (targetY - npc.Center.Y) * 0.075)) * 0.16
            );
            m.frame = m.clock < 16 ? 12 + Math.floor(m.clock / 4) % 4 : 16 + Math.min(3, Math.floor((m.clock % 16) / 4));

            if (m.clock === 20 || m.clock === 36 || m.clock === 52) {
                fireCrescent(npc, player, m, 0, 10.5, phase2 ? 28 : 23, true);
                if (phase2 || m.clock === 36) {
                    fireCrescent(npc, player, m, -0.22, 9.6, phase2 ? 26 : 21, true);
                    fireCrescent(npc, player, m, 0.22, 9.6, phase2 ? 26 : 21, true);
                }
                bossImpulse(m, 1.14, 0.88, -npc.direction * 0.08);
                sound(Terraria.ID.SoundID.Item9, npc.Center.X, npc.Center.Y, 0.65, 0.28, 0.08);
            }
            if (m.clock === 68) {
                // Big charged lunar crescent finisher
                fireCrescent(npc, player, m, 0, 12.2, phase2 ? 36 : 30, false);
                bossImpulse(m, 1.22, 0.84, -npc.direction * 0.14);
                sound(Terraria.ID.SoundID.Item8, npc.Center.X, npc.Center.Y, 0.8, 0.25, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0.032, maxBank: 0.24, bobAmp: 2.5, recordTrail: true, trailRate: 3 });
            if (m.clock >= (phase2 ? 82 : 76)) {
                m.stage = 'orbit'; m.cooldown = phase2 ? 28 : 44;
                m.orbitAngle = Math.atan2(npc.Center.Y - player.Center.Y, npc.Center.X - player.Center.X);
            }
            return;
        }

        // ---- ATTACK 2: Moon Tiara Action (curving boomerang tiara discs!) ----
        if (m.stage === 'tiara') {
            // Drift gently backward to frame the throw
            const desiredX = player.Center.X + m.danceSide * 240, desiredY = player.Center.Y - 90;
            npc.velocity = Vector2.new(
                npc.velocity.X * 0.86 + Math.max(-5.5, Math.min(5.5, (desiredX - npc.Center.X) * 0.05)) * 0.14,
                npc.velocity.Y * 0.86 + Math.max(-4.5, Math.min(4.5, (desiredY - npc.Center.Y) * 0.05)) * 0.14
            );
            m.frame = m.clock < 26 ? 12 + Math.min(3, Math.floor(m.clock / 7)) : 16 + Math.min(3, Math.floor((m.clock - 26) / 6));
            if (m.clock === 26 || (phase2 && m.clock === 44)) {
                const tip = wandTip(npc, m);
                const baseA = Math.atan2(player.Center.Y - tip.Y, player.Center.X - tip.X);
                const curveDir = (m.clock === 26 ? 1 : -1) * npc.direction;
                // Launch wide by 0.42 rad; MoonBossStar ai0=2 curves inward & boomerangs back to Sailor Moon!
                const launchA = baseA - curveDir * 0.42;
                spawnStar(npc, tip.X, tip.Y, Math.cos(launchA) * 11.5, Math.sin(launchA) * 11.5, phase2 ? 34 : 28, 2, npc.whoAmI, curveDir);
                bossImpulse(m, 1.24, 0.82, -npc.direction * 0.15);
                bossDustBurst(tip.X, tip.Y, 8, DUST_GOLD, 3.2, 1.1);
                sound(Terraria.ID.SoundID.Item7, tip.X, tip.Y, 0.9, 0.35, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0.028, bobAmp: 3, recordTrail: m.clock >= 24 && m.clock <= 54, trailRate: 3 });
            if (m.clock >= (phase2 ? 68 : 54)) {
                m.stage = 'orbit'; m.cooldown = phase2 ? 30 : 46;
            }
            return;
        }

        // ---- ATTACK 3: Silver Crystal Bloom (radial starlight petal ring!) ----
        if (m.stage === 'starlightRing') {
            const desiredX = player.Center.X + m.danceSide * 190, desiredY = player.Center.Y - 175;
            npc.velocity = Vector2.new(
                npc.velocity.X * 0.85 + Math.max(-5, Math.min(5, (desiredX - npc.Center.X) * 0.055)) * 0.15,
                npc.velocity.Y * 0.85 + Math.max(-5, Math.min(5, (desiredY - npc.Center.Y) * 0.055)) * 0.15
            );
            m.frame = m.clock < 30 ? 12 + Math.floor(m.clock / 6) % 4 : 16 + Math.min(3, Math.floor((m.clock - 30) / 8));
            if (m.clock === 30 || (phase2 && m.clock === 48)) {
                const count = phase2 ? 10 : 8;
                const offset = m.clock === 30 ? 0 : Math.PI / count;
                const sp = m.clock === 30 ? 5.6 : 6.6;
                const c = npc.Center;
                for (let i = 0; i < count; i++) {
                    const a = offset + (Math.PI * 2 * i) / count;
                    spawnStar(npc, c.X + Math.cos(a) * 18, c.Y + Math.sin(a) * 18, Math.cos(a) * sp, Math.sin(a) * sp, phase2 ? 27 : 22, 3, i % 2, 0);
                }
                bossImpulse(m, 1.25, 0.80, 0);
                bossDustBurst(c.X, c.Y, 14, DUST_PINK, 4.5, 1.2);
                sound(Terraria.ID.SoundID.Item25, c.X, c.Y, 0.85, 0.2, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0.02, bobAmp: 4 });
            if (m.clock >= (phase2 ? 70 : 58)) {
                m.stage = 'orbit'; m.cooldown = phase2 ? 32 : 48;
            }
            return;
        }

        // ---- ATTACK 4: Sweeping Moon Healing Escalation Beam ----
        if (m.stage === 'beam') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.86, npc.velocity.Y * 0.86);
            m.frame = m.clock < 30 ? 12 + Math.min(3, Math.floor(m.clock / 8)) : 16 + Math.min(3, Math.floor((m.clock - 30) / 11));
            const tip = wandTip(npc, m);
            if (m.clock < 30) {
                // Softly track player during early charge
                const targetA = Math.atan2(player.Center.Y - tip.Y, player.Center.X - tip.X);
                let diff = targetA - m.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                m.angle += Math.max(-0.08, Math.min(0.08, diff));
                m.dir = Math.cos(m.angle) >= 0 ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir;
            } else if (m.clock === 30) {
                // Lock telegraph and decide graceful sweep direction toward player's movement
                const aheadA = Math.atan2(player.Center.Y + player.velocity.Y * 14 - tip.Y, player.Center.X + player.velocity.X * 14 - tip.X);
                let d = aheadA - m.angle;
                while (d > Math.PI) d -= Math.PI * 2;
                while (d < -Math.PI) d += Math.PI * 2;
                const sweepSpan = phase2 ? 0.78 : 0.56;
                m.sweepRate = Math.sign(d || 1) * (sweepSpan / 34);
                // Offset starting angle slightly behind so the sweep crosses right through the player
                m.angle -= m.sweepRate * 10;
                sound(Terraria.ID.SoundID.Item25, tip.X, tip.Y, 0.75, 0.35, 0);
            } else if (m.clock === 44) {
                bossImpulse(m, 1.24, 0.82, -m.dir * 0.14);
                bossCameraShake(npc.Center, 4.5, 12);
                sound(Terraria.ID.SoundID.Item72, npc.Center.X, npc.Center.Y, 0.85, 0.2, 0);
            } else if (m.clock > 44 && m.clock <= 78) {
                m.angle += m.sweepRate;
            }
            // Gently pitch Sailor Moon's body toward beam pitch so horizontal wand aligns visually
            const localPitch = Math.atan2(Math.sin(m.angle), Math.abs(Math.cos(m.angle)));
            const bodyTilt = Math.max(-0.24, Math.min(0.24, localPitch * 0.35 * m.dir));
            bossAnimStep(npc, m, { targetRot: m.clock >= 30 ? bodyTilt : 0, bobAmp: 2 });
            if (m.clock >= 90) { m.stage = 'orbit'; m.cooldown = phase2 ? 36 : 52; }
        }
    }
}
