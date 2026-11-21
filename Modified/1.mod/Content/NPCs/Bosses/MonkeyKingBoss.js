import {
    surgeBegin, surgeTick, surgeDraw,
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossDrawSightline, bossCameraShake, bossDustBurst, bossRecordGhost
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';
import {
    MK_PROJ_SHOCKWAVE, MK_PROJ_CLOUD_ORB, MK_PROJ_WATER_DRILL,
    MK_PROJ_GALE_CYCLONE, MK_PROJ_MIRAGE_CLONE, MK_PROJ_THUNDER
} from './../../Projectiles/Bosses/MonkeyBossProj.js';

const { Vector2, Color } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const { SoundID } = Terraria.ID;
const NEW_PROJECTILE = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const groundCheck = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height, bool acceptTopSurfaces)'];

const DUST_CLOUD = 16;
const DUST_GOLD = 159;
const DUST_GOLD2 = 228;

const state = new Map();
let intro = null;

export function monkeyBossIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('MonkeyKingBoss') ? intro : null;
}

export function finishMonkeyBossIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

export function monkeyFightReady(npc) {
    const m = state.get(npc.whoAmI);
    return !!m && !['reveal', 'dialogue'].includes(m.stage);
}

function memory(npc) {
    let m = state.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            age: 0, stage: 'reveal', clock: 0, frame: 15, cooldown: 45,
            dir: 1, scaled: false, lastMode: '',
            flying: true, phaseShown: false,
            dashCount: 0, dashAngle: 0, dashSpeed: 0,
            slamX: 0, slamY: 0, pillarScale: 1,
        });
        state.set(npc.whoAmI, m);
    }
    return m;
}

function shootProj(npc, x, y, vx, vy, dmg, kind, a1 = 0, a2 = 0) {
    try {
        const type = ModProjectile.getTypeByName('MonkeyBossProj');
        if (!type) return -1;
        return Terraria.Projectile[NEW_PROJECTILE](
            npc.GetSpawnSource_ForProjectile(),
            Vector2.new(x, y),
            Vector2.new(vx, vy),
            type,
            Math.max(1, Math.round(dmg)),
            4,
            Main.myPlayer,
            kind,
            a1,
            a2,
            null
        );
    } catch (e) {
        tl.log('[MonkeyKingBoss] proj failed: ' + e);
        return -1;
    }
}

function applyProgression(npc, m) {
    if (m.scaled) return;
    m.scaled = true;
    const bosses = Terraria.NPC;
    const factor = bosses.downedPlantBoss ? 1.55
        : (bosses.downedMechBoss1 && bosses.downedMechBoss2 && bosses.downedMechBoss3) ? 1.25 : 1;
    if (factor !== 1) {
        npc.lifeMax = Math.max(1, Math.round(npc.lifeMax * factor));
        npc.life = Math.max(1, Math.round(npc.life * factor));
        npc.defLifeMax = npc.lifeMax;
    }
}

function chooseAttack(dist, m, enraged) {
    const pool = ['pillarSlam', 'cloudBlitz', 'waterDrills', 'galeCyclone', 'hairClones'];
    if (enraged) pool.push('heavenlyThunder', 'hairClones');
    if (dist < 220) pool.push('pillarSlam');
    const filtered = pool.length > 1 ? pool.filter(x => x !== m.lastMode) : pool;
    return filtered[Math.floor(Math.random() * filtered.length)];
}

