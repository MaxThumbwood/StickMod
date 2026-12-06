import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { GlobalNPC } from './../../TL/GlobalNPC.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { StickState, strikeNPC } from './../Sticks/StickProjectile.js';
import { monkeyMode, monkeyElement, monkeyHeld, monkeySay } from './MonkeyMode.js';
import { fxTexture, drawFX, drawGlow, drawFlare, glow, spawnFlash } from './../Sticks/StickFX.js';
import { dust, sound, buff, light, npcsNear, strikeCircle, strikeLine } from './../Sticks/StickKit.js';

const { Main } = Terraria;
const { Vector2, Color, TileData } = Modules;
const { SoundID, DustID, BuffID } = Terraria.ID;

// Per-player and per-projectile state maps
const wind = new Map();        // player -> wind barrier end tick
const windCharge = new Map();  // player -> accumulated twirl charge (0..MAX_WIND_CHARGE)
const flying = new Map();      // player -> boolean (Golden Somersault Cloud active)
const grace = new Map();       // player -> fall damage immunity grace tick
const frozen = new Map();      // npcIndex -> { type, until }
const boltMeta = new Map();    // projIndex -> extra parameters for anticipation / cyclone / spikes / lightning

const MAX_WIND_CHARGE = 90;    // 1.5s of twirling reaches 100% tempest charge
const KIND_WATER_DRILL = 0;
const KIND_WIND_SLASH = 1;
const KIND_ICE_LANCE = 2;
const KIND_NIMBUS_GUST = 3;
const KIND_WIND_CYCLONE = 10;
const KIND_ICE_SPIKE = 20;
const KIND_THUNDER_STRIKE = 30;

const time = () => Number(Main.GameUpdateCount) || 0;

function bossPart(n) {
    if (!n) return false;
    if (n.boss) return true;
    try {
        const i = n.realLife;
        if (i >= 0 && i < Main.maxNPCs && Main.npc[i] && Main.npc[i].active && Main.npc[i].boss) return true;
    } catch (_) { }
    return false;
}

export function freezeMonkeyTarget(n, ticks = 120) {
    if (Main.netMode !== 0 || !n || !n.active || n.friendly || n.life <= 0 || bossPart(n)) return false;
    frozen.set(n.whoAmI, { type: n.type, until: time() + ticks });
    return true;
}

export class MonkeyFreezeGlobal extends GlobalNPC {
    OnSpawn(n) { frozen.delete(n.whoAmI); }
    PreAI(n) {
        const f = frozen.get(n.whoAmI);
        if (!f) return true;
        if (!n.active || n.life <= 0 || n.type !== f.type || bossPart(n) || time() >= f.until) {
            frozen.delete(n.whoAmI);
            return true;
        }
        try { n.velocity = Vector2.new(0, 0); } catch (_) { }
        if (time() % 10 === 0) {
            try { dust(n.Center.X + (Math.random() - 0.5) * n.width, n.Center.Y + (Math.random() - 0.5) * n.height, DustID.IceTorch, 0, -0.4, 0.9, true); } catch (_) { }
        }
        return false;
    }
}

const waterCache = new Map(); // whoAmI -> { tick, cx, cy, res }

/** Finds nearby water tiles within `range` tiles (default 25 = 400px). Uses expanding rings + short cache. */
export function nearbyWater(p, range = 25) {
    const c = p.Center, cx = Math.floor(c.X / 16), cy = Math.floor(c.Y / 16);
    const id = p.whoAmI, t = time();
    const cached = waterCache.get(id);
    if (cached && t - cached.tick < 12 && Math.abs(cached.cx - cx) <= 2 && Math.abs(cached.cy - cy) <= 2) {
        return cached.res;
    }
    const maxX = Main.maxTilesX - 1, maxY = Main.maxTilesY - 1;
    const maxR2 = range * range;
    const probe = new TileData(0, 0);
    let best = null, bd = Infinity;

    const checkTile = (x, y, d) => {
        if (d > maxR2 || d >= bd || x < 1 || y < 1 || x >= maxX || y >= maxY) return;
        try {
            probe.Initialize(x, y);
            if (probe.liquid < 32) return;
            const raw = probe.tile;
            if (!raw || raw['byte liquidType()']() !== 0) return;
            best = { X: x * 16 + 8, Y: y * 16 + 8 };
            bd = d;
        } catch (_) { }
    };

    checkTile(cx, cy, 0);
    for (let r = 1; r <= range && r * r < bd; r++) {
        for (let dx = -r; dx <= r; dx++) {
            const d2 = dx * dx + r * r;
            checkTile(cx + dx, cy - r, d2);
            checkTile(cx + dx, cy + r, d2);
        }
        for (let dy = -r + 1; dy <= r - 1; dy++) {
            const d2 = r * r + dy * dy;
            checkTile(cx - r, cy + dy, d2);
            checkTile(cx + r, cy + dy, d2);
        }
    }
    waterCache.set(id, { tick: t, cx, cy, res: best });
    return best;
}

