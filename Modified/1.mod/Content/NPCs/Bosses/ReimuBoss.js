import {
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossCameraShake, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModTexture } from './../../../TL/ModTexture.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';
import {
    ARENA_HALF_W, ARENA_HALF_H, DANMAKU_RGB, RAINBOW_CYCLE,
    getDanmakuState, startDanmakuSession, endDanmakuSession,
    announceSpellCard, triggerSpellBonusToast, clearAllBullets,
    spawnBullet, spawnBeam, tickDanmaku
} from './../../Reimu/ReimuDanmaku.js';

const { Vector2, Color } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const { SoundID } = Terraria.ID;

const NEW_ITEM = 'int NewItem(int X, int Y, int Width, int Height, int Type, int Stack, bool noBroadcast, int pfix, NewItemOwnership ownership)';

// Verified numeric dust IDs
const DUST_CRIMSON = 60;
const DUST_GOLD = 228;
const DUST_ROSE = 242;

const PHASES = [
    { key: 'nonspell1', minHpFrac: 0.82, spell: false, name: '', sub: '', timer: 32, cardsLeft: 3 },
    { key: 'fantasySeal', minHpFrac: 0.58, spell: true, name: 'Spirit Seal "Crimson Bloom"', sub: 'Shrine Art - Vermilion Orbs', timer: 45, cardsLeft: 3 },
    { key: 'nonspell2', minHpFrac: 0.44, spell: false, name: '', sub: '', timer: 30, cardsLeft: 2 },
    { key: 'evilSealing', minHpFrac: 0.22, spell: true, name: 'Barrier Seal "Sanctuary Ring"', sub: 'Shrine Art - Binding Ward', timer: 48, cardsLeft: 2 },
    { key: 'fantasyNature', minHpFrac: 0.00, spell: true, name: 'Divine Seal "Celestial Drift"', sub: 'Shrine Art - Seven Stars', timer: 55, cardsLeft: 1 },
];

const memories = new Map();
let intro = null;
let drawError = false;
let barrierTexCache = undefined;

function getBarrierTex() {
    if (barrierTexCache !== undefined) return barrierTexCache;
    try {
        const t = new ModTexture('Textures/Projectiles/Stick/ReimuBarrier');
        barrierTexCache = t && t.exists ? t.texture : null;
    } catch (_) {
        barrierTexCache = null;
    }
    return barrierTexCache;
}

function chatMsg(text, r = 255, g = 180, b = 120) {
    try {
        Main['void NewText(string newText, byte R, byte G, byte B, bool onlyCurrentPlayer)'](String(text), r, g, b, false);
    } catch (_) {
        try { Main['void NewText(string newText, byte R, byte G, byte B)'](String(text), r, g, b); } catch (__) { }
    }
}

export function reimuIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('ReimuBoss') ? intro : null;
}

export function finishReimuIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

export function reimuFightReady(npc) {
    const m = memories.get(npc.whoAmI);
    return !!m && m.stage !== 'arrival' && m.stage !== 'dialogue';
}

function memory(npc) {
    let m = memories.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            stage: 'arrival', // 'arrival' | 'dialogue' | 'transition' | 'battle'
            clock: 0,
            age: 0,
            frame: 0,
            phase: 0,
            phaseClock: 0,
            spiralAngle: 0,
            altDir: 1,
            castPoseTicks: 0,
            targetX: npc.Center.X,
            targetY: npc.Center.Y,
            scaled: false,
            timeoutClear: false,
        });
        memories.set(npc.whoAmI, m);
    }
    return m;
}

function scaleHealth(npc, m) {
    if (m.scaled) return;
    m.scaled = true;
    const b = Terraria.NPC;
    const factor = b.downedGolemBoss ? 1.45
        : b.downedPlantBoss ? 1.25 : 1.0;
    if (factor !== 1.0) {
        npc.lifeMax = Math.max(1, Math.round(npc.lifeMax * factor));
        npc.life = npc.lifeMax;
        npc.defLifeMax = npc.lifeMax;
    }
}

