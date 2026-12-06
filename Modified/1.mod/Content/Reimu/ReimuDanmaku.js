import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { NPCHooks } from './../../TL/Hooks/NPC.js';
import { registerPlayerDrawLayer } from './../Systems/HookHub.js';
import { fxTexture } from './../Sticks/StickFX.js';
import { sound, dust } from './../Sticks/StickKit.js';

const { Main } = Terraria;
const { Color, Rectangle, Vector2, Effects } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const SoundEngine = NC('Terraria.Audio', 'SoundEngine');

const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const DRAW_RECT = 'void Draw(Texture2D texture, Rectangle destinationRectangle, Color color)';
const HURT_SIG = 'double Hurt(PlayerDeathReason damageSource, int Damage, int hitDirection, bool pvp, bool quiet, bool Crit, int cooldownCounter, bool dodgeable)';
const PLAY_SOUND = 'SoundEffectInstance PlaySound(int type, int x, int y, int Style, float volumeScale, float pitchOffset)';
const NEW_NPC = 'int NewNPC(IEntitySource source, int X, int Y, int Type, int Start, float ai0, float ai1, float ai2, float ai3, int Target)';

// Arena dimensions (classic Touhou playfield proportion inside Terraria world-space)
export const ARENA_HALF_W = 470;
export const ARENA_HALF_H = 290;

// Pinpoint Touhou circular hitbox & graze radius around player.Center
const PLAYER_HITBOX_R = 4.5;
const PLAYER_GRAZE_R = 26;
const MAX_BULLETS = 420;
const MAX_BEAMS = 16;
const MAX_BURSTS = 260;
const MAX_SPARKS = 90;

// Vivid Touhou Danmaku color palette
export const DANMAKU_RGB = {
    crimson: [255, 48, 76],
    rose:    [255, 96, 178],
    cyan:    [68, 224, 255],
    cobalt:  [78, 138, 255],
    gold:    [255, 212, 64],
    emerald: [76, 245, 152],
    violet:  [196, 98, 255],
    white:   [255, 245, 248],
};

export const RAINBOW_CYCLE = [
    DANMAKU_RGB.crimson,
    DANMAKU_RGB.gold,
    DANMAKU_RGB.emerald,
    DANMAKU_RGB.cyan,
    DANMAKU_RGB.cobalt,
    DANMAKU_RGB.violet,
    DANMAKU_RGB.rose,
];

// Active bullet-hell encounter state shared with ReimuBoss & ReimuDanmakuUI
const session = {
    active: false,
    npcId: -1,
    cx: 0,
    cy: 0,
    age: 0,
    barrierAlpha: 0,

    // Spell Card HUD state synced by ReimuBoss
    phaseIndex: 0,      // 0..4 (0=NonSpell1, 1=SC1, 2=NonSpell2, 3=SC2, 4=SC3)
    isSpellCard: false,
    spellName: '',
    spellSub: '',
    spellCardsLeft: 3,  // remaining spell card stars (3, 2, 1, 0)
    timerTicks: 0,
    timerMaxTicks: 0,
    cardHitTaken: false,
    cardsCaptured: 0,
    grazeCount: 0,
    lastGrazeSoundTick: -99,

    // Cut-in & bonus toast timers (read by ReimuDanmakuUI)
    cutInTicks: 0,
    cutInMax: 165,
    cutInTitle: '',
    cutInSub: '',
    bonusTicks: 0,
    bonusText: '',
    bonusSub: '',

    // Orbiting Fantasy Nature orbs drawn around Reimu during Phase 4
    orbitOrbs: [], // [{ x, y, rgb, scale }]

    // Danmaku pools
    bullets: [],
    beams: [],
    bursts: [],
    sparks: [],
};

// Cached projectile/effect textures
const extraTex = {};
let installed = false;
let drawWarned = false;
let hurtWarned = false;

function rgba(r, g, b, a) {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
}

function addGlow(r, g, b, k) {
    k = Math.max(0, Math.min(1, k));
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), 0);
}

function projTexture(name) {
    if (name in extraTex) return extraTex[name];
    let tex = null;
    try {
        const t = new ModTexture('Textures/Projectiles/Stick/' + name);
        if (t && t.exists && t.texture) tex = t.texture;
    } catch (_) { }
    if (!tex) {
        try {
            const type = ModProjectile.getTypeByName(name);
            if (type > 0) tex = Terraria.GameContent.TextureAssets.Projectile[type]?.Value || null;
        } catch (_) { }
    }
    extraTex[name] = tex;
    return tex;
}

function chatMsg(text, r = 255, g = 110, b = 135) {
    try {
        Main['void NewText(string newText, byte R, byte G, byte B, bool onlyCurrentPlayer)'](String(text), r, g, b, false);
    } catch (_) {
        try { Main['void NewText(string newText, byte R, byte G, byte B)'](String(text), r, g, b); } catch (__) { }
    }
}

function playQuietTick(vol = 0.22, pitch = 0.45) {
    try {
        if (SoundEngine) SoundEngine[PLAY_SOUND](Terraria.ID.SoundID.MenuTick, -1, -1, 1, vol, pitch);
    } catch (_) { }
}

export function getDanmakuState() { return session; }
export function isReimuDanmakuActive() { return session.active; }

