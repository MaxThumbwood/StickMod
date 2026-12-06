import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { NPCHooks } from './../../TL/Hooks/NPC.js';
import { registerPlayerDrawLayer } from './../Systems/HookHub.js';
import { fxTexture } from './../Sticks/StickFX.js';
import { sound, dust, light } from './../Sticks/StickKit.js';

const { Main } = Terraria;
const { Color, Rectangle, Vector2, Effects } = Modules;

const NC = (ns, name) => { try { return new NativeClass(ns, name); } catch (_) { return null; } };
const SoundEngine = NC('Terraria.Audio', 'SoundEngine');

const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const HURT_SIG = 'double Hurt(PlayerDeathReason damageSource, int Damage, int hitDirection, bool pvp, bool quiet, bool Crit, int cooldownCounter, bool dodgeable)';
const NEW_NPC = 'int NewNPC(IEntitySource source, int X, int Y, int Type, int Start, float ai0, float ai1, float ai2, float ai3, int Target)';

// Arena dimensions & fair pinpoint dodging radius during Enuma Elish
export const GIL_ARENA_W = 540;
export const GIL_ARENA_H = 340;
const PLAYER_HIT_R = 7.5;

const MAX_WEAPONS = 140;
const MAX_CRESCENTS = 48;
const MAX_PORTALS = 36;
const MAX_FLIPBOOKS = 42;
const MAX_SPARKS = 160;
const MAX_STREAKS = 80;
const MAX_IMPACTS = 28;
const MAX_SLICES = 18;
const MAX_RINGS = 24;
const MAX_ARCS = 24;
const MAX_CRACKS = 16;
const MAX_SKY_STRIKES = 10;

// 8 Distinct Randomized Vault of Relics Weapons
export const GOB_WEAPONS = [
    { key: 'GobSwordGold',   name: 'Solar Brand',   speed: 10.6, rgb: [255, 224, 118], spin: 0,    scale: 1.12, r: 10 },
    { key: 'GobLanceRed',    name: 'Crimson Pike',  speed: 13.0, rgb: [255, 54,  88],  spin: 0,    scale: 1.12, r: 9  },
    { key: 'GobSpiralBlade', name: 'Helix Sabre',   speed: 11.4, rgb: [255, 142, 162], spin: 0,    scale: 1.12, r: 10 },
    { key: 'GobDragonSword', name: 'Drake Fang',    speed: 11.0, rgb: [110, 212, 255], spin: 0,    scale: 1.12, r: 10 },
    { key: 'GobVajra',       name: 'Thunder Prong', speed: 12.2, rgb: [255, 236, 128], spin: 0,    scale: 1.08, r: 10 },
    { key: 'GobHarpe',       name: 'Reaper Sickle', speed: 10.2, rgb: [255, 210, 90],  spin: 0.24, scale: 1.12, r: 11 },
    { key: 'GobHalberd',     name: 'Royal Halberd', speed: 9.8,  rgb: [255, 174, 66],  spin: 0.18, scale: 1.14, r: 12 },
    { key: 'GobRoyalKris',   name: 'Gilded Kris',   speed: 12.6, rgb: [255, 206, 102], spin: 0,    scale: 1.05, r: 8  },
];

// World Sunder Chant Timeline (8.2s = 492 ticks)
export const ENUMA_CHANT = [
    { at: 0,   end: 114, line: 'Hear the decree of the Sovereign Vault.', intensity: 0.35, climax: false },
    { at: 114, end: 246, line: 'Sky and earth are torn asunder, and the void bows before my crown.', intensity: 0.65, climax: false },
    { at: 246, end: 402, line: 'My Sovereign Rupture Blade cleaves the horizon - a tempest of falling stars proclaiming the end of your era!', intensity: 0.92, climax: false },
    { at: 402, end: 492, line: 'Kneel before ruin... WORLD SUNDER!!', intensity: 1.0, climax: true },
];

// Shared encounter state read by GilgameshBoss & GilgameshHUD
const state = {
    active: false,
    npcId: -1,
    cx: 0,
    cy: 0,
    age: 0,
    stage: 'idle',      // 'intro_descent' | 'intro_nodes' | 'intro_pull' | 'intro_ready' | 'phase1' | 'phase2_surge' | 'phase2' | 'enuma_chant' | 'enuma' | 'victory'
    stageTicks: 0,
    hpFrac: 1,
    immune: false,

    // Boss sprite / Ea sync
    bossX: 0,
    bossY: 0,
    bossBob: 0,
    bossFacing: -1,
    bossMode: 0,
    eaDrawn: 0,
    eaSpin: 0,
    eaFrame: 0,

    // Screen FX & HUD state (zero HLSL shaders!)
    vignetteAlpha: 0,
    letterbox: 0,
    impactFrame: 0,
    flashAlpha: 0,
    flashRgb: [255, 40, 72],
    subtitleSpeaker: '',
    subtitleText: '',
    subtitleTicks: 0,
    chantLine: '',
    chantIntensity: 0,
    chantClimax: false,
    enumaTicksLeft: 0,
    enumaMaxTicks: 840, // 14s survival climax!
    toastTicks: 0,
    toastTitle: '',
    toastSub: '',

    // Pools
    redNodes: [],
    portals: [],
    weapons: [],
    chains: [],
    crescents: [],
    bombNodes: [],
    enumaBeam: null,
    rifts: [],
    inwardStreaks: [],
    impacts: [],
    sliceLines: [],
    flipbooks: [],
    cracks: [],
    rings: [],
    arcBursts: [],
    skyStrikes: [],
    sparks: [],
};

const stickProjTex = {};
let installed = false;
let drawWarned = false;
let hurtWarned = false;
let lastPlayerPassTick = -999;
let lastEffectTick = -1;

// Premultiplied AlphaBlend color (opaque/ink backing, dark smoke, crimson body)
export function rgba(r, g, b, a) {
    const al = Math.max(0, Math.min(255, Math.round(a)));
    const k = al / 255;
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), al);
}

// Additive color inside Terraria's premultiplied AlphaBlend SpriteBatch (alpha = 0!)
export function addGlow(r, g, b, k) {
    k = Math.max(0, Math.min(1, k));
    return Color.new(Math.round(r * k), Math.round(g * k), Math.round(b * k), 0);
}

export function projTex(name) {
    if (name in stickProjTex) return stickProjTex[name];
    let tex = null;
    try {
        const t = new ModTexture('Textures/Projectiles/Stick/' + name);
        if (t && t.exists && t.texture) tex = t.texture;
    } catch (_) { }
    stickProjTex[name] = tex;
    return tex;
}

export function gilChat(text, r = 255, g = 212, b = 104) {
    try {
        Main['void NewText(string newText, byte R, byte G, byte B, bool onlyCurrentPlayer)'](String(text), r, g, b, false);
    } catch (_) {
        try { Main['void NewText(string newText, byte R, byte G, byte B)'](String(text), r, g, b); } catch (__) { }
    }
}

export function getGilState() { return state; }
export function isGilActive() { return state.active; }

// Exact world gauntlet socket coordinates for 96x112 GilgameshBoss.png (matching v5 sim!)
export function getGilEaHandPos(x, y, bob, facing, mode) {
    const wy = y + bob;
    const f = facing >= 0 ? 1 : -1;
    if (mode === 2) return { x: x + f * 36, y: wy - 8,  angle: f > 0 ? -0.14 : Math.PI + 0.14 };
    if (mode === 3) return { x: x + f * 31, y: wy - 28, angle: f > 0 ? -0.62 : Math.PI + 0.62 };
    return { x: x + f * 19, y: wy + 14, angle: f > 0 ? 0.30 : Math.PI - 0.30 };
}

export function clearGilCombat() {
    state.portals.length = 0;
    state.weapons.length = 0;
    state.chains.length = 0;
    state.crescents.length = 0;
    state.bombNodes.length = 0;
    state.enumaBeam = null;
    state.rifts.length = 0;
}

export function startGilSession(npcId, cx, cy) {
    clearGilCombat();
    state.active = true;
    state.npcId = npcId;
    state.cx = cx;
    state.cy = cy;
    state.age = 0;
    state.stage = 'intro_descent';
    state.stageTicks = 0;
    state.hpFrac = 1;
    state.immune = true;
    state.eaDrawn = 0;
    state.eaSpin = 0;
    state.eaFrame = 0;
    state.bossMode = 0;
    state.vignetteAlpha = 0;
    state.letterbox = 0;
    state.impactFrame = 0;
    state.flashAlpha = 0;
    state.chantLine = '';
    state.chantIntensity = 0;
    state.chantClimax = false;
    state.enumaTicksLeft = state.enumaMaxTicks;
    state.subtitleSpeaker = 'TYRANT KING';
    state.subtitleText = 'Insolent worm... you dare force the Tyrant King to unseal his greatest relic?';
    state.subtitleTicks = 280;
    state.toastTicks = 0;
    state.redNodes.length = 0;
    state.inwardStreaks.length = 0;
    state.impacts.length = 0;
    state.sliceLines.length = 0;
    state.flipbooks.length = 0;
    state.cracks.length = 0;
    state.rings.length = 0;
    state.arcBursts.length = 0;
    state.skyStrikes.length = 0;
    state.sparks.length = 0;
}