function beginPhase(npc, m, idx, fromTimeout = false) {
    const s = getDanmakuState();
    // Award Spell Card Capture Bonus if leaving an active Spell Card with 0 hits taken!
    if (m.stage === 'battle' && PHASES[m.phase]?.spell && !s.cardHitTaken) {
        s.cardsCaptured++;
        triggerSpellBonusToast(
            fromTimeout ? 'TIME UP - SPELL CAPTURED!' : 'GET SPELL CARD BONUS!',
            `${PHASES[m.phase].name}  (No-Hit Clear!)`
        );
        bossDustBurst(npc.Center.X, npc.Center.Y, 26, DUST_GOLD, 5.4, 1.35, true);
    }

    m.phase = idx;
    m.phaseClock = 0;
    m.clock = 0;
    m.spiralAngle = 0;
    m.altDir = 1;
    m.stage = 'transition';
    const def = PHASES[idx];
    announceSpellCard(idx, def.spell ? def.name : '', def.sub, def.timer, def.cardsLeft);

    if (def.spell) {
        bossCameraShake(npc.Center, 5.5, 14);
        bossImpulse(m, 0.86, 1.18, 0);
        bossDustBurst(npc.Center.X, npc.Center.Y, 22, DUST_CRIMSON, 4.8, 1.3, true);
    } else {
        bossDustBurst(npc.Center.X, npc.Center.Y, 14, DUST_ROSE, 3.6, 1.1, true);
    }
}

function moveSmooth(npc, tx, ty, speed = 8.5, inertia = 12) {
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

// ---------------- Authentic Touhou Danmaku Phase Patterns ----------------
function runNonSpell1(npc, player, m, s) {
    // Graceful upper-arena sweep
    const t = m.phaseClock;
    const tx = s.cx + Math.sin(t * 0.017) * (ARENA_HALF_W * 0.56);
    const ty = s.cy - ARENA_HALF_H * 0.44 + Math.sin(t * 0.034) * 34;
    moveSmooth(npc, tx, ty, 7.5, 14);

    // Counter-rotating 6-arm Ofuda Amulet Spiral
    if (t % 11 === 0) {
        m.spiralAngle += 0.21 * Math.sin(t * 0.025) + 0.14;
        const c = npc.Center;
        for (let k = 0; k < 6; k++) {
            const a = m.spiralAngle + (k * Math.PI * 2) / 6;
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: 3.4,
                kind: 'ofuda', rgb: DANMAKU_RGB.crimson, scale: 0.92, damage: 44, maxAge: 340,
            });
        }
        sound(SoundID.Item9, c.X, c.Y, 0.22, 0.35, 0.08);
    }

    // Aimed 5-way Persuasion Needle Fan every 54 ticks
    if (t > 20 && t % 54 === 0) {
        m.castPoseTicks = 22;
        bossImpulse(m, 1.12, 0.90, 0);
        const c = npc.Center;
        const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
        for (let j = -2; j <= 2; j++) {
            const a = aim + j * 0.17;
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: 5.2,
                kind: 'rice', rgb: j === 0 ? DANMAKU_RGB.gold : DANMAKU_RGB.cyan,
                scale: 0.95, damage: 48, maxAge: 280,
            });
        }
        sound(SoundID.Item8, c.X, c.Y, 0.45, 0.25, 0.06);
    }
}

function runFantasySeal(npc, player, m, s) {
    // Spell Card 1: Spirit Sign "Fantasy Seal" — Blooming 8-petal multicolor orbs + delicate pellet rosettes!
    const t = m.phaseClock;
    const tx = s.cx + Math.sin(t * 0.015) * (ARENA_HALF_W * 0.50);
    const ty = s.cy - ARENA_HALF_H * 0.42 + Math.cos(t * 0.030) * 42;
    moveSmooth(npc, tx, ty, 7.0, 15);

    // 8-Petal Multicolor Fantasy Seal Orb bloom every 78 ticks
    if (t % 78 === 12) {
        m.castPoseTicks = 28;
        bossImpulse(m, 0.88, 1.16, 0);
        const c = npc.Center;
        const base = (t * 0.07) % (Math.PI * 2);
        for (let k = 0; k < 7; k++) {
            const a = base + (k * Math.PI * 2) / 7;
            const spreadOffset = ((k - 3) * 0.14); // fans cleanly around player after pausing!
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: 4.1,
                kind: 'fantasy', rgb: RAINBOW_CYCLE[k % RAINBOW_CYCLE.length],
                scale: 1.05, damage: 50, maxAge: 340,
                behavior: 'fantasy', param: spreadOffset,
            });
        }
        sound(SoundID.Item4, c.X, c.Y, 0.65, 0.05, 0.05);
        bossDustBurst(c.X, c.Y, 12, DUST_ROSE, 3.8, 1.15, true);
    }

    // Rhythmic 12-way white-cored petal rings rotating gently
    if (t % 26 === 0) {
        m.spiralAngle += 0.19 * m.altDir;
        if (t % 156 === 0) m.altDir = -m.altDir;
        const c = npc.Center;
        const col = (t % 52 === 0) ? DANMAKU_RGB.crimson : DANMAKU_RGB.rose;
        for (let k = 0; k < 12; k++) {
            const a = m.spiralAngle + (k * Math.PI * 2) / 12;
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: 2.95,
                kind: 'pellet', rgb: col, scale: 0.95, damage: 42, maxAge: 340,
            });
        }
        sound(SoundID.Item9, c.X, c.Y, 0.20, 0.45, 0.08);
    }
}