/** Called each tick while the player twirls (`StickState.Spin`) with Monkey King Staff. */
export function tickMonkeyElementSpin(stick, proj, p, ticks) {
    if (Main.netMode !== 0 || monkeyMode() !== 2) return;
    const el = monkeyElement(), c = p.Center, id = p.whoAmI, t = time();

    if (el === 0) {
        // Water Twirl: pulls mist droplets from nearby water or air into a swirling ring around the staff
        if (ticks % 3 === 0) {
            const w = nearbyWater(p, 25);
            const ang = ticks * 0.28;
            const rx = c.X + Math.cos(ang) * 44, ry = c.Y + Math.sin(ang) * 44;
            const sx = w ? w.X + (Math.random() - 0.5) * 24 : rx + Math.cos(ang) * 26;
            const sy = w ? w.Y : ry + Math.sin(ang) * 26;
            dust(sx, sy, 172, (rx - sx) * 0.14, (ry - sy) * 0.14, 1.15, true);
        }
    } else if (el === 1) {
        // Wind Twirl: charges the Gale Cyclone (0..MAX_WIND_CHARGE) and refreshes Wind Barrier
        const prev = windCharge.get(id) || 0;
        const cur = Math.min(MAX_WIND_CHARGE, prev + 1);
        windCharge.set(id, cur);
        wind.set(id, Math.max(wind.get(id) || 0, t + 180));

        const frac = cur / MAX_WIND_CHARGE;
        if (ticks % 2 === 0) {
            const ang = ticks * 0.35;
            const r = 72 - frac * 24;
            const sx = c.X + Math.cos(ang) * r, sy = c.Y + Math.sin(ang) * r * 0.75;
            dust(sx, sy, DustID.Cloud, -Math.cos(ang) * (2.5 + frac * 3), -Math.sin(ang) * (2.0 + frac * 2.5), 0.9 + frac * 0.5, true);
        }
        if (prev < 45 && cur >= 45) {
            monkeySay(p, 'Gale charged!');
            sound(SoundID.Item43, c.X, c.Y, 0.7, 0.25, 0);
        } else if (prev < MAX_WIND_CHARGE && cur >= MAX_WIND_CHARGE) {
            monkeySay(p, 'Tempest Cyclone MAX!');
            sound(SoundID.Item82, c.X, c.Y, 0.9, 0.4, 0);
            spawnFlash(proj, c.X, c.Y, 56, 12, 24);
        }
    } else if (el === 2) {
        // Ice Twirl: chilling blizzard aura around the player that frostburns & slows nearby foes
        if (ticks % 3 === 0) {
            const ang = ticks * 0.24 + (Math.random() - 0.5) * 0.5;
            const r = 36 + Math.random() * 64;
            dust(c.X + Math.cos(ang) * r, c.Y + Math.sin(ang) * r, DustID.IceTorch, -Math.sin(ang) * 2.4, Math.cos(ang) * 2.4, 1.1, true);
        }
        if (ticks % 15 === 0) {
            const foes = npcsNear(c.X, c.Y, 115);
            for (let i = 0; i < foes.length; i++) {
                const n = foes[i];
                buff(n, BuffID.Frostburn, 120);
                if (!bossPart(n)) {
                    try { n.velocity = Vector2.new(n.velocity.X * 0.65, n.velocity.Y * 0.65); } catch (_) { }
                }
            }
        }
    } else if (el === 3) {
        // Cloud Twirl: builds golden storm static around the staff
        if (ticks % 3 === 0) {
            const ang = ticks * 0.32;
            const tip = stick.tipPos(proj, 0.45);
            dust(tip.X, tip.Y, 159, Math.cos(ang) * 1.8, Math.sin(ang) * 1.8, 1.1, true);
            dust(c.X + Math.cos(ang) * 36, c.Y + Math.sin(ang) * 24, DustID.Cloud, 0, -0.5, 0.95, true);
        }
    }
}

/** Casts the active Element ability on Wide Swing or Heavy Swing. */
export function castMonkeyElement(stick, proj, p, state) {
    if (Main.netMode !== 0 || monkeyMode() !== 2) return;
    const element = monkeyElement(), t = time(), id = p.whoAmI;
    const isHeavy = state === StickState.HeavySwing;
    const target = stick.targetOf(proj, p, 860);
    const tip = stick.tipPos(proj, 0.5);
    const c = p.Center;

    // ---------------- 0: WATER (Spinning Triangular Water Drills with Particle Anticipation) ----------------
    if (element === 0) {
        const water = nearbyWater(p, 25);
        const fromWater = !!water;
        const count = isHeavy ? (fromWater ? 5 : 3) : (fromWater ? 3 : 1);
        const baseOrigin = fromWater ? { X: water.X, Y: water.Y - 12 } : { X: tip.X, Y: tip.Y };
        const dmgMult = isHeavy ? 0.46 : (fromWater ? 0.38 : 0.48);
        const damage = stick.shareDamage(proj, state, dmgMult);
        const half = Math.floor(count / 2);

        sound(SoundID.Item21, baseOrigin.X, baseOrigin.Y, 0.75, -0.25, 0.05);

        for (let k = -half; k <= half; k++) {
            if (count === 1 && k !== 0) continue;
            const ox = baseOrigin.X + k * 20;
            const oy = baseOrigin.Y - Math.abs(k) * 6;
            const gatherTicks = 15 + (k + half) * 4;
            const spread = k * 0.075;
            const aim = Math.atan2(target.Y - oy, target.X - ox) + spread;
            // Start with tiny hover velocity in aim direction so rotation is initialized cleanly during anticipation
            const pid = stick.shoot(proj, 'MonkeyElementBolt', ox, oy, Math.cos(aim) * 0.2, Math.sin(aim) * 0.2,
                damage, isHeavy ? 4.5 : 3.2, gatherTicks, KIND_WATER_DRILL, spread);
            if (pid >= 0) {
                boltMeta.set(pid, {
                    kind: KIND_WATER_DRILL,
                    born: t,
                    gatherTicks,
                    fromWater,
                    srcX: fromWater ? water.X + k * 12 : ox,
                    srcY: fromWater ? water.Y + 4 : oy,
                    anchorX: ox,
                    anchorY: oy,
                    targetX: target.X,
                    targetY: target.Y,
                    targetNpc: target.npc ? target.npc.whoAmI : -1,
                    spread,
                    heavy: isHeavy,
                });
            }
        }
        return;
    }

    // ---------------- 1: WIND (Wide: Crescent Gale Slash + Barrier | Heavy: Charged Gale Cyclone) ----------------
    if (element === 1) {
        wind.set(id, Math.max(wind.get(id) || 0, t + 480)); // 8s active wind barrier on any wind cast
        const aim = Math.atan2(target.Y - tip.Y, target.X - tip.X);

        if (!isHeavy) {
            const damage = stick.shareDamage(proj, state, 0.55);
            sound(SoundID.Item71, tip.X, tip.Y, 0.85, 0.3, 0.05);
            const pid = stick.shoot(proj, 'MonkeyElementBolt', tip.X, tip.Y, Math.cos(aim) * 19, Math.sin(aim) * 19,
                damage, 5.5, 0, KIND_WIND_SLASH, 0);
            if (pid >= 0) boltMeta.set(pid, { kind: KIND_WIND_SLASH, born: t });
            return;
        }

        // Heavy Swing: unleash Charged Gale Cyclone scaling with Twirl charge!
        const rawCharge = windCharge.get(id) || 0;
        windCharge.set(id, 0);
        const chargeFrac = Math.max(0.25, Math.min(1, rawCharge / MAX_WIND_CHARGE));
        const damage = stick.shareDamage(proj, state, 0.38 * (1 + chargeFrac * 0.85));
        const speed = 8.5 + chargeFrac * 4.5;
        sound(SoundID.Item82, c.X, c.Y, 0.95, -0.15 + chargeFrac * 0.3, 0);
        const pid = stick.shoot(proj, 'MonkeyElementBolt', tip.X, tip.Y, Math.cos(aim) * speed, Math.sin(aim) * speed,
            damage, 6.5, chargeFrac, KIND_WIND_CYCLONE, 0);
        if (pid >= 0) {
            boltMeta.set(pid, {
                kind: KIND_WIND_CYCLONE,
                born: t,
                chargeFrac,
                scale: 0.95 + chargeFrac * 1.15,
                duration: 75 + Math.round(chargeFrac * 75),
                hits: new Map(),
            });
        }
        return;
    }

    // ---------------- 2: ICE (Wide: 3 Shattering Frost Lances | Heavy: 5-Spike Glacial Eruption) ----------------
    if (element === 2) {
        const aim = Math.atan2(target.Y - tip.Y, target.X - tip.X);
        if (!isHeavy) {
            const damage = stick.shareDamage(proj, state, 0.44);
            sound(SoundID.Item28, tip.X, tip.Y, 0.85, 0.15, 0.05);
            for (let k = -1; k <= 1; k++) {
                const a = aim + k * 0.11;
                const delay = 6 + (k + 1) * 2;
                const pid = stick.shoot(proj, 'MonkeyElementBolt', tip.X, tip.Y, Math.cos(a) * 0.2, Math.sin(a) * 0.2,
                    damage, 3.5, delay, KIND_ICE_LANCE, a);
                if (pid >= 0) {
                    boltMeta.set(pid, {
                        kind: KIND_ICE_LANCE,
                        born: t,
                        delay,
                        aim: a,
                        anchorX: tip.X - Math.sin(aim) * k * 12,
                        anchorY: tip.Y + Math.cos(aim) * k * 12,
                    });
                }
            }
            return;
        }

        // Heavy Swing: 5 progressive Glacial Ice Spikes erupting in a line toward the target
        const damage = stick.shareDamage(proj, state, 0.48);
        sound(SoundID.Item27, tip.X, tip.Y, 0.95, -0.25, 0.05);
        const dirX = Math.cos(aim), dirY = Math.sin(aim);
        for (let k = 0; k < 5; k++) {
            const dist = 42 + k * 38;
            const sx = c.X + dirX * dist, sy = c.Y + dirY * dist;
            const delay = k * 4;
            const pid = stick.shoot(proj, 'MonkeyElementBolt', sx, sy, 0, 0,
                damage, 5.0, delay, KIND_ICE_SPIKE, aim - Math.PI / 2);
            if (pid >= 0) {
                boltMeta.set(pid, {
                    kind: KIND_ICE_SPIKE,
                    born: t,
                    delay,
                    tier: k,
                    scale: 0.85 + k * 0.14,
                    rot: -Math.PI / 2 + (dirX >= 0 ? 0.18 : -0.18) * (1 - k * 0.12),
                    hits: new Set(),
                });
            }
        }
        return;
    }

    // ---------------- 3: CLOUD (Golden Somersault Cloud Ride + Wide: Nimbus Gust | Heavy: Thundercloud Lightning) ----------------
    if (element === 3) {
        // Mounting / dismounting Golden Somersault Cloud:
        // Holding Down during Wide Swing dismounts; otherwise Cloud casts automatically mount/refresh your Somersault Cloud!
        if (!isHeavy && p.controlDown && flying.get(id)) {
            flying.delete(id);
            grace.set(id, t + 150);
            monkeySay(p, 'Somersault Cloud off');
        } else if (!flying.get(id)) {
            flying.set(id, true);
            monkeySay(p, 'Somersault Cloud!');
        }

        const aim = Math.atan2(target.Y - tip.Y, target.X - tip.X);
        if (!isHeavy) {
            const damage = stick.shareDamage(proj, state, 0.52);
            sound(SoundID.Item66, tip.X, tip.Y, 0.8, 0.1, 0.05);
            const pid = stick.shoot(proj, 'MonkeyElementBolt', tip.X, tip.Y, Math.cos(aim) * 15, Math.sin(aim) * 15,
                damage, 7.2, 0, KIND_NIMBUS_GUST, 0);
            if (pid >= 0) boltMeta.set(pid, { kind: KIND_NIMBUS_GUST, born: t, hits: new Map() });
            return;
        }

        // Heavy Swing: Somersault Thundercloud Lightning Strike above the target!
        const damage = stick.shareDamage(proj, state, 0.88);
        const cloudX = target.X, cloudY = target.Y - 125;
        sound(SoundID.Item122, cloudX, cloudY, 0.95, -0.1, 0.05);
        const pid = stick.shoot(proj, 'MonkeyElementBolt', cloudX, cloudY, 0, 0,
            damage, 6.5, 0, KIND_THUNDER_STRIKE, target.Y);
        if (pid >= 0) {
            boltMeta.set(pid, {
                kind: KIND_THUNDER_STRIKE,
                born: t,
                strikeY: target.Y + 18,
                bolts: buildLightningJags(cloudX, cloudY + 16, target.X, target.Y + 18),
                struck: false,
                hits: new Set(),
            });
        }
    }
}