export function startDanmakuSession(npcId, cx, cy) {
    session.active = true;
    session.npcId = npcId;
    session.cx = cx;
    session.cy = cy;
    session.age = 0;
    session.barrierAlpha = 0;
    session.phaseIndex = 0;
    session.isSpellCard = false;
    session.spellName = '';
    session.spellSub = '';
    session.spellCardsLeft = 3;
    session.timerTicks = 0;
    session.timerMaxTicks = 0;
    session.cardHitTaken = false;
    session.cardsCaptured = 0;
    session.grazeCount = 0;
    session.lastGrazeSoundTick = -99;
    session.cutInTicks = 0;
    session.bonusTicks = 0;
    session.orbitOrbs = [];
    session.bullets.length = 0;
    session.beams.length = 0;
    session.bursts.length = 0;
    session.sparks.length = 0;
}

export function endDanmakuSession(asVictory = false) {
    if (asVictory && session.bullets.length > 0) {
        clearAllBullets(true);
    }
    session.active = false;
    session.npcId = -1;
    session.bullets.length = 0;
    session.beams.length = 0;
    session.orbitOrbs = [];
    session.cutInTicks = 0;
    if (!asVictory) {
        session.bursts.length = 0;
        session.sparks.length = 0;
        session.bonusTicks = 0;
        session.bonusText = '';
        session.bonusSub = '';
    }
}

export function announceSpellCard(phaseIndex, title, sub, timerSec, cardsLeft) {
    clearAllBullets(false);
    session.phaseIndex = phaseIndex;
    session.isSpellCard = !!title;
    session.spellName = title || '';
    session.spellSub = sub || '';
    session.spellCardsLeft = cardsLeft;
    session.timerMaxTicks = Math.round(timerSec * 60);
    session.timerTicks = session.timerMaxTicks;
    session.cardHitTaken = false;
    if (title) {
        session.cutInTitle = title;
        session.cutInSub = sub || '';
        session.cutInTicks = session.cutInMax;
        try {
            const npc = session.npcId >= 0 ? Main.npc[session.npcId] : null;
            if (npc && npc.active) sound(Terraria.ID.SoundID.Item29, npc.Center.X, npc.Center.Y, 0.9, 0.15, 0);
        } catch (_) { }
    }
}

export function triggerSpellBonusToast(title, sub) {
    session.bonusText = title;
    session.bonusSub = sub || '';
    session.bonusTicks = 150;
    try {
        if (SoundEngine) SoundEngine[PLAY_SOUND](Terraria.ID.SoundID.MenuOpen, -1, -1, 1, 0.85, 0.25);
    } catch (_) { }
}

export function clearAllBullets(bigCelebration = false) {
    for (let i = 0; i < session.bullets.length; i++) {
        const b = session.bullets[i];
        if (session.bursts.length < MAX_BURSTS) {
            session.bursts.push({
                x: b.x,
                y: b.y,
                vx: (Math.random() - 0.5) * (bigCelebration ? 3.4 : 1.6),
                vy: -0.7 - Math.random() * (bigCelebration ? 2.4 : 1.2),
                rgb: b.rgb,
                scale: (b.scale || 1) * (bigCelebration ? 1.35 : 1.05),
                age: 0,
                maxAge: bigCelebration ? 34 : 22,
                rot: Math.random() * Math.PI * 2,
            });
        }
    }
    session.bullets.length = 0;
    session.beams.length = 0;
}

export function spawnBullet(cfg) {
    if (!session.active || session.bullets.length >= MAX_BULLETS) return null;
    const speed = cfg.speed !== undefined ? cfg.speed : Math.hypot(cfg.vx || 0, cfg.vy || 0);
    const angle = cfg.angle !== undefined ? cfg.angle : Math.atan2(cfg.vy || 0, cfg.vx || 1);
    const vx = cfg.vx !== undefined ? cfg.vx : Math.cos(angle) * speed;
    const vy = cfg.vy !== undefined ? cfg.vy : Math.sin(angle) * speed;
    const kind = cfg.kind || 'orb';
    const defaultRadius = kind === 'pellet' ? 4.5 : kind === 'rice' ? 4.8 : kind === 'ofuda' ? 5.8 : kind === 'yinyang' ? 11.5 : kind === 'fantasy' ? 8.5 : 6.2;
    const b = {
        x: cfg.x,
        y: cfg.y,
        vx,
        vy,
        ax: cfg.ax || 0,
        ay: cfg.ay || 0,
        kind,
        rgb: cfg.rgb || DANMAKU_RGB.crimson,
        radius: cfg.radius !== undefined ? cfg.radius : defaultRadius,
        scale: cfg.scale || 1,
        damage: cfg.damage || 46,
        age: 0,
        maxAge: cfg.maxAge || 360,
        turnRate: cfg.turnRate || 0,
        spin: cfg.spin || 0,
        rot: angle,
        grazed: false,
        behavior: cfg.behavior || 'linear',
        param: cfg.param || 0,
        bounces: cfg.bounces || 0,
        aimed: false,
    };
    session.bullets.push(b);
    return b;
}

