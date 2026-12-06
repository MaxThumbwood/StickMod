import {
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossCameraShake, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';
import {
    GOB_WEAPONS, ENUMA_CHANT,
    getGilState, getGilEaHandPos, startGilSession, endGilSession, clearGilCombat,
    initGilRedNodes, spawnGilSpark, spawnGilInwardStreak, spawnGilImpact,
    spawnGilSliceLine, spawnGilFlipbook, spawnGilCrack, spawnGilRing,
    spawnGilArcBurst, spawnGilSkyStrike, spawnGilGatePortal, spawnGilEnkiduChain,
    spawnGilCrescent, spawnGilBombNode, spawnGilRift, startGilEnumaBeam,
    tickGilCombat, drawEaAnimWorld, drawVortex, drawSpikeCrown, drawStarFlare, gilChat
} from './../../Gilgamesh/GilgameshEngine.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const { SoundID } = Terraria.ID;

// Verified numeric Terraria dust IDs
const DUST_CRIMSON = 60;
const DUST_GOLD = 228;

const memories = new Map();
let drawError = false;

export function gilgameshFightReady(npc) {
    const m = memories.get(npc.whoAmI);
    return !!m && m.stage !== 'intro_descent';
}

function memory(npc) {
    let m = memories.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            stage: 'intro_descent',
            clock: 0,
            age: 0,
            frame: 0,
            mode: 0,
            attackBeat: 0,
            enumaBeat: 0,
            scaled: false,
            pullFlashed: false,
            chantFired: [false, false, false, false],
            eaDrawn: 0,
            eaSpin: 0,
            anchorX: npc.Center.X,
            anchorY: npc.Center.Y,
        });
        memories.set(npc.whoAmI, m);
    }
    return m;
}

function scaleHealth(npc, m) {
    if (m.scaled) return;
    m.scaled = true;
    const b = Terraria.NPC;
    const factor = b.downedMoonlord ? 1.75
        : b.downedGolemBoss ? 1.45
        : b.downedPlantBoss ? 1.25 : 1.0;
    if (factor !== 1.0) {
        npc.lifeMax = Math.max(1, Math.round(npc.lifeMax * factor));
        npc.life = npc.lifeMax;
        npc.defLifeMax = npc.lifeMax;
    }
}

function moveSmooth(npc, tx, ty, speed = 9.0, inertia = 12) {
    const dx = tx - npc.Center.X;
    const dy = ty - npc.Center.Y;
    const dist = Math.hypot(dx, dy);
    let vx = 0, vy = 0;
    if (dist > 4) {
        const spd = Math.min(speed, dist * 0.14);
        vx = (dx / dist) * spd;
        vy = (dy / dist) * spd;
    }
    npc.velocity = Vector2.new(
        (npc.velocity.X * (inertia - 1) + vx) / inertia,
        (npc.velocity.Y * (inertia - 1) + vy) / inertia
    );
}

// ---------------- Gate of Babylon & Phase 2 Attack Spawners ----------------
function fireRandomGateVolley(npc, player, count, crimson = false) {
    const c = npc.Center;
    const dir = player.Center.X >= c.X ? 1 : -1;
    // Fan portals cleanly behind & beside Gilgamesh (zero overlap on his torso!)
    for (let i = 0; i < count; i++) {
        const frac = count > 1 ? (i / (count - 1)) - 0.5 : 0;
        const px = c.X - dir * (62 + Math.abs(frac) * 52) + (Math.random() - 0.5) * 18;
        const py = c.Y - 12 + frac * 175 + (Math.random() - 0.5) * 14;
        const aim = Math.atan2(player.Center.Y - py, player.Center.X - px) + (Math.random() - 0.5) * 0.14;
        const wIdx = Math.floor(Math.random() * GOB_WEAPONS.length);
        spawnGilGatePortal(px, py, aim, wIdx, 18 + i * 5, crimson, crimson ? 260 : 240);
    }
    sound(SoundID.Item29, c.X, c.Y, 0.55, 0.25, 0.08);
}

function fireTreasuryRain(player, count) {
    const px = player.Center.X, py = player.Center.Y;
    for (let i = 0; i < count; i++) {
        const frac = count > 1 ? (i / (count - 1)) - 0.5 : 0;
        const rx = px + frac * 420 + (Math.random() - 0.5) * 24;
        const ry = py - 245 - Math.random() * 45;
        const aim = Math.PI * 0.5 + (Math.random() - 0.5) * 0.18;
        const wIdx = Math.floor(Math.random() * GOB_WEAPONS.length);
        spawnGilGatePortal(rx, ry, aim, wIdx, 20 + i * 4, false, 240);
    }
    sound(SoundID.Item8, px, py - 180, 0.55, 0.15, 0.1);
}