function buildLightningJags(x0, y0, x1, y1) {
    const pts = [{ X: x0, Y: y0 }];
    const segs = 7;
    for (let i = 1; i < segs; i++) {
        const f = i / segs;
        const jx = (Math.random() - 0.5) * 28;
        pts.push({ X: x0 + (x1 - x0) * f + jx, Y: y0 + (y1 - y0) * f });
    }
    pts.push({ X: x1, Y: y1 });
    return pts;
}

/** Draws the Golden Somersault Cloud under the player's feet and Wind/Ice element auras during player render. */
export function drawMonkeyElementPlayerFX(p) {
    if (!p || !p.active || p.dead || p.whoAmI !== Main.myPlayer || Main.netMode !== 0) return;
    const id = p.whoAmI, t = time(), c = p.Center;

    // 1. Golden Somersault Cloud (Jindouyun) cushion beneath player's feet
    if (flying.get(id)) {
        const cloudTex = fxTexture('StormCloud') || fxTexture('Glow');
        const bob = Math.sin(t * 0.1) * 2.5;
        const cx = c.X, cy = p.position.Y + p.height + 3 + bob;
        drawGlow(cx, cy, 34, glow(255, 200, 75, 0.42));
        if (cloudTex) {
            const ox = cloudTex.Width / 2, oy = cloudTex.Height / 2;
            // Trailing golden cloud puffs
            const vx = Number(p.velocity?.X) || 0;
            for (let k = 2; k >= 1; k--) {
                const tx = cx - vx * k * 2.8 + Math.sin(t * 0.15 + k) * 4;
                const ty = cy + k * 1.5;
                drawFX(cloudTex, tx, ty, Color.new(245, 185, 65, 150 - k * 35), 0, ox, oy, 2.2 - k * 0.35, 1.8 - k * 0.25);
            }
            // Main layered golden-cream Somersault Cloud cushion
            drawFX(cloudTex, cx - 10, cy + 1, Color.new(240, 175, 55, 235), -0.06, ox, oy, 2.1, 1.95);
            drawFX(cloudTex, cx + 10, cy + 1, Color.new(240, 175, 55, 235), 0.06, ox, oy, 2.1, 1.95);
            drawFX(cloudTex, cx, cy - 1, Color.new(255, 230, 135, 250), 0, ox, oy, 2.45, 2.1);
            drawFX(cloudTex, cx, cy - 2, glow(255, 245, 180, 0.55), 0, ox, oy, 2.0, 1.6);
        }
    }

    // 2. Active Wind Barrier & Twirl Wind Charge Vortex
    const charge = windCharge.get(id) || 0;
    const hasBarrier = (wind.get(id) || 0) > t;
    if (hasBarrier || charge > 0) {
        const swirl = fxTexture('Swirl'), ring = fxTexture('Ring');
        const frac = charge / MAX_WIND_CHARGE;
        if (swirl) {
            const sScale = 0.82 + frac * 0.65;
            drawFX(swirl, c.X, c.Y, glow(150, 255, 210, 0.24 + frac * 0.38), t * (0.09 + frac * 0.14), swirl.Width / 2, swirl.Height / 2, sScale, sScale * 0.72);
        }
        if (ring && charge > 6) {
            const rScale = (56 + frac * 28) / ring.Width;
            drawFX(ring, c.X, c.Y, glow(185, 255, 225, 0.35 * frac), -t * 0.12, ring.Width / 2, ring.Height / 2, rScale, rScale * 0.65);
        }
    }
}