export function spawnBeam(cfg) {
    if (!session.active || session.beams.length >= MAX_BEAMS) return null;
    const beam = {
        x0: cfg.x0,
        y0: cfg.y0,
        angle: cfg.angle || 0,
        rotSpeed: cfg.rotSpeed || 0,
        length: cfg.length || 960,
        width: cfg.width || 18,
        age: 0,
        chargeTicks: cfg.chargeTicks || 42,
        activeTicks: cfg.activeTicks || 64,
        fadeTicks: cfg.fadeTicks || 16,
        damage: cfg.damage || 56,
        rgb: cfg.rgb || DANMAKU_RGB.crimson,
        followBoss: !!cfg.followBoss,
        offsetAngle: cfg.offsetAngle || 0,
        grazedTick: -99,
    };
    session.beams.push(beam);
    return beam;
}

function hurtPlayer(npc, player, damage, hitDir) {
    if (!player || !player.active || player.dead || player.immune) return false;
    const oldDef = player.statDefense;
    const oldEnd = player.endurance;
    const oldBeetle = player.beetleDefense;
    const oldSolar = player.solarShields;
    try {
        player.statDefense = 0;
        player.endurance = 0;
        player.beetleDefense = false;
        player.solarShields = 0;
        const reason = Terraria.DataStructures.PlayerDeathReason.ByNPC(npc.whoAmI);
        const dealt = player[HURT_SIG](reason, Math.max(1, Math.round(damage)), hitDir, false, false, false, -1, true);
        if (Number(dealt) > 0 || player.immune) {
            if (session.isSpellCard) session.cardHitTaken = true;
            return true;
        }
    } catch (e) {
        if (!hurtWarned) { hurtWarned = true; tl.log('[ShrineMaiden] Player.Hurt failed: ' + e); }
    } finally {
        try {
            player.statDefense = oldDef;
            player.endurance = oldEnd;
            player.beetleDefense = oldBeetle;
            player.solarShields = oldSolar;
        } catch (_) { }
    }
    return false;
}

function applyTouhouFlightAndArena(player) {
    if (!player || !player.active || player.dead) return;
    try {
        // Gentle Touhou flight support inside the Hakurei Barrier so dodging 2D danmaku feels crisp & fair!
        player.noFallDmg = true;
        const maxWing = Number(player.wingTimeMax) || 0;
        if (maxWing > 0) {
            if (Number(player.wingTime) < maxWing * 0.85) player.wingTime = maxWing;
        } else {
            // Even without wings equipped, holding Jump or Up grants smooth shrine-barrier hover!
            if (player.controlJump || player.controlUp) {
                const vy = Number(player.velocity.Y) || 0;
                const targetVy = -5.6;
                player.velocity = Vector2.new(player.velocity.X, vy + (targetVy - vy) * 0.24);
            } else if ((Number(player.velocity.Y) || 0) > 4.2 && !player.controlDown) {
                player.velocity = Vector2.new(player.velocity.X, 4.2);
            }
        }

        // Soft elastic Hakurei Barrier containment (keeps the fight inside the readable Touhou stage)
        const minX = session.cx - ARENA_HALF_W + 22;
        const maxX = session.cx + ARENA_HALF_W - 22;
        const minY = session.cy - ARENA_HALF_H + 26;
        const maxY = session.cy + ARENA_HALF_H - 26;
        const pc = player.Center;
        let vx = Number(player.velocity.X) || 0;
        let vy = Number(player.velocity.Y) || 0;
        let nudged = false;
        if (pc.X < minX) { vx = Math.max(vx, Math.min(9, (minX - pc.X) * 0.18 + 1.5)); nudged = true; }
        else if (pc.X > maxX) { vx = Math.min(vx, -Math.min(9, (pc.X - maxX) * 0.18 + 1.5)); nudged = true; }
        if (pc.Y < minY) { vy = Math.max(vy, Math.min(9, (minY - pc.Y) * 0.18 + 1.5)); nudged = true; }
        else if (pc.Y > maxY) { vy = Math.min(vy, -Math.min(9, (pc.Y - maxY) * 0.18 + 1.5)); nudged = true; }
        if (nudged) {
            player.velocity = Vector2.new(vx, vy);
            if (session.age % 6 === 0 && Main.netMode !== 2) {
                dust(pc.X, pc.Y, 60, (session.cx - pc.X) * 0.008, (session.cy - pc.Y) * 0.008, 1.0, true);
            }
        }
    } catch (_) { }
}

function addGraze(player, bx, by) {
    session.grazeCount++;
    try {
        const curMana = Number(player.statMana) || 0;
        const maxMana = Number(player.statManaMax2) || 20;
        if (curMana < maxMana) player.statMana = Math.min(maxMana, curMana + 5);
    } catch (_) { }
    if (session.age - session.lastGrazeSoundTick >= 4) {
        session.lastGrazeSoundTick = session.age;
        playQuietTick(0.24, 0.58);
    }
    if (session.sparks.length < MAX_SPARKS) {
        const pc = player.Center;
        const a = Math.atan2(pc.Y - by, pc.X - bx) + (Math.random() - 0.5) * 0.9;
        const spd = 2.6 + Math.random() * 2.4;
        session.sparks.push({
            x: (pc.X + bx) * 0.5,
            y: (pc.Y + by) * 0.5,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            age: 0,
            maxAge: 18,
            rgb: DANMAKU_RGB.white,
        });
    }
}