export function endGilSession(asVictory = false) {
    clearGilCombat();
    state.active = false;
    state.npcId = -1;
    state.stage = asVictory ? 'victory' : 'idle';
    state.immune = false;
    state.chantLine = '';
    state.chantClimax = false;
    state.redNodes.length = 0;
    state.letterbox = 0;
    if (asVictory) {
        state.toastTitle = 'WORLD SUNDER ENDURED!';
        state.toastSub = 'The Tyrant King acknowledges you - the Sovereign Rupture Blade awaits!';
        state.toastTicks = 240;
        state.subtitleSpeaker = 'TYRANT KING';
        state.subtitleText = 'Hmph... to endure World Sunder itself. You have earned the right to wield my Sovereign Rupture Blade.';
        state.subtitleTicks = 240;
    } else {
        state.vignetteAlpha = 0;
        state.flashAlpha = 0;
        state.impactFrame = 0;
        state.subtitleTicks = 0;
        state.toastTicks = 0;
        state.inwardStreaks.length = 0;
        state.impacts.length = 0;
        state.sliceLines.length = 0;
        state.flipbooks.length = 0;
        state.cracks.length = 0;
        state.rings.length = 0;
        state.arcBursts.length = 0;
        state.skyStrikes.length = 0;
        state.sparks.length = 0;
    }
}

// ---------------- Spawners (Matched to Approved v5 Simulation) ----------------
export function initGilRedNodes(cx, cy, count = 13, radius = 92) {
    state.redNodes.length = 0;
    const keys = ['EaRedNode1', 'EaRedNode2', 'EaRedNode3'];
    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const dist = radius * (0.48 + Math.random() * 0.64);
        state.redNodes.push({
            baseA: a,
            dist,
            x: cx + Math.cos(a) * dist,
            y: cy + Math.sin(a) * dist,
            orbitSpd: (i % 2 === 0 ? 1 : -1) * (0.015 + Math.random() * 0.016),
            key: keys[i % 3],
            scale: 0.80 + Math.random() * 0.48,
            pulse: Math.random() * 6.28,
            appearTick: i * 4,
            alpha: 0,
        });
    }
}

export function spawnGilSpark(x, y, vx, vy, rgb, size = 0.55, life = 24) {
    if (state.sparks.length >= MAX_SPARKS) return;
    state.sparks.push({ x, y, vx, vy, rgb, size, age: 0, life });
}

export function spawnGilInwardStreak(tx, ty, minR, maxR, rgb, life = 16) {
    if (state.inwardStreaks.length >= MAX_STREAKS) return;
    const a = Math.random() * Math.PI * 2;
    const r = minR + Math.random() * (maxR - minR);
    state.inwardStreaks.push({
        tx, ty, a, r0: r, r1: 12 + Math.random() * 14,
        rgb, age: 0, life: life + Math.floor(Math.random() * 6),
        len: 28 + Math.random() * 34, w: 0.24 + Math.random() * 0.16,
    });
}

export function spawnGilImpact(x, y, size, rgb, life = 12, darkBacking = true) {
    if (state.impacts.length >= MAX_IMPACTS) return;
    state.impacts.push({ x, y, size, rgb, darkBacking, rot: Math.random() * Math.PI * 2, age: 0, life });
}

export function spawnGilSliceLine(x, y, angle, len, width, rgb, life = 16) {
    if (state.sliceLines.length >= MAX_SLICES) return;
    state.sliceLines.push({ x, y, angle, len, width, rgb, age: 0, life });
}

export function spawnGilFlipbook(key, x, y, size, rgb, life = 34, vx = 0, vy = -0.5, additive = false) {
    if (state.flipbooks.length >= MAX_FLIPBOOKS) return;
    state.flipbooks.push({ key, x, y, size, rgb, age: 0, life, vx, vy, rot: Math.random() * Math.PI * 2, additive });
}

export function spawnGilCrack(x, y, size, life = 140) {
    if (state.cracks.length >= MAX_CRACKS) return;
    state.cracks.push({ x, y, size, rot: (Math.random() - 0.5) * 0.5, age: 0, life });
}

export function spawnGilRing(x, y, r0, r1, rgb, life = 22) {
    if (state.rings.length >= MAX_RINGS) return;
    state.rings.push({ x, y, r0, r1, rgb, age: 0, life });
}

export function spawnGilArcBurst(x, y, size, rgb, life = 16) {
    if (state.arcBursts.length >= MAX_ARCS) return;
    state.arcBursts.push({ x, y, size, rgb, age: 0, life, rot: Math.random() * Math.PI * 2 });
}

export function spawnGilSkyStrike(x, yBot, height, rgb) {
    if (state.skyStrikes.length >= MAX_SKY_STRIKES) return;
    state.skyStrikes.push({ x, yBot, height, rgb, age: 0, life: 16 });
    spawnGilImpact(x, yBot - 10, 74, rgb, 10, true);
    spawnGilCrack(x, yBot, 72, 130);
    spawnGilFlipbook('VfxSmokeSheet', x, yBot - 12, 68, [96, 78, 102], 38, (Math.random() - 0.5) * 0.9, -0.7, false);
}

export function spawnGilGatePortal(x, y, angle, weaponIdx, delay, crimson = false, damage = 245) {
    if (state.portals.length >= MAX_PORTALS) return;
    const wDef = GOB_WEAPONS[weaponIdx % GOB_WEAPONS.length];
    state.portals.push({
        x, y, angle, wDef, delay, crimson, damage,
        age: 0, life: delay + 40, fired: false,
    });
}

export function spawnGilEnkiduChain(x0, y0, angle, len = 660, damage = 255) {
    state.chains.push({ x0, y0, angle, len, damage, age: 0, warn: 32, active: 26, fade: 14 });
}

export function spawnGilCrescent(x, y, angle, speed = 8.4, damage = 265) {
    if (state.crescents.length >= MAX_CRESCENTS) return;
    state.crescents.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        angle, damage, age: 0, life: 110,
    });
}

export function spawnGilBombNode(x, y, fuse = 64, damage = 275) {
    const keys = ['EaRedNode1', 'EaRedNode2', 'EaRedNode3'];
    state.bombNodes.push({
        x, y, age: 0, fuse, damage, key: keys[Math.floor(Math.random() * 3)],
    });
}

export function spawnGilRift(x0, y0, angle, width = 34, warn = 38, active = 28, damage = 290) {
    state.rifts.push({ x0, y0, angle, len: 1180, width, damage, age: 0, warn, active, fade: 14 });
}

export function startGilEnumaBeam(startAngle, sweepDir, sweepRange, width = 62, warn = 34, active = 96, damage = 320) {
    state.enumaBeam = {
        angle: startAngle,
        sweepDir,
        sweepSpeed: sweepRange / Math.max(1, active),
        width,
        damage,
        age: 0,
        warn,
        active,
        fade: 18,
    };
}

// ---------------- Fair Collision & Armor-Ignoring True Damage (200+) ----------------
function hurtPlayer(player, dmg, hitDir) {
    if (!player || !player.active || player.dead) return;
    if (player.immune || Number(player.immuneTime) > 0) return;
    // Floor at 240 raw so even -15% Terraria hurt variance deals 204+ true damage ignoring armor/defense
    const rawDmg = Math.max(240, Math.round(dmg));
    const oldDef = player.statDefense;
    const oldEnd = player.endurance;
    const oldBeetle = player.beetleDefense;
    const oldSolar = player.solarShields;
    try {
        player.statDefense = 0;
        player.endurance = 0;
        player.beetleDefense = false;
        player.solarShields = 0;
        const Reason = Terraria.DataStructures.PlayerDeathReason.ByNPC(state.npcId >= 0 ? state.npcId : 0);
        player[HURT_SIG](Reason, rawDmg, hitDir || 1, false, false, false, -1, true);
    } catch (e) {
        if (!hurtWarned) { hurtWarned = true; tl.log('[TyrantKing] player hurt failed: ' + e); }
    } finally {
        try {
            player.statDefense = oldDef;
            player.endurance = oldEnd;
            player.beetleDefense = oldBeetle;
            player.solarShields = oldSolar;
        } catch (_) { }
    }
}