export class MonkeyElementPlayer extends ModPlayer {
    UpdateDead(p) {
        if (p.whoAmI === Main.myPlayer) {
            wind.delete(p.whoAmI); windCharge.delete(p.whoAmI);
            flying.delete(p.whoAmI); grace.delete(p.whoAmI);
        }
    }
    UpdateEquips(p) {
        if (p.whoAmI !== Main.myPlayer || Main.netMode !== 0) return;
        const id = p.whoAmI, t = time();
        if (p.dead || !p.active) {
            wind.delete(id); windCharge.delete(id); flying.delete(id); grace.delete(id);
            return;
        }
        if ((wind.get(id) || 0) > t) {
            p.endurance += 0.12;
            p.moveSpeed += 0.14;
        } else {
            wind.delete(id);
        }
        // Decay unspent wind twirl charge smoothly when no longer twirling
        const wc = windCharge.get(id) || 0;
        if (wc > 0 && (!p.channel || !monkeyHeld(p) || monkeyMode() !== 2 || monkeyElement() !== 1)) {
            if (wc <= 2) windCharge.delete(id);
            else windCharge.set(id, wc - 2);
        }
        if (flying.get(id) && (!monkeyHeld(p) || monkeyMode() !== 2 || monkeyElement() !== 3)) {
            flying.delete(id);
            grace.set(id, t + 150);
        }
        if (flying.get(id) || (grace.get(id) || 0) > t) {
            p.noFallDmg = true;
            try { p.fallStart = Math.floor(p.position.Y / 16); p.fallStart2 = p.fallStart; } catch (_) { }
        }
    }
    PostUpdate(p) {
        const id = p.whoAmI;
        if (id !== Main.myPlayer || p.dead || Main.gamePaused || Main.gameInactive) return;
        const t = time(), c = p.Center;
        try {
            if ((wind.get(id) || 0) > t && t % 6 === 0) {
                for (let i = 0; i < 3; i++) {
                    const a = t * 0.06 + (i * Math.PI * 2) / 3;
                    dust(c.X + Math.cos(a) * 34, c.Y + Math.sin(a) * 38, DustID.Cloud, -Math.sin(a) * 1.4, Math.cos(a) * 1.4, 0.82, true);
                }
            }
            // Auto-mount Golden Somersault Cloud when pressing Jump in the air while in Cloud Element mode
            if (monkeyHeld(p) && monkeyMode() === 2 && monkeyElement() === 3 && !flying.get(id)) {
                if (p.controlJump && p.releaseJump && Math.abs(Number(p.velocity?.Y) || 0) > 0.5) {
                    flying.set(id, true);
                    monkeySay(p, 'Somersault Cloud!');
                }
            }
            if (flying.get(id)) {
                if (t % 4 === 0) {
                    const footY = p.position.Y + p.height + 2;
                    dust(c.X + (Math.random() - 0.5) * 26, footY, DustID.Cloud, -p.velocity.X * 0.25, 0.2, 0.95, true);
                    if (t % 8 === 0) dust(c.X + (Math.random() - 0.5) * 22, footY, 159, -p.velocity.X * 0.2, 0.1, 0.9, true);
                }
                light(c.X, p.position.Y + p.height, 0.45, 0.34, 0.1);
            }
        } catch (_) { }

        if (!flying.get(id)) return;
        try {
            const up = p.controlUp || p.controlJump, down = p.controlDown;
            const left = p.controlLeft, right = p.controlRight;
            let vx = Number(p.velocity.X) || 0;
            if (left && !right) vx = Math.max(-7.8, vx - 0.42);
            else if (right && !left) vx = Math.min(7.8, vx + 0.42);
            else vx *= 0.92;
            const hoverBob = Math.sin(t * 0.1) * 0.35;
            const vy = up ? -6.4 : (down ? 6.4 : hoverBob);
            p.velocity = Vector2.new(vx, vy);
            p.fallStart = Math.floor(p.position.Y / 16);
        } catch (_) { }
    }
}

export class MonkeyElementSystem extends ModSystem {
    OnWorldUnload() {
        wind.clear(); windCharge.clear(); flying.clear(); grace.clear(); frozen.clear(); boltMeta.clear(); waterCache.clear();
    }
    PreSaveAndQuit() { this.OnWorldUnload(); }
}