function runNonSpell2(npc, player, m, s) {
    // Non-Spell 2: Bouncing Hakurei Yin-Yang Orbs + Sweeping Ofuda Chevrons
    const t = m.phaseClock;
    const tx = s.cx + Math.cos(t * 0.019) * (ARENA_HALF_W * 0.54);
    const ty = s.cy - ARENA_HALF_H * 0.46 + Math.sin(t * 0.038) * 30;
    moveSmooth(npc, tx, ty, 7.8, 14);

    // Conjure bouncing Yin-Yang Orbs that ricochet off the Hakurei Barrier & shed 6-way rings
    if (t % 92 === 15) {
        m.castPoseTicks = 24;
        const c = npc.Center;
        const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
        const side = (Math.floor(t / 92) % 2 === 0) ? 1 : -1;
        spawnBullet({
            x: c.X, y: c.Y, angle: aim + side * 0.52, speed: 4.3,
            kind: 'yinyang', rgb: DANMAKU_RGB.crimson, scale: 1.05, damage: 52,
            maxAge: 380, behavior: 'yinyang', param: side * 0.4,
        });
        sound(SoundID.Item25, c.X, c.Y, 0.55, 0.15, 0.06);
    }

    // Sweeping 7-way Ofuda chevron fans
    if (t % 34 === 0) {
        const c = npc.Center;
        const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X) + Math.sin(t * 0.08) * 0.32;
        for (let j = -3; j <= 3; j++) {
            const a = aim + j * 0.15;
            const spd = 4.6 - Math.abs(j) * 0.25;
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: spd,
                kind: 'ofuda', rgb: DANMAKU_RGB.crimson, scale: 0.92, damage: 46, maxAge: 300,
            });
        }
        sound(SoundID.Item9, c.X, c.Y, 0.25, 0.30, 0.08);
    }
}

function runEvilSealingCircle(npc, player, m, s) {
    // Spell Card 2: Dream Sign "Evil-Sealing Circle" — Sweeping geometric Shrine Lasers + Rotating Mandala!
    const t = m.phaseClock;
    const tx = s.cx + Math.sin(t * 0.011) * 95;
    const ty = s.cy - ARENA_HALF_H * 0.18 + Math.cos(t * 0.018) * 44;
    moveSmooth(npc, tx, ty, 6.0, 18);

    // Every 136 ticks: manifest 5 evenly spaced Evil-Sealing Shrine Lasers with 46-tick sightlines!
    if (t % 136 === 18) {
        m.castPoseTicks = 40;
        bossImpulse(m, 0.86, 1.18, 0);
        const c = npc.Center;
        const count = 5;
        const base = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X) + Math.PI / count; // starts offset from player!
        const rotSpeed = 0.0082 * m.altDir;
        m.altDir = -m.altDir;
        for (let k = 0; k < count; k++) {
            spawnBeam({
                x0: c.X, y0: c.Y,
                angle: base + (k * Math.PI * 2) / count,
                rotSpeed,
                length: 1020,
                width: 19,
                chargeTicks: 46,
                activeTicks: 70,
                fadeTicks: 16,
                damage: 58,
                rgb: k % 2 === 0 ? DANMAKU_RGB.crimson : DANMAKU_RGB.gold,
                followBoss: true,
            });
        }
        sound(SoundID.Item29, c.X, c.Y, 0.55, 0.35, 0);
    }

    // Hypnotic rotating 8-way curved mandala of rice needles & glowing orbs
    if (t % 20 === 0) {
        m.spiralAngle += 0.16;
        const c = npc.Center;
        const twist = (t % 40 === 0) ? 0.0072 : -0.0072;
        const col = (t % 40 === 0) ? DANMAKU_RGB.crimson : DANMAKU_RGB.gold;
        for (let k = 0; k < 8; k++) {
            const a = m.spiralAngle + (k * Math.PI * 2) / 8;
            spawnBullet({
                x: c.X, y: c.Y, angle: a, speed: 3.15,
                kind: (t % 40 === 0) ? 'rice' : 'orb',
                rgb: col, scale: 0.90, damage: 46, maxAge: 340,
                turnRate: twist,
            });
        }
        sound(SoundID.Item9, c.X, c.Y, 0.18, 0.42, 0.08);
    }
}