function pointToSegDist(px, py, x0, y0, x1, y1) {
    const vx = x1 - x0, vy = y1 - y0;
    const l2 = vx * vx + vy * vy;
    if (l2 < 0.001) return Math.hypot(px - x0, py - y0);
    const t = Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / l2));
    return Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t));
}

// ---------------- Tick Transient VFX (runs even after Gilgamesh dies/leaves!) ----------------
export function tickGilEffects() {
    const curTick = Number(Main.GameUpdateCount) || 0;
    if (curTick === lastEffectTick) return;
    lastEffectTick = curTick;

    if (state.impactFrame > 0) state.impactFrame--;
    if (state.flashAlpha > 0) state.flashAlpha = Math.max(0, state.flashAlpha - 0.045);
    if (state.subtitleTicks > 0) state.subtitleTicks--;
    if (state.toastTicks > 0) state.toastTicks--;
    if (!state.active) {
        if (state.vignetteAlpha > 0) state.vignetteAlpha = Math.max(0, state.vignetteAlpha - 0.03);
        if (state.letterbox > 0) state.letterbox = Math.max(0, state.letterbox - 2);
    }

    for (let i = state.inwardStreaks.length - 1; i >= 0; i--) {
        const s = state.inwardStreaks[i];
        s.age++;
        if (s.age >= s.life) state.inwardStreaks.splice(i, 1);
    }
    for (let i = state.impacts.length - 1; i >= 0; i--) {
        state.impacts[i].age++;
        if (state.impacts[i].age >= state.impacts[i].life) state.impacts.splice(i, 1);
    }
    for (let i = state.sliceLines.length - 1; i >= 0; i--) {
        state.sliceLines[i].age++;
        if (state.sliceLines[i].age >= state.sliceLines[i].life) state.sliceLines.splice(i, 1);
    }
    for (let i = state.flipbooks.length - 1; i >= 0; i--) {
        const f = state.flipbooks[i];
        f.age++;
        f.x += f.vx;
        f.y += f.vy;
        f.vx *= 0.96;
        f.vy *= 0.96;
        if (f.age >= f.life) state.flipbooks.splice(i, 1);
    }
    for (let i = state.cracks.length - 1; i >= 0; i--) {
        state.cracks[i].age++;
        if (state.cracks[i].age >= state.cracks[i].life) state.cracks.splice(i, 1);
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
        state.rings[i].age++;
        if (state.rings[i].age >= state.rings[i].life) state.rings.splice(i, 1);
    }
    for (let i = state.arcBursts.length - 1; i >= 0; i--) {
        state.arcBursts[i].age++;
        if (state.arcBursts[i].age >= state.arcBursts[i].life) state.arcBursts.splice(i, 1);
    }
    for (let i = state.skyStrikes.length - 1; i >= 0; i--) {
        state.skyStrikes[i].age++;
        if (state.skyStrikes[i].age >= state.skyStrikes[i].life) state.skyStrikes.splice(i, 1);
    }
    for (let i = state.sparks.length - 1; i >= 0; i--) {
        const sp = state.sparks[i];
        sp.age++;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.95;
        sp.vy *= 0.95;
        if (sp.age >= sp.life) state.sparks.splice(i, 1);
    }
}

// ---------------- Tick Active Combat Entities (called by GilgameshBoss.AI each tick) ----------------
export function tickGilCombat(npc, player) {
    state.age++;
    if (state.eaSpin > 0.05) {
        state.eaFrame = (state.eaFrame + state.eaSpin * 0.042) % 4;
    }

    const px = player.Center.X, py = player.Center.Y;

    // Gentle wing-time refresh during 30% Enuma Elish survival so players can dodge sweeping beams fairly!
    if (state.stage === 'enuma_chant' || state.stage === 'enuma') {
        try {
            if (Number(player.wingTimeMax) > 0 && Number(player.wingTime) < 35) player.wingTime = 35;
        } catch (_) { }
    }

    // 1. Gate of Babylon Portals -> Fire Randomized Legendary Weapons!
    for (let i = state.portals.length - 1; i >= 0; i--) {
        const pt = state.portals[i];
        pt.age++;
        if (!pt.fired && pt.age >= pt.delay) {
            pt.fired = true;
            if (state.weapons.length < MAX_WEAPONS) {
                const wd = pt.wDef;
                state.weapons.push({
                    x: pt.x, y: pt.y,
                    vx: Math.cos(pt.angle) * wd.speed,
                    vy: Math.sin(pt.angle) * wd.speed,
                    angle: pt.angle, rot: pt.angle,
                    wDef: wd, damage: pt.damage,
                    age: 0, life: 150,
                });
            }
            spawnGilImpact(pt.x, pt.y, 44, pt.crimson ? [255, 34, 70] : [255, 218, 92], 9, true);
            for (let k = 0; k < 4; k++) {
                const a = pt.angle + (Math.random() - 0.5) * 0.9;
                const sp = 2.2 + Math.random() * 3.8;
                spawnGilSpark(pt.x, pt.y, Math.cos(a) * sp, Math.sin(a) * sp, pt.wDef.rgb, 0.52, 16);
            }
            if (i % 2 === 0) sound(Terraria.ID.SoundID.Item71, pt.x, pt.y, 0.36, 0.25, 0.12);
        }
        if (pt.age >= pt.life) state.portals.splice(i, 1);
    }

    // 2. Flying Randomized GoB Weapons
    for (let i = state.weapons.length - 1; i >= 0; i--) {
        const w = state.weapons[i];
        w.age++;
        w.x += w.vx;
        w.y += w.vy;
        if (w.wDef.spin) w.rot += w.wDef.spin;
        if (w.age % 3 === 0) {
            spawnGilSpark(w.x, w.y, -w.vx * 0.12, -w.vy * 0.12, w.wDef.rgb, 0.36, 12);
        }
        const hitR = w.wDef.r + PLAYER_HIT_R;
        if (Math.hypot(px - w.x, py - w.y) < hitR) {
            hurtPlayer(player, w.damage, w.vx >= 0 ? 1 : -1);
            spawnGilImpact(w.x, w.y, 52, w.wDef.rgb, 10, true);
            state.weapons.splice(i, 1);
            continue;
        }
        if (w.age >= w.life) state.weapons.splice(i, 1);
    }

    // 3. Golden Enkidu Chains
    for (let i = state.chains.length - 1; i >= 0; i--) {
        const ch = state.chains[i];
        ch.age++;
        if (ch.age === ch.warn) {
            sound(Terraria.ID.SoundID.Item29, ch.x0, ch.y0, 0.55, 0.35, 0.08);
            spawnGilImpact(ch.x0, ch.y0, 48, [255, 218, 92], 10, true);
        }
        if (ch.age >= ch.warn && ch.age < ch.warn + ch.active) {
            const x1 = ch.x0 + Math.cos(ch.angle) * ch.len;
            const y1 = ch.y0 + Math.sin(ch.angle) * ch.len;
            if (pointToSegDist(px, py, ch.x0, ch.y0, x1, y1) < 11 + PLAYER_HIT_R) {
                hurtPlayer(player, ch.damage, Math.cos(ch.angle) >= 0 ? 1 : -1);
            }
        }
        if (ch.age >= ch.warn + ch.active + ch.fade) state.chains.splice(i, 1);
    }

    // 4. Phase 2 Ea Rupture Slash Crescents
    for (let i = state.crescents.length - 1; i >= 0; i--) {
        const c = state.crescents[i];
        c.age++;
        c.x += c.vx;
        c.y += c.vy;
        c.vx *= 1.012;
        c.vy *= 1.012;
        if (c.age % 3 === 0) {
            spawnGilSpark(c.x, c.y, -c.vx * 0.14, -c.vy * 0.14, [255, 42, 76], 0.55, 16);
        }
        if (Math.hypot(px - c.x, py - c.y) < 22 + PLAYER_HIT_R) {
            hurtPlayer(player, c.damage, c.vx >= 0 ? 1 : -1);
            spawnGilImpact(c.x, c.y, 70, [255, 36, 72], 12, true);
            state.crescents.splice(i, 1);
            continue;
        }
        if (c.age >= c.life) state.crescents.splice(i, 1);
    }

    // 5. Phase 2 Detonating Red Node Clusters (4x4 Explosion + Smoke Flipbooks!)
    for (let i = state.bombNodes.length - 1; i >= 0; i--) {
        const bn = state.bombNodes[i];
        bn.age++;
        if (bn.age % 5 === 0) {
            spawnGilInwardStreak(bn.x, bn.y, 38, 86, [255, 32, 68], 12);
        }
        if (bn.age >= bn.fuse) {
            sound(Terraria.ID.SoundID.Item74, bn.x, bn.y, 0.72, -0.1, 0.08);
            spawnGilImpact(bn.x, bn.y, 96, [255, 34, 68], 12, true);
            spawnGilFlipbook('VfxExplosionSheet', bn.x, bn.y, 118, [255, 58, 72], 24, 0, 0, true);
            spawnGilFlipbook('VfxSmokeSheet', bn.x, bn.y - 6, 98, [92, 68, 96], 42, (Math.random() - 0.5) * 1.2, -0.8, false);
            spawnGilArcBurst(bn.x, bn.y, 82, [255, 42, 76], 15);
            spawnGilRing(bn.x, bn.y, 14, 92, [255, 48, 82], 18);
            if (Math.hypot(px - bn.x, py - bn.y) < 62 + PLAYER_HIT_R) {
                hurtPlayer(player, bn.damage, px >= bn.x ? 1 : -1);
            }
            state.bombNodes.splice(i, 1);
        }
    }

    // 6. Sweeping Enuma Elish Beam!
    const bm = state.enumaBeam;
    if (bm) {
        bm.age++;
        const hand = getGilEaHandPos(state.bossX, state.bossY, state.bossBob, state.bossFacing, state.bossMode);
        const x0 = hand.x + Math.cos(bm.angle) * 60;
        const y0 = hand.y + Math.sin(bm.angle) * 60;
        if (bm.age === bm.warn) {
            state.impactFrame = 2;
            state.flashAlpha = 0.55;
            state.flashRgb = [255, 36, 72];
            sound(Terraria.ID.SoundID.Item122, x0, y0, 1.0, -0.25, 0);
            spawnGilImpact(x0, y0, 145, [255, 32, 68], 12, true);
            spawnGilSliceLine(x0, y0, bm.angle, 1100, 12, [255, 36, 72], 16);
        }
        if (bm.age >= bm.warn && bm.age < bm.warn + bm.active) {
            bm.angle += bm.sweepDir * bm.sweepSpeed;
            const len = 1150;
            const x1 = x0 + Math.cos(bm.angle) * len;
            const y1 = y0 + Math.sin(bm.angle) * len;
            if (pointToSegDist(px, py, x0, y0, x1, y1) < bm.width * 0.44 + PLAYER_HIT_R) {
                hurtPlayer(player, bm.damage, Math.cos(bm.angle) >= 0 ? 1 : -1);
            }
            if (bm.age % 5 === 0) {
                const d = 160 + Math.random() * 520;
                const sx = x0 + Math.cos(bm.angle) * d;
                const sy = y0 + Math.sin(bm.angle) * d;
                spawnGilSpark(sx, sy, Math.cos(bm.angle) * 6, Math.sin(bm.angle) * 6,
                    Math.random() < 0.7 ? [255, 42, 76] : [255, 224, 110], 0.65, 18);
                try { light(sx, sy, 1.0, 0.16, 0.28); } catch (_) { }
            }
            if (bm.age % 12 === 0) {
                const gx = x0 + Math.cos(bm.angle) * 320;
                const gy = y0 + Math.sin(bm.angle) * 320;
                spawnGilFlipbook('VfxSmokeSheet', gx, gy, 88, [78, 52, 86], 34, Math.cos(bm.angle) * 2.2, -0.8, false);
            }
        }
        if (bm.age >= bm.warn + bm.active + bm.fade) {
            state.enumaBeam = null;
        }
    }

    // 7. Secondary Crimson Spatial Rifts (during Enuma Elish)
    for (let i = state.rifts.length - 1; i >= 0; i--) {
        const rf = state.rifts[i];
        rf.age++;
        if (rf.age === rf.warn) {
            sound(Terraria.ID.SoundID.Item117, rf.x0, rf.y0, 0.68, -0.15, 0.08);
            spawnGilSliceLine(rf.x0 + Math.cos(rf.angle) * 380, rf.y0 + Math.sin(rf.angle) * 380, rf.angle, rf.len, 10, [255, 36, 72], 14);
        }
        if (rf.age >= rf.warn && rf.age < rf.warn + rf.active) {
            const x1 = rf.x0 + Math.cos(rf.angle) * rf.len;
            const y1 = rf.y0 + Math.sin(rf.angle) * rf.len;
            if (pointToSegDist(px, py, rf.x0, rf.y0, x1, y1) < rf.width * 0.42 + PLAYER_HIT_R) {
                hurtPlayer(player, rf.damage, Math.cos(rf.angle) >= 0 ? 1 : -1);
            }
        }
        if (rf.age >= rf.warn + rf.active + rf.fade) state.rifts.splice(i, 1);
    }
}