export function tickDanmaku(npc, player) {
    if (!session.active) return;
    session.age++;
    session.barrierAlpha = Math.min(1, session.barrierAlpha + 0.035);

    if (player && player.active && !player.dead) {
        applyTouhouFlightAndArena(player);
    }

    const px = player && player.active ? player.Center.X : session.cx;
    const py = player && player.active ? player.Center.Y : session.cy;
    const playerAlive = !!(player && player.active && !player.dead);

    const minX = session.cx - ARENA_HALF_W - 70;
    const maxX = session.cx + ARENA_HALF_W + 70;
    const minY = session.cy - ARENA_HALF_H - 70;
    const maxY = session.cy + ARENA_HALF_H + 70;

    // 1. Step bullets & pinpoint Touhou circular hit/graze detection
    const bullets = session.bullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.age++;
        if (b.age > b.maxAge) {
            bullets.splice(i, 1);
            continue;
        }

        if (b.behavior === 'fantasy') {
            // Iconic Reimu Fantasy Seal: bloom outward -> brief hovering pause -> smooth homing arc!
            if (b.age < 34) {
                b.vx *= 0.955;
                b.vy *= 0.955;
            } else if (b.age < 52) {
                b.vx *= 0.92;
                b.vy *= 0.92;
            } else if (!b.aimed) {
                b.aimed = true;
                const a = Math.atan2(py - b.y, px - b.x) + b.param;
                const spd = 4.55;
                b.vx = Math.cos(a) * spd;
                b.vy = Math.sin(a) * spd;
            } else if (b.age < 105) {
                // Gentle slight homing curve early in flight (always dodgeable!)
                const spd = Math.hypot(b.vx, b.vy);
                const curA = Math.atan2(b.vy, b.vx);
                const wantA = Math.atan2(py - b.y, px - b.x);
                let diff = wantA - curA;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                const nextA = curA + Math.max(-0.018, Math.min(0.018, diff));
                const nextSpd = Math.min(6.0, spd + 0.03);
                b.vx = Math.cos(nextA) * nextSpd;
                b.vy = Math.sin(nextA) * nextSpd;
            }
            b.rot += 0.11;
        } else if (b.behavior === 'yinyang') {
            // Bouncing Hakurei Yin-Yang Orb shedding readable rings of red/cyan pellets
            const bxMin = session.cx - ARENA_HALF_W + 18;
            const bxMax = session.cx + ARENA_HALF_W - 18;
            const byMin = session.cy - ARENA_HALF_H + 18;
            const byMax = session.cy + ARENA_HALF_H - 18;
            let bounced = false;
            if ((b.x < bxMin && b.vx < 0) || (b.x > bxMax && b.vx > 0)) { b.vx = -b.vx; bounced = true; }
            if ((b.y < byMin && b.vy < 0) || (b.y > byMax && b.vy > 0)) { b.vy = -b.vy; bounced = true; }
            if (bounced) {
                b.bounces++;
                sound(Terraria.ID.SoundID.Item9, b.x, b.y, 0.35, 0.25, 0.08);
                if (b.bounces > 3) {
                    bullets.splice(i, 1);
                    continue;
                }
            }
            if (b.age % 22 === 0 && bullets.length < MAX_BULLETS - 12) {
                const base = b.age * 0.19 + b.param;
                const col = (b.age % 44 === 0) ? DANMAKU_RGB.crimson : DANMAKU_RGB.cyan;
                for (let k = 0; k < 6; k++) {
                    const a = base + (k * Math.PI * 2) / 6;
                    spawnBullet({
                        x: b.x, y: b.y, angle: a, speed: 2.85,
                        kind: 'pellet', rgb: col, damage: Math.round(b.damage * 0.85), maxAge: 260,
                    });
                }
            }
            b.rot += 0.12;
        } else if (b.behavior === 'bloom') {
            // Flower-petal expansion: slows gently then glides cleanly
            if (b.age < 26) {
                b.vx *= 0.965;
                b.vy *= 0.965;
            } else if (b.age === 26) {
                const a = Math.atan2(b.vy, b.vx) + b.param;
                const spd = 3.45;
                b.vx = Math.cos(a) * spd;
                b.vy = Math.sin(a) * spd;
            }
            b.rot = Math.atan2(b.vy, b.vx);
        } else {
            // Linear / curved bullet
            if (b.turnRate) {
                const c = Math.cos(b.turnRate), s = Math.sin(b.turnRate);
                const nvx = b.vx * c - b.vy * s;
                const nvy = b.vx * s + b.vy * c;
                b.vx = nvx; b.vy = nvy;
            }
            if (b.ax || b.ay) {
                b.vx += b.ax;
                b.vy += b.ay;
            }
            b.rot = b.spin ? (b.rot + b.spin) : Math.atan2(b.vy, b.vx);
        }

        b.x += b.vx;
        b.y += b.vy;

        if (b.x < minX || b.x > maxX || b.y < minY || b.y > maxY) {
            bullets.splice(i, 1);
            continue;
        }

        if (playerAlive) {
            const dx = px - b.x;
            const dy = py - b.y;
            const d2 = dx * dx + dy * dy;
            const hitR = PLAYER_HITBOX_R + b.radius;
            if (d2 <= hitR * hitR) {
                const hitDir = dx >= 0 ? 1 : -1;
                const hurt = hurtPlayer(npc, player, b.damage, hitDir);
                if (hurt && b.kind !== 'yinyang') {
                    bullets.splice(i, 1);
                    continue;
                }
            } else if (!b.grazed) {
                const grazeR = PLAYER_GRAZE_R + b.radius;
                if (d2 <= grazeR * grazeR) {
                    b.grazed = true;
                    addGraze(player, b.x, b.y);
                }
            }
        }
    }

    // 2. Step telegraphed Evil-Sealing Shrine Beams
    const beams = session.beams;
    for (let i = beams.length - 1; i >= 0; i--) {
        const bm = beams[i];
        bm.age++;
        const total = bm.chargeTicks + bm.activeTicks + bm.fadeTicks;
        if (bm.age > total) {
            beams.splice(i, 1);
            continue;
        }
        if (bm.followBoss && npc && npc.active) {
            bm.x0 = npc.Center.X;
            bm.y0 = npc.Center.Y;
        }
        if (bm.age === bm.chargeTicks) {
            sound(Terraria.ID.SoundID.Item122, bm.x0, bm.y0, 0.52, 0.2, 0.05);
        }
        if (bm.age >= bm.chargeTicks && bm.age < bm.chargeTicks + bm.activeTicks) {
            bm.angle += bm.rotSpeed;
            if (playerAlive) {
                // Point-to-segment distance from player.Center to active laser ray
                const ca = Math.cos(bm.angle), sa = Math.sin(bm.angle);
                const rx = px - bm.x0, ry = py - bm.y0;
                const proj = rx * ca + ry * sa;
                if (proj >= 20 && proj <= bm.length) {
                    const perp = Math.abs(-rx * sa + ry * ca);
                    const hitW = bm.width * 0.36 + PLAYER_HITBOX_R;
                    if (perp <= hitW) {
                        hurtPlayer(npc, player, bm.damage, px >= bm.x0 ? 1 : -1);
                    } else if (perp <= hitW + 24 && session.age - bm.grazedTick >= 10) {
                        bm.grazedTick = session.age;
                        addGraze(player, bm.x0 + ca * proj, bm.y0 + sa * proj);
                    }
                }
            }
        }
    }

    // 3. Step Bullet-Clear starbursts, Graze sparks & HUD toast timers
    tickDanmakuEffects();
}

