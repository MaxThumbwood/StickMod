import {
    surgeBegin, surgeTick, surgeDraw,
    bossAnimInit, bossAnimStep, bossImpulse, bossOnHit,
    bossDrawSprite, bossDrawSightline, bossCameraShake, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
import { sound, dust } from './../../Sticks/StickKit.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const NEW = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';

const DUST_PURPLE = 62;
const DUST_GOLD = 228;
const DUST_GREEN = 61;
const DUST_SMOKE = 31;

const states = new Map();
let intro = null;
let drawError = false;

export function dumbledoreIntro() {
    if (!intro || Main.gameMenu) return null;
    const n = Main.npc[intro.id];
    return n && n.active && n.type === ModNPC.getTypeByName('DumbledoreBoss') ? intro : null;
}

export function finishDumbledoreIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

function memory(n) {
    let m = states.get(n.whoAmI);
    if (!m) {
        m = bossAnimInit({
            stage: 'arrival', clock: 0, age: 0, cooldown: 58, last: '', frame: 0,
            duelSide: 1, hoverPhase: 0,
            appDestX: 0, appDestY: 0, nextAfterApp: 'duel',
            avadaAngle: 0, reflectCd: 0, shieldFlash: 0,
        });
        states.set(n.whoAmI, m);
    }
    return m;
}

const TIP_COORDS = [[68, 67], [72, 62], [78, 53], [70, 31]];

function wandTip(n, m) {
    const a = TIP_COORDS[Math.floor(m.frame / 4)] || TIP_COORDS[0];
    return {
        X: n.Center.X + (a[0] - 48) * (n.direction || 1),
        Y: n.position.Y + n.height + (m.bob || 0) + a[1] - 95,
    };
}

function fireSpell(n, m, angle, speed, damage, mode, ai0 = 0, origin = null) {
    const p = origin || wandTip(n, m);
    const kb = mode === 1 ? 9 : mode === 2 ? 6 : 2.5;
    try {
        Terraria.Projectile[NEW](
            n.GetSpawnSource_ForProjectile(), Vector2.new(p.X, p.Y),
            Vector2.new(Math.cos(angle) * speed, Math.sin(angle) * speed),
            ModProjectile.getTypeByName('DumbledoreBolt'), damage, kb, Main.myPlayer,
            ai0, mode, 0, null
        );
    } catch (e) { tl.log('[Dumbledore] spell failed: ' + e); }
}

function shieldCenter(n, m) {
    return { X: n.Center.X + (n.direction || 1) * 40, Y: n.Center.Y + (m.bob || 0) - 4 };
}

// Protego Maxima: blocks frontal player shots and reflects a silver-blue counter-bolt!
function runProtegoShield(n, p, m, phase2) {
    const c = shieldCenter(n, m);
    if (m.reflectCd > 0) m.reflectCd--;
    for (let i = 0; i < Main.maxProjectiles; i++) {
        const q = Main.projectile[i];
        if (!q || !q.active || !q.friendly || q.hostile || q.owner !== p.whoAmI || q.damage <= 0 || q.minion || q.sentry || q.bobber || q.whoAmI === p.heldProj) continue;
        const dx = q.Center.X - c.X, dy = q.Center.Y - c.Y;
        if (dx * dx + dy * dy < 48 * 48) {
            const qx = q.Center.X, qy = q.Center.Y;
            try { q.Kill(); } catch (e) { }
            m.shieldFlash = 10;
            bossImpulse(m, 0.90, 1.12, -n.direction * 0.08);
            bossDustBurst(qx, qy, 7, 59, 3.6, 1.1);
            sound(Terraria.ID.SoundID.Item28, qx, qy, 0.85, 0.3, 0.1);
            if (m.reflectCd <= 0) {
                m.reflectCd = phase2 ? 12 : 16;
                const a = Math.atan2(p.Center.Y - qy, p.Center.X - qx);
                fireSpell(n, m, a, phase2 ? 11.5 : 10, phase2 ? 30 : 24, 4, 0, { X: qx, Y: qy });
            }
        }
    }
}

function beginApparition(n, p, m, nextStage, preferDist = 250) {
    m.stage = 'apparition';
    m.clock = 0;
    m.nextAfterApp = nextStage;
    // Pick opposite flank or elevated dueling perch away from the player
    const curSide = n.Center.X >= p.Center.X ? 1 : -1;
    const newSide = Math.random() < 0.78 ? -curSide : curSide;
    m.duelSide = newSide;
    const elev = -70 - Math.random() * 110;
    const x = Math.max(96, Math.min(Main.maxTilesX * 16 - 96, p.Center.X + newSide * (preferDist + Math.random() * 60)));
    const y = Math.max(96, Math.min(Main.maxTilesY * 16 - 96, p.Center.Y + elev));
    m.appDestX = x;
    m.appDestY = y;
    bossImpulse(m, 0.35, 1.48, curSide * 0.25);
    bossDustBurst(n.Center.X, n.Center.Y, 12, DUST_SMOKE, 3.8, 1.3);
    sound(Terraria.ID.SoundID.Item8, n.Center.X, n.Center.Y, 0.85, -0.15, 0);
}

function chooseAttack(m, phase2) {
    const pool = ['duelVolley', 'protego', 'firestorm', 'avada'];
    const opts = pool.filter(v => v !== m.last);
    if (phase2 && m.last !== 'firestorm') opts.push('firestorm');
    return opts[Math.floor(Math.random() * opts.length)];
}

export function dumbledoreFightReady(npc) {
    const m = states.get(npc.whoAmI);
    return !!m && !['arrival', 'dialogue'].includes(m.stage);
}

export class DumbledoreBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 16;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 3;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 32; n.height = 56; n.aiStyle = -1; n.boss = true;
        n.lifeMax = 3900; n.defense = 12; n.damage = 0; n.knockBackResist = 0;
        n.noGravity = true; n.noTileCollide = true; n.npcSlots = 10; n.dontTakeDamage = true;
        n.HitSound = Terraria.ID.SoundID.NPCHit1; n.DeathSound = Terraria.ID.SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 4, 0, 0);
    }

    OnSpawn(n) { states.delete(n.whoAmI); if (intro && intro.id === n.whoAmI) intro = null; }
    OnKill(n) { states.delete(n.whoAmI); if (intro && intro.id === n.whoAmI) intro = null; }
    CheckActive(n) { return false; }
    ModifyNPCLoot(loot) { loot.Add(ItemDropRule.Common(ModItem.getTypeByName('ElderWandStick'), 1, 1, 1)); }
    FindFrame(n, h) { const f = n.frame; f.Y = memory(n).frame * h; n.frame = f; }

    HitEffect(n, hitDirection, damage) {
        bossOnHit(n, states.get(n.whoAmI), hitDirection, damage, {
            dustId: DUST_PURPLE, r: 165, g: 195, b: 255, deathSound: Terraria.ID.SoundID.Item29
        });
    }

    PreDraw(n, sb, screen) {
        const m = memory(n);
        try {
            const tex = Terraria.GameContent.TextureAssets.Npc[n.type].Value;
            if (!tex) return true;

            // Arrival arcane portal
            if (m.stage === 'arrival') {
                const ring = fxTexture('Ring'), rune = fxTexture('Rune');
                const a = Math.min(1, m.clock / 20) * Math.min(1, Math.max(0, (90 - m.clock) / 18));
                drawGlow(n.Center.X, n.Center.Y, 60 * a, glow(145, 170, 255, 0.45 * a));
                if (rune) drawFX(rune, n.Center.X, n.Center.Y, glow(200, 185, 255, 0.65 * a), -m.clock * 0.03, rune.Width / 2, rune.Height / 2, 0.72 * a, 0.72 * a);
                if (ring) drawFX(ring, n.Center.X, n.Center.Y, glow(180, 190, 255, 0.85 * a), m.clock * 0.04, ring.Width / 2, ring.Height / 2, 0.82 * a, 0.82 * a);
                if (m.clock < 15) return false;
            }

            // Apparition vortex swirl at departure & destination
            if (m.stage === 'apparition') {
                const sw = fxTexture('Swirl');
                const pulse = m.clock < 14 ? (1 - m.clock / 14) : Math.max(0, 1 - (m.clock - 14) / 14);
                if (sw) drawFX(sw, n.Center.X, n.Center.Y, glow(165, 195, 255, 0.75 * pulse), m.clock * 0.35, sw.Width / 2, sw.Height / 2, 0.9 * (0.4 + pulse * 0.6), 0.9 * (0.4 + pulse * 0.6));
                drawGlow(n.Center.X, n.Center.Y, 34 * pulse, glow(170, 200, 255, 0.55 * pulse));
            }

            // Phoenix halo behind Dumbledore during Firestorm
            if (m.stage === 'firestorm') {
                const sig = fxTexture('Sigil');
                const fade = Math.min(1, m.clock / 14) * Math.min(1, Math.max(0, (74 - m.clock) / 14));
                if (sig) drawFX(sig, n.Center.X, n.Center.Y, glow(255, 165, 55, 0.6 * fade), m.clock * 0.05, sig.Width / 2, sig.Height / 2, 0.68, 0.68);
                drawGlow(n.Center.X, n.Center.Y, 44 * fade, glow(255, 130, 45, 0.38 * fade));
            }

            const phase2 = n.life < n.lifeMax * 0.5 && dumbledoreFightReady(n);
            if (phase2) {
                drawGlow(n.Center.X, n.Center.Y, 26 + Math.sin(m.age * 0.18) * 4, glow(165, 195, 255, 0.2));
            }

            // Squeeze width cleanly during Apparition vanish/reappear
            let appSX = 1, appSY = 1, appA = 1;
            if (m.stage === 'arrival') {
                const sc = Math.max(0.15, Math.min(1, (m.clock - 15) / 25));
                appSX = sc; appSY = sc;
            } else if (m.stage === 'apparition') {
                if (m.clock < 13) {
                    const k = 1 - m.clock / 13;
                    appSX = Math.max(0.08, k); appSY = 1 + (1 - k) * 0.45; appA = k;
                } else if (m.clock < 26) {
                    const k = (m.clock - 13) / 13;
                    appSX = Math.max(0.08, k); appSY = 1 + (1 - k) * 0.45; appA = k;
                }
            }

            bossDrawSprite(sb, tex, n, screen, m, {
                fw: 96, fh: 112, ox: 48, oy: 95,
                trailColor: m.stage === 'firestorm' ? [255, 180, 90] : [165, 195, 255],
                scaleX: appSX, scaleY: appSY, alpha: appA,
            });

            surgeDraw(n, m, 160, 195, 255);

            // Avada Kedavra ominous emerald lock-on sightline + crackling tip
            if (m.stage === 'avada' && m.clock >= 14 && m.clock < 50) {
                const p = wandTip(n, m);
                const locked = m.clock >= 32;
                const pulse = locked ? (0.45 + Math.sin(m.clock * 0.85) * 0.25) : ((m.clock - 14) / 18) * 0.35;
                bossDrawSightline(p.X, p.Y, m.avadaAngle, 580, 70, 255, 100, pulse, locked ? 0.22 : 0.12);
                if (locked && m.clock % 2 === 0) {
                    const ex = p.X + Math.cos(m.avadaAngle) * 34, ey = p.Y + Math.sin(m.avadaAngle) * 34;
                    drawBolt(p.X, p.Y, ex, ey, glow(100, 255, 120, 0.85), 0.16, 3, 6, m.clock);
                }
            }

            // Wand tip arcane focus glow during spellcasting
            if (m.stage === 'duelVolley' || m.stage === 'firestorm' || m.stage === 'avada') {
                const p = wandTip(n, m);
                const col = m.stage === 'avada' ? [65, 255, 95] : m.stage === 'firestorm' ? [255, 155, 45] : [255, 75, 55];
                const rad = m.stage === 'avada' ? 12 + Math.min(1, m.clock / 50) * 22 : 16;
                drawGlow(p.X, p.Y, rad, glow(col[0], col[1], col[2], 0.72));
                if (m.stage === 'avada' && m.clock >= 32 && m.clock < 52) {
                    drawFlare(p.X, p.Y, 1.15, glow(140, 255, 150, 0.9), m.clock * 0.15);
                }
            }

            // Protego Maxima runic counter-barrier
            if (m.stage === 'protego' && m.clock >= 14 && m.clock <= 78) {
                const ring = fxTexture('Ring'), aegis = fxTexture('Aegis'), c = shieldCenter(n, m);
                const fade = Math.min(1, (m.clock - 14) / 8) * Math.min(1, Math.max(0, (78 - m.clock) / 10));
                const fl = (m.shieldFlash || 0) / 10;
                drawGlow(c.X, c.Y, 52 + fl * 16, glow(145 + fl * 110, 195 + fl * 60, 255, (0.34 + fl * 0.45) * fade));
                if (aegis) {
                    drawFX(aegis, c.X, c.Y, glow(165, 210, 255, (0.55 + fl * 0.4) * fade), 0, aegis.Width / 2, aegis.Height / 2, 0.55, 0.85);
                }
                if (ring) {
                    drawFX(ring, c.X, c.Y, glow(140, 195, 255, 0.55 * fade), 0, ring.Width / 2, ring.Height / 2, 0.72, 0.72);
                    drawFX(ring, c.X, c.Y, glow(205, 230, 255, (0.85 + fl * 0.15) * fade), 0, ring.Width / 2, ring.Height / 2, 0.30, 0.72);
                    drawFX(ring, c.X, c.Y, glow(255, 255, 255, (0.45 + fl * 0.5) * fade), 0, ring.Width / 2, ring.Height / 2, 0.18, 0.62);
                }
            }
            return false;
        } catch (e) {
            if (!drawError) { drawError = true; tl.log('[Dumbledore] draw: ' + e); }
            return true;
        }
    }

    AI(n) {
        if (n.target < 0 || n.target >= Main.maxPlayers || !Main.player[n.target] || !Main.player[n.target].active || Main.player[n.target].dead) {
            n.TargetClosest(true);
        }
        const p = n.target >= 0 && n.target < Main.maxPlayers ? Main.player[n.target] : null;
        const m = memory(n);
        if (!p || !p.active || p.dead) {
            if (intro && intro.id === n.whoAmI) intro = null;
            n.damage = 0; n.dontTakeDamage = true;
            n.velocity = Vector2.new(0, -8); n.EncourageDespawn(10); return;
        }

        const phase2 = n.life < n.lifeMax * 0.5;
        m.age++; m.clock++;
        if (m.shieldFlash > 0) m.shieldFlash--;
        n.damage = 0;
        n.direction = p.Center.X >= n.Center.X ? 1 : -1;
        n.spriteDirection = -n.direction;

        // Arrival
        if (m.stage === 'arrival') {
            n.dontTakeDamage = true; n.velocity = Vector2.new(0, 0);
            m.frame = Math.floor(m.clock / 12) % 4;
            if (m.clock === 1) sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.75, -0.1, 0);
            bossAnimStep(n, m, { bankFactor: 0, targetRot: 0, bobAmp: 2.5 });
            if (m.clock >= 90) { m.stage = 'dialogue'; m.clock = 0; intro = { id: n.whoAmI, done: false }; }
            return;
        }

        // Intro dialogue
        if (m.stage === 'dialogue') {
            n.dontTakeDamage = true; n.velocity = Vector2.new(0, 0);
            m.frame = Math.floor(m.clock / 12) % 4;
            bossAnimStep(n, m, { bankFactor: 0, targetRot: 0, bobAmp: 2.5 });
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                intro = null; m.stage = 'duel'; m.cooldown = 48; m.clock = 0;
                m.duelSide = n.Center.X >= p.Center.X ? 1 : -1;
            }
            return;
        }

        n.dontTakeDamage = m.stage === 'apparition' && m.clock >= 7 && m.clock <= 19;

        // Phase-2 awakening surge
        surgeBegin(n, m, 'duel', DUST_GOLD);
        if (m.stage === 'surge') {
            n.velocity = Vector2.new(n.velocity.X * 0.8, n.velocity.Y * 0.8);
            m.frame = 12 + Math.floor(m.clock / 9) % 4;
            surgeTick(n, m, 160, 195, 255, DUST_GOLD);
            bossAnimStep(n, m, { bankFactor: 0.01, bobAmp: 3 });
            if (m.clock >= 62) {
                // Enter Phase 2 with an immediate Apparition into Phoenix Firestorm!
                beginApparition(n, p, m, 'firestorm', 250);
            }
            return;
        }

        // ---- APPARITION TELEPORT ----
        if (m.stage === 'apparition') {
            n.velocity = Vector2.new(0, 0);
            m.frame = 4 + Math.floor(m.clock / 5) % 4;
            if (m.clock === 13) {
                n.Center = Vector2.new(m.appDestX, m.appDestY);
                bossDustBurst(n.Center.X, n.Center.Y, 14, DUST_PURPLE, 4.2, 1.25);
                bossImpulse(m, 1.32, 0.78, 0);
                sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.75, 0.25, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0, targetRot: 0 });
            if (m.clock >= 26) {
                const next = m.nextAfterApp || 'duel';
                m.stage = next;
                m.clock = 0;
                if (next !== 'duel') { m.last = next; m.avadaAngle = Math.atan2(p.Center.Y - wandTip(n, m).Y, p.Center.X - wandTip(n, m).X); }
                else { m.cooldown = phase2 ? 22 : 34; }
            }
            return;
        }

        // ---- MOVEMENT: Regal Tactician Duelist Spacing ----
        if (m.stage === 'duel') {
            m.hoverPhase += phase2 ? 0.045 : 0.035;
            const distNow = Math.hypot(p.Center.X - n.Center.X, p.Center.Y - n.Center.Y);
            // If player rushes too close, Apparate cleanly to the opposite flank!
            if (distNow < 115 && m.clock > 20) {
                beginApparition(n, p, m, 'duel', 260);
                return;
            }
            const targetX = p.Center.X + m.duelSide * 265 + Math.cos(m.hoverPhase) * 45;
            const targetY = p.Center.Y - 95 + Math.sin(m.hoverPhase * 1.4) * 75;
            const maxSpd = phase2 ? 7.8 : 6.5;
            const vx = Math.max(-maxSpd, Math.min(maxSpd, (targetX - n.Center.X) * 0.06));
            const vy = Math.max(-5.8, Math.min(5.8, (targetY - n.Center.Y) * 0.06));
            n.velocity = Vector2.new(n.velocity.X * 0.86 + vx * 0.14, n.velocity.Y * 0.86 + vy * 0.14);
            m.frame = 4 + Math.floor(m.age / 8) % 4;
            bossAnimStep(n, m, { bankFactor: 0.028, maxBank: 0.22, bobAmp: 3.5, recordTrail: phase2 && Math.hypot(n.velocity.X, n.velocity.Y) > 4.5, trailRate: 4 });

            if (--m.cooldown <= 0) {
                const next = chooseAttack(m, phase2);
                if (next === 'avada' && phase2) {
                    beginApparition(n, p, m, 'avada', 280);
                } else {
                    m.stage = next;
                    m.last = next;
                    m.clock = 0;
                    m.reflectCd = 0;
                    if (next === 'avada') {
                        const t = wandTip(n, m);
                        m.avadaAngle = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);
                    }
                }
            }
            return;
        }

        // Gentle drift while casting
        n.velocity = Vector2.new(n.velocity.X * 0.86, n.velocity.Y * 0.86);

        // ---- ATTACK 1: Duelist Combo (Stupefy flurry -> Expelliarmus lance) ----
        if (m.stage === 'duelVolley') {
            // Sync 4-beat cast animation (F8 coil -> F9 snap -> F10 thrust -> F11 settle) directly to each spell!
            const beat = m.clock % 20;
            m.frame = beat < 6 ? 8 : beat < 11 ? 9 : beat < 16 ? 10 : 11;
            const t = wandTip(n, m);
            const leadX = p.Center.X + Math.max(-90, Math.min(90, p.velocity.X * 10));
            const leadY = p.Center.Y + Math.max(-70, Math.min(70, p.velocity.Y * 10));
            const a = Math.atan2(leadY - t.Y, leadX - t.X);

            if (m.clock === 14 || m.clock === 34 || (phase2 && m.clock === 54)) {
                fireSpell(n, m, a, phase2 ? 10.6 : 9.2, phase2 ? 29 : 24, 0);
                bossImpulse(m, 1.16, 0.88, -n.direction * 0.08);
                sound(Terraria.ID.SoundID.Item8, t.X, t.Y, 0.75, 0.3, 0.06);
            }
            const finisherTick = phase2 ? 74 : 54;
            if (m.clock === finisherTick) {
                // Blazing Expelliarmus lance capper
                fireSpell(n, m, a, phase2 ? 12.2 : 10.6, phase2 ? 35 : 29, 1);
                bossImpulse(m, 1.24, 0.82, -n.direction * 0.14);
                bossDustBurst(t.X, t.Y, 8, DUST_GOLD, 3.5, 1.1);
                sound(Terraria.ID.SoundID.Item74, t.X, t.Y, 0.88, -0.05, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.02, bobAmp: 2.5 });
            if (m.clock >= finisherTick + 18) {
                if (Math.random() < 0.45) beginApparition(n, p, m, 'duel', 260);
                else { m.stage = 'duel'; m.clock = 0; m.cooldown = phase2 ? 28 : 42; }
            }
            return;
        }

        // ---- ATTACK 2: Interactive Protego Maxima Counter-Barrier ----
        if (m.stage === 'protego') {
            m.frame = m.clock < 14 ? 8 : 10;
            // Slowly backpedal while facing player so flanking works cleanly
            n.velocity = Vector2.new(n.velocity.X * 0.85 - n.direction * 0.18, n.velocity.Y * 0.85);
            if (m.clock === 14) {
                bossImpulse(m, 0.88, 1.16, 0);
                sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.8, -0.2, 0);
            }
            if (m.clock >= 14 && m.clock <= 78) runProtegoShield(n, p, m, phase2);
            if (phase2 && m.clock === 80) {
                // Quick parting Stupefy as barrier drops
                const t = wandTip(n, m);
                fireSpell(n, m, Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X), 10.5, 28, 0);
                bossImpulse(m, 1.16, 0.88, -n.direction * 0.08);
                sound(Terraria.ID.SoundID.Item8, t.X, t.Y, 0.75, 0.25, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 2 });
            if (m.clock >= 86) { m.stage = 'duel'; m.clock = 0; m.cooldown = phase2 ? 24 : 36; }
            return;
        }

        // ---- ATTACK 3: Fawkes / Partis Temporus Phoenix Firestorm ----
        if (m.stage === 'firestorm') {
            m.frame = 12 + Math.floor(m.clock / 8) % 4;
            if (m.clock === 1) sound(Terraria.ID.SoundID.Item20, n.Center.X, n.Center.Y, 0.85, -0.2, 0);
            const totalOrbs = phase2 ? 7 : 5;
            const startTick = 22, step = 6;
            const idx = Math.floor((m.clock - startTick) / step);
            if (m.clock >= startTick && (m.clock - startTick) % step === 0 && idx < totalOrbs) {
                const t = wandTip(n, m);
                const baseA = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);
                const frac = totalOrbs > 1 ? (idx / (totalOrbs - 1) - 0.5) : 0;
                // Sweep orbs in a fiery whip fan; mode 3 curves inward gracefully!
                const launchA = baseA + frac * 1.15;
                const curl = -Math.sign(frac || 1) * 0.018;
                fireSpell(n, m, launchA, phase2 ? 9.5 : 8.4, phase2 ? 32 : 26, 3, curl);
                bossImpulse(m, 1.12, 0.90, 0);
                sound(Terraria.ID.SoundID.Item34, t.X, t.Y, 0.72, 0.15 + idx * 0.05, 0);
            }
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 3.5 });
            if (m.clock >= startTick + totalOrbs * step + 18) {
                m.stage = 'duel'; m.clock = 0; m.cooldown = phase2 ? 30 : 44;
            }
            return;
        }

        // ---- ATTACK 4: Avada Kedavra (Emerald Sightline -> Blistering Forked Bolt) ----
        if (m.stage === 'avada') {
            const t = wandTip(n, m);
            if (m.clock < 32) {
                m.frame = 12 + Math.floor(m.clock / 8) % 4;
                const targetA = Math.atan2(p.Center.Y - t.Y, p.Center.X - t.X);
                let diff = targetA - m.avadaAngle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                m.avadaAngle += Math.max(-0.08, Math.min(0.08, diff));
                if (m.clock % 3 === 0) {
                    const a = Math.random() * Math.PI * 2;
                    try { dust(t.X + Math.cos(a) * 32, t.Y + Math.sin(a) * 32, DUST_GREEN, -Math.cos(a) * 2.5, -Math.sin(a) * 2.5, 1.2, true); } catch (e) { }
                }
            } else if (m.clock < 50) {
                // Aim locked — coil into cast stance F8/F9!
                m.frame = m.clock < 44 ? 8 : 9;
                if (m.clock === 32) sound(Terraria.ID.SoundID.Item29, t.X, t.Y, 0.85, -0.35, 0);
            } else {
                m.frame = m.clock < 60 ? 10 : 11;
                if (m.clock === 50) {
                    fireSpell(n, m, m.avadaAngle, phase2 ? 16.5 : 14.2, phase2 ? 48 : 40, 2);
                    bossImpulse(m, 1.30, 0.78, -n.direction * 0.18);
                    bossCameraShake(n.Center, 5.5, 12, m.avadaAngle);
                    bossDustBurst(t.X, t.Y, 12, DUST_GREEN, 4.5, 1.3);
                    sound(Terraria.ID.SoundID.Item117, t.X, t.Y, 0.92, -0.35, 0);
                }
            }
            bossAnimStep(n, m, { bankFactor: 0.015, bobAmp: 2 });
            if (m.clock >= 74) {
                beginApparition(n, p, m, 'duel', 260);
            }
        }
    }
}