// ---------------- Shared Value-Layered effekseer-vfx + StickMod FX Render Helpers ----------------
function drawWorldTex(sb, tex, wx, wy, col, rot, scaleX, scaleY, oxFrac = 0.5, oyFrac = 0.5, srcRect = null, flipH = false) {
    if (!tex) return;
    const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
    const rw = srcRect ? srcRect.Width : tex.Width;
    const rh = srcRect ? srcRect.Height : tex.Height;
    sb[DRAW_V](
        tex,
        Vector2.new(wx - sx, wy - sy),
        srcRect,
        col,
        rot,
        Vector2.new(rw * oxFrac, rh * oyFrac),
        Vector2.new(scaleX, scaleY),
        flipH ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None,
        0
    );
}

// REAL StickMod SaberLightning.png (6 frames of 32x14) stretched between two world points!
export function drawInGameLightningArc(sb, x0, y0, x1, y1, rgb, coreRgb, thickness = 0.72, alpha = 0.88, seed = 0) {
    const tex = projTex('SaberLightning');
    if (!tex) return;
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) return;
    const segs = Math.max(2, Math.min(7, Math.floor(dist / 36)));
    const nx = -dy / dist, ny = dx / dist;
    let px = x0, py = y0;
    const tick = Math.floor(state.age / 2);
    for (let i = 1; i <= segs; i++) {
        const f = i / segs;
        const jit = i === segs ? 0 : Math.sin(tick * 2.1 + seed * 3.7 + i * 5.1) * Math.min(14, dist * 0.10);
        const qx = x0 + dx * f + nx * jit;
        const qy = y0 + dy * f + ny * jit;
        const sdx = qx - px, sdy = qy - py;
        const slen = Math.hypot(sdx, sdy);
        const ang = Math.atan2(sdy, sdx);
        const frame = Math.abs((tick + i + seed) % 6);
        const src = Rectangle.new(0, frame * 14, 32, 14);
        const sxScale = (slen + 4) / 32;
        drawWorldTex(sb, tex, px, py, addGlow(rgb[0], rgb[1], rgb[2], alpha * 0.92), ang, sxScale, thickness * 1.45, 0, 0.5, src);
        drawWorldTex(sb, tex, px, py, addGlow(coreRgb[0], coreRgb[1], coreRgb[2], alpha * 0.96), ang, sxScale, thickness * 0.65, 0, 0.5, src);
        px = qx; py = qy;
    }
}

export function drawVortex(sb, wx, wy, radius, rgb, rot, alpha, additive = true) {
    const tex = fxTexture('VfxVortex') || fxTexture('Swirl');
    if (!tex) return;
    const sc = (radius * 2) / Math.max(1, tex.Width);
    const col = additive ? addGlow(rgb[0], rgb[1], rgb[2], alpha) : rgba(rgb[0], rgb[1], rgb[2], alpha * 255);
    drawWorldTex(sb, tex, wx, wy, col, rot, sc, sc);
}

export function drawSpikeCrown(sb, wx, wy, angle, len, spread, rgb, alpha, additive = true) {
    const tex = fxTexture('EaSpikeCrown');
    if (!tex) return;
    const col = additive ? addGlow(rgb[0], rgb[1], rgb[2], alpha) : rgba(rgb[0], rgb[1], rgb[2], alpha * 255);
    drawWorldTex(sb, tex, wx, wy, col, angle, len / Math.max(1, tex.Width), spread / Math.max(1, tex.Height), 0.08, 0.5);
}

export function drawStarFlare(sb, wx, wy, size, rgb, rot, alpha) {
    let tex = null;
    try { tex = Terraria.GameContent.TextureAssets.Extra[98].Value; } catch (_) { }
    if (!tex) tex = fxTexture('Glow');
    if (!tex) return;
    const sc = size / Math.max(1, tex.Width);
    const col = addGlow(rgb[0], rgb[1], rgb[2], alpha);
    drawWorldTex(sb, tex, wx, wy, col, rot, sc * 0.45, sc * 1.15);
    drawWorldTex(sb, tex, wx, wy, col, rot + Math.PI * 0.5, sc * 0.45, sc * 1.45);
}