/** Multi-purpose elemental projectile for Water Drills, Gale Slash, Gale Cyclone, Frost Lances, Glacial Spikes, Nimbus Gust, and Thundercloud Lightning. */
export class MonkeyElementBolt extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Stick/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 22;
        p.friendly = true;
        p.melee = true;
        p.penetrate = 3;
        p.timeLeft = 140;
        p.tileCollide = false;
        p.ignoreWater = true;
        p.aiStyle = 0;
        p.usesLocalNPCImmunity = true;
        p.localNPCHitCooldown = 14;
    }

    OnHitNPC(p, n) {
        try {
            const kind = Math.round(p.ai.get_Item(1));
            const owner = Main.player[p.owner];
            if (kind === KIND_WATER_DRILL) {
                buff(n, BuffID.Wet, 240);
                for (let i = 0; i < 7; i++) {
                    const a = p.rotation + (Math.random() - 0.5) * 1.1;
                    dust(n.Center.X, n.Center.Y, 172, Math.cos(a) * 4.5, Math.sin(a) * 4.5, 1.2, true);
                }
            } else if (kind === KIND_ICE_LANCE || kind === KIND_ICE_SPIKE) {
                buff(n, BuffID.Frostburn, 240);
                freezeMonkeyTarget(n, kind === KIND_ICE_SPIKE ? 150 : 120);
                // Shatter bonus damage against bosses that cannot be frozen!
                if (bossPart(n) && owner && owner.active) {
                    const bonus = Math.max(1, Math.round(p.damage * 0.35));
                    strikeNPC(owner, n, bonus, 1.5, n.Center.X >= p.Center.X ? 1 : -1, false);
                }
                for (let i = 0; i < 8; i++) {
                    const a = (Math.PI * 2 * i) / 8;
                    dust(n.Center.X, n.Center.Y, DustID.IceTorch, Math.cos(a) * 3.8, Math.sin(a) * 3.8, 1.15, true);
                }
            } else if (kind === KIND_WIND_SLASH || kind === KIND_WIND_CYCLONE) {
                if (!bossPart(n)) {
                    try {
                        const pullX = (p.Center.X - n.Center.X) * 0.08;
                        n.velocity = Vector2.new(n.velocity.X * 0.5 + pullX, Math.min(n.velocity.Y, -3.2));
                    } catch (_) { }
                }
            }
        } catch (_) { }
    }

    AI(p) {
        const kind = Math.round(p.ai.get_Item(1));
        let m = boltMeta.get(p.whoAmI);
        if (!m) {
            m = { kind, born: time(), gatherTicks: Math.max(0, Math.round(p.ai.get_Item(0))) };
            boltMeta.set(p.whoAmI, m);
        }
        const age = time() - m.born;

        // ---------------- 0: WATER DRILL (Anticipation Particle Gather -> High-Speed Launch) ----------------
        if (kind === KIND_WATER_DRILL) {
            const gather = m.gatherTicks || 15;
            if (age < gather) {
                p.friendly = false; // does not hit while condensing
                p.timeLeft = 100;
                if (m.anchorX !== undefined) {
                    p.position = Vector2.new(m.anchorX - p.width / 2, m.anchorY - p.height / 2);
                }
                p.velocity = Vector2.new(0, 0);

                // Pull water particles from the water pool (or air ring) straight into the spinning drill core!
                for (let i = 0; i < 2; i++) {
                    let sx, sy;
                    if (m.fromWater && m.srcX !== undefined) {
                        sx = m.srcX + (Math.random() - 0.5) * 34;
                        sy = m.srcY + (Math.random() - 0.5) * 10;
                    } else {
                        const ang = age * 0.45 + i * Math.PI + (Math.random() - 0.5) * 0.5;
                        const r = 34 * (1 - age / (gather + 4));
                        sx = p.Center.X + Math.cos(ang) * r;
                        sy = p.Center.Y + Math.sin(ang) * r;
                    }
                    const vx = (p.Center.X - sx) * 0.18;
                    const vy = (p.Center.Y - sy) * 0.18;
                    dust(sx, sy, i === 0 ? 172 : 33, vx, vy, 1.15, true);
                }

                // Aim tracks live target during anticipation
                let tx = m.targetX ?? (p.Center.X + 100), ty = m.targetY ?? p.Center.Y;
                if (m.targetNpc >= 0 && Main.npc[m.targetNpc] && Main.npc[m.targetNpc].active) {
                    tx = Main.npc[m.targetNpc].Center.X;
                    ty = Main.npc[m.targetNpc].Center.Y;
                }
                p.rotation = Math.atan2(ty - p.Center.Y, tx - p.Center.X) + (m.spread || 0);
                light(p.Center.X, p.Center.Y, 0.1, 0.35, 0.65);
                return;
            }

            if (age === gather) {
                // High-speed launch!
                p.friendly = true;
                p.penetrate = m.heavy ? 4 : 3;
                p.timeLeft = 75;
                let tx = m.targetX ?? (p.Center.X + Math.cos(p.rotation) * 200);
                let ty = m.targetY ?? (p.Center.Y + Math.sin(p.rotation) * 200);
                if (m.targetNpc >= 0 && Main.npc[m.targetNpc] && Main.npc[m.targetNpc].active) {
                    tx = Main.npc[m.targetNpc].Center.X;
                    ty = Main.npc[m.targetNpc].Center.Y;
                }
                const launchAngle = Math.atan2(ty - p.Center.Y, tx - p.Center.X) + (m.spread || 0);
                const speed = 24;
                p.velocity = Vector2.new(Math.cos(launchAngle) * speed, Math.sin(launchAngle) * speed);
                p.rotation = launchAngle;
                sound(SoundID.Item21, p.Center.X, p.Center.Y, 0.9, 0.35, 0.05);
                for (let i = 0; i < 10; i++) {
                    const a = launchAngle + Math.PI + (Math.random() - 0.5) * 1.1;
                    dust(p.Center.X, p.Center.Y, 172, Math.cos(a) * 3.5, Math.sin(a) * 3.5, 1.2, true);
                }
            }

            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            // Helical water ribbon wake behind the high-speed spinning triangular drill
            const perpX = -Math.sin(p.rotation), perpY = Math.cos(p.rotation);
            const helix = Math.sin(age * 0.75) * 8;
            dust(p.Center.X + perpX * helix, p.Center.Y + perpY * helix, 172,
                -p.velocity.X * 0.15, -p.velocity.Y * 0.15, 1.1, true);
            light(p.Center.X, p.Center.Y, 0.15, 0.45, 0.85);
            return;
        }

        // ---------------- 1: WIND GALE SLASH ----------------
        if (kind === KIND_WIND_SLASH) {
            if (age === 0) { p.penetrate = 4; p.timeLeft = 48; }
            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            if (age % 2 === 0) {
                const perpX = -Math.sin(p.rotation), perpY = Math.cos(p.rotation);
                const off = (Math.random() - 0.5) * 28;
                dust(p.Center.X + perpX * off, p.Center.Y + perpY * off, DustID.Cloud, -p.velocity.X * 0.2, -p.velocity.Y * 0.2, 0.95, true);
            }
            light(p.Center.X, p.Center.Y, 0.2, 0.45, 0.35);
            return;
        }

        // ---------------- 10: CHARGED WIND GALE CYCLONE ----------------
        if (kind === KIND_WIND_CYCLONE) {
            const dur = m.duration || 110;
            if (age === 0) {
                p.penetrate = -1;
                p.friendly = false; // uses manual multi-hit radius below
                p.timeLeft = dur;
            }
            p.velocity = Vector2.new(p.velocity.X * 0.985, p.velocity.Y * 0.95);
            const sc = m.scale || 1.3;
            const radius = 38 * sc;
            if (!m.hits) m.hits = new Map();
            strikeCircle(p, p.Center.X, p.Center.Y, radius, p.damage, 4.5, m.hits, (npc) => {
                if (!bossPart(npc)) {
                    try {
                        const pullX = (p.Center.X - npc.Center.X) * 0.12;
                        npc.velocity = Vector2.new(npc.velocity.X * 0.4 + pullX, -4.2);
                    } catch (_) { }
                }
            }, 12, true);

            for (let i = 0; i < 2; i++) {
                const ang = age * 0.4 + i * Math.PI;
                const r = radius * (0.4 + 0.6 * Math.random());
                const hOff = (Math.random() - 0.5) * 52 * sc;
                dust(p.Center.X + Math.cos(ang) * r, p.Center.Y + hOff, DustID.Cloud,
                    -Math.sin(ang) * 4.2, -1.8, 1.05 * sc, true);
            }
            light(p.Center.X, p.Center.Y, 0.25, 0.55, 0.42);
            return;
        }

        // ---------------- 2: FROST LANCE ----------------
        if (kind === KIND_ICE_LANCE) {
            const delay = m.delay || 6;
            if (age < delay) {
                p.friendly = false;
                p.timeLeft = 80;
                if (m.anchorX !== undefined) p.position = Vector2.new(m.anchorX - p.width / 2, m.anchorY - p.height / 2);
                p.rotation = m.aim ?? p.ai.get_Item(2);
                const ang = age * 0.6;
                dust(p.Center.X + Math.cos(ang) * 14, p.Center.Y + Math.sin(ang) * 14, DustID.IceTorch,
                    -Math.cos(ang) * 2.2, -Math.sin(ang) * 2.2, 1.0, true);
                return;
            }
            if (age === delay) {
                p.friendly = true;
                p.penetrate = 2;
                p.timeLeft = 65;
                const a = m.aim ?? p.ai.get_Item(2);
                p.velocity = Vector2.new(Math.cos(a) * 19, Math.sin(a) * 19);
                p.rotation = a;
                sound(SoundID.Item28, p.Center.X, p.Center.Y, 0.75, 0.35, 0.05);
            }
            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            if (age % 2 === 0) dust(p.Center.X, p.Center.Y, DustID.IceTorch, -p.velocity.X * 0.15, -p.velocity.Y * 0.15, 1.05, true);
            light(p.Center.X, p.Center.Y, 0.2, 0.45, 0.65);
            return;
        }

        // ---------------- 20: GLACIAL SPIKE ERUPTION ----------------
        if (kind === KIND_ICE_SPIKE) {
            const delay = m.delay || 0;
            p.friendly = false;
            p.velocity = Vector2.new(0, 0);
            if (age < delay) {
                p.timeLeft = 36;
                if (age % 2 === 0) dust(p.Center.X + (Math.random() - 0.5) * 18, p.Center.Y + 12, DustID.IceTorch, 0, -1.5, 1.0, true);
                return;
            }
            const activeAge = age - delay;
            if (activeAge === 0) {
                p.timeLeft = 28;
                sound(SoundID.Item27, p.Center.X, p.Center.Y, 0.75, 0.1 + (m.tier || 0) * 0.08, 0);
                for (let i = 0; i < 8; i++) {
                    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
                    dust(p.Center.X, p.Center.Y + 10, DustID.IceTorch, Math.cos(a) * 3.5, Math.sin(a) * 4.2, 1.25, true);
                }
            }
            if (activeAge <= 14) {
                const sc = m.scale || 1;
                const rot = m.rot ?? -Math.PI / 2;
                const tipX = p.Center.X + Math.cos(rot) * 48 * sc;
                const tipY = p.Center.Y + Math.sin(rot) * 48 * sc;
                if (!m.hits) m.hits = new Set();
                strikeLine(p, [{ X: p.Center.X, Y: p.Center.Y + 12 }, { X: tipX, Y: tipY }], 16 * sc, p.damage, 5.2, m.hits, (npc) => {
                    buff(npc, BuffID.Frostburn, 240);
                    freezeMonkeyTarget(npc, 150);
                    if (bossPart(npc) && Main.player[p.owner]) {
                        strikeNPC(Main.player[p.owner], npc, Math.max(1, Math.round(p.damage * 0.35)), 2, 1, false);
                    }
                });
            }
            light(p.Center.X, p.Center.Y, 0.25, 0.5, 0.75);
            return;
        }

        // ---------------- 3: NIMBUS GUST ----------------
        if (kind === KIND_NIMBUS_GUST) {
            if (age === 0) { p.penetrate = -1; p.friendly = false; p.timeLeft = 46; }
            p.velocity = Vector2.new(p.velocity.X * 0.96, p.velocity.Y * 0.96);
            p.rotation = Math.atan2(p.velocity.Y, p.velocity.X);
            const r = 24 + age * 0.55;
            if (!m.hits) m.hits = new Map();
            strikeCircle(p, p.Center.X, p.Center.Y, r, p.damage, 7.5, m.hits, null, 14, true);
            if (age % 2 === 0) {
                dust(p.Center.X + (Math.random() - 0.5) * r, p.Center.Y + (Math.random() - 0.5) * r, DustID.Cloud,
                    p.velocity.X * 0.2, p.velocity.Y * 0.2, 1.15, true);
                if (age % 4 === 0) dust(p.Center.X, p.Center.Y, 159, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1.0, true);
            }
            light(p.Center.X, p.Center.Y, 0.45, 0.36, 0.12);
            return;
        }

        // ---------------- 30: SOMERSAULT THUNDERCLOUD LIGHTNING ----------------
        if (kind === KIND_THUNDER_STRIKE) {
            p.friendly = false;
            p.velocity = Vector2.new(0, 0);
            if (age === 0) p.timeLeft = 34;
            if (age === 6 && !m.struck) {
                m.struck = true;
                const pts = m.bolts || [{ X: p.Center.X, Y: p.Center.Y }, { X: p.Center.X, Y: m.strikeY || (p.Center.Y + 140) }];
                const endPt = pts[pts.length - 1];
                if (!m.hits) m.hits = new Set();
                strikeLine(p, pts, 26, p.damage, 6.5, m.hits);
                strikeCircle(p, endPt.X, endPt.Y, 54, p.damage, 6.5, m.hits);
                spawnFlash(p, endPt.X, endPt.Y, 68, 12, 3, Math.PI * 0.5);
                for (let i = 0; i < 16; i++) {
                    const a = (Math.PI * 2 * i) / 16;
                    dust(endPt.X, endPt.Y, 159, Math.cos(a) * 4.5, Math.sin(a) * 4.5, 1.3, true);
                }
            }
            light(p.Center.X, p.Center.Y + 60, 0.75, 0.62, 0.2);
        }
    }

    OnKill(p) {
        boltMeta.delete(p.whoAmI);
    }

    PreDraw(p) {
        try {
            const kind = Math.round(p.ai.get_Item(1));
            const m = boltMeta.get(p.whoAmI) || { kind, born: time(), gatherTicks: 15 };
            const age = Math.max(0, time() - m.born);
            const cx = p.Center.X, cy = p.Center.Y;

            // ---------------- 0: SPINNING TRIANGULAR WATER DRILL ----------------
            if (kind === KIND_WATER_DRILL) {
                const gather = m.gatherTicks || 15;
                const form = age < gather ? Math.max(0.2, age / gather) : 1.0;
                const rot = p.rotation;
                const spin = age * (age < gather ? 0.35 : 0.55);
                const edge = fxTexture('TerraEdge') || fxTexture('Ray');
                const swirl = fxTexture('Swirl');
                const ray = fxTexture('Ray');

                // Anticipation stream lines connecting water source to the condensing drill
                if (age < gather) {
                    const ring = fxTexture('Ring');
                    if (ring) {
                        const rSc = (44 * (1.15 - form * 0.75)) / ring.Width;
                        drawFX(ring, cx, cy, glow(70, 195, 255, 0.55 * form), spin, ring.Width / 2, ring.Height / 2, rSc, rSc);
                    }
                    if (ray && m.fromWater && m.srcX !== undefined) {
                        const dx = cx - m.srcX, dy = cy - m.srcY, dist = Math.hypot(dx, dy);
                        if (dist > 6) {
                            const sAng = Math.atan2(dy, dx);
                            drawFX(ray, m.srcX + dx * 0.5, m.srcY + dy * 0.5, glow(85, 210, 255, 0.5 * (1 - form * 0.4)),
                                sAng, ray.Width / 2, ray.Height / 2, dist / ray.Width, 0.55);
                        }
                    }
                }

                drawGlow(cx, cy, 22 * form, glow(45, 165, 255, 0.55 * form));

                // 3-sided spinning triangular water cone: 3 tapered hydro-blades converging to a sharp front apex!
                if (edge) {
                    const ox = edge.Width / 2, oy = edge.Height / 2;
                    const fwdX = Math.cos(rot), fwdY = Math.sin(rot);
                    const perpX = -fwdY, perpY = fwdX;
                    for (let k = 0; k < 3; k++) {
                        const phase = spin + (k * Math.PI * 2) / 3;
                        const s = Math.sin(phase), c = Math.cos(phase);
                        const lat = s * 7.5 * form;
                        const cant = -s * 0.24; // tilts each side of the triangle inward toward the front tip!
                        const depth = 0.65 + 0.35 * c;
                        const bx = cx + perpX * lat - fwdX * 3 * form;
                        const by = cy + perpY * lat - fwdY * 3 * form;
                        const col = c >= 0 ? glow(135, 235, 255, 0.92 * form) : glow(40, 135, 235, 0.72 * form);
                        drawFX(edge, bx, by, col, rot + cant, ox, oy, 0.68 * form, 0.52 * depth * form);
                    }
                    // Bright crisp central spearhead spine
                    drawFX(edge, cx + fwdX * 4 * form, cy + fwdY * 4 * form, glow(220, 250, 255, 0.95 * form), rot, ox, oy, 0.74 * form, 0.36 * form);
                }
                // Spinning vortex collar at the base of the triangular water drill
                if (swirl) {
                    const bx = cx - Math.cos(rot) * 10 * form, by = cy - Math.sin(rot) * 10 * form;
                    drawFX(swirl, bx, by, glow(80, 200, 255, 0.7 * form), spin * 1.3, swirl.Width / 2, swirl.Height / 2, 0.28 * form, 0.46 * form);
                }
                return false;
            }

            // ---------------- 1: WIND GALE SLASH ----------------
            if (kind === KIND_WIND_SLASH) {
                const slash = fxTexture('VfxSlash'), cresc = fxTexture('Crescent'), edge = fxTexture('TerraEdge');
                const rot = p.rotation;
                drawGlow(cx, cy, 26, glow(135, 255, 200, 0.45));
                // VfxSlash convex arc faces UP (-PI/2) -> +PI/2 aligns convex cutting edge forward along rot
                if (slash) {
                    drawFX(slash, cx, cy, glow(110, 255, 195, 0.9), rot + Math.PI * 0.5, slash.Width / 2, slash.Height / 2, 0.48, 0.54);
                    drawFX(slash, cx - Math.cos(rot) * 6, cy - Math.sin(rot) * 6, glow(215, 255, 238, 0.72), rot + Math.PI * 0.5, slash.Width / 2, slash.Height / 2, 0.36, 0.42);
                } else if (cresc) {
                    // Crescent.png convex belly faces +2.712 rad -> subtract 2.712 to point convex arc forward along rot
                    drawFX(cresc, cx, cy, glow(140, 255, 205, 0.85), rot - 2.712, cresc.Width / 2, cresc.Height / 2, 1.05, 1.25);
                    drawFX(cresc, cx - Math.cos(rot) * 8, cy - Math.sin(rot) * 8, glow(220, 255, 240, 0.65), rot - 2.712, cresc.Width / 2, cresc.Height / 2, 0.85, 1.0);
                }
                // TerraEdge tapers right (0 rad) -> align forward along rot, not sideways
                if (edge) {
                    drawFX(edge, cx + Math.cos(rot) * 6, cy + Math.sin(rot) * 6, glow(225, 255, 240, 0.85), rot, edge.Width / 2, edge.Height / 2, 0.72, 0.34);
                }
                return false;
            }

            // ---------------- 10: CHARGED WIND GALE CYCLONE ----------------
            if (kind === KIND_WIND_CYCLONE) {
                const swirl = fxTexture('Swirl'), ring = fxTexture('Ring');
                const sc = m.scale || 1.3;
                const fade = Math.min(1, p.timeLeft / 20);
                drawGlow(cx, cy, 42 * sc, glow(130, 255, 200, 0.38 * fade));
                // Stacked multi-tier tornado funnel widening from ground base to top crown!
                const layers = 6;
                for (let i = 0; i < layers; i++) {
                    const f = i / (layers - 1); // 0 bottom .. 1 top
                    const ly = cy + (26 - f * 56) * sc;
                    const lw = (0.42 + f * 0.68) * sc;
                    const lh = lw * 0.48;
                    const wobble = Math.sin(age * 0.25 + i * 1.1) * 4 * sc;
                    if (swirl) {
                        drawFX(swirl, cx + wobble, ly, glow(155, 255, 215, (0.5 + 0.35 * f) * fade),
                            age * 0.28 + i * 0.7, swirl.Width / 2, swirl.Height / 2, lw, lh);
                    }
                    if (ring && i % 2 === 1) {
                        drawFX(ring, cx + wobble, ly, glow(225, 255, 240, 0.45 * fade),
                            -age * 0.22, ring.Width / 2, ring.Height / 2, lw * 0.55, lh * 0.55);
                    }
                }
                return false;
            }

            // ---------------- 2: FROST LANCE ----------------
            if (kind === KIND_ICE_LANCE) {
                const delay = m.delay || 6;
                const form = age < delay ? Math.max(0.25, age / delay) : 1.0;
                const shard = fxTexture('IceShard'), edge = fxTexture('TerraEdge'), flake = fxTexture('SnowFlake');
                const rot = p.rotation;
                drawGlow(cx, cy, 18 * form, glow(135, 225, 255, 0.5 * form));
                if (edge) {
                    drawFX(edge, cx, cy, glow(130, 220, 255, 0.85 * form), rot, edge.Width / 2, edge.Height / 2, 0.72 * form, 0.42 * form);
                }
                if (shard) {
                    drawFX(shard, cx, cy, Color.new(215, 245, 255, Math.round(245 * form)), rot, shard.Width / 2, shard.Height / 2, 2.6 * form, 2.2 * form);
                    drawFX(shard, cx + Math.cos(rot) * 6 * form, cy + Math.sin(rot) * 6 * form, glow(245, 255, 255, 0.9 * form), rot, shard.Width / 2, shard.Height / 2, 1.9 * form, 1.4 * form);
                }
                if (flake && age < delay + 8) {
                    drawFX(flake, cx - Math.cos(rot) * 8, cy - Math.sin(rot) * 8, glow(200, 245, 255, 0.75 * form), age * 0.2, flake.Width / 2, flake.Height / 2, 0.85 * form, 0.85 * form);
                }
                return false;
            }

            // ---------------- 20: GLACIAL SPIKE ERUPTION ----------------
            if (kind === KIND_ICE_SPIKE) {
                const delay = m.delay || 0;
                if (age < delay) {
                    drawFlare(cx, cy + 10, 0.55, glow(160, 235, 255, 0.65), age * 0.2);
                    return false;
                }
                const activeAge = age - delay;
                const pop = activeAge < 5 ? activeAge / 5 : Math.min(1, p.timeLeft / 10);
                const sc = (m.scale || 1) * pop;
                const rot = m.rot ?? -Math.PI / 2;
                const shard = fxTexture('IceShard'), edge = fxTexture('TerraEdge');
                const bx = cx, by = cy + 12;
                drawGlow(bx + Math.cos(rot) * 20 * sc, by + Math.sin(rot) * 20 * sc, 28 * sc, glow(135, 225, 255, 0.55 * pop));
                if (edge) {
                    drawFX(edge, bx + Math.cos(rot) * 22 * sc, by + Math.sin(rot) * 22 * sc, glow(150, 230, 255, 0.85 * pop), rot, edge.Width / 2, edge.Height / 2, 0.95 * sc, 0.85 * sc);
                }
                if (shard) {
                    drawFX(shard, bx + Math.cos(rot) * 20 * sc, by + Math.sin(rot) * 20 * sc, Color.new(205, 242, 255, Math.round(245 * pop)), rot, shard.Width / 2, shard.Height / 2, 4.2 * sc, 3.6 * sc);
                    drawFX(shard, bx + Math.cos(rot - 0.25) * 14 * sc, by + Math.sin(rot - 0.25) * 14 * sc, Color.new(170, 225, 250, Math.round(220 * pop)), rot - 0.28, shard.Width / 2, shard.Height / 2, 2.6 * sc, 2.4 * sc);
                    drawFX(shard, bx + Math.cos(rot + 0.25) * 14 * sc, by + Math.sin(rot + 0.25) * 14 * sc, Color.new(170, 225, 250, Math.round(220 * pop)), rot + 0.28, shard.Width / 2, shard.Height / 2, 2.6 * sc, 2.4 * sc);
                }
                return false;
            }

            // ---------------- 3: NIMBUS GUST ----------------
            if (kind === KIND_NIMBUS_GUST) {
                const cloud = fxTexture('StormCloud'), swirl = fxTexture('Swirl');
                const fade = Math.min(1, p.timeLeft / 14);
                const sc = (1.0 + age * 0.025) * fade;
                drawGlow(cx, cy, 32 * sc, glow(255, 210, 95, 0.48 * fade));
                if (swirl) {
                    drawFX(swirl, cx, cy, glow(255, 225, 130, 0.55 * fade), age * 0.2, swirl.Width / 2, swirl.Height / 2, 0.65 * sc, 0.65 * sc);
                }
                if (cloud) {
                    const ox = cloud.Width / 2, oy = cloud.Height / 2;
                    drawFX(cloud, cx - 6, cy + 3, Color.new(235, 185, 75, Math.round(220 * fade)), p.rotation * 0.2, ox, oy, 2.2 * sc, 2.1 * sc);
                    drawFX(cloud, cx + 4, cy - 2, Color.new(255, 235, 155, Math.round(240 * fade)), p.rotation * 0.2, ox, oy, 2.4 * sc, 2.2 * sc);
                }
                return false;
            }

            // ---------------- 30: SOMERSAULT THUNDERCLOUD LIGHTNING ----------------
            if (kind === KIND_THUNDER_STRIKE) {
                const cloud = fxTexture('StormCloud'), ray = fxTexture('Ray');
                const fade = Math.min(1, p.timeLeft / 12);
                // Lightning bolt segments (visible from age 5..20)
                if (age >= 5 && age <= 22 && ray && m.bolts) {
                    const bFade = Math.max(0, 1 - (age - 5) / 17);
                    const pts = m.bolts;
                    for (let i = 0; i < pts.length - 1; i++) {
                        const A = pts[i], B = pts[i + 1];
                        const dx = B.X - A.X, dy = B.Y - A.Y, len = Math.hypot(dx, dy);
                        const ang = Math.atan2(dy, dx);
                        const mx = (A.X + B.X) * 0.5, my = (A.Y + B.Y) * 0.5;
                        drawFX(ray, mx, my, glow(255, 200, 70, 0.9 * bFade), ang, ray.Width / 2, ray.Height / 2, (len + 6) / ray.Width, 1.35 * bFade);
                        drawFX(ray, mx, my, glow(255, 250, 210, 0.95 * bFade), ang, ray.Width / 2, ray.Height / 2, (len + 4) / ray.Width, 0.65 * bFade);
                    }
                    const endPt = pts[pts.length - 1];
                    drawFlare(endPt.X, endPt.Y, 1.1 * bFade, glow(255, 235, 130, 0.95 * bFade), age * 0.3);
                }
                // Golden storm cloud bank overhead
                drawGlow(cx, cy, 44 * fade, glow(255, 205, 80, 0.55 * fade));
                if (cloud) {
                    const ox = cloud.Width / 2, oy = cloud.Height / 2;
                    drawFX(cloud, cx - 16, cy + 3, Color.new(195, 145, 55, Math.round(235 * fade)), 0, ox, oy, 2.4, 2.2);
                    drawFX(cloud, cx + 16, cy + 3, Color.new(195, 145, 55, Math.round(235 * fade)), 0, ox, oy, 2.4, 2.2);
                    drawFX(cloud, cx, cy - 2, Color.new(255, 225, 125, Math.round(250 * fade)), 0, ox, oy, 2.9, 2.5);
                }
                return false;
            }

            return false;
        } catch (_) {
            return true;
        }
    }
}