function fireEnkiduChains(player, count = 2) {
    const px = player.Center.X, py = player.Center.Y;
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const x0 = px - Math.cos(a) * 330;
        const y0 = py - Math.sin(a) * 330;
        spawnGilEnkiduChain(x0, y0, a, 680, 255);
    }
}

function fireEncirclingGateCage(player, count = 9) {
    const px = player.Center.X, py = player.Center.Y;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
        const a = base + (i / count) * Math.PI * 2;
        const gx = px + Math.cos(a) * 230;
        const gy = py + Math.sin(a) * 185;
        const aim = Math.atan2(py - gy, px - gx);
        const wIdx = Math.floor(Math.random() * GOB_WEAPONS.length);
        spawnGilGatePortal(gx, gy, aim, wIdx, 26 + i * 3, i % 3 === 0, 255);
    }
    sound(SoundID.Item29, px, py, 0.72, 0.15, 0.05);
}

function fireEaSlashWaves(npc, player, count = 5) {
    const c = npc.Center;
    const hand = getGilEaHandPos(c.X, c.Y, 0, npc.direction, 3);
    const aim = Math.atan2(player.Center.Y - hand.y, player.Center.X - hand.x);
    for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) * 0.5) * 0.22;
        spawnGilCrescent(hand.x, hand.y, aim + off, 9.2, 265);
    }
    spawnGilImpact(hand.x, hand.y, 92, [255, 34, 70], 11, true);
    spawnGilSliceLine(hand.x, hand.y, aim, 520, 8, [255, 40, 76], 13);
    sound(SoundID.Item71, hand.x, hand.y, 0.85, -0.2, 0.06);
}

function firePhase2RedNodeCluster(player) {
    const px = player.Center.X, py = player.Center.Y;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
        const a = base + (i / 4) * Math.PI * 2;
        const r = 95 + (i % 2) * 58;
        spawnGilBombNode(px + Math.cos(a) * r, py + Math.sin(a) * r * 0.78, 56 + i * 8, 275);
    }
    sound(SoundID.Item29, px, py, 0.68, -0.25, 0.05);
}