// Draw 4-frame counter-rotating EaSwordAnim.png (104x50 per frame, grip locked at x=19!)
export function drawEaAnimWorld(sb, wx, wy, angle, pullFrac, eaFrame, eaSpin, scale = 0.80, portalMouth = false) {
    const tex = projTex('EaSwordAnim');
    if (pullFrac <= 0.02 || !tex) return;
    const f = Math.floor(eaFrame) % 4;
    const fw = 104, fh = 50;
    const srcW = Math.max(4, Math.min(fw, Math.round(fw * pullFrac)));
    const src = Rectangle.new(0, f * fh, srcW, fh);
    const glowTex = fxTexture('Glow');
    if (eaSpin > 2.0 && glowTex) {
        const gDist = 42 * scale;
        const gr = (24 + Math.min(26, eaSpin * 1.2)) * scale;
        drawWorldTex(sb, glowTex, wx + Math.cos(angle) * gDist, wy + Math.sin(angle) * gDist,
            addGlow(255, 28, 70, 0.42), 0, (gr * 2) / glowTex.Width, (gr * 2) / glowTex.Height);
    }
    const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
    sb[DRAW_V](
        tex,
        Vector2.new(wx - sx, wy - sy),
        src,
        Color.new(255, 255, 255, 255),
        angle,
        Vector2.new(19, fh * 0.5),
        Vector2.new(scale, scale),
        Effects.SpriteEffects.None,
        0
    );

    if (portalMouth && pullFrac < 0.98) {
        const mx = wx + Math.cos(angle) * (fw * scale * pullFrac - 19 * scale);
        const my = wy + Math.sin(angle) * (fw * scale * pullFrac - 19 * scale);
        drawVortex(sb, mx, my, 34, [11, 1, 9], state.age * 0.08, 0.82, false);
        drawSpikeCrown(sb, mx, my, angle + Math.PI, 46, 28, [12, 1, 10], 0.78, false);
        drawVortex(sb, mx, my, 28, [255, 28, 70], -state.age * 0.13, 0.92, true);
        drawStarFlare(sb, mx, my, 28, [255, 248, 250], state.age * 0.07, 0.90);
    }
}

// Value-layered Seamless Enuma Elish Beam (Blend ink backing + Saturated crimson + Scrolling ribbons + White-hot core!)
function drawEnumaBeamWorld(sb, bm) {
    const hand = getGilEaHandPos(state.bossX, state.bossY, state.bossBob, state.bossFacing, state.bossMode);
    const x0 = hand.x + Math.cos(bm.angle) * 60;
    const y0 = hand.y + Math.sin(bm.angle) * 60;
    const L = 1150;
    const body = fxTexture('BeamBody');
    const ray = fxTexture('Ray');
    const ring = fxTexture('Ring');
    const ribbon = fxTexture('EaRibbonStrip') || fxTexture('VfxWispTrail');
    const wisp = fxTexture('VfxWispTrail');
    const glowTex = fxTexture('Glow');

    // Warning telegraph before firing
    if (bm.age < bm.warn) {
        const t = bm.age / Math.max(1, bm.warn);
        const blink = 0.45 + 0.55 * Math.abs(Math.sin(t * Math.PI * 5));
        if (wisp) {
            drawWorldTex(sb, wisp, x0, y0, addGlow(255, 32, 70, (0.28 + t * 0.38) * blink),
                bm.angle, L / wisp.Width, (bm.width * 0.65) / wisp.Height, 0, 0.5);
        }
        if (ray) {
            drawWorldTex(sb, ray, x0, y0, addGlow(255, 218, 96, 0.68 * blink),
                bm.angle, L / ray.Width, 6 / Math.max(1, ray.Height), 0, 0.5);
        }
        drawVortex(sb, x0, y0, 28 + t * 34, [10, 1, 8], state.age * 0.09, 0.86, false);
        drawVortex(sb, x0, y0, 24 + t * 36, [255, 32, 72], -state.age * 0.16, 0.90, true);
        drawStarFlare(sb, x0, y0, 26 + t * 40, [255, 250, 252], state.age * 0.08, 0.92);
        return;
    }

    const activeAge = bm.age - bm.warn;
    const ramp = Math.min(1, activeAge / 5);
    const fade = activeAge > bm.active ? Math.max(0, 1 - (activeAge - bm.active) / Math.max(1, bm.fade)) : 1;
    const k = ramp * fade;
    if (k <= 0.02 || !body) return;

    const pulse = 1 + Math.sin(state.age * 0.65) * 0.08;
    const bw = bm.width * k * pulse;
    const startOff = 24;
    const bx = x0 + Math.cos(bm.angle) * startOff;
    const by = y0 + Math.sin(bm.angle) * startOff;

    // PASS 1 (AlphaBlend): Near-black abyssal ink envelope + jagged EaSpikeCrown throat collar!
    drawWorldTex(sb, body, bx, by, rgba(10, 2, 10, 224 * k), bm.angle, (L - startOff) / body.Width, (bw * 1.95) / body.Height, 0, 0.5);
    drawSpikeCrown(sb, x0, y0, bm.angle, 132 * k, bw * 2.25, [12, 2, 12], 0.92 * k, false);

    // PASS 2 (AlphaBlend): Saturated crimson torrent body (never washes out into pale pink!)
    drawWorldTex(sb, body, bx, by, rgba(208, 12, 46, 232 * k), bm.angle, (L - startOff) / body.Width, (bw * 1.38) / body.Height, 0, 0.5);
    drawSpikeCrown(sb, x0, y0, bm.angle, 118 * k, bw * 1.75, [255, 24, 62], 0.84 * k, true);

    // PASS 3 (Counter-scrolling barbed EaRibbonStrip + VfxWispTrail wind strands!)
    const segLen = 280;
    const scrollA = (state.age * 16) % segLen;
    const scrollB = (state.age * 22) % segLen;
    if (ribbon) {
        for (let d = -scrollA; d < L; d += segLen) {
            if (d + segLen < 12) continue;
            const px = x0 + Math.cos(bm.angle) * Math.max(12, d);
            const py = y0 + Math.sin(bm.angle) * Math.max(12, d);
            drawWorldTex(sb, ribbon, px, py, rgba(14, 2, 12, 165 * k), bm.angle, segLen / ribbon.Width, (bw * 1.55) / ribbon.Height, 0, 0.5);
            drawWorldTex(sb, ribbon, px, py, addGlow(255, 38, 76, 0.85 * k), bm.angle, segLen / ribbon.Width, (bw * 1.32) / ribbon.Height, 0, 0.5);
        }
    }
    if (wisp) {
        for (let d = -scrollB; d < L; d += segLen) {
            if (d + segLen < 16) continue;
            const px = x0 + Math.cos(bm.angle) * Math.max(16, d);
            const py = y0 + Math.sin(bm.angle) * Math.max(16, d);
            drawWorldTex(sb, wisp, px, py, addGlow(255, 214, 96, 0.56 * k), bm.angle, segLen / wisp.Width, (bw * 0.92) / wisp.Height, 0, 0.5);
        }
    }

    // PASS 4 (Additive): Crisp tapered white-hot core + racing oval Ring shockwaves + SaberLightning!
    drawWorldTex(sb, body, bx, by, addGlow(255, 28, 70, 0.72 * k), bm.angle, (L - startOff) / body.Width, (bw * 0.92) / body.Height, 0, 0.5);
    drawWorldTex(sb, body, bx, by, addGlow(255, 246, 250, 0.94 * k), bm.angle, (L - startOff) / body.Width, (bw * 0.34) / body.Height, 0, 0.5);

    if (ring) {
        for (let i = 0; i < 6; i++) {
            const d = ((state.age * 18 + i * 190) % 1050) + 28;
            const rx = x0 + Math.cos(bm.angle) * d;
            const ry = y0 + Math.sin(bm.angle) * d;
            const fRing = Math.max(0, 1 - d / 1080) * k;
            const col = i % 2 === 0 ? addGlow(255, 52, 88, 0.82 * fRing) : addGlow(255, 218, 96, 0.74 * fRing);
            drawWorldTex(sb, ring, rx, ry, col, bm.angle, (bw * 0.38) / ring.Width, (bw * 1.85) / ring.Height);
        }
    }
    // Live StickMod SaberLightning spiraling along beam envelope!
    drawInGameLightningArc(sb, x0 + Math.cos(bm.angle) * 28, y0 + Math.sin(bm.angle) * 28,
        x0 + Math.cos(bm.angle) * 560, y0 + Math.sin(bm.angle) * 560, [255, 32, 72], [255, 240, 244], 0.85, 0.85 * k, 13);

    // PASS 5: Painted VfxVortex singularity sealing Ea's muzzle seamlessly (ZERO flat laser cutoff!)
    drawVortex(sb, x0, y0, bw * 1.15, [10, 1, 9], state.age * 0.14, 0.94 * k, false);
    drawVortex(sb, x0, y0, bw * 1.02, [255, 28, 70], -state.age * 0.22, 0.96 * k, true);
    drawVortex(sb, x0, y0, bw * 0.62, [255, 218, 96], state.age * 0.28, 0.82 * k, true);
    if (glowTex) {
        drawWorldTex(sb, glowTex, x0, y0, addGlow(255, 250, 252, 0.95 * k), 0, (bw * 0.9) / glowTex.Width, (bw * 0.9) / glowTex.Height);
    }
    drawStarFlare(sb, x0, y0, bw * 1.45, [255, 250, 252], state.age * 0.10, 0.96 * k);
}