let lastFxTick = -1;

// Runs once per game tick both during the fight AND after Reimu is defeated so stars & bonus banners fade cleanly!
export function tickDanmakuEffects() {
    const curTick = Number(Main.GameUpdateCount) || 0;
    if (curTick === lastFxTick) return;
    lastFxTick = curTick;

    // Safety guard: if Reimu disappeared unexpectedly without OnKill, clean up active arena/bullets
    if (session.active) {
        const n = session.npcId >= 0 && session.npcId < Main.maxNPCs ? Main.npc[session.npcId] : null;
        if (!n || !n.active || n.life <= 0) {
            endDanmakuSession(false);
        }
    }

    if (session.cutInTicks > 0) session.cutInTicks--;
    if (session.bonusTicks > 0) {
        session.bonusTicks--;
        if (session.bonusTicks === 0) {
            session.bonusText = '';
            session.bonusSub = '';
        }
    }

    for (let i = session.bursts.length - 1; i >= 0; i--) {
        const p = session.bursts[i];
        p.age++;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.95;
        p.vy *= 0.96;
        p.rot += 0.14;
        if (p.age >= p.maxAge) session.bursts.splice(i, 1);
    }
    for (let i = session.sparks.length - 1; i >= 0; i--) {
        const s = session.sparks[i];
        s.age++;
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.90;
        s.vy *= 0.90;
        if (s.age >= s.maxAge) session.sparks.splice(i, 1);
    }
}

// ---------------- World-Space Touhou Danmaku Renderer ----------------
let lastPlayerPassTick = -999;

function drawDanmakuBarrier() {
    if (!session.active || session.barrierAlpha <= 0.02 || Main.gameMenu) return;
    const sb = Main.spriteBatch;
    if (!sb) return;
    try {
        const sx = Main.screenPosition.X;
        const sy = Main.screenPosition.Y;
        const pix = Terraria.GameContent.TextureAssets.MagicPixel.Value;
        const barrierTex = projTexture('ReimuBarrier');

        const ba = session.barrierAlpha;
        const left = session.cx - ARENA_HALF_W - sx;
        const right = session.cx + ARENA_HALF_W - sx;
        const top = session.cy - ARENA_HALF_H - sy;
        const bot = session.cy + ARENA_HALF_H - sy;
        const w = ARENA_HALF_W * 2;
        const h = ARENA_HALF_H * 2;

        // Subtle dimmed shrine perimeter just outside the barrier (readable without darkening the fight!)
        const dimCol = rgba(26, 6, 18, 92 * ba);
        const pad = 420;
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - pad), Math.round(top - pad), Math.round(w + pad * 2), pad), dimCol);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - pad), Math.round(bot), Math.round(w + pad * 2), pad), dimCol);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - pad), Math.round(top), pad, Math.round(h)), dimCol);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(right), Math.round(top), pad, Math.round(h)), dimCol);

        // Glowing crimson-and-white double sacred barrier lines
        const pulse = 0.78 + Math.sin(session.age * 0.09) * 0.22;
        const outerLine = rgba(255, 58, 88, 175 * ba * pulse);
        const innerLine = rgba(255, 240, 244, 195 * ba);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - 2), Math.round(top - 2), Math.round(w + 4), 4), outerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - 2), Math.round(bot - 2), Math.round(w + 4), 4), outerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left - 2), Math.round(top), 4, Math.round(h)), outerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(right - 2), Math.round(top), 4, Math.round(h)), outerLine);

        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left), Math.round(top), Math.round(w), 1), innerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left), Math.round(bot), Math.round(w), 1), innerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(left), Math.round(top), 1, Math.round(h)), innerLine);
        sb[DRAW_RECT](pix, Rectangle.new(Math.round(right), Math.round(top), 1, Math.round(h)), innerLine);

        // Rotating miniature Hakurei Barrier corner seals
        if (barrierTex) {
            const bo = Vector2.new(barrierTex.Width * 0.5, barrierTex.Height * 0.5);
            const bsc = Vector2.new(0.28, 0.28);
            const cCol = rgba(255, 190, 200, 175 * ba);
            const corners = [[left, top], [right, top], [left, bot], [right, bot]];
            for (let c = 0; c < 4; c++) {
                sb[DRAW_V](barrierTex, Vector2.new(corners[c][0], corners[c][1]), null, cCol,
                    session.age * (c % 2 === 0 ? 0.025 : -0.025), bo, bsc, Effects.SpriteEffects.None, 0);
            }
        }
    } catch (e) {
        if (!drawWarned) { drawWarned = true; tl.log('[Reimu] barrier draw error: ' + e); }
    }
}