// ---------------- Boss Class ----------------
export class GilgameshBoss extends ModNPC {
    constructor() {
        super();
        this.Texture = 'NPCs/Bosses/' + this.constructor.name;
    }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 16;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 5;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 48;
        n.height = 76;
        n.damage = 0; // Combat damage flows cleanly through Gate of Babylon, Enkidu, & Enuma Elish!
        n.defense = 26;
        n.lifeMax = 38000;
        n.knockBackResist = 0;
        n.noGravity = true;
        n.noTileCollide = true;
        n.boss = true;
        n.dontTakeDamage = true;
        n.npcSlots = 10;
        n.value = ModNPC.NPCValue(0, 22, 0, 0);
        n.HitSound = SoundID.NPCHit4;
        n.DeathSound = SoundID.Item74;
        n.aiStyle = -1;
        n.netAlways = true;
        n.lavaImmune = true;
    }

    OnSpawn(npc) {
        memories.delete(npc.whoAmI);
    }

    ModifyNPCLoot(loot) {
        loot.Add(ItemDropRule.Common(ModItem.getTypeByName('EaSwordStick'), 1, 1, 1));
    }

    CheckActive() { return false; }

    FindFrame(npc, frameHeight) {
        const f = npc.frame;
        f.Y = memory(npc).frame * frameHeight;
        npc.frame = f;
    }

    HitEffect(npc, hitDirection, damage) {
        const m = memories.get(npc.whoAmI);
        bossOnHit(npc, m, hitDirection, damage, { dustId: DUST_GOLD, r: 255, g: 210, b: 86, deathSound: SoundID.Item74 });
    }

    CheckDead(npc) {
        if (npc.life > 0) return true;
        const s = getGilState();
        // NEVER let burst DPS skip the 30% HP IMMUNE climax!
        if (s.active && s.stage !== 'victory' && !(s.stage === 'enuma' && s.enumaTicksLeft <= 0)) {
            const lockHp = Math.max(1, Math.floor(npc.lifeMax * 0.30));
            npc.life = lockHp;
            npc.dontTakeDamage = true;
            npc.immortal = true;
            return false;
        }
        return true;
    }

    OnKill(npc) {
        memories.delete(npc.whoAmI);
        const c = npc.Center;
        bossCameraShake(c, 10, 20);
        bossDustBurst(c.X, c.Y, 40, DUST_GOLD, 7.5, 1.6, true);
        bossDustBurst(c.X, c.Y, 32, DUST_CRIMSON, 6.2, 1.5, true);
        spawnGilImpact(c.X, c.Y, 210, [255, 220, 96], 18, true);
        spawnGilRing(c.X, c.Y, 22, 260, [255, 42, 76], 28);
        spawnGilFlipbook('VfxExplosionSheet', c.X, c.Y, 175, [255, 214, 92], 26, 0, 0, true);
        endGilSession(true);
        gilChat('[Tyrant King] "Hmph... to endure World Sunder itself. Take my Sovereign Rupture Blade, and remember your ruler!"', 255, 222, 102);
    }

    PreDraw(npc, spriteBatch, screenPosition, drawColor) {
        const m = memory(npc);
        const s = getGilState();
        try {
            const tex = Terraria.GameContent.TextureAssets.Npc[npc.type]?.Value;
            if (!tex) return true;

            const c = npc.Center;
            const wy = c.Y + (m.bob || 0);

            // 1. IMMUNE Golden-Crimson Sovereign Shield during 30% Chant & Enuma Elish!
            if (s.immune && (m.stage === 'enuma_chant' || m.stage === 'enuma')) {
                const r = 62 + Math.sin(m.age * 0.18) * 4;
                drawGlow(c.X, wy - 6, r * 1.45, glow(255, 32, 72, 0.36));
                const ringTex = fxTexture('Ring');
                if (ringTex) {
                    const sc = (r * 2) / Math.max(1, ringTex.Width);
                    drawFX(ringTex, c.X, wy - 6, glow(255, 218, 96, 0.72), m.age * 0.03, ringTex.Width / 2, ringTex.Height / 2, sc, sc);
                }
            }

            // 2. Crisp 96x112 Terraria-Scale Gilgamesh Sprite + Golden-Crimson Afterimages!
            bossDrawSprite(spriteBatch, tex, npc, screenPosition, m, {
                fw: 96, fh: 112, ox: 48, oy: 98,
                trailColor: m.stage === 'phase2' || m.stage === 'enuma' ? [255, 52, 84] : [255, 210, 88],
            });

            // 3. 4-Frame Counter-Rotating EaSwordAnim.png Anchored Accurately to Gilgamesh's Gauntlet!
            if (m.eaDrawn > 0.02) {
                const hand = getGilEaHandPos(c.X, c.Y, m.bob || 0, npc.direction, m.mode);
                const eaScale = 0.80;
                let ex = hand.x, ey = hand.y, eaAng = hand.angle, portalMouth = false;
                if (m.stage === 'intro_pull') {
                    // Emerging blade cut edge stays locked cleanly inside the crimson vortex mouth!
                    const riftX = c.X - 96;
                    ex = riftX + (104 * eaScale * m.eaDrawn - 19 * eaScale);
                    ey = wy - 8;
                    eaAng = Math.PI;
                    portalMouth = true;
                } else if (m.stage === 'enuma_chant' || m.stage === 'enuma') {
                    eaAng = s.enumaBeam ? s.enumaBeam.angle : (-Math.PI * 0.5 + (npc.direction * 0.14));
                }
                drawEaAnimWorld(spriteBatch, ex, ey, eaAng, m.eaDrawn, s.eaFrame, m.eaSpin, eaScale, portalMouth);

                // Dark VfxVortex Singularity charging right at Ea's spinning tip during Chant!
                if (m.stage === 'enuma_chant') {
                    const k = Math.min(1, m.clock / 492);
                    const tx = ex + Math.cos(eaAng) * 62;
                    const ty = ey + Math.sin(eaAng) * 62;
                    const sr = 20 + k * 54 + Math.sin(m.age * 0.36) * 4;
                    drawVortex(spriteBatch, tx, ty, sr * 1.45, [9, 1, 8], m.age * (0.06 + k * 0.10), 0.90, false);
                    drawSpikeCrown(spriteBatch, tx, ty, eaAng, sr * 1.85, sr * 1.05, [10, 1, 8], 0.82, false);
                    drawSpikeCrown(spriteBatch, tx, ty, eaAng, sr * 1.65, sr * 0.90, [255, 26, 66], 0.78, true);
                    drawVortex(spriteBatch, tx, ty, sr * 1.30, [255, 28, 70], -m.age * (0.09 + k * 0.16), 0.94, true);
                    drawVortex(spriteBatch, tx, ty, sr * 0.82, [255, 218, 96], m.age * (0.12 + k * 0.20), 0.82, true);
                    drawGlow(tx, ty, sr * 0.42, glow(255, 250, 252, 0.96));
                    drawStarFlare(spriteBatch, tx, ty, 24 + k * 56, [255, 244, 246], m.age * 0.06, 0.96);
                }
            }

            return false;
        } catch (e) {
            if (!drawError) { drawError = true; tl.log('[Gilgamesh] draw error: ' + e); }
            return true;
        }
    }

    AI(npc) {
        if (!npc) return;
        const m = memory(npc);
        m.age++;
        m.clock++;
        npc.damage = 0;

        if (!m.scaled) scaleHealth(npc, m);

        npc.TargetClosest(false);
        const player = Main.player[npc.target];
        if (!player || !player.active || player.dead || npc.Distance(player.Center) > 4200) {
            endGilSession(false);
            memories.delete(npc.whoAmI);
            npc.active = false;
            return;
        }

        const s = getGilState();
        if (!s.active || s.npcId !== npc.whoAmI) {
            startGilSession(npc.whoAmI, player.Center.X, player.Center.Y - 40);
            m.anchorX = player.Center.X;
            m.anchorY = player.Center.Y - 40;
        }

        const c = npc.Center;
        try { light(c.X, c.Y, 0.95, 0.72, 0.24); } catch (_) { }

        // Sync shared engine state for world draw & HUD
        s.bossX = c.X;
        s.bossY = c.Y;
        s.bossBob = m.bob || 0;
        s.bossFacing = npc.direction || -1;
        s.bossMode = m.mode;
        s.eaDrawn = m.eaDrawn;
        s.eaSpin = m.eaSpin;
        s.stage = m.stage;
        s.stageTicks = m.clock;
        s.hpFrac = Math.max(0, Math.min(1, npc.life / Math.max(1, npc.lifeMax)));

        // ============================================================
        // STAGE 1A: ANIME INTRO — ARMS-CROSSED DESCENT (75 ticks / 1.25s)
        // ============================================================
        if (m.stage === 'intro_descent') {
            npc.dontTakeDamage = true;
            npc.immortal = false;
            s.immune = true;
            npc.direction = -1;
            m.mode = 0;
            m.eaDrawn = 0;
            m.eaSpin = 0;
            s.letterbox = Math.min(34, s.letterbox + 2.6);
            const tx = player.Center.X + 230, ty = player.Center.Y - 120;
            moveSmooth(npc, tx, ty, 8.5, 10);
            if (m.clock === 1) {
                sound(SoundID.Item29, c.X, c.Y, 0.85, 0.1, 0);
                bossDustBurst(c.X, c.Y, 18, DUST_GOLD, 4.5, 1.3, true);
            }
            m.frame = Math.floor(m.age / 8) % 4;
            bossAnimStep(npc, m, { bobAmp: 4.5, bobSpeed: 0.08 });
            tickGilCombat(npc, player);

            if (m.clock >= 75) {
                m.stage = 'intro_nodes';
                m.clock = 0;
                initGilRedNodes(c.X - 96, c.Y - 8, 13, 92);
                sound(SoundID.Item29, c.X - 96, c.Y - 8, 0.9, -0.2, 0);
            }
            return;
        }

        // ============================================================
        // STAGE 1B: ANIME INTRO — STRANGE RED NODES MANIFEST (126 ticks / 2.1s)
        // ============================================================
        if (m.stage === 'intro_nodes') {
            npc.dontTakeDamage = true;
            s.immune = true;
            npc.direction = -1;
            m.mode = 2; // Outstretched command/reach arm toward the crimson vortex!
            const frac = Math.min(1, m.clock / 126);
            s.vignetteAlpha = Math.min(0.62, frac * 0.62);
            moveSmooth(npc, player.Center.X + 230, player.Center.Y - 110, 6.0, 12);

            const riftX = c.X - 96, riftY = c.Y - 8;
            if (m.clock % 3 === 0) {
                spawnGilInwardStreak(riftX, riftY, 95, 220, Math.random() < 0.72 ? [255, 32, 72] : [255, 216, 94], 16);
            }
            for (let i = 0; i < s.redNodes.length; i++) {
                const n = s.redNodes[i];
                if (m.clock >= n.appearTick) n.alpha = Math.min(1, n.alpha + 0.08);
                n.baseA += n.orbitSpd * (1 + frac * 1.8);
                const pull = 1 - frac * 0.32 + Math.sin(m.age * 0.09 + n.pulse) * 0.08;
                n.x = riftX + Math.cos(n.baseA) * n.dist * pull;
                n.y = riftY + Math.sin(n.baseA) * n.dist * pull * 0.85;
                if (m.clock % 5 === 0 && n.alpha > 0.35) {
                    spawnGilSpark(n.x, n.y, (riftX - n.x) * 0.08, (riftY - n.y) * 0.08,
                        Math.random() < 0.7 ? [255, 28, 68] : [255, 216, 94], 0.55, 20);
                }
            }
            if (m.clock % 14 === 0) {
                spawnGilArcBurst(riftX, riftY, 64 + frac * 44, [255, 32, 70], 12);
                sound(SoundID.Item125, riftX, riftY, 0.35, 0.25, 0.15);
            }
            if (m.clock % 18 === 0) bossCameraShake(c, 2.2 + frac * 2.5, 8);

            m.frame = 8 + (Math.floor(m.age / 7) % 4);
            bossAnimStep(npc, m, { bobAmp: 4.0, bobSpeed: 0.08 });
            tickGilCombat(npc, player);

            if (m.clock >= 126) {
                m.stage = 'intro_pull';
                m.clock = 0;
                m.pullFlashed = false;
                sound(SoundID.Item117, riftX, riftY, 0.9, -0.15, 0);
            }
            return;
        }

        // ============================================================
        // STAGE 1C: ANIME INTRO — PULLING SPINNING EA OUT (116 ticks / 1.93s)
        // ============================================================
        if (m.stage === 'intro_pull') {
            npc.dontTakeDamage = true;
            s.immune = true;
            npc.direction = -1;
            m.mode = 2;
            const frac = Math.min(1, m.clock / 92);
            const ease = 1 - Math.pow(1 - frac, 3);
            m.eaDrawn = ease;
            m.eaSpin = ease * 8.0;
            s.vignetteAlpha = 0.62 + Math.sin(frac * Math.PI) * 0.24;
            moveSmooth(npc, player.Center.X + 230, player.Center.Y - 110, 5.0, 12);

            const riftX = c.X - 96, riftY = c.Y - 8;
            for (let i = 0; i < s.redNodes.length; i++) {
                const n = s.redNodes[i];
                n.baseA += n.orbitSpd * 3.6;
                const expand = 0.68 + ease * 1.05;
                n.x = riftX + Math.cos(n.baseA) * n.dist * expand;
                n.y = riftY + Math.sin(n.baseA) * n.dist * expand * 0.85;
                n.alpha = Math.max(0, 1 - Math.max(0, frac - 0.62) * 2.8);
            }
            if (frac >= 0.88 && !m.pullFlashed) {
                m.pullFlashed = true;
                s.impactFrame = 2;
                s.flashAlpha = 0.65;
                s.flashRgb = [255, 208, 204];
                bossCameraShake(c, 9.5, 16);
                bossImpulse(m, 0.86, 1.20, 0);
                sound(SoundID.Item74, riftX, riftY, 0.95, -0.1, 0);
                spawnGilImpact(riftX, riftY, 170, [255, 32, 72], 12, true);
                spawnGilSliceLine(riftX, riftY, -0.26, 860, 10, [255, 36, 72], 16);
                spawnGilSliceLine(riftX, riftY, 0.38, 560, 7, [255, 216, 94], 13);
                spawnGilRing(riftX, riftY, 14, 220, [255, 32, 72], 26);
                spawnGilArcBurst(riftX, riftY, 130, [255, 36, 72], 18);
                spawnGilFlipbook('VfxSmokeSheet', riftX, riftY, 112, [88, 68, 92], 44, -0.5, -0.4, false);
                s.subtitleSpeaker = 'TYRANT KING';
                s.subtitleText = 'Behold my Sovereign Rupture Blade! Let us see if you can survive the Vault of Relics!';
                s.subtitleTicks = 180;
            }
            m.frame = 8 + (Math.floor(m.age / 6) % 4);
            bossAnimStep(npc, m, { bobAmp: 4.0, bobSpeed: 0.08 });
            tickGilCombat(npc, player);

            if (m.clock >= 116) {
                m.stage = 'phase1';
                m.clock = 0;
                m.attackBeat = 0;
                m.eaDrawn = 1;
                m.eaSpin = 2.6;
                s.redNodes.length = 0;
                npc.dontTakeDamage = false;
                s.immune = false;
            }
            return;
        }

        // Smoothly retract intro letterbox during active combat
        if (s.letterbox > 0) s.letterbox = Math.max(0, s.letterbox - 2.0);

        const hpFrac = npc.life / Math.max(1, npc.lifeMax);

        // ============================================================
        // CHECK 30% HP THRESHOLD -> TRIGGER IMMUNE WORLD SUNDER CHANT!
        // ============================================================
        if ((m.stage === 'phase1' || m.stage === 'phase2' || m.stage === 'phase2_surge') && hpFrac <= 0.30) {
            npc.life = Math.max(1, Math.floor(npc.lifeMax * 0.30));
            npc.dontTakeDamage = true;
            npc.immortal = true;
            s.immune = true;
            clearGilCombat();
            m.stage = 'enuma_chant';
            m.clock = 0;
            m.mode = 3;
            m.eaDrawn = 1;
            m.eaSpin = 9.0;
            m.chantFired = [false, false, false, false];
            m.anchorX = player.Center.X;
            m.anchorY = player.Center.Y - 125;
            initGilRedNodes(c.X, c.Y - 30, 12, 108);
            bossCameraShake(c, 8, 16);
            sound(SoundID.Item29, c.X, c.Y, 1.0, -0.3, 0);
            gilChat('[Tyrant King] 30% HP - Tyrant King is IMMUNE! Prepare to endure WORLD SUNDER!', 255, 68, 92);
            return;
        }

        // ============================================================
        // STAGE 2: PHASE 1 (100% -> 65% HP) — VAULT OF RELICS
        // ============================================================
        if (m.stage === 'phase1') {
            if (hpFrac <= 0.65) {
                m.stage = 'phase2_surge';
                m.clock = 0;
                npc.dontTakeDamage = true;
                s.immune = true;
                clearGilCombat();
                bossImpulse(m, 0.84, 1.22, 0);
                bossCameraShake(c, 8.5, 16);
                s.impactFrame = 2;
                s.flashAlpha = 0.45;
                s.flashRgb = [255, 186, 82];
                spawnGilImpact(c.X, c.Y - 10, 150, [255, 212, 94], 12, true);
                spawnGilRing(c.X, c.Y, 16, 210, [255, 212, 94], 24);
                sound(SoundID.Item74, c.X, c.Y, 0.95, 0.05, 0);
                s.subtitleSpeaker = 'TYRANT KING';
                s.subtitleText = 'Impressive defiance... Then witness the true awakening of my Vault!';
                s.subtitleTicks = 180;
                return;
            }

            npc.dontTakeDamage = false;
            s.immune = false;
            s.vignetteAlpha += (0.14 - s.vignetteAlpha) * 0.06;
            m.eaDrawn = 1;
            m.eaSpin = 2.8;
            npc.direction = player.Center.X >= c.X ? 1 : -1;

            // Hover regally across upper battlefield
            const side = Math.sin(m.clock * 0.014) >= 0 ? 1 : -1;
            const tx = player.Center.X + side * 245;
            const ty = player.Center.Y - 135 + Math.sin(m.clock * 0.036) * 34;
            moveSmooth(npc, tx, ty, 8.5, 13);

            const beat = Math.floor(m.clock / 138);
            m.mode = (m.clock % 138 < 54) ? 2 : 1;
            if (beat > m.attackBeat && beat >= 1) {
                m.attackBeat = beat;
                const pick = beat % 3;
                if (pick === 1) fireRandomGateVolley(npc, player, 7, false);
                else if (pick === 2) fireEnkiduChains(player, 2);
                else fireTreasuryRain(player, 8);
            }

            m.frame = m.mode * 4 + (Math.floor(m.age / 7) % 4);
            bossAnimStep(npc, m, { bankFactor: 0.025, maxBank: 0.18, bobAmp: 4.5, bobSpeed: 0.08, recordTrail: false });
            tickGilCombat(npc, player);
            return;
        }

        // ============================================================
        // STAGE 3A: PHASE 2 SURGE TRANSITION (62 ticks)
        // ============================================================
        if (m.stage === 'phase2_surge') {
            npc.dontTakeDamage = true;
            s.immune = true;
            m.mode = 3;
            m.eaSpin = 7.5;
            s.vignetteAlpha += (0.42 - s.vignetteAlpha) * 0.08;
            moveSmooth(npc, player.Center.X + (c.X >= player.Center.X ? 210 : -210), player.Center.Y - 140, 7.0, 10);
            if (m.clock % 4 === 0) {
                spawnGilInwardStreak(c.X, c.Y - 12, 80, 200, Math.random() < 0.5 ? [255, 212, 92] : [255, 42, 76], 14);
            }
            m.frame = 12 + (Math.floor(m.age / 6) % 4);
            bossAnimStep(npc, m, { bobAmp: 4.5, bobSpeed: 0.09, recordTrail: true, trailRate: 3 });
            tickGilCombat(npc, player);

            if (m.clock >= 62) {
                m.stage = 'phase2';
                m.clock = 0;
                m.attackBeat = 0;
                npc.dontTakeDamage = false;
                s.immune = false;
                spawnGilImpact(c.X, c.Y, 165, [255, 36, 72], 12, true);
                spawnGilRing(c.X, c.Y, 18, 240, [255, 36, 72], 24);
                bossCameraShake(c, 8, 14);
                sound(SoundID.Item74, c.X, c.Y, 0.9, -0.15, 0);
            }
            return;
        }

        // ============================================================
        // STAGE 3B: PHASE 2 (65% -> 30% HP) — AWAKENING OF RUPTURE
        // ============================================================
        if (m.stage === 'phase2') {
            npc.dontTakeDamage = false;
            s.immune = false;
            s.vignetteAlpha += (0.34 - s.vignetteAlpha) * 0.05;
            m.eaDrawn = 1;
            m.eaSpin = 6.2;
            npc.direction = player.Center.X >= c.X ? 1 : -1;

            const tx = player.Center.X + Math.sin(m.clock * 0.020) * 270;
            const ty = player.Center.Y - 145 + Math.cos(m.clock * 0.032) * 44;
            moveSmooth(npc, tx, ty, 10.5, 11);

            const beat = Math.floor(m.clock / 126);
            m.mode = (m.clock % 126 < 48) ? ((beat % 4 === 2) ? 3 : 2) : 1;
            if (beat > m.attackBeat && beat >= 1) {
                m.attackBeat = beat;
                const pick = beat % 4;
                if (pick === 1) fireEncirclingGateCage(player, 9);
                else if (pick === 2) fireEaSlashWaves(npc, player, 5);
                else if (pick === 3) firePhase2RedNodeCluster(player);
                else { fireEnkiduChains(player, 2); fireRandomGateVolley(npc, player, 6, true); }
            }

            m.frame = m.mode * 4 + (Math.floor(m.age / 6) % 4);
            bossAnimStep(npc, m, { bankFactor: 0.03, maxBank: 0.22, bobAmp: 4.8, bobSpeed: 0.09, recordTrail: true, trailRate: 3, trailMax: 6 });
            tickGilCombat(npc, player);
            return;
        }

        // ============================================================
        // STAGE 4A: 30% HP IMMUNE — CANON ENUMA ELISH CHANT (492 ticks / 8.2s)
        // ============================================================
        if (m.stage === 'enuma_chant') {
            npc.life = Math.max(1, Math.floor(npc.lifeMax * 0.30));
            npc.dontTakeDamage = true;
            npc.immortal = true;
            s.immune = true;
            m.mode = 3;
            npc.direction = player.Center.X >= c.X ? 1 : -1;

            // Hover regally above the player so they can watch the Chant & Singularity build!
            moveSmooth(npc, m.anchorX, m.anchorY, 7.5, 12);

            let curIdx = 0;
            for (let i = 0; i < ENUMA_CHANT.length; i++) {
                if (m.clock >= ENUMA_CHANT[i].at) curIdx = i;
            }
            const curLine = ENUMA_CHANT[curIdx];
            s.chantLine = curLine.line;
            s.chantIntensity = curLine.intensity;
            s.chantClimax = curLine.climax;
            m.eaSpin = 7.5 + curLine.intensity * 18.0;
            s.vignetteAlpha = Math.min(0.95, 0.45 + (m.clock / 492) * 0.50);

            const hand = getGilEaHandPos(c.X, c.Y, m.bob || 0, npc.direction, 3);
            const eaAng = -Math.PI * 0.5 + (npc.direction * 0.14);
            const tipX = hand.x + Math.cos(eaAng) * 62;
            const tipY = hand.y + Math.sin(eaAng) * 62;

            // Inward EaseInCubic gathering streaks converging directly onto Ea's spinning tip!
            if (m.clock % 2 === 0) {
                spawnGilInwardStreak(tipX, tipY, 130, 310, Math.random() < 0.65 ? [255, 28, 70] : [255, 216, 94], 16);
                if (curLine.intensity > 0.6) {
                    spawnGilInwardStreak(tipX, tipY, 150, 330, [255, 28, 70], 15);
                }
            }

            // Trigger dramatic beat FX when each Chant line enters!
            if (!m.chantFired[curIdx]) {
                m.chantFired[curIdx] = true;
                spawnGilImpact(tipX, tipY, 98 + curLine.intensity * 74, curLine.climax ? [255, 216, 94] : [255, 34, 72], 11, true);
                spawnGilRing(c.X, c.Y - 14, 18, 86 + curLine.intensity * 32, curLine.climax ? [255, 216, 94] : [255, 30, 70], 24);
                bossCameraShake(c, 4.5 + curLine.intensity * 6.5, 14);
                sound(curLine.climax ? SoundID.Item122 : SoundID.Item29, tipX, tipY, 0.95, curLine.climax ? -0.35 : -0.15 + curIdx * 0.08, 0);
                if (curLine.climax) {
                    s.impactFrame = 3;
                    s.flashAlpha = 0.65;
                    s.flashRgb = [255, 40, 72];
                    spawnGilSliceLine(tipX, tipY, -0.24, 1120, 12, [255, 28, 70], 18);
                    spawnGilSliceLine(tipX, tipY, 0.58, 780, 8, [255, 216, 94], 14);
                    for (let k = 0; k < 14; k++) {
                        spawnGilInwardStreak(tipX, tipY, 150, 330, k % 2 === 0 ? [255, 28, 70] : [255, 216, 94], 15);
                    }
                }
            }

            // Rare off-axis sky thunderbolts accentuating the sky collapse
            if (m.clock % 38 === 18) {
                const side = Math.random() < 0.5 ? -1 : 1;
                const sx = m.anchorX + side * (220 + Math.random() * 190);
                spawnGilSkyStrike(sx, player.Center.Y + 60, 420, Math.random() < 0.72 ? [255, 31, 70] : [255, 216, 94]);
                sound(SoundID.Item122, sx, player.Center.Y, 0.42, 0.25, 0.12);
            }

            // Red Nodes orbiting Ea's charging tip
            for (let i = 0; i < s.redNodes.length; i++) {
                const n = s.redNodes[i];
                n.alpha = Math.min(1, n.alpha + 0.08);
                n.baseA += n.orbitSpd * (2.2 + curLine.intensity * 4.4);
                const r = n.dist * (1.15 - curLine.intensity * 0.34);
                n.x = tipX + Math.cos(n.baseA) * r;
                n.y = tipY + Math.sin(n.baseA) * r * 0.78;
            }

            m.frame = 12 + (Math.floor(m.age / 5) % 4);
            bossAnimStep(npc, m, { bobAmp: 5.0, bobSpeed: 0.11, recordTrail: true, trailRate: 3, trailMax: 6 });
            tickGilCombat(npc, player);

            if (m.clock >= 492) {
                m.stage = 'enuma';
                m.clock = 0;
                m.enumaBeat = 0;
                s.enumaTicksLeft = s.enumaMaxTicks; // 14.0 seconds — AVOID TO WIN!
                s.chantLine = '';
                s.chantClimax = false;
                s.impactFrame = 3;
                s.flashAlpha = 0.72;
                s.flashRgb = [255, 36, 72];
                bossCameraShake(c, 12, 22);
                const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
                startGilEnumaBeam(aim - 0.58, 1, 1.35, 64, 30, 102, 320);
                gilChat('[Tyrant King] WORLD SUNDER! Endure the Rupture Scepter for 14 seconds to win!', 255, 76, 98);
            }
            return;
        }

        // ============================================================
        // STAGE 4B: WORLD SUNDER CLIMAX — IMMUNE, AVOID UNTIL 0.0s TO WIN!
        // ============================================================
        if (m.stage === 'enuma') {
            npc.life = Math.max(1, Math.floor(npc.lifeMax * 0.30));
            npc.dontTakeDamage = true;
            npc.immortal = true;
            s.immune = true;
            m.mode = 3;
            m.eaSpin = 24.0;
            s.vignetteAlpha = 0.86;
            npc.direction = player.Center.X >= c.X ? 1 : -1;

            // Hover menacingly near upper arena center while sweeping World Sunder!
            const tx = m.anchorX + Math.sin(m.clock * 0.012) * 120;
            const ty = m.anchorY + Math.cos(m.clock * 0.018) * 28;
            moveSmooth(npc, tx, ty, 6.5, 14);

            // Keep Red Nodes swirling around Tyrant King
            for (let i = 0; i < s.redNodes.length; i++) {
                const n = s.redNodes[i];
                n.baseA += n.orbitSpd * 4.5;
                n.x = c.X + Math.cos(n.baseA) * (n.dist * 0.85);
                n.y = c.Y - 16 + Math.sin(n.baseA) * (n.dist * 0.65);
            }

            // Countdown survival timer!
            if (s.enumaTicksLeft > 0) s.enumaTicksLeft--;

            // Launch sweeping beams + secondary Spatial Rifts on dramatic beats!
            if (!s.enumaBeam && s.enumaTicksLeft > 90) {
                m.enumaBeat++;
                const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
                const dir = (m.enumaBeat % 2 === 0) ? 1 : -1;
                startGilEnumaBeam(aim - dir * 0.62, dir, 1.42, 66, 34, 98, 320);
            }
            if (m.clock % 115 === 55 && s.enumaTicksLeft > 60) {
                const a = (Math.random() - 0.5) * 1.1;
                const ox = player.Center.X - Math.cos(a) * 520;
                const oy = player.Center.Y - Math.sin(a) * 520 + (Math.random() - 0.5) * 90;
                spawnGilRift(ox, oy, a, 34, 40, 26, 290);
            }
            if (m.clock % 88 === 20 && s.enumaTicksLeft > 60) {
                const sx = player.Center.X + (Math.random() < 0.5 ? -1 : 1) * (150 + Math.random() * 140);
                spawnGilSkyStrike(sx, player.Center.Y + 60, 420, [255, 32, 72]);
            }

            m.frame = 12 + (Math.floor(m.age / 5) % 4);
            bossAnimStep(npc, m, { bobAmp: 4.5, bobSpeed: 0.12, recordTrail: true, trailRate: 3, trailMax: 6 });
            tickGilCombat(npc, player);

            // SURVIVAL VICTORY! Timer reached 0.0s -> Enuma Elish collapses & Gilgamesh drops Ea!
            if (s.enumaTicksLeft <= 0) {
                m.stage = 'victory';
                s.stage = 'victory';
                clearGilCombat();
                npc.immortal = false;
                npc.dontTakeDamage = false;
                npc.life = 0;
                try { npc.checkDead(); } catch (_) { }
            }
        }
    }
}