// ---------------- World Pass 1 (Behind Boss/Player via Main.DrawNPCs(false)) ----------------
function drawGilWorldBackground() {
    const sb = Main.spriteBatch;
    if (!sb) return;
    try {
        // 1. Ground VfxCrack fissures
        const crackTex = fxTexture('VfxCrack');
        if (crackTex && state.cracks.length > 0) {
            for (let i = 0; i < state.cracks.length; i++) {
                const ck = state.cracks[i];
                const fade = Math.min(1, (ck.life - ck.age) / 30);
                const sc = ck.size / Math.max(1, crackTex.Width);
                drawWorldTex(sb, crackTex, ck.x, ck.y, rgba(16, 4, 14, 215 * fade), ck.rot, sc, sc * 0.36);
                drawWorldTex(sb, crackTex, ck.x, ck.y, addGlow(255, 42, 74, 0.65 * fade), ck.rot, sc * 0.92, sc * 0.30);
            }
        }

        // 2. Crimson Ea Portal behind Gilgamesh during Intro & Chant/Enuma Elish
        const crimPortal = fxTexture('GobPortalCrimson');
        if (state.active && crimPortal) {
            if (state.stage === 'intro_nodes' || state.stage === 'intro_pull') {
                const riftX = state.bossX - 96, riftY = state.bossY + state.bossBob - 8;
                const open = state.stage === 'intro_nodes'
                    ? Math.min(1, state.stageTicks / 32)
                    : Math.max(0, 1 - Math.max(0, (state.stageTicks - 78) / 38));
                if (open > 0.02) {
                    drawVortex(sb, riftX, riftY, 64 * open, [10, 1, 8], state.age * 0.04, 0.85 * open, false);
                    drawWorldTex(sb, crimPortal, riftX, riftY, rgba(255, 255, 255, 240 * open), state.age * 0.03, (104 * open) / crimPortal.Width, (104 * open) / crimPortal.Height);
                    drawVortex(sb, riftX, riftY, 54 * open, [255, 28, 70], -state.age * 0.07, 0.88 * open, true);
                }
            } else if (state.stage === 'enuma_chant' || state.stage === 'enuma') {
                const pulse = 1 + Math.sin(state.age * 0.18) * 0.08;
                const sz = (state.stage === 'enuma' ? 174 : 106 + state.chantIntensity * 58) * pulse;
                const rx = state.bossX, ry = state.bossY + state.bossBob - 14;
                drawVortex(sb, rx, ry, sz * 0.68, [9, 1, 8], state.age * 0.035, 0.84, false);
                drawWorldTex(sb, crimPortal, rx, ry, rgba(255, 255, 255, 220), state.age * 0.04, sz / crimPortal.Width, sz / crimPortal.Height);
                drawVortex(sb, rx, ry, sz * 0.62, [255, 30, 70], -state.age * 0.08, 0.82, true);
            }
        }

        // 3. Orbiting Strange Red Nodes linked by REAL StickMod SaberLightning!
        if (state.redNodes.length > 0) {
            const riftX = (state.stage === 'intro_nodes' || state.stage === 'intro_pull') ? (state.bossX - 96) : state.bossX;
            const riftY = (state.stage === 'intro_nodes' || state.stage === 'intro_pull') ? (state.bossY + state.bossBob - 8) : (state.bossY + state.bossBob - 14);
            const glowTex = fxTexture('Glow');
            for (let i = 0; i < state.redNodes.length; i++) {
                const n = state.redNodes[i];
                if (n.alpha <= 0.05) continue;
                if (i % 2 === 0) {
                    drawInGameLightningArc(sb, n.x, n.y, riftX, riftY, [255, 30, 70], [255, 212, 224], 0.66, 0.72 * n.alpha, i * 11);
                }
                const next = state.redNodes[(i + 1) % state.redNodes.length];
                if (next.alpha > 0.05 && i % 3 === 0) {
                    drawInGameLightningArc(sb, n.x, n.y, next.x, next.y, [255, 58, 92], [255, 232, 238], 0.50, 0.56 * Math.min(n.alpha, next.alpha), i * 7 + 3);
                }
            }
            for (let i = 0; i < state.redNodes.length; i++) {
                const n = state.redNodes[i];
                const tex = fxTexture(n.key);
                if (n.alpha <= 0.02 || !tex) continue;
                const sc = n.scale * (1 + Math.sin(state.age * 0.15 + n.pulse) * 0.22);
                const sz = 24 * sc;
                if (glowTex) {
                    drawWorldTex(sb, glowTex, n.x, n.y, rgba(12, 1, 10, 145 * n.alpha), 0, (sz * 1.5) / glowTex.Width, (sz * 1.5) / glowTex.Height);
                    drawWorldTex(sb, glowTex, n.x, n.y, addGlow(255, 28, 66, 0.55 * n.alpha), 0, (sz * 1.7) / glowTex.Width, (sz * 1.7) / glowTex.Height);
                }
                drawWorldTex(sb, tex, n.x, n.y, rgba(255, 255, 255, 255 * n.alpha),
                    state.age * 0.045 * (i % 2 === 0 ? 1 : -1) + n.pulse, sz / tex.Width, sz / tex.Height);
            }
        }

        // 4. Golden & Crimson Gate of Babylon Ripple Portals
        const goldPortal = fxTexture('GobPortal');
        for (let i = 0; i < state.portals.length; i++) {
            const pt = state.portals[i];
            const tex = pt.crimson ? crimPortal : goldPortal;
            if (!tex) continue;
            const open = Math.min(1, pt.age / 10) * Math.min(1, Math.max(0, (pt.life - pt.age) / 12));
            const sz = 46 * open;
            if (sz <= 2) continue;
            drawWorldTex(sb, tex, pt.x, pt.y, rgba(255, 255, 255, 240 * open), state.age * 0.06 * (i % 2 ? 1 : -1), sz / tex.Width, sz / tex.Height);
            // Weapon tip peeking out before launch!
            if (!pt.fired) {
                const wTex = fxTexture(pt.wDef.key);
                const peek = Math.min(1, pt.age / Math.max(1, pt.delay));
                if (wTex) {
                    drawWorldTex(sb, wTex, pt.x + Math.cos(pt.angle) * (6 * peek), pt.y + Math.sin(pt.angle) * (6 * peek),
                        rgba(255, 255, 255, 220 * peek), pt.angle, pt.wDef.scale * 0.85, pt.wDef.scale * 0.85);
                }
            }
        }

        // 5. Phase 2 Detonating Red Node Clusters linked by SaberLightning
        for (let i = 0; i < state.bombNodes.length; i++) {
            const bn = state.bombNodes[i];
            const frac = Math.min(1, bn.age / Math.max(1, bn.fuse));
            if (i > 0) {
                drawInGameLightningArc(sb, state.bombNodes[i - 1].x, state.bombNodes[i - 1].y, bn.x, bn.y, [255, 30, 70], [255, 232, 238], 0.62, 0.78, i * 19);
            }
            drawVortex(sb, bn.x, bn.y, 16 + frac * 24, [10, 1, 8], state.age * 0.08, 0.72, false);
            drawVortex(sb, bn.x, bn.y, 14 + frac * 24, [255, 30, 70], -state.age * 0.14, 0.68 + frac * 0.3, true);
            const tex = fxTexture(bn.key);
            if (tex) {
                const sz = 24 * (0.95 + frac * 0.55);
                drawWorldTex(sb, tex, bn.x, bn.y, Color.new(255, 255, 255, 255), state.age * (0.06 + frac * 0.12), sz / tex.Width, sz / tex.Height);
            }
        }

        // 6. Golden Enkidu Chains
        const linkTex = fxTexture('GobEnkiduLink');
        const rayTex = fxTexture('Ray');
        for (let i = 0; i < state.chains.length; i++) {
            const ch = state.chains[i];
            if (ch.age < ch.warn) {
                const blink = 0.35 + 0.55 * Math.abs(Math.sin(ch.age * 0.32));
                if (rayTex) {
                    drawWorldTex(sb, rayTex, ch.x0, ch.y0, addGlow(255, 214, 88, 0.62 * blink),
                        ch.angle, ch.len / rayTex.Width, 5 / Math.max(1, rayTex.Height), 0, 0.5);
                }
            } else if (linkTex) {
                const activeAge = ch.age - ch.warn;
                const snap = Math.min(1, activeAge / 5);
                const fade = activeAge > ch.active ? Math.max(0, 1 - (activeAge - ch.active) / Math.max(1, ch.fade)) : 1;
                const drawLen = ch.len * snap;
                const step = 18;
                const col = rgba(255, 232, 130, 245 * fade);
                for (let d = 0; d < drawLen; d += step) {
                    drawWorldTex(sb, linkTex, ch.x0 + Math.cos(ch.angle) * d, ch.y0 + Math.sin(ch.angle) * d,
                        col, ch.angle, 1.05, 1.05);
                }
            }
        }
    } catch (e) {
        if (!drawWarned) { drawWarned = true; tl.log('[Gilgamesh] bg draw error: ' + e); }
    }
}