function drawDanmakuForeground(player) {
    if (!session.active && session.bursts.length === 0) return;
    if (Main.gameMenu) return;

    const sb = Main.spriteBatch;
    if (!sb) return;

    try {
        const sx = Main.screenPosition.X;
        const sy = Main.screenPosition.Y;
        const sw = Main.screenWidth;
        const sh = Main.screenHeight;
        const glowTex = fxTexture('Glow');
        const beamTex = fxTexture('BeamBody');

        // 1. Telegraphed Shrine Beams (warning sightlines -> active luminous lasers)
        if (beamTex && session.beams.length > 0) {
            const bo = Vector2.new(0, beamTex.Height * 0.5);
            for (let i = 0; i < session.beams.length; i++) {
                const bm = session.beams[i];
                const [r, g, b] = bm.rgb;
                const x = bm.x0 - sx, y = bm.y0 - sy;
                const lx = bm.length / beamTex.Width;
                if (bm.age < bm.chargeTicks) {
                    const t = bm.age / bm.chargeTicks;
                    const blink = 0.45 + 0.55 * Math.abs(Math.sin(t * Math.PI * 5));
                    sb[DRAW_V](beamTex, Vector2.new(x, y), null, addGlow(r, g, b, 0.55 * blink),
                        bm.angle, bo, Vector2.new(lx, 0.14), Effects.SpriteEffects.None, 0);
                    sb[DRAW_V](beamTex, Vector2.new(x, y), null, addGlow(255, 255, 255, 0.55 * t),
                        bm.angle, bo, Vector2.new(lx, 0.05), Effects.SpriteEffects.None, 0);
                } else {
                    const fade = bm.age > bm.chargeTicks + bm.activeTicks
                        ? Math.max(0, 1 - (bm.age - bm.chargeTicks - bm.activeTicks) / Math.max(1, bm.fadeTicks))
                        : 1;
                    const wScale = (bm.width / beamTex.Height) * fade;
                    sb[DRAW_V](beamTex, Vector2.new(x, y), null, addGlow(r, g, b, 0.85 * fade),
                        bm.angle, bo, Vector2.new(lx, wScale * 1.65), Effects.SpriteEffects.None, 0);
                    sb[DRAW_V](beamTex, Vector2.new(x, y), null, rgba(255, 252, 255, 245 * fade),
                        bm.angle, bo, Vector2.new(lx, wScale * 0.65), Effects.SpriteEffects.None, 0);
                }
            }
        }

        // 2. Orbiting Fantasy Nature Orbs around Reimu (Phase 4)
        const fantasyTex = projTexture('ReimuFantasyOrb');
        if (session.orbitOrbs.length > 0 && fantasyTex) {
            const fo = Vector2.new(fantasyTex.Width * 0.5, fantasyTex.Height * 0.5);
            const go = glowTex ? Vector2.new(glowTex.Width * 0.5, glowTex.Height * 0.5) : null;
            for (let i = 0; i < session.orbitOrbs.length; i++) {
                const o = session.orbitOrbs[i];
                const ox = o.x - sx, oy = o.y - sy;
                const [r, g, b] = o.rgb;
                if (glowTex) {
                    sb[DRAW_V](glowTex, Vector2.new(ox, oy), null, addGlow(r, g, b, 0.52),
                        0, go, Vector2.new(0.68, 0.68), Effects.SpriteEffects.None, 0);
                }
                sb[DRAW_V](fantasyTex, Vector2.new(ox, oy), null, Color.new(r, g, b, 255),
                    session.age * 0.1 + i, fo, Vector2.new(o.scale || 1.15, o.scale || 1.15), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](fantasyTex, Vector2.new(ox, oy), null, Color.new(255, 255, 255, 255),
                    -session.age * 0.1, fo, Vector2.new((o.scale || 1.15) * 0.56, (o.scale || 1.15) * 0.56), Effects.SpriteEffects.None, 0);
            }
        }

        // 3. All Danmaku Bullets (fast single-batch dual-pass: vivid colored rim + bright white Touhou core!)
        const orbTex = fxTexture('ReimuDanmakuOrb');
        const pelletTex = fxTexture('ReimuDanmakuPellet');
        const riceTex = fxTexture('ReimuDanmakuRice');
        const starTex = fxTexture('ReimuDanmakuStar');
        const ofudaTex = projTexture('ReimuOfuda');
        const yyTex = projTexture('ReimuYinYang');

        const whiteCol = Color.new(255, 255, 255, 255);
        const bullets = session.bullets;
        for (let i = 0; i < bullets.length; i++) {
            const b = bullets[i];
            const bx = b.x - sx, by = b.y - sy;
            if (bx < -48 || bx > sw + 48 || by < -48 || by > sh + 48) continue;

            const [r, g, bl] = b.rgb;
            const sc = b.scale;
            const spawnPop = b.age < 8 ? (0.45 + 0.55 * (b.age / 8)) : 1;
            const pos = Vector2.new(bx, by);

            if (b.kind === 'ofuda' && ofudaTex) {
                const o = Vector2.new(ofudaTex.Width * 0.5, ofudaTex.Height * 0.5);
                if (glowTex) {
                    sb[DRAW_V](glowTex, pos, null, addGlow(r, g, bl, 0.25), 0,
                        Vector2.new(glowTex.Width * 0.5, glowTex.Height * 0.5),
                        Vector2.new(0.32 * sc, 0.32 * sc), Effects.SpriteEffects.None, 0);
                }
                sb[DRAW_V](ofudaTex, pos, null, whiteCol, b.rot + Math.PI * 0.5, o,
                    Vector2.new(sc * spawnPop, sc * spawnPop), Effects.SpriteEffects.None, 0);
            } else if (b.kind === 'yinyang' && yyTex) {
                const o = Vector2.new(yyTex.Width * 0.5, yyTex.Height * 0.5);
                if (glowTex) {
                    sb[DRAW_V](glowTex, pos, null, addGlow(255, 90, 110, 0.38), 0,
                        Vector2.new(glowTex.Width * 0.5, glowTex.Height * 0.5),
                        Vector2.new(0.65 * sc, 0.65 * sc), Effects.SpriteEffects.None, 0);
                }
                sb[DRAW_V](yyTex, pos, null, whiteCol, b.rot, o,
                    Vector2.new(sc * spawnPop, sc * spawnPop), Effects.SpriteEffects.None, 0);
            } else if (b.kind === 'fantasy' && fantasyTex) {
                const o = Vector2.new(fantasyTex.Width * 0.5, fantasyTex.Height * 0.5);
                const pulse = 1 + Math.sin(b.age * 0.25) * 0.08;
                if (glowTex) {
                    sb[DRAW_V](glowTex, pos, null, addGlow(r, g, bl, 0.42), 0,
                        Vector2.new(glowTex.Width * 0.5, glowTex.Height * 0.5),
                        Vector2.new(0.56 * sc * pulse, 0.56 * sc * pulse), Effects.SpriteEffects.None, 0);
                }
                sb[DRAW_V](fantasyTex, pos, null, Color.new(r, g, bl, 255), b.rot, o,
                    Vector2.new(sc * spawnPop * pulse, sc * spawnPop * pulse), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](fantasyTex, pos, null, whiteCol, -b.rot, o,
                    Vector2.new(sc * spawnPop * 0.52, sc * spawnPop * 0.52), Effects.SpriteEffects.None, 0);
            } else {
                const tex = b.kind === 'rice' ? riceTex : b.kind === 'star' ? starTex : b.kind === 'pellet' ? pelletTex : orbTex;
                if (!tex) continue;
                const o = Vector2.new(tex.Width * 0.5, tex.Height * 0.5);
                const rot = b.kind === 'rice' ? (b.rot + Math.PI * 0.5) : b.rot;
                const eff = sc * spawnPop;
                // Vivid colored Touhou shell + razor-sharp pure white inner core
                sb[DRAW_V](tex, pos, null, Color.new(r, g, bl, 255), rot, o, Vector2.new(eff, eff), Effects.SpriteEffects.None, 0);
                sb[DRAW_V](tex, pos, null, whiteCol, rot, o, Vector2.new(eff * 0.54, eff * 0.54), Effects.SpriteEffects.None, 0);
            }
        }

        // 4. Bullet-Clear Starbursts & Graze Sparks
        if (starTex && session.bursts.length > 0) {
            const so = Vector2.new(starTex.Width * 0.5, starTex.Height * 0.5);
            for (let i = 0; i < session.bursts.length; i++) {
                const p = session.bursts[i];
                const k = 1 - p.age / p.maxAge;
                const [r, g, bl] = p.rgb;
                const sc = p.scale * (0.4 + k * 0.85);
                sb[DRAW_V](starTex, Vector2.new(p.x - sx, p.y - sy), null, addGlow(r, g, bl, k * 0.9),
                    p.rot, so, Vector2.new(sc, sc), Effects.SpriteEffects.None, 0);
            }
        }
        if (pelletTex && session.sparks.length > 0) {
            const po = Vector2.new(pelletTex.Width * 0.5, pelletTex.Height * 0.5);
            for (let i = 0; i < session.sparks.length; i++) {
                const s = session.sparks[i];
                const k = 1 - s.age / s.maxAge;
                sb[DRAW_V](pelletTex, Vector2.new(s.x - sx, s.y - sy), null, addGlow(255, 215, 230, k * 0.95),
                    0, po, Vector2.new(0.42 * k, 0.42 * k), Effects.SpriteEffects.None, 0);
            }
        }

        // 5. Iconic Glowing Touhou Player Hitbox Dot (drawn RIGHT ON TOP of the player so dodging is razor-sharp!)
        const p = player || Main.LocalPlayer;
        const hbTex = fxTexture('ReimuHitboxDot');
        if (session.active && p && p.active && !p.dead && hbTex) {
            const hbo = Vector2.new(hbTex.Width * 0.5, hbTex.Height * 0.5);
            const pc = Vector2.new(p.Center.X - sx, p.Center.Y - sy);
            const grazeFlash = (session.age - session.lastGrazeSoundTick < 6) ? 1.16 : 1.0;
            sb[DRAW_V](hbTex, pc, null, rgba(255, 255, 255, 235), session.age * 0.06,
                hbo, Vector2.new(grazeFlash, grazeFlash), Effects.SpriteEffects.None, 0);
        }
    } catch (e) {
        if (!drawWarned) { drawWarned = true; tl.log('[Reimu] danmaku draw error: ' + e); }
    }
}