export class MonkeyKingBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 16;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 5;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 30;
        n.height = 50;
        n.aiStyle = -1;
        n.boss = true;
        n.dontTakeDamage = true;
        n.lifeMax = 28000;
        n.damage = 82;
        n.defense = 36;
        n.knockBackResist = 0;
        n.noGravity = true;
        n.noTileCollide = true;
        n.npcSlots = 12;
        n.HitSound = SoundID.NPCHit1;
        n.DeathSound = SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 12, 0, 0);
    }

    OnSpawn(npc) {
        state.delete(npc.whoAmI);
    }

    ModifyNPCLoot(loot) {
        loot.Add(ItemDropRule.Common(ModItem.getTypeByName('MonkeyKingStaff'), 1, 1, 1));
    }

    OnKill(npc) {
        state.delete(npc.whoAmI);
        if (intro && intro.id === npc.whoAmI) intro = null;
    }

    CheckActive(npc) { return false; }

    FindFrame(npc, frameHeight) {
        const f = npc.frame;
        f.Y = memory(npc).frame * frameHeight;
        npc.frame = f;
    }

    HitEffect(npc, hitDirection, damage) {
        bossOnHit(npc, state.get(npc.whoAmI), hitDirection, damage, {
            dustId: DUST_GOLD2, r: 255, g: 205, b: 65, deathSound: SoundID.Item14
        });
    }

    PreDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI);
        if (!m) return true;
        try {
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;

            // Phase-2 golden aura behind Great Sage
            const enraged = npc.life < npc.lifeMax * 0.5;
            if (enraged || m.stage === 'surge' || m.stage === 'reveal') {
                drawGlow(npc.Center.X, npc.Center.Y, enraged ? 48 : 56, glow(255, 195, 50, enraged ? 0.32 : 0.45));
            }

            // Telegraphs before attacks
            if (m.stage === 'cloudBlitz' && m.clock < 18) {
                bossDrawSightline(npc.Center.X, npc.Center.Y, m.dashAngle, 340, 255, 210, 75, 0.48 * (m.clock / 18), 0.16);
            } else if (m.stage === 'pillarSlam' && m.clock >= 14 && m.clock < 30) {
                bossDrawSightline(npc.Center.X, npc.Center.Y, Math.PI / 2, 240, 255, 185, 50, 0.52 * ((m.clock - 14) / 16), 0.22);
            }

            surgeDraw(npc, m, 255, 200, 60);

            bossDrawSprite(spriteBatch, texture, npc, screenPos, m, {
                fw: 96, fh: 112, ox: 48, oy: 95,
                trailColor: enraged ? [255, 190, 50] : [255, 225, 120],
            });

            // Giant Expanding Ruyi Jingu Bang visual during Pillar Slam!
            if (m.stage === 'pillarSlam' && m.clock >= 26 && m.clock <= 50) {
                const staffTex = fxTexture('MonkeyStaff');
                const k = m.clock < 36 ? (m.clock - 26) / 10 : Math.max(0, (50 - m.clock) / 14);
                const len = 110 + 180 * k;
                const ang = m.dir > 0 ? (Math.PI * 0.42) : (Math.PI - Math.PI * 0.42);
                const bx = npc.Center.X + m.dir * 8, by = npc.Center.Y - 6;
                drawGlow(bx + Math.cos(ang) * len * 0.5, by + Math.sin(ang) * len * 0.5, 42 * k, glow(255, 195, 55, 0.55 * k));
                if (staffTex) {
                    drawFX(staffTex, bx, by, Color.new(255, 235, 165, Math.round(245 * k)), ang, 6, staffTex.Height / 2, len / staffTex.Width, 2.2 * (0.6 + 0.5 * k));
                }
            }

            return false;
        } catch (e) {
            return true;
        }
    }

    AI(npc) {
        const m = memory(npc);
        applyProgression(npc, m);
        m.age++;
        m.clock++;

        npc.TargetClosest(false);
        const player = Main.player[npc.target];
        if (!player || !player.active || player.dead) {
            npc.velocity = Vector2.new(npc.velocity.X * 0.92, npc.velocity.Y - 0.35);
            npc.noTileCollide = true;
            npc.noGravity = true;
            m.frame = Math.floor(m.age / 6) % 4;
            bossAnimStep(npc, m, { bobAmp: 3 });
            if (npc.timeLeft > 40) npc.timeLeft = 40;
            return;
        }
        npc.timeLeft = 180;

        const c = npc.Center, p = player.Center;
        const dx = p.X - c.X, dy = p.Y - c.Y, dist = Math.hypot(dx, dy);
        const enraged = npc.life < npc.lifeMax * 0.5;
        const projDmg = Math.max(24, Math.round((enraged ? 46 : 38)));

        // ---- 1. Dramatic 72-Transformations Reveal ----
        if (m.stage === 'reveal') {
            npc.dontTakeDamage = true;
            npc.damage = 0;
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir;
            npc.spriteDirection = m.dir;
            m.frame = 15;
            npc.velocity = Vector2.new(0, m.clock < 18 ? -1.4 : 0);
            if (m.clock === 1) {
                bossImpulse(m, 0.72, 1.38, 0);
                bossDustBurst(c.X, c.Y, 22, DUST_CLOUD, 4.8, 1.45, true);
                bossDustBurst(c.X, c.Y, 18, DUST_GOLD2, 5.5, 1.35, true);
                sound(SoundID.Roar, c.X, c.Y, 0.9, 0.15, 0);
            }
            bossAnimStep(npc, m, { bobAmp: 2.5 });
            if (m.clock >= 28) {
                m.stage = 'dialogue';
                m.clock = 0;
                intro = { id: npc.whoAmI, done: false, rendered: false };
            }
            return;
        }

        // ---- 2. Intro Dialogue Modal ----
        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true;
            npc.damage = 0;
            npc.velocity = Vector2.new(0, 0);
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir;
            npc.spriteDirection = m.dir;
            m.frame = Math.floor(m.age / 7) % 4;
            bossAnimStep(npc, m, { bobAmp: 3 });
            if (!intro || intro.id !== npc.whoAmI || intro.done || (m.clock > 600 && !intro.rendered)) {
                intro = null;
                npc.dontTakeDamage = false;
                npc.damage = npc.defDamage;
                m.stage = 'chase';
                m.clock = 0;
                m.cooldown = 36;
                bossImpulse(m, 1.2, 0.84, 0);
                bossDustBurst(c.X, c.Y, 14, DUST_GOLD, 4.5, 1.2, true);
            }
            return;
        }

        npc.dontTakeDamage = false;
        npc.damage = npc.defDamage;

        // ---- 3. Phase-2 Great Sage Awakening Surge (below 50% HP) ----
        if (surgeBegin(npc, m, 'chase', DUST_GOLD2)) {
            m.frame = 15;
            sound(SoundID.Roar, c.X, c.Y, 1.0, 0.1, 0);
        }
        if (m.stage === 'surge') {
            npc.damage = 0;
            npc.velocity = Vector2.new(npc.velocity.X * 0.82, npc.velocity.Y * 0.82);
            m.frame = 15;
            surgeTick(npc, m, 255, 200, 60, DUST_GOLD2);
            bossAnimStep(npc, m, { bobAmp: 2 });
            if (m.clock >= 62) {
                m.stage = 'chase';
                m.clock = 0;
                m.cooldown = 22;
            }
            return;
        }

        // ---- 4. ATTACK: Giant Expanding Pillar Slam ----
        if (m.stage === 'pillarSlam') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            if (m.clock < 18) {
                // Vault high above player on Somersault Cloud!
                const goalX = p.X - m.dir * 52, goalY = p.Y - 145;
                npc.velocity = Vector2.new((goalX - c.X) * 0.16, (goalY - c.Y) * 0.16);
                m.dir = p.X >= c.X ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = m.dir;
                m.frame = 4;
            } else if (m.clock < 30) {
                // Overhead Giant Pillar wind-up!
                npc.velocity = Vector2.new(npc.velocity.X * 0.72, npc.velocity.Y * 0.72);
                m.frame = 10;
                if (m.clock === 18) sound(SoundID.Item1, c.X, c.Y, 0.85, -0.35, 0);
            } else if (m.clock < 42) {
                // Crushing slam down!
                m.frame = m.clock < 35 ? 11 : 12;
                if (m.clock === 30) {
                    npc.velocity = Vector2.new(m.dir * 3.5, 16.5);
                    bossImpulse(m, 0.76, 1.32, m.dir * 0.16);
                    sound(SoundID.Item14, c.X, c.Y, 0.95, -0.25, 0);
                }
                const hitFloor = m.clock >= 34 && (c.Y >= p.Y + 10 || groundCheck(Vector2.new(npc.position.X, npc.position.Y + npc.height), npc.width, 8, true));
                if (hitFloor || m.clock === 40) {
                    npc.velocity = Vector2.new(0, 0);
                    m.clock = 42;
                    bossImpulse(m, 1.36, 0.72, 0);
                    bossCameraShake(c, 6.5, 14);
                    bossDustBurst(c.X, npc.position.Y + npc.height, 20, DUST_GOLD2, 5.8, 1.4, true);
                    sound(SoundID.Item14, c.X, c.Y, 1.0, -0.35, 0);
                    // Twin ground shockwaves outward left & right!
                    const waves = enraged ? [-11, -6.5, 6.5, 11] : [-9.5, 9.5];
                    for (const vx of waves) {
                        shootProj(npc, c.X + Math.sign(vx) * 20, npc.position.Y + npc.height - 16, vx, 0, projDmg * 1.15, MK_PROJ_SHOCKWAVE);
                    }
                }
            } else {
                npc.velocity = Vector2.new(npc.velocity.X * 0.78, npc.velocity.Y * 0.78);
                m.frame = 12;
            }
            bossAnimStep(npc, m, { recordTrail: m.clock >= 30 && m.clock <= 42, trailRate: 2 });
            if (m.clock >= 56) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 26 : 38; }
            return;
        }

        // ---- 5. ATTACK: Somersault Cloud Blitz (Multi-dash leaving Golden Cloud Orbs) ----
        if (m.stage === 'cloudBlitz') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            if (m.clock === 1) {
                const leadX = p.X + Math.max(-70, Math.min(70, player.velocity.X * 8));
                const leadY = p.Y + Math.max(-50, Math.min(50, player.velocity.Y * 6));
                m.dashAngle = Math.atan2(leadY - c.Y, leadX - c.X);
                m.dir = Math.cos(m.dashAngle) >= 0 ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = m.dir;
                m.dashSpeed = enraged ? 16.5 : 13.8;
            }
            if (m.clock < 18) {
                npc.velocity = Vector2.new(-Math.cos(m.dashAngle) * 1.8, -Math.sin(m.dashAngle) * 1.8);
                m.frame = Math.floor(m.age / 5) % 4;
            } else if (m.clock < 38) {
                if (m.clock === 18) {
                    npc.velocity = Vector2.new(Math.cos(m.dashAngle) * m.dashSpeed, Math.sin(m.dashAngle) * m.dashSpeed);
                    bossImpulse(m, 1.3, 0.78, m.dir * 0.18);
                    sound(SoundID.Item82, c.X, c.Y, 0.85, 0.2, 0);
                }
                m.frame = Math.floor(m.age / 4) % 4;
                if (m.clock % 6 === 0) {
                    shootProj(npc, c.X, c.Y, -npc.velocity.X * 0.08, -npc.velocity.Y * 0.08, projDmg * 0.9, MK_PROJ_CLOUD_ORB);
                }
            } else {
                npc.velocity = Vector2.new(npc.velocity.X * 0.84, npc.velocity.Y * 0.84);
                m.frame = Math.floor(m.age / 6) % 4;
            }
            bossAnimStep(npc, m, { bankFactor: 0.03, maxBank: 0.32, recordTrail: m.clock >= 18 && m.clock < 38, trailRate: 2 });
            if (m.clock >= 44) {
                m.dashCount++;
                const maxDashes = enraged ? 3 : 2;
                if (m.dashCount < maxDashes) {
                    m.clock = 0;
                } else {
                    m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 28 : 42;
                }
            }
            return;
        }

        // ---- 6. ATTACK: 72-Arts Spinning Triangular Water Drills ----
        if (m.stage === 'waterDrills') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir; npc.spriteDirection = m.dir;
            m.frame = 13;
            npc.velocity = Vector2.new(npc.velocity.X * 0.86, npc.velocity.Y * 0.86);
            if (m.clock === 14) {
                const count = enraged ? 5 : 3;
                const half = Math.floor(count / 2);
                sound(SoundID.Item21, c.X, c.Y, 0.9, -0.2, 0);
                bossImpulse(m, 1.18, 0.86, 0);
                for (let k = -half; k <= half; k++) {
                    const ox = c.X + m.dir * 34 + k * 24;
                    const oy = c.Y - 24 - Math.abs(k) * 14;
                    const gather = 16 + (k + half) * 4;
                    shootProj(npc, ox, oy, 0, 0, projDmg, MK_PROJ_WATER_DRILL, gather, k * 0.06);
                }
            }
            bossAnimStep(npc, m, { bobAmp: 3 });
            if (m.clock >= 46) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 28 : 42; }
            return;
        }

        // ---- 7. ATTACK: Spinning Staff & Gale Cyclone ----
        if (m.stage === 'galeCyclone') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir; npc.spriteDirection = m.dir;
            m.frame = 14; // whirling staff!
            npc.velocity = Vector2.new(npc.velocity.X * 0.85, npc.velocity.Y * 0.85);
            if (m.clock % 4 === 0) {
                const ang = m.clock * 0.35;
                dust(c.X + Math.cos(ang) * 44, c.Y + Math.sin(ang) * 44, DUST_CLOUD, -Math.cos(ang) * 2.5, -Math.sin(ang) * 2.5, 1.15, true);
            }
            if (m.clock === 24 || (enraged && m.clock === 38)) {
                const ang = Math.atan2(p.Y - c.Y, p.X - c.X);
                const sp = enraged ? 8.2 : 6.8;
                bossImpulse(m, 1.24, 0.82, m.dir * 0.1);
                sound(SoundID.Item82, c.X, c.Y, 0.95, 0.05, 0);
                shootProj(npc, c.X + Math.cos(ang) * 28, c.Y + Math.sin(ang) * 28, Math.cos(ang) * sp, Math.sin(ang) * sp, projDmg * 0.95, MK_PROJ_GALE_CYCLONE);
            }
            bossAnimStep(npc, m, { bobAmp: 2.5 });
            if (m.clock >= (enraged ? 52 : 42)) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 30 : 44; }
            return;
        }

        // ---- 8. ATTACK: Pluck-a-Hair Golden Mirage Clones ----
        if (m.stage === 'hairClones') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir; npc.spriteDirection = m.dir;
            m.frame = 13;
            npc.velocity = Vector2.new(npc.velocity.X * 0.85, npc.velocity.Y * 0.85);
            if (m.clock === 14) {
                bossImpulse(m, 1.16, 0.88, 0);
                sound(SoundID.Item82, c.X, c.Y, 0.85, 0.35, 0);
                bossDustBurst(c.X + m.dir * 20, c.Y - 12, 16, DUST_GOLD2, 4.2, 1.2, true);
                const spots = enraged
                    ? [{ x: p.X - 165, y: p.Y - 20 }, { x: p.X + 165, y: p.Y - 20 }, { x: p.X, y: p.Y - 155 }]
                    : [{ x: p.X - 155, y: p.Y - 18 }, { x: p.X + 155, y: p.Y - 18 }];
                for (const s of spots) {
                    shootProj(npc, s.x, s.y, 0, 0, projDmg * 1.05, MK_PROJ_MIRAGE_CLONE);
                }
            }
            bossAnimStep(npc, m, { bobAmp: 2.5 });
            if (m.clock >= 42) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 30 : 44; }
            return;
        }

        // ---- 9. ATTACK (Phase 2): Somersault Storm Thunderclouds ----
        if (m.stage === 'heavenlyThunder') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.dir = dx >= 0 ? 1 : -1;
            npc.direction = m.dir; npc.spriteDirection = m.dir;
            m.frame = 15;
            npc.velocity = Vector2.new(npc.velocity.X * 0.84, npc.velocity.Y * 0.84);
            if (m.clock === 10 || m.clock === 22 || m.clock === 34) {
                const leadX = p.X + Math.max(-90, Math.min(90, player.velocity.X * 14));
                sound(SoundID.Item122, leadX, p.Y - 180, 0.75, 0.2, 0.05);
                shootProj(npc, leadX, p.Y - 190, 0, 0, projDmg * 1.15, MK_PROJ_THUNDER, p.Y + 45);
            }
            bossAnimStep(npc, m, { bobAmp: 3 });
            if (m.clock >= 48) { m.stage = 'chase'; m.clock = 0; m.cooldown = 32; }
            return;
        }

        // ---- 10. CHASE / SOMERSAULT CLOUD SPACING ----
        npc.noGravity = true;
        npc.noTileCollide = true;
        m.dir = dx >= 0 ? 1 : -1;
        npc.direction = m.dir;
        npc.spriteDirection = m.dir;

        const hoverSide = dx >= 0 ? -1 : 1;
        const goalX = p.X + hoverSide * 190;
        const goalY = p.Y - 90 + Math.sin(m.age * 0.05) * 32;
        const topSpd = enraged ? 10.2 : 8.2;
        const vx = Math.max(-topSpd, Math.min(topSpd, (goalX - c.X) * 0.065));
        const vy = Math.max(-topSpd * 0.85, Math.min(topSpd * 0.85, (goalY - c.Y) * 0.075));
        npc.velocity = Vector2.new(npc.velocity.X * 0.84 + vx * 0.16, npc.velocity.Y * 0.84 + vy * 0.16);

        m.frame = Math.floor(m.age / 6) % 4;
        if (m.age % 6 === 0) {
            dust(c.X - m.dir * 12, npc.position.Y + npc.height, DUST_CLOUD, -npc.velocity.X * 0.15, 0.3, 0.95, true);
            if (enraged && m.age % 12 === 0) dust(c.X, c.Y, DUST_GOLD, 0, -0.6, 0.9, true);
        }
        bossAnimStep(npc, m, { bankFactor: 0.028, maxBank: 0.25, bobAmp: 3, recordTrail: enraged && dist > 260, trailRate: 4 });

        m.cooldown--;
        if (m.cooldown <= 0) {
            const next = chooseAttack(dist, m, enraged);
            m.lastMode = next;
            m.stage = next;
            m.clock = 0;
            m.dashCount = 0;
        }
    }
}