function runFantasyNature(npc, player, m, s) {
    // Final Spell Card 3: Divine Spirit "Fantasy Nature" — 7 Orbiting Rainbow Orbs + Grand Danmaku Finale!
    const t = m.phaseClock;
    const tx = s.cx + Math.sin(t * 0.013) * (ARENA_HALF_W * 0.34);
    const ty = s.cy - ARENA_HALF_H * 0.28 + Math.sin(t * 0.026) * 48;
    moveSmooth(npc, tx, ty, 6.8, 15);

    const c = npc.Center;
    const orbitR = 66 + Math.sin(t * 0.05) * 14;
    const orbitBase = t * 0.036;
    const orbs = [];
    for (let k = 0; k < 7; k++) {
        const a = orbitBase + (k * Math.PI * 2) / 7;
        orbs.push({
            x: c.X + Math.cos(a) * orbitR,
            y: c.Y + Math.sin(a) * orbitR,
            rgb: RAINBOW_CYCLE[k],
            scale: 1.12 + Math.sin(t * 0.12 + k) * 0.1,
        });
    }
    s.orbitOrbs = orbs;

    const cycle = Math.floor(t / 170) % 3;
    const sub = t % 170;

    if (cycle === 0) {
        // Motif 1: Double-Helix Rainbow Flower Curtain from all 7 orbiting orbs!
        if (sub % 18 === 0) {
            for (let k = 0; k < 7; k++) {
                const o = orbs[k];
                const outA = orbitBase + (k * Math.PI * 2) / 7 + Math.sin(t * 0.04) * 0.45;
                spawnBullet({
                    x: o.x, y: o.y, angle: outA, speed: 3.4,
                    kind: (sub % 36 === 0) ? 'star' : 'orb',
                    rgb: o.rgb, scale: 0.96, damage: 50, maxAge: 340,
                    behavior: 'bloom', param: (k % 2 === 0 ? 0.28 : -0.28),
                });
            }
            sound(SoundID.Item9, c.X, c.Y, 0.22, 0.38, 0.1);
        }
    } else if (cycle === 1) {
        // Motif 2: Sacred Ofuda Vortex + Aimed 3-way Starburst Needles
        if (sub % 16 === 0) {
            m.spiralAngle += 0.25;
            for (let k = 0; k < 7; k++) {
                const a = m.spiralAngle + (k * Math.PI * 2) / 7;
                spawnBullet({
                    x: c.X, y: c.Y, angle: a, speed: 3.3,
                    kind: 'ofuda', rgb: DANMAKU_RGB.crimson, scale: 0.94, damage: 48, maxAge: 320,
                    turnRate: 0.005 * m.altDir,
                });
            }
            if (sub % 64 === 0) m.altDir = -m.altDir;
            sound(SoundID.Item9, c.X, c.Y, 0.20, 0.45, 0.08);
        }
        if (sub % 42 === 20) {
            const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
            for (let j = -1; j <= 1; j++) {
                spawnBullet({
                    x: c.X, y: c.Y, angle: aim + j * 0.19, speed: 5.0,
                    kind: 'rice', rgb: DANMAKU_RGB.cyan, scale: 0.98, damage: 52, maxAge: 280,
                });
            }
            sound(SoundID.Item8, c.X, c.Y, 0.38, 0.22, 0.06);
        }
    } else {
        // Motif 3: Grand Rainbow Fantasy Seal Burst + Safe-Corridor Shrine Beams!
        if (sub === 16) {
            m.castPoseTicks = 36;
            const aim = Math.atan2(player.Center.Y - c.Y, player.Center.X - c.X);
            for (let k = 0; k < 4; k++) {
                spawnBeam({
                    x0: c.X, y0: c.Y,
                    angle: aim + Math.PI * 0.25 + (k * Math.PI * 0.5),
                    rotSpeed: 0.0075 * m.altDir,
                    length: 1020, width: 18,
                    chargeTicks: 46, activeTicks: 76, fadeTicks: 16,
                    damage: 58, rgb: k % 2 === 0 ? DANMAKU_RGB.rose : DANMAKU_RGB.gold,
                    followBoss: true,
                });
            }
            m.altDir = -m.altDir;
            sound(SoundID.Item29, c.X, c.Y, 0.58, 0.25, 0);
        }
        if (sub % 48 === 26) {
            for (let k = 0; k < 7; k++) {
                const o = orbs[k];
                const a = Math.atan2(o.y - c.Y, o.x - c.X);
                spawnBullet({
                    x: o.x, y: o.y, angle: a, speed: 3.8,
                    kind: 'fantasy', rgb: o.rgb, scale: 1.0, damage: 52, maxAge: 340,
                    behavior: 'fantasy', param: (k - 3) * 0.16,
                });
            }
            sound(SoundID.Item4, c.X, c.Y, 0.55, 0.1, 0.05);
        }
    }
}