// ---------------- World Pass 2 (On Top of Player via PlayerDrawLayers) ----------------
function drawGilWorldForeground(player) {
    const sb = Main.spriteBatch;
    if (!sb) return;
    try {
        const glowTex = fxTexture('Glow');
        const rayTex = fxTexture('Ray');
        const ringTex = fxTexture('Ring');
        const bodyTex = fxTexture('BeamBody');

        // 1. Randomized 8-Weapon Gate of Babylon Projectiles!
        for (let i = 0; i < state.weapons.length; i++) {
            const w = state.weapons[i];
            const tex = fxTexture(w.wDef.key);
            if (!tex) continue;
            const [r, g, b] = w.wDef.rgb;
            if (glowTex) {
                drawWorldTex(sb, glowTex, w.x, w.y, addGlow(r, g, b, 0.36), 0, 0.44, 0.44);
            }
            if (rayTex) {
                drawWorldTex(sb, rayTex, w.x - w.vx * 1.4, w.y - w.vy * 1.4, addGlow(r, g, b, 0.45),
                    w.angle + Math.PI, 44 / rayTex.Width, 6 / Math.max(1, rayTex.Height), 0, 0.5);
            }
            drawWorldTex(sb, tex, w.x, w.y, Color.new(255, 255, 255, 255), w.rot, w.wDef.scale, w.wDef.scale);
        }

        // 2. Phase 2 Value-Paired Ea Rupture Slash Crescents (AlphaBlend ink + VfxSlash + EaRuptureWave!)
        const slashTex = fxTexture('VfxSlash');
        const waveTex = fxTexture('EaRuptureWave');
        for (let i = 0; i < state.crescents.length; i++) {
            const c = state.crescents[i];
            const fade = Math.min(1, (c.life - c.age) / 18);
            if (slashTex) {
                drawWorldTex(sb, slashTex, c.x, c.y, rgba(12, 2, 10, 210 * fade), c.angle + Math.PI * 0.5, 0.58, 0.58);
                drawWorldTex(sb, slashTex, c.x, c.y, addGlow(255, 30, 68, 0.90 * fade), c.angle + Math.PI * 0.5, 0.52, 0.52);
            }
            if (waveTex) {
                drawWorldTex(sb, waveTex, c.x, c.y, rgba(255, 240, 244, 240 * fade), c.angle, 1.15, 1.15);
            }
        }

        // 3. Secondary Crimson Spatial Rifts
        for (let i = 0; i < state.rifts.length; i++) {
            const rf = state.rifts[i];
            if (rf.age < rf.warn) {
                const blink = 0.45 + 0.55 * Math.abs(Math.sin(rf.age * 0.34));
                if (rayTex) {
                    drawWorldTex(sb, rayTex, rf.x0, rf.y0, addGlow(255, 36, 72, 0.65 * blink),
                        rf.angle, rf.len / rayTex.Width, 5 / Math.max(1, rayTex.Height), 0, 0.5);
                }
            } else if (bodyTex) {
                const aAge = rf.age - rf.warn;
                const k = Math.min(1, aAge / 4) * (aAge > rf.active ? Math.max(0, 1 - (aAge - rf.active) / Math.max(1, rf.fade)) : 1);
                if (k > 0.02) {
                    drawWorldTex(sb, bodyTex, rf.x0, rf.y0, rgba(10, 2, 10, 215 * k), rf.angle, rf.len / bodyTex.Width, (rf.width * 1.55 * k) / bodyTex.Height, 0, 0.5);
                    drawWorldTex(sb, bodyTex, rf.x0, rf.y0, rgba(212, 14, 48, 228 * k), rf.angle, rf.len / bodyTex.Width, (rf.width * 1.05 * k) / bodyTex.Height, 0, 0.5);
                    drawWorldTex(sb, bodyTex, rf.x0, rf.y0, addGlow(255, 246, 250, 0.92 * k), rf.angle, rf.len / bodyTex.Width, (rf.width * 0.32 * k) / bodyTex.Height, 0, 0.5);
                }
            }
        }

        // 4. Sweeping Enuma Elish Beam!
        if (state.enumaBeam) {
            drawEnumaBeamWorld(sb, state.enumaBeam);
        }

        // 5. Real StickMod LightningStrikeFX Sky Thunderbolts (6 frames vertical!)
        const strikeTex = projTex('LightningStrikeFX');
        if (strikeTex && state.skyStrikes.length > 0) {
            const fw = strikeTex.Width, fh = Math.floor(strikeTex.Height / 6);
            for (let i = 0; i < state.skyStrikes.length; i++) {
                const st = state.skyStrikes[i];
                const f = Math.min(5, Math.floor((st.age / st.life) * 6));
                const fade = 1 - (st.age / st.life) * 0.45;
                const src = Rectangle.new(0, f * fh, fw, fh);
                const syScale = st.height / Math.max(1, fh);
                drawWorldTex(sb, strikeTex, st.x, st.yBot, addGlow(st.rgb[0], st.rgb[1], st.rgb[2], 0.92 * fade), 0, 1.35, syScale, 0.5, 1.0, src);
                drawWorldTex(sb, strikeTex, st.x, st.yBot, addGlow(255, 244, 248, 0.85 * fade), 0, 0.72, syScale, 0.5, 1.0, src);
            }
        }

        // 6. Real StickMod VortexArcFX Bursts (6 frames vertical!)
        const arcTex = projTex('VortexArcFX');
        if (arcTex && state.arcBursts.length > 0) {
            const fw = arcTex.Width, fh = Math.floor(arcTex.Height / 6);
            for (let i = 0; i < state.arcBursts.length; i++) {
                const ab = state.arcBursts[i];
                const f = Math.min(5, Math.floor((ab.age / ab.life) * 6));
                const fade = 1 - (ab.age / ab.life) * 0.35;
                const src = Rectangle.new(0, f * fh, fw, fh);
                const sc = ab.size / Math.max(1, fw);
                drawWorldTex(sb, arcTex, ab.x, ab.y, addGlow(ab.rgb[0], ab.rgb[1], ab.rgb[2], 0.92 * fade), ab.rot, sc, sc, 0.5, 0.5, src);
            }
        }

        // 7. 4x4 Flipbook Smoke & Explosion Sheets (effekseer-vfx painted sheets!)
        for (let i = 0; i < state.flipbooks.length; i++) {
            const fb = state.flipbooks[i];
            const tex = fxTexture(fb.key);
            if (!tex) continue;
            const frame = Math.min(15, Math.floor((fb.age / fb.life) * 16));
            const cw = Math.floor(tex.Width / 4), ch = Math.floor(tex.Height / 4);
            const src = Rectangle.new((frame % 4) * cw, Math.floor(frame / 4) * ch, cw, ch);
            const t = fb.age / fb.life;
            const fade = t < 0.15 ? (t / 0.15) : Math.max(0, 1 - (t - 0.15) / 0.85);
            const sc = (fb.size * (0.78 + t * 0.45)) / Math.max(1, cw);
            const col = fb.additive ? addGlow(fb.rgb[0], fb.rgb[1], fb.rgb[2], 0.92 * fade) : rgba(fb.rgb[0], fb.rgb[1], fb.rgb[2], 215 * fade);
            drawWorldTex(sb, tex, fb.x, fb.y, col, fb.rot, sc, sc, 0.5, 0.5, src);
        }

        // 8. Inward EaseInCubic Chant Gathering Streaks
        if (rayTex && state.inwardStreaks.length > 0) {
            for (let i = 0; i < state.inwardStreaks.length; i++) {
                const s = state.inwardStreaks[i];
                const t = s.age / Math.max(1, s.life);
                const ease = t * t * t;
                const r = s.r0 + (s.r1 - s.r0) * ease;
                const x = s.tx + Math.cos(s.a) * r;
                const y = s.ty + Math.sin(s.a) * r;
                const alpha = Math.sin(t * Math.PI);
                drawWorldTex(sb, rayTex, x, y, addGlow(s.rgb[0], s.rgb[1], s.rgb[2], 0.85 * alpha),
                    s.a + Math.PI, s.len / rayTex.Width, (6 * s.w) / Math.max(1, rayTex.Height), 0, 0.5);
            }
        }

        // 9. Value-Paired VfxImpact Starbursts + Ink-Rimmed Expanding Rings + 40:1 Anime Slice Lines!
        const impTex = fxTexture('VfxImpact');
        if (impTex && state.impacts.length > 0) {
            for (let i = 0; i < state.impacts.length; i++) {
                const im = state.impacts[i];
                const t = im.age / Math.max(1, im.life);
                const sc = (im.size * (0.45 + 0.85 * Math.pow(t, 0.35))) / Math.max(1, impTex.Width);
                const fade = 1 - t;
                if (im.darkBacking) drawWorldTex(sb, impTex, im.x, im.y, rgba(12, 2, 10, 195 * fade), im.rot, sc * 1.12, sc * 1.12);
                drawWorldTex(sb, impTex, im.x, im.y, addGlow(im.rgb[0], im.rgb[1], im.rgb[2], 0.94 * fade), im.rot, sc, sc);
                drawWorldTex(sb, impTex, im.x, im.y, addGlow(255, 250, 252, 0.85 * fade), im.rot + 0.2, sc * 0.55, sc * 0.55);
            }
        }
        if (ringTex && state.rings.length > 0) {
            for (let i = 0; i < state.rings.length; i++) {
                const rg = state.rings[i];
                const t = rg.age / Math.max(1, rg.life);
                const rad = rg.r0 + (rg.r1 - rg.r0) * (1 - Math.pow(1 - t, 3));
                const fade = 1 - t;
                const sc = (rad * 2) / Math.max(1, ringTex.Width);
                drawWorldTex(sb, ringTex, rg.x, rg.y, rgba(12, 2, 10, 180 * fade), 0, sc * 1.05, sc * 1.05);
                drawWorldTex(sb, ringTex, rg.x, rg.y, addGlow(rg.rgb[0], rg.rgb[1], rg.rgb[2], 0.88 * fade), 0, sc, sc);
            }
        }
        if (rayTex && state.sliceLines.length > 0) {
            for (let i = 0; i < state.sliceLines.length; i++) {
                const sl = state.sliceLines[i];
                const t = sl.age / Math.max(1, sl.life);
                const fade = 1 - t;
                const w = sl.width * (1 - t * 0.65);
                drawWorldTex(sb, rayTex, sl.x, sl.y, rgba(10, 1, 10, 220 * fade), sl.angle, sl.len / rayTex.Width, (w * 2.1) / Math.max(1, rayTex.Height));
                drawWorldTex(sb, rayTex, sl.x, sl.y, addGlow(sl.rgb[0], sl.rgb[1], sl.rgb[2], 0.96 * fade), sl.angle, sl.len / rayTex.Width, (w * 1.25) / Math.max(1, rayTex.Height));
                drawWorldTex(sb, rayTex, sl.x, sl.y, addGlow(255, 252, 255, 0.98 * fade), sl.angle, sl.len / rayTex.Width, (w * 0.45) / Math.max(1, rayTex.Height));
            }
        }

        // 10. Crisp Glowing Sparks
        if (glowTex && state.sparks.length > 0) {
            for (let i = 0; i < state.sparks.length; i++) {
                const sp = state.sparks[i];
                const k = 1 - sp.age / Math.max(1, sp.life);
                const sc = sp.size * (0.45 + 0.55 * k);
                drawWorldTex(sb, glowTex, sp.x, sp.y, addGlow(sp.rgb[0], sp.rgb[1], sp.rgb[2], 0.9 * k), 0, sc * 0.45, sc * 0.45);
            }
        }

        // 11. Crisp Player Hitbox Indicator during 30% HP Enuma Elish Survival!
        const p = player || Main.LocalPlayer;
        const hbTex = fxTexture('ReimuHitboxDot');
        if (state.active && (state.stage === 'enuma_chant' || state.stage === 'enuma') && p && p.active && !p.dead && hbTex) {
            drawWorldTex(sb, hbTex, p.Center.X, p.Center.Y, rgba(255, 232, 130, 235), state.age * 0.08, 1.05, 1.05);
        }
    } catch (e) {
        if (!drawWarned) { drawWarned = true; tl.log('[Gilgamesh] fg draw error: ' + e); }
    }
}