export function InitReimuDanmaku() {
    if (installed) return;
    installed = true;

    // 1. Draw Hakurei Barrier Arena inside shared NPCHooks DrawNPCs(false) world pass
    NPCHooks.registerPostDrawOverTiles(() => {
        if (session.active || session.bursts.length > 0) {
            drawDanmakuBarrier();
            // Fallback: if player overlay pass didn't run recently (e.g. player dead/hidden), still draw bullets!
            const curTick = Number(Main.GameUpdateCount) || 0;
            if (curTick - lastPlayerPassTick > 3) {
                drawDanmakuForeground(Main.LocalPlayer);
            }
        }
    });

    // 2. Draw Beams, Bullets, Sparks & Glowing Touhou Hitbox Dot RIGHT ON TOP of the player!
    registerPlayerDrawLayer((info) => {
        if (!session.active && session.bursts.length === 0) return;
        try {
            const p = info.drawPlayer;
            if (!p || !p.active || p.dead || p.whoAmI !== Main.myPlayer || Number(info.shadow) > 0.01) return;
            const pos = info.Position;
            if (!pos || Math.hypot(Number(pos.X) - p.position.X, Number(pos.Y) - p.position.Y) > 120) return;
            lastPlayerPassTick = Number(Main.GameUpdateCount) || 0;
            drawDanmakuForeground(p);
        } catch (e) {
            if (!drawWarned) { drawWarned = true; tl.log('[Reimu] player-layer danmaku error: ' + e); }
        }
    });
}