export class ReimuBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 16;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 4;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 34;
        n.height = 54;
        n.aiStyle = -1;
        n.boss = true;
        n.dontTakeDamage = true;
        n.lifeMax = 16500;
        n.defense = 24;
        n.damage = 0; // Pure Touhou danmaku — bullets & lasers deal the damage!
        n.knockBackResist = 0;
        n.noGravity = true;
        n.noTileCollide = true;
        n.npcSlots = 10;
        n.HitSound = SoundID.NPCHit1;
        n.DeathSound = SoundID.NPCDeath6;
        n.value = ModNPC.NPCValue(0, 8, 0, 0);
    }

    OnSpawn(npc) {
        memories.delete(npc.whoAmI);
        if (intro && intro.id === npc.whoAmI) intro = null;
    }

    ModifyNPCLoot(loot) {
        loot.Add(ItemDropRule.Common(ModItem.getTypeByName('HakureiGohei'), 1, 1, 1));
    }

    OnKill(npc) {
        const s = getDanmakuState();
        const m = memories.get(npc.whoAmI);
        // Check final Spell Card capture bonus!
        if (m && m.stage === 'battle' && PHASES[m.phase]?.spell && !s.cardHitTaken) {
            s.cardsCaptured++;
            triggerSpellBonusToast('ALL SPELL CARDS CLEARED!', `Captured ${s.cardsCaptured}/3 Spell Cards  |  Graze: ${s.grazeCount}`);
        }
        const captured = s.cardsCaptured || 0;
        if (captured > 0) {
            try {
                const coins = captured * 5;
                Terraria.Item[NEW_ITEM](
                    Math.round(npc.position.X), Math.round(npc.position.Y), npc.width, npc.height,
                    Terraria.ID.ItemID.GoldCoin, coins, false, 0, null
                );
                chatMsg(`[Crimson Shrine Maiden] Spell Card Bonus! Captured ${captured}/3 Spell Cards (+${coins} Gold, ${s.grazeCount} Graze)!`, 255, 224, 108);
            } catch (_) { }
        }
        endDanmakuSession(true);
        memories.delete(npc.whoAmI);
        if (intro && intro.id === npc.whoAmI) intro = null;
    }

    CheckActive() { return false; }

    FindFrame(npc, frameHeight) {
        const f = npc.frame;
        f.Y = memory(npc).frame * frameHeight;
        npc.frame = f;
    }

    HitEffect(npc, hitDirection, damage) {
        bossOnHit(npc, memories.get(npc.whoAmI), hitDirection, damage, {
            dustId: DUST_CRIMSON, r: 255, g: 85, b: 105, deathSound: SoundID.Item29,
        });
    }

    PreDraw(npc, spriteBatch, screenPosition) {
        const m = memory(npc);
        try {
            const tex = Terraria.GameContent.TextureAssets.Npc[npc.type]?.Value;
            if (!tex) return true;

            const c = npc.Center;
            const bTex = getBarrierTex();
            const ringTex = fxTexture('Ring');
            const runeTex = fxTexture('Rune');

            // 1. Arrival Hakurei Seal Portal
            if (m.stage === 'arrival') {
                const a = Math.min(1, m.clock / 18) * Math.min(1, Math.max(0, (76 - m.clock) / 18));
                drawGlow(c.X, c.Y, 64 * a, glow(255, 70, 96, 0.55 * a));
                if (bTex) drawFX(bTex, c.X, c.Y, glow(255, 130, 145, 0.85 * a), m.clock * 0.035, bTex.Width / 2, bTex.Height / 2, 0.95 * a, 0.95 * a);
                if (ringTex) drawFX(ringTex, c.X, c.Y, glow(255, 225, 165, 0.72 * a), -m.clock * 0.05, ringTex.Width / 2, ringTex.Height / 2, 0.85 * a, 0.85 * a);
                if (m.clock < 14) return false;
            }

            // 2. Iconic Rotating Touhou Magic Circle behind Reimu during active battle!
            if (reimuFightReady(npc)) {
                const s = getDanmakuState();
                const spellBoost = s.isSpellCard ? 1.0 : 0.52;
                const timeFrac = s.timerMaxTicks > 0 ? Math.max(0.42, s.timerTicks / s.timerMaxTicks) : 0.85;
                const sc = (0.72 + 0.58 * timeFrac) * (s.isSpellCard ? 1.12 : 0.86);
                drawGlow(c.X, c.Y, 56 * spellBoost, glow(255, 65, 92, 0.34 * spellBoost));
                if (bTex) {
                    drawFX(bTex, c.X, c.Y, glow(255, 96, 118, 0.58 * spellBoost),
                        m.age * 0.018, bTex.Width / 2, bTex.Height / 2, sc, sc);
                }
                if (runeTex && s.isSpellCard) {
                    drawFX(runeTex, c.X, c.Y, glow(255, 215, 135, 0.44),
                        -m.age * 0.028, runeTex.Width / 2, runeTex.Height / 2, sc * 0.95, sc * 0.95);
                }
            }

            // 3. Reimu Boss Sprite + Crimson Afterimage Trail
            bossDrawSprite(spriteBatch, tex, npc, screenPosition, m, {
                fw: 96, fh: 112, ox: 48, oy: 95,
                trailColor: [255, 92, 118],
            });
            return false;
        } catch (e) {
            if (!drawError) { drawError = true; tl.log('[Reimu] draw error: ' + e); }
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
        if (!player || !player.active || player.dead || npc.Distance(player.Center) > 3600) {
            endDanmakuSession(false);
            memories.delete(npc.whoAmI);
            if (intro && intro.id === npc.whoAmI) intro = null;
            npc.active = false;
            return;
        }

        const c = npc.Center;
        try { light(c.X, c.Y, 0.78, 0.24, 0.34); } catch (_) { }

        // 1. Arrival through glowing Hakurei Seal portal
        if (m.stage === 'arrival') {
            npc.dontTakeDamage = true;
            npc.direction = player.Center.X >= c.X ? 1 : -1;
            const hoverX = player.Center.X + (c.X >= player.Center.X ? 180 : -180);
            const hoverY = player.Center.Y - 105;
            moveSmooth(npc, hoverX, hoverY, 7.0, 10);
            m.frame = Math.floor(m.age / 7) % 4;
            if (m.clock === 1) sound(SoundID.Item29, c.X, c.Y, 0.85, 0.15, 0);
            if (m.clock % 5 === 0) {
                const a = Math.random() * Math.PI * 2;
                dust(c.X + Math.cos(a) * 34, c.Y + Math.sin(a) * 34, DUST_CRIMSON, -Math.cos(a) * 1.4, -Math.sin(a) * 1.4, 1.15, true);
            }
            bossAnimStep(npc, m, { bobAmp: 4.5, bobSpeed: 0.08 });
            if (m.clock >= 66) {
                m.stage = 'dialogue';
                m.clock = 0;
                intro = { id: npc.whoAmI, done: false, rendered: false };
            }
            return;
        }

        // 2. Touhou Boss Dialogue Intro (GokuIntro shared modal)
        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true;
            npc.velocity = Vector2.new(0, 0);
            npc.direction = player.Center.X >= c.X ? 1 : -1;
            m.frame = Math.floor(m.age / 8) % 4;
            bossAnimStep(npc, m, { bobAmp: 4.0, bobSpeed: 0.07 });
            if (!intro || intro.id !== npc.whoAmI || intro.done || m.clock > 900) {
                intro = null;
                startDanmakuSession(npc.whoAmI, player.Center.X, player.Center.Y - 24);
                m.phase = 0;
                beginPhase(npc, m, 0, false);
            }
            return;
        }

        const s = getDanmakuState();
        if (!s.active) {
            startDanmakuSession(npc.whoAmI, player.Center.X, player.Center.Y - 24);
        }

        // 3. Brief Phase / Spell Card Declaration Transition (invulnerable breather + dramatic pose!)
        if (m.stage === 'transition') {
            npc.dontTakeDamage = true;
            npc.direction = player.Center.X >= c.X ? 1 : -1;
            const def = PHASES[m.phase];
            moveSmooth(npc, s.cx, s.cy - ARENA_HALF_H * 0.42, 9.0, 10);
            m.frame = (def.spell ? 12 : 0) + (Math.floor(m.age / 6) % 4);
            s.orbitOrbs = [];
            tickDanmaku(npc, player);
            bossAnimStep(npc, m, { bobAmp: 4.5, bobSpeed: 0.09, recordTrail: true, trailRate: 3 });

            const waitTicks = def.spell ? 56 : 30;
            if (m.clock >= waitTicks) {
                m.stage = 'battle';
                m.phaseClock = 0;
                npc.dontTakeDamage = false;
            }
            return;
        }

        // 4. Active Touhou Bullet-Hell Phase!
        npc.dontTakeDamage = false;
        m.phaseClock++;

        const curDef = PHASES[m.phase];
        const hpFrac = npc.life / Math.max(1, npc.lifeMax);

        // Countdown timer tick
        if (s.timerTicks > 0) s.timerTicks--;

        // Check phase break (either HP crossed next threshold OR Spell Card timer hit 0!)
        const nextIdx = m.phase + 1;
        const timerExpired = s.timerMaxTicks > 0 && s.timerTicks <= 0;
        if (nextIdx < PHASES.length && (hpFrac <= curDef.minHpFrac || timerExpired)) {
            // Clamp HP cleanly to threshold on timeout capture so player never gets cheated
            const targetLife = Math.max(1, Math.round(npc.lifeMax * curDef.minHpFrac));
            if (npc.life > targetLife) npc.life = targetLife;
            beginPhase(npc, m, nextIdx, timerExpired);
            tickDanmaku(npc, player);
            return;
        }
        // Final Spell Card timeout capture -> authentic Touhou survival victory!
        if (nextIdx >= PHASES.length && timerExpired) {
            npc.life = 0;
            try { npc.checkDead(); } catch (_) { }
            return;
        }

        // Run current phase's signature Touhou danmaku pattern!
        s.orbitOrbs = [];
        if (m.phase === 0) runNonSpell1(npc, player, m, s);
        else if (m.phase === 1) runFantasySeal(npc, player, m, s);
        else if (m.phase === 2) runNonSpell2(npc, player, m, s);
        else if (m.phase === 3) runEvilSealingCircle(npc, player, m, s);
        else runFantasyNature(npc, player, m, s);

        // Tick bullet engine (collision, graze, arena containment, flight assist)
        tickDanmaku(npc, player);

        // Expressive frame selection
        npc.direction = player.Center.X >= c.X ? 1 : -1;
        const horizSpd = Math.abs(npc.velocity.X);
        if (m.castPoseTicks > 0) {
            m.castPoseTicks--;
            m.frame = (curDef.spell && m.phase >= 3 ? 12 : 8) + (Math.floor((40 - m.castPoseTicks) / 6) % 4);
        } else if (curDef.spell && m.phase >= 3) {
            m.frame = 12 + (Math.floor(m.age / 7) % 4);
        } else if (horizSpd > 2.2) {
            m.frame = 4 + (Math.floor(m.age / 6) % 4);
        } else {
            m.frame = Math.floor(m.age / 7) % 4;
        }

        bossAnimStep(npc, m, {
            bankFactor: 0.028,
            maxBank: 0.22,
            bobAmp: 4.5,
            bobSpeed: 0.085,
            recordTrail: curDef.spell || horizSpd > 3.2,
            trailRate: 3,
            trailMax: 6,
        });
    }
}