function hasAnyGilVisuals() {
    return state.active || state.flipbooks.length > 0 || state.impacts.length > 0
        || state.sliceLines.length > 0 || state.rings.length > 0 || state.sparks.length > 0
        || state.cracks.length > 0 || state.skyStrikes.length > 0 || state.arcBursts.length > 0;
}

export function InitGilgameshEngine() {
    if (installed) return;
    installed = true;

    // 1. Background world pass via shared NPCHooks DrawNPCs(false)
    NPCHooks.registerPostDrawOverTiles(() => {
        if (hasAnyGilVisuals()) {
            drawGilWorldBackground();
            const curTick = Number(Main.GameUpdateCount) || 0;
            if (curTick - lastPlayerPassTick > 3) {
                drawGilWorldForeground(Main.LocalPlayer);
            }
        }
    });

    // 2. Foreground world pass RIGHT ON TOP of the player via shared PlayerDrawLayers!
    registerPlayerDrawLayer((info) => {
        if (!hasAnyGilVisuals()) return;
        try {
            const p = info.drawPlayer;
            if (!p || !p.active || p.dead || p.whoAmI !== Main.myPlayer || Number(info.shadow) > 0.01) return;
            const pos = info.Position;
            if (!pos || Math.hypot(Number(pos.X) - p.position.X, Number(pos.Y) - p.position.Y) > 120) return;
            lastPlayerPassTick = Number(Main.GameUpdateCount) || 0;
            drawGilWorldForeground(p);
        } catch (e) {
            if (!drawWarned) { drawWarned = true; tl.log('[Gilgamesh] player-layer draw error: ' + e); }
        }
    });
}

// ---------------- /gilgamesh Debug Chat Command & Cleanup System ----------------
function handleGilChat(player, rawText) {
    const text = String(rawText || '').trim();
    if (!text) return false;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    if (cmd !== '/tyrant' && cmd !== '!tyrant' && cmd !== '/gilgamesh' && cmd !== '!gilgamesh' && cmd !== '/gil' && cmd !== '!gil') return false;

    const sub = (parts[1] || 'spawn').toLowerCase();
    const p = player || Main.LocalPlayer;

    if (sub === 'clear') {
        clearGilCombat();
        gilChat('[Tyrant King] Cleared active Vault of Relics & World Sunder projectiles.', 255, 212, 110);
        return true;
    }
    if (sub === 'enuma' || sub === 'sunder') {
        const gType = ModNPC.getTypeByName('GilgameshBoss');
        if (gType) {
            for (let i = 0; i < Main.maxNPCs; i++) {
                const n = Main.npc[i];
                if (n && n.active && n.type === gType) {
                    n.life = Math.max(1, Math.floor(n.lifeMax * 0.30));
                    gilChat('[Tyrant King] Forced boss HP to 30% - World Sunder Chant begins!', 255, 76, 98);
                    return true;
                }
            }
        }
        gilChat('[Tyrant King] No active Tyrant King found. Run /tyrant first!', 255, 165, 130);
        return true;
    }
    if (sub === 'help') {
        gilChat('[Tyrant King] Commands: /tyrant (summon) | /tyrant sunder (trigger 30% World Sunder) | /tyrant clear', 255, 212, 110);
        return true;
    }

    const gType = ModNPC.getTypeByName('GilgameshBoss');
    if (!gType || !p || !p.active) return true;
    if (Terraria.NPC.AnyNPCs(gType)) {
        gilChat('[Tyrant King] The Tyrant King is already on the field!', 255, 175, 110);
        return true;
    }
    try {
        Terraria.NPC[NEW_NPC](
            Terraria.NPC.GetBossSpawnSource(p.whoAmI),
            Math.round(p.Center.X + (p.direction >= 0 ? 220 : -220)),
            Math.round(p.Center.Y - 150),
            gType, 0, 0, 0, 0, 0, p.whoAmI
        );
        gilChat('[Tyrant King] The Tyrant King, Sovereign of Vaults descends!', 255, 212, 92);
    } catch (e) {
        tl.log('[Tyrant King] spawn failed: ' + e);
    }
    return true;
}

export class GilgameshSystem extends ModSystem {
    PostUpdateTime() {
        try { tickGilEffects(); } catch (_) { }
    }
    SendMessage(player, message) {
        try {
            if (handleGilChat(player, message)) return false;
        } catch (e) {
            tl.log('[Gilgamesh] chat command error: ' + e);
        }
        return true;
    }
    OnWorldUnload() { endGilSession(false); }
    PreSaveAndQuit() { endGilSession(false); }
}