// ---------------- /reimu Debug Chat Command & World Cleanup System ----------------
function handleReimuChat(player, rawText) {
    const text = String(rawText || '').trim();
    if (!text) return false;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    if (cmd !== '/shrine' && cmd !== '!shrine' && cmd !== '/reimu' && cmd !== '!reimu') return false;

    const sub = (parts[1] || 'spawn').toLowerCase();
    const p = player || Main.LocalPlayer;

    if (sub === 'clear') {
        clearAllBullets(true);
        chatMsg('[Crimson Shrine Maiden] Cleared all active danmaku bullets.', 255, 200, 140);
        return true;
    }
    if (sub === 'help') {
        chatMsg('[Crimson Shrine Maiden] Commands: /shrine (summon Crimson Shrine Maiden) | /shrine clear (clear bullets)', 255, 130, 155);
        return true;
    }

    const rType = ModNPC.getTypeByName('ReimuBoss');
    if (!rType || !p || !p.active) return true;
    if (Terraria.NPC.AnyNPCs(rType)) {
        chatMsg('[Crimson Shrine Maiden] The Crimson Shrine Maiden is already on the field!', 255, 165, 135);
        return true;
    }
    try {
        Terraria.NPC[NEW_NPC](
            Terraria.NPC.GetBossSpawnSource(p.whoAmI),
            Math.round(p.Center.X + (p.direction >= 0 ? 180 : -180)),
            Math.round(p.Center.Y - 120),
            rType, 0, 0, 0, 0, 0, p.whoAmI
        );
        chatMsg('[Crimson Shrine Maiden] The Crimson Shrine Maiden descends! Prepare for a Spell Card Duel!', 255, 110, 135);
    } catch (e) {
        tl.log('[Crimson Shrine Maiden] spawn failed: ' + e);
    }
    return true;
}

export class ReimuDanmakuSystem extends ModSystem {
    PostUpdateTime() {
        try { tickDanmakuEffects(); } catch (_) { }
    }
    SendMessage(player, message) {
        try {
            if (handleReimuChat(player, message)) return false;
        } catch (e) {
            tl.log('[Reimu] chat command error: ' + e);
        }
        return true;
    }
    OnWorldUnload() { endDanmakuSession(false); }
    PreSaveAndQuit() { endDanmakuSession(false); }
}
