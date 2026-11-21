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

const { Vector2, Color, Rectangle, Effects } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const NEW_PROJECTILE = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const solid = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const ground = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height, bool acceptTopSurfaces)'];

const DUST_CLOUD = 16;
const DUST_BLUE = 59;
const DUST_ELECTRIC = 226;
const DUST_GOLD = 228;

const state = new Map();
let drawErrorLogged = false;
let intro = null;

export function gokuIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('KidGokuBoss') ? intro : null;
}

export function finishGokuIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

function memory(npc) {
    let m = state.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            age: 0, stage: 'ride', clock: 0, frame: 0, cooldown: 55, teleClock: 0,
            dir: 1, serial: 0, kameSerial: 0, lastMode: '', scaled: false,
            flying: false, wasFlying: false, wasOnGround: false,
            airTicks: 0, groundTicks: 0,
            poleAngle: 0, kameAngle: 0, kameSweep: 0,
            diveSide: 1, diveStartX: 0, diveStartY: 0, diveTargetX: 0, diveTargetY: 0,
            decoy: null,
        });
        state.set(npc.whoAmI, m);
    }
    return m;
}

function clampPoleAngle(dx, dy, dir) {
    // Allow angled Power Pole thrusts up to +/- 42 degrees from Goku's facing horizontal.
    const localX = Math.max(24, dx * dir);
    const pitch = Math.max(-0.74, Math.min(0.74, Math.atan2(dy, localX)));
    return dir > 0 ? pitch : Math.PI - pitch;
}

// Unified pole pose drives both collision (PowerPoleThrust) and PostDraw rendering.
export function gokuPolePose(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return null;
    const npc = Main.npc[id], m = state.get(id);
    if (!npc || !npc.active || npc.type !== ModNPC.getTypeByName('KidGokuBoss') || !m || m.serial !== serial) return null;
    if (m.stage !== 'extend' && m.stage !== 'nimbusDive' && m.stage !== 'poleCombo' && m.stage !== 'zanzoken') return null;

    const dir = m.dir, c = npc.Center, t = m.clock;
    const anchors = m.frame === 18 ? [-5, 0, 24, 0]
        : m.frame <= 3 ? [-10, -6, 22, 6]
        : m.frame >= 19 ? [-11, -8, 16, 10] : [-11, -9, 19, 11];
    const x0 = c.X + dir * anchors[0], y0 = c.Y + anchors[1];
    const baseX = c.X + dir * anchors[2], baseY = c.Y + anchors[3];
    const angle = (m.stage === 'extend' || (m.stage === 'poleCombo' && t >= 42))
        ? m.poleAngle
        : (dir > 0 ? 0 : Math.PI);
    const ux = Math.cos(angle), uy = Math.sin(angle);

    let extra = 0, active = false, drawExtra = false;
    if (m.stage === 'nimbusDive') {
        extra = t >= 26 && t <= 64 ? 46 : 0;
        active = t >= 26 && t <= 64;
        drawExtra = extra > 1;
    } else if (m.stage === 'zanzoken') {
        const phase = (t - 1) % 34;
        active = phase >= 18 && phase <= 28;
    } else if (m.stage === 'extend') {
        if (t >= 20 && t < 29) extra = 195 * ((t - 20) / 9);
        else if (t >= 29 && t <= 39) extra = 195;
        else if (t > 39 && t < 50) extra = 195 * ((50 - t) / 11);
        active = t >= 21 && t <= 42;
        drawExtra = extra > 1;
    } else if (m.stage === 'poleCombo') {
        if (t >= 46 && t < 55) extra = 148 * ((t - 46) / 9);
        else if (t >= 55 && t <= 63) extra = 148;
        else if (t > 63 && t < 74) extra = 148 * ((74 - t) / 11);
        active = (t >= 8 && t <= 16) || (t >= 24 && t <= 32) || (t >= 47 && t <= 66);
        drawExtra = extra > 1;
    }

    if (extra > 0) {
        let allowed = extra;
        for (let d = 4; d <= extra; d += 4) {
            if (solid(Vector2.new(baseX + ux * d - 2, baseY + uy * d - 2), 4, 4)) {
                allowed = Math.max(0, d - 4);
                break;
            }
        }
        extra = Math.min(extra, allowed);
        drawExtra = extra > 2;
    }

    return {
        npc, mode: m.stage, time: t, dir, angle, x0, y0,
        x1: baseX + ux * extra, y1: baseY + uy * extra,
        baseX, baseY, extra, active, drawExtra
    };
}

// Pose hook for Goku's Phase-2 Kamehameha beam (rendered & collided by GokuKiBlast ai1=1).
export function gokuKamePose(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return null;
    const npc = Main.npc[id], m = state.get(id);
    if (!npc || !npc.active || npc.type !== ModNPC.getTypeByName('KidGokuBoss') || !m || m.stage !== 'kamehameha' || m.kameSerial !== serial) return null;
    const dir = m.dir, c = npc.Center;
    const x0 = c.X + dir * 16, y0 = c.Y - 2;
    const angle = m.kameAngle;
    let length = 640;
    for (let d = 10; d <= 640; d += 10) {
        try {
            if (solid(Vector2.new(x0 + Math.cos(angle) * d - 3, y0 + Math.sin(angle) * d - 3), 6, 6)) {
                length = Math.max(0, d - 8);
                break;
            }
        } catch (e) { break; }
    }
    const active = m.clock >= 46 && m.clock <= 82;
    return {
        npc, x0, y0, angle, length,
        x1: x0 + Math.cos(angle) * length,
        y1: y0 + Math.sin(angle) * length,
        clock: m.clock, active,
        chargeFrac: Math.min(1, m.clock / 46),
        fade: m.clock <= 74 ? 1 : Math.max(0, (86 - m.clock) / 12),
    };
}

function spawnPole(npc, m, damage) {
    m.serial++;
    try {
        Terraria.Projectile[NEW_PROJECTILE](
            npc.GetSpawnSource_ForProjectile(), npc.Center, Vector2.new(0, 0),
            ModProjectile.getTypeByName('PowerPoleThrust'), damage, 5, Main.myPlayer,
            npc.whoAmI, m.serial, 0, null
        );
    } catch (e) { tl.log('[Kid Goku] pole attack: ' + e); }
}

function spawnKamehameha(npc, m, damage) {
    m.kameSerial++;
    try {
        Terraria.Projectile[NEW_PROJECTILE](
            npc.GetSpawnSource_ForProjectile(), npc.Center, Vector2.new(0, 0),
            ModProjectile.getTypeByName('GokuKiBlast'), damage, 6, Main.myPlayer,
            npc.whoAmI, 1, m.kameSerial, null
        );
    } catch (e) { tl.log('[Kid Goku] kamehameha: ' + e); }
}

function fireKi(npc, player, enraged, spreadOffset, big) {
    const c = npc.Center, p = player.Center;
    const x = c.X + npc.direction * 14, y = c.Y - 2;
    const leadX = Math.max(-110, Math.min(110, player.velocity.X * 13));
    const leadY = Math.max(-85, Math.min(85, player.velocity.Y * 13));
    const a = Math.atan2(p.Y + leadY - y, p.X + leadX - x) + spreadOffset;
    const speed = big ? (enraged ? 11.2 : 9.8) : (enraged ? 9.6 : 8.5);
    const dmg = big ? (enraged ? 88 : 72) : (enraged ? 66 : 54);
    try {
        Terraria.Projectile[NEW_PROJECTILE](
            npc.GetSpawnSource_ForProjectile(), Vector2.new(x, y),
            Vector2.new(Math.cos(a) * speed, Math.sin(a) * speed),
            ModProjectile.getTypeByName('GokuKiBlast'), dmg, 2.5, Main.myPlayer,
            big ? 1 : 0, 0, 0, null
        );
        sound(Terraria.ID.SoundID.Item12, c.X, c.Y, 0.72, big ? -0.22 : 0.16, 0.06);
    } catch (e) { tl.log('[Kid Goku] ki blast: ' + e); }
}

function beginAttack(npc, player, m, mode, enraged) {
    m.stage = mode;
    m.lastMode = mode;
    m.clock = 0;
    m.dir = player.Center.X >= npc.Center.X ? 1 : -1;
    npc.direction = m.dir;
    npc.spriteDirection = -m.dir;

    if (mode === 'extend') {
        m.frame = 18;
        m.poleAngle = clampPoleAngle(player.Center.X - npc.Center.X, player.Center.Y - npc.Center.Y, m.dir);
        spawnPole(npc, m, enraged ? 108 : 88);
        bossImpulse(m, 0.88, 1.14, -m.dir * 0.1);
        sound(Terraria.ID.SoundID.Item1, npc.Center.X, npc.Center.Y, 0.65, -0.35, 0);
    } else if (mode === 'poleCombo') {
        m.frame = 16;
        m.poleAngle = clampPoleAngle(player.Center.X - npc.Center.X, player.Center.Y - npc.Center.Y, m.dir);
        spawnPole(npc, m, enraged ? 96 : 78);
        bossImpulse(m, 0.90, 1.12, -m.dir * 0.12);
    } else if (mode === 'nimbusDive') {
        m.frame = 0;
        m.flying = true;
        m.diveSide = npc.Center.X >= player.Center.X ? 1 : -1;
        m.diveTargetX = player.Center.X;
        m.diveTargetY = player.Center.Y;
        spawnPole(npc, m, enraged ? 98 : 82);
        bossImpulse(m, 0.86, 1.18, 0);
        bossDustBurst(npc.Center.X, npc.position.Y + npc.height, 10, DUST_CLOUD, 3.5, 1.2);
        sound(Terraria.ID.SoundID.Item7, npc.Center.X, npc.Center.Y, 0.8, 0.15, 0);
    } else if (mode === 'zanzoken') {
        m.frame = 21;
        m.ghostTicks = 24;
    } else if (mode === 'kamehameha') {
        m.frame = 16;
        const dx = player.Center.X - (npc.Center.X + m.dir * 16);
        const dy = player.Center.Y - (npc.Center.Y - 2);
        m.kameAngle = Math.atan2(dy, dx);
        m.kameSweep = 0;
        spawnKamehameha(npc, m, 114);
        bossImpulse(m, 0.86, 1.16, -m.dir * 0.08);
        sound(Terraria.ID.SoundID.Item29, npc.Center.X, npc.Center.Y, 0.9, -0.3, 0);
    } else if (mode === 'kiCombo') {
        m.frame = 16;
    }
}

function teleportNear(npc, player) {
    const p = player.Center, w = npc.width, h = npc.height;
    const offsets = [120, -120, 175, -175, 225, -225];
    for (let n = 0; n < offsets.length; n++) {
        const x = Math.floor(p.X + offsets[n] - w / 2);
        for (let dy = -96; dy <= 240; dy += 8) {
            const y = Math.floor(p.Y + dy);
            if (x < 32 || y < 32 || x + w >= Main.maxTilesX * 16 - 32 || y + h >= Main.maxTilesY * 16 - 32) continue;
            try {
                if (!solid(Vector2.new(x, y), w, h) && ground(Vector2.new(x, y + h), w, 8, true)) {
                    npc.position = Vector2.new(x, y);
                    npc.velocity = Vector2.new(0, 0);
                    return true;
                }
            } catch (e) { return false; }
        }
    }
    return false;
}

function teleportStrike(npc, player, flying, side) {
    const actual = player.Center, w = npc.width, h = npc.height;
    const p = {
        X: actual.X + Math.max(-36, Math.min(36, player.velocity.X * 6)),
        Y: actual.Y + Math.max(-24, Math.min(24, player.velocity.Y * 6)),
    };
    for (const dist of [84, 104, 128, 150]) {
        for (const sign of [side, -side]) {
            const x = Math.floor(p.X + sign * dist - w / 2);
            if (Math.abs(x + w / 2 - actual.X) < 68 || Math.sign(x + w / 2 - actual.X) !== sign) continue;
            const ys = flying ? [p.Y - h / 2 - 8, p.Y - h / 2 - 36, p.Y - h / 2 + 24] : [];
            if (!flying) for (let dy = -96; dy <= 160; dy += 8) ys.push(p.Y + dy);
            for (const rawY of ys) {
                const y = Math.floor(rawY);
                if (x < 32 || y < 32 || x + w >= Main.maxTilesX * 16 - 32 || y + h >= Main.maxTilesY * 16 - 32) continue;
                try {
                    if (!solid(Vector2.new(x, y), w, h) && (flying || ground(Vector2.new(x, y + h), w, 8, true))) {
                        npc.position = Vector2.new(x, y);
                        npc.velocity = Vector2.new(0, 0);
                        return true;
                    }
                } catch (e) { return false; }
            }
        }
    }
    return false;
}

function updateFlight(npc, player, m) {
    let playerOnGround = true;
    try { playerOnGround = ground(Vector2.new(player.position.X, player.position.Y + player.height), player.width, 6, true); } catch (e) { }
    const highAbove = player.Center.Y < npc.Center.Y - 120;
    if (playerOnGround && !highAbove) { m.groundTicks++; m.airTicks = 0; }
    else { m.airTicks++; m.groundTicks = 0; }

    if (!m.flying && m.airTicks >= 24) {
        m.flying = true;
        bossImpulse(m, 0.85, 1.18, 0);
        bossDustBurst(npc.Center.X, npc.position.Y + npc.height, 8, DUST_CLOUD, 2.8, 1.1);
    }
    if (m.flying && m.groundTicks >= 30 && m.stage === 'chase') {
        m.flying = false;
    }
    npc.noGravity = m.flying;
    npc.noTileCollide = m.stage === 'nimbusDive';
}

function chooseAttack(dist, height, m, enraged) {
    const options = [];
    if (height < 85 && dist < 130) options.push('poleCombo');
    if (height < 160 && dist < 275) options.push('extend');
    if (dist < 420 && height < 280) options.push('nimbusDive');
    if (dist < 440 && height < 280) options.push('zanzoken');
    if (dist < 560 && height < 420) options.push('kiCombo');
    if (enraged && dist < 520 && height < 320) options.push('kamehameha', 'kamehameha');

    let filtered = options.length > 1 ? options.filter(x => x !== m.lastMode) : options;
    if (!filtered.length) return null;
    if (m.flying && filtered.includes('nimbusDive')) filtered.push('nimbusDive');
    return filtered[Math.floor(Math.random() * filtered.length)];
}

function applyProgression(npc, m) {
    if (m.scaled) return;
    m.scaled = true;
    const bosses = Terraria.NPC;
    const factor = bosses.downedPlantBoss ? 2.2
        : (bosses.downedMechBoss1 && bosses.downedMechBoss2 && bosses.downedMechBoss3) ? 1.6 : 1;
    if (factor !== 1) {
        npc.lifeMax = Math.max(1, Math.round(npc.lifeMax * factor));
        npc.life = Math.max(1, Math.round(npc.life * factor));
        npc.defLifeMax = npc.lifeMax;
    }
}

export function gokuFightReady(npc) {
    const m = state.get(npc.whoAmI);
    return !!m && !['ride', 'land', 'dialogue'].includes(m.stage);
}

export class KidGokuBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 24;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 4;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 20; n.height = 38; n.aiStyle = -1;
        n.boss = true; n.dontTakeDamage = true;
        n.lifeMax = 12600; n.damage = 76; n.defense = 30;
        n.knockBackResist = 0; n.noGravity = true; n.noTileCollide = true;
        n.npcSlots = 10; n.HitSound = Terraria.ID.SoundID.NPCHit1;
        n.DeathSound = Terraria.ID.SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 5, 0, 0);
    }

    OnSpawn(npc) { state.delete(npc.whoAmI); }
    ModifyNPCLoot(loot) { loot.Add(ItemDropRule.Common(ModItem.getTypeByName('PowerPoleStick'), 1, 1, 1)); }
    OnKill(npc) { state.delete(npc.whoAmI); if (intro && intro.id === npc.whoAmI) intro = null; }
    CheckActive(npc) { return false; }
    FindFrame(npc, frameHeight) { const f = npc.frame; f.Y = memory(npc).frame * frameHeight; npc.frame = f; }

    HitEffect(npc, hitDirection, damage) {
        bossOnHit(npc, state.get(npc.whoAmI), hitDirection, damage, {
            dustId: DUST_GOLD, r: 255, g: 200, b: 80, deathSound: Terraria.ID.SoundID.Item14
        });
    }

    PreDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI);
        if (!m) return true;
        try {
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;

            // Zanzoken lingering afterimage decoy at departure point
            if (m.decoy && m.decoy.life > 0) {
                const k = m.decoy.life * 0.65;
                const dCol = Color.new(Math.round(110 * k), Math.round(215 * k), Math.round(255 * k), Math.round(180 * k));
                const dFrame = Rectangle.new(0, m.decoy.frame * 112, 96, 112);
                const dPos = Vector2.new(m.decoy.x - screenPos.X, m.decoy.y - screenPos.Y);
                spriteBatch[DRAW](
                    texture, dPos, dFrame, dCol, m.decoy.rot || 0,
                    Vector2.new(48, 75), Vector2.new(1, 1),
                    m.decoy.dir < 0 ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0
                );
            }

            const enraged = npc.life < npc.lifeMax * 0.5 && gokuFightReady(npc);
            if (enraged) {
                drawGlow(npc.Center.X, npc.Center.Y, 26 + Math.sin(m.age * 0.25) * 4, glow(255, 195, 75, 0.22));
            }

            const trailCol = m.stage === 'zanzoken' || m.stage === 'kamehameha' ? [95, 205, 255] : [255, 210, 95];
            bossDrawSprite(spriteBatch, texture, npc, screenPos, m, {
                fw: 96, fh: 112, ox: 48, oy: 75, trailColor: trailCol,
            });

            surgeDraw(npc, m, 255, 190, 70);
            this.PostDraw(npc, spriteBatch, screenPos);
            return false;
        } catch (e) {
            if (!drawErrorLogged) { drawErrorLogged = true; tl.log('[Kid Goku] custom draw unavailable: ' + e); }
            return true;
        }
    }

    PostDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI);
        if (!m) return;

        // Zanzoken warning glint before strike
        if (m.stage === 'zanzoken') {
            const phase = (m.clock - 1) % 34;
            if (phase >= 6 && phase < 18) {
                const k = (phase - 6) / 12;
                drawGlow(npc.Center.X, npc.Center.Y, 12 + k * 14, glow(90, 200, 255, 0.6));
                drawFlare(npc.Center.X, npc.Center.Y, 0.8 + k * 0.6, glow(255, 240, 180, 0.7), phase * 0.12);
            }
        }

        // Angled Power Pole extension sightline telegraph
        if ((m.stage === 'extend' && m.clock >= 6 && m.clock < 20) || (m.stage === 'poleCombo' && m.clock >= 36 && m.clock < 46)) {
            const len = m.stage === 'extend' ? 210 : 160;
            const c = npc.Center;
            const bx = c.X + m.dir * 20, by = c.Y;
            const pulse = m.stage === 'extend' ? (m.clock - 6) / 14 : (m.clock - 36) / 10;
            bossDrawSightline(bx, by, m.poleAngle, len, 255, 195, 70, 0.18 + 0.36 * pulse, 0.12);
        }

        // Nimbus Dive glint telegraph at top of arc
        if (m.stage === 'nimbusDive' && m.clock >= 14 && m.clock < 26) {
            const k = (m.clock - 14) / 12;
            drawFlare(npc.Center.X, npc.Center.Y - 6, 0.7 + k * 0.9, glow(255, 225, 95, 0.85), k * 0.8);
        }

        // Power Pole extension visual (now rotated along true angle!)
        const p = gokuPolePose(npc.whoAmI, m.serial);
        if (p && p.drawExtra) {
            try {
                const shaft = fxTexture('PoleShaft'), cap = fxTexture('PoleCap');
                if (shaft && cap) {
                    const length = Math.max(0, Math.hypot(p.x1 - p.baseX, p.y1 - p.baseY));
                    drawFX(shaft, p.baseX, p.baseY, Color.new(255, 255, 255, 255), p.angle, 0, shaft.Height / 2, length / shaft.Width, 0.28);
                    drawFX(cap, p.x1, p.y1, Color.new(255, 255, 255, 255), p.angle + Math.PI, 0, cap.Height / 2, 3 / cap.Width, 0.28);
                    drawGlow(p.x1, p.y1, 10, glow(255, 200, 90, 0.55));
                }
            } catch (e) { }
        }
    }

    AI(npc) {
        if (npc.target < 0 || npc.target >= Main.maxPlayers || !Main.player[npc.target] || !Main.player[npc.target].active || Main.player[npc.target].dead) {
            npc.TargetClosest(true);
        }
        const player = npc.target >= 0 && npc.target < Main.maxPlayers ? Main.player[npc.target] : null;
        const m = memory(npc);
        applyProgression(npc, m);

        if (!player || !player.active || player.dead) {
            if (intro && intro.id === npc.whoAmI) intro = null;
            npc.dontTakeDamage = true; npc.damage = 0; npc.noGravity = true; npc.noTileCollide = true;
            npc.velocity = Vector2.new(0, -8); npc.EncourageDespawn(10); return;
        }

        if (m.decoy) {
            m.decoy.life -= 0.05;
            if (m.decoy.life <= 0) m.decoy = null;
        }

        const p = player.Center, c = npc.Center;
        const locked = m.stage === 'extend' || m.stage === 'nimbusDive' || m.stage === 'poleCombo' || m.stage === 'zanzoken' || m.stage === 'kamehameha';
        npc.direction = locked ? m.dir : (p.X >= c.X ? 1 : -1);
        npc.spriteDirection = -npc.direction;
        m.age++;
        m.clock++;

        // Arrival: swoop in on Flying Nimbus leaving golden cloud puffs
        if (m.stage === 'ride') {
            npc.dontTakeDamage = true; npc.damage = 0;
            const dx = p.X + 125 - c.X, dy = p.Y - 140 - c.Y, len = Math.max(1, Math.hypot(dx, dy));
            npc.velocity = Vector2.new(
                (npc.velocity.X * 13 + dx / len * Math.min(8.5, len / 12)) / 14,
                (npc.velocity.Y * 13 + dy / len * Math.min(8.5, len / 12)) / 14
            );
            m.frame = Math.floor(m.clock / 7) % 4;
            if (m.clock % 3 === 0) {
                try { dust(c.X - npc.velocity.X, npc.position.Y + npc.height - 2, DUST_CLOUD, -npc.velocity.X * 0.25, 0.3, 1.15, true); } catch (e) { }
            }
            bossAnimStep(npc, m, { bankFactor: 0.035, maxBank: 0.26, bobAmp: 2.5, recordTrail: true, trailRate: 4 });
            if (m.clock >= 100) {
                m.stage = 'land'; m.clock = 0;
                npc.noGravity = false; npc.noTileCollide = false;
                npc.velocity = Vector2.new(0, 0);
                bossDustBurst(c.X, npc.position.Y + npc.height, 10, DUST_CLOUD, 3, 1.2);
            }
            return;
        }

        if (m.stage === 'land') {
            npc.dontTakeDamage = true; npc.damage = 0;
            m.frame = npc.velocity.Y > 1 ? 4 : 5;
            npc.noGravity = false; npc.noTileCollide = false;
            npc.velocity = Vector2.new(npc.velocity.X * 0.82, npc.velocity.Y);
            let supported = false;
            try { supported = ground(Vector2.new(npc.position.X, npc.position.Y + npc.height), npc.width, 4, true); } catch (e) { }
            bossAnimStep(npc, m, { bankFactor: 0.02, maxBank: 0.12 });
            if (m.clock > 8 && npc.collideY && supported) {
                bossImpulse(m, 1.25, 0.78, 0);
                bossDustBurst(c.X, npc.position.Y + npc.height, 8, DUST_CLOUD, 2.5, 1.0);
                m.stage = 'dialogue'; m.clock = 0; intro = { id: npc.whoAmI, done: false };
            } else if (m.clock >= 180) {
                teleportNear(npc, player); m.clock = 100;
            }
            return;
        }

        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true; npc.damage = 0;
            npc.velocity = Vector2.new(0, npc.velocity.Y);
            m.frame = 6 + Math.floor(m.clock / 11) % 4;
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                if (!intro.rendered) tl.log('[Kid Goku] dialogue UI unavailable; starting fight');
                intro = null; m.stage = 'chase'; m.clock = 0; m.cooldown = 45;
                bossImpulse(m, 1.18, 0.85, 0);
            }
            return;
        }

        npc.dontTakeDamage = false;
        npc.damage = npc.defDamage;
        const enraged = npc.life < npc.lifeMax * 0.5;

        // Phase-2 awakening surge
        surgeBegin(npc, m, 'chase', DUST_GOLD);
        if (m.stage === 'surge') {
            npc.damage = 0;
            npc.velocity = Vector2.new(npc.velocity.X * 0.8, m.flying ? npc.velocity.Y * 0.8 : npc.velocity.Y);
            m.frame = m.flying ? Math.floor(m.clock / 6) % 4 : (m.clock < 48 ? 6 + Math.floor(m.clock / 8) % 4 : 18);
            surgeTick(npc, m, 255, 190, 70, DUST_GOLD);
            bossAnimStep(npc, m, { bankFactor: 0.01, bobAmp: m.flying ? 3 : 0 });
            if (m.clock >= 62) {
                // Immediately showcase Phase 2 with a Kamehameha or aggressive chase!
                m.stage = 'chase'; m.clock = 0; m.cooldown = 20; m.teleClock = 0;
            }
            return;
        }

        updateFlight(npc, player, m);
        m.teleClock++;
        const dist = Math.abs(p.X - c.X);

        // Landing squash detection when grounded
        const onGroundNow = !m.flying && npc.collideY;
        if (onGroundNow && !m.wasOnGround) {
            bossImpulse(m, 1.22, 0.80, 0);
            bossDustBurst(c.X, npc.position.Y + npc.height, 6, DUST_CLOUD, 2.4, 0.9);
        }
        m.wasOnGround = onGroundNow;

        // Passive golden Nimbus cloud trail whenever riding Nimbus
        if (m.flying && (m.stage === 'chase' || m.stage === 'nimbusDive') && m.clock % 3 === 0) {
            try { dust(c.X - npc.velocity.X * 0.6, npc.position.Y + npc.height - 2, DUST_CLOUD, -npc.velocity.X * 0.2, 0.25, 1.05, true); } catch (e) { }
        }

        // ---- ATTACK: Teleport reposition (when far away) ----
        if (m.stage === 'teleport') {
            npc.damage = 0;
            npc.velocity = Vector2.new(0, m.flying ? 0 : npc.velocity.Y);
            m.frame = 21 + Math.min(2, Math.floor(m.clock / 8));
            if (m.clock === 18) {
                m.decoy = { x: c.X, y: npc.position.Y + npc.height, frame: m.frame, dir: npc.direction, rot: m.rot, life: 1 };
                bossDustBurst(c.X, c.Y, 12, DUST_BLUE, 4, 1.1);
                if (m.flying) teleportStrike(npc, player, true, m.dir); else teleportNear(npc, player);
                bossImpulse(m, 0.72, 1.32, 0);
                bossDustBurst(npc.Center.X, npc.Center.Y, 12, DUST_BLUE, 4, 1.1);
                sound(Terraria.ID.SoundID.Item8, npc.Center.X, npc.Center.Y, 0.8, 0.25, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            if (m.clock >= 30) { m.stage = 'chase'; m.clock = 0; m.teleClock = 0; m.cooldown = 16; }
            return;
        }

        // ---- ATTACK: Zanzoken Afterimage Strikes (2 in P1, 3 in P2) ----
        if (m.stage === 'zanzoken') {
            const strikes = enraged ? 3 : 2;
            const phase = (m.clock - 1) % 34, strike = Math.floor((m.clock - 1) / 34);
            if (phase < 18 || phase > 28) npc.damage = 0;
            if (phase < 6) {
                npc.velocity = Vector2.new(npc.velocity.X * 0.5, m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y);
                m.frame = 21 + Math.min(2, Math.floor(phase / 2));
            } else if (phase === 6) {
                m.decoy = { x: c.X, y: npc.position.Y + npc.height, frame: 23, dir: npc.direction, rot: m.rot, life: 1 };
                bossDustBurst(c.X, c.Y, 10, DUST_BLUE, 3.8, 1.1);
                teleportStrike(npc, player, m.flying, strike % 2 === 0 ? -1 : 1);
                m.dir = player.Center.X >= npc.Center.X ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir; m.frame = 16;
                spawnPole(npc, m, enraged ? 94 : 76);
                bossImpulse(m, 0.74, 1.28, -m.dir * 0.14);
                bossDustBurst(npc.Center.X, npc.Center.Y, 10, DUST_BLUE, 3.5, 1.0);
                sound(Terraria.ID.SoundID.Item7, npc.Center.X, npc.Center.Y, 0.85, 0.22, 0);
            } else if (phase < 18) {
                m.frame = 16;
                npc.velocity = Vector2.new(npc.velocity.X * 0.55, m.flying ? npc.velocity.Y * 0.55 : npc.velocity.Y);
            } else if (phase <= 28) {
                m.frame = 16 + Math.min(4, Math.floor((phase - 18) / 2));
                if (phase === 18) {
                    bossImpulse(m, 1.26, 0.82, m.dir * 0.18);
                    sound(Terraria.ID.SoundID.Item1, npc.Center.X, npc.Center.Y, 0.85, 0.08, 0);
                }
                const vx = phase <= 24 ? m.dir * (enraged ? 10.5 : 8.8) : npc.velocity.X * 0.62;
                const vy = m.flying && phase <= 24 ? Math.max(-4, Math.min(4, (p.Y - c.Y) * 0.08)) : (m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y);
                npc.velocity = Vector2.new(vx, vy);
            } else {
                m.frame = 20;
                npc.velocity = Vector2.new(npc.velocity.X * 0.6, m.flying ? npc.velocity.Y * 0.6 : npc.velocity.Y);
            }
            bossAnimStep(npc, m, { bankFactor: 0.03, maxBank: 0.28, recordTrail: phase >= 18 && phase <= 28, trailRate: 1, trailMax: 8 });
            if (m.clock >= strikes * 34) {
                m.stage = 'chase'; m.clock = 0; m.teleClock = 0; m.cooldown = enraged ? 36 : 52;
            }
            return;
        }

        // ---- ATTACK: Flying Nimbus Swoop Dive ----
        if (m.stage === 'nimbusDive') {
            npc.noGravity = true;
            npc.noTileCollide = true;
            m.frame = Math.floor(m.clock / 5) % 4;
            if (m.clock < 24) {
                // Climb swiftly to an elevated flank above player
                npc.damage = 0;
                const gx = p.X + m.diveSide * 240, gy = p.Y - 175;
                npc.velocity = Vector2.new(
                    npc.velocity.X * 0.78 + Math.max(-11, Math.min(11, (gx - c.X) * 0.12)) * 0.22,
                    npc.velocity.Y * 0.78 + Math.max(-9, Math.min(9, (gy - c.Y) * 0.12)) * 0.22
                );
                m.dir = p.X >= c.X ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir;
                if (m.clock === 23) {
                    m.diveStartX = c.X; m.diveStartY = c.Y;
                    m.diveTargetX = p.X + Math.max(-60, Math.min(60, player.velocity.X * 14));
                    m.diveTargetY = p.Y + 12;
                    bossImpulse(m, 1.24, 0.80, m.dir * 0.24);
                    sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.85, 0.3, 0);
                }
            } else if (m.clock <= 64) {
                // Smooth U-curve dive through target point and climb out opposite side
                const u = (m.clock - 24) / 40;
                const endX = m.diveTargetX - m.diveSide * 240;
                const endY = m.diveTargetY - 150;
                const ctrlX = m.diveTargetX;
                const ctrlY = m.diveTargetY + 120;
                const omt = 1 - u;
                const tx = omt * omt * m.diveStartX + 2 * omt * u * ctrlX + u * u * endX;
                const ty = omt * omt * m.diveStartY + 2 * omt * u * ctrlY + u * u * endY;
                npc.velocity = Vector2.new((tx - c.X) * 0.55, (ty - c.Y) * 0.55);
                if (m.clock % 2 === 0) {
                    try { dust(c.X, npc.position.Y + npc.height, DUST_GOLD, -npc.velocity.X * 0.3, -npc.velocity.Y * 0.2, 1.25, true); } catch (e) { }
                }
            } else {
                npc.damage = 0;
                npc.velocity = Vector2.new(npc.velocity.X * 0.8, npc.velocity.Y * 0.8);
            }
            bossAnimStep(npc, m, { bankFactor: 0.036, maxBank: 0.34, recordTrail: m.clock >= 24 && m.clock <= 64, trailRate: 2, trailMax: 8 });
            if (m.clock >= 74) {
                npc.noTileCollide = false;
                m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 28 : 44;
            }
            return;
        }

        // ---- ATTACK: Phase-2 Kamehameha Beam ----
        if (m.stage === 'kamehameha') {
            npc.damage = 0;
            npc.velocity = Vector2.new(npc.velocity.X * 0.72, m.flying ? npc.velocity.Y * 0.72 : npc.velocity.Y);
            if (m.clock < 34) {
                // Track player during early charge
                m.frame = m.flying ? Math.floor(m.clock / 6) % 4 : 16;
                const x0 = c.X + m.dir * 16, y0 = c.Y - 2;
                const targetA = Math.atan2(p.Y - y0, p.X - x0);
                let diff = targetA - m.kameAngle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                m.kameAngle += Math.max(-0.08, Math.min(0.08, diff));
                m.dir = Math.cos(m.kameAngle) >= 0 ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir;
                // Converging blue ki dust into palms
                if (m.clock % 2 === 0) {
                    const a = Math.random() * Math.PI * 2;
                    try { dust(x0 + Math.cos(a) * 44, y0 + Math.sin(a) * 44, DUST_BLUE, -Math.cos(a) * 2.8, -Math.sin(a) * 2.8, 1.3, true); } catch (e) { }
                }
            } else if (m.clock < 46) {
                // Aim locked! Final tense flash before firing
                m.frame = m.flying ? Math.floor(m.clock / 5) % 4 : 17;
                if (m.clock === 34) {
                    const x0 = c.X + m.dir * 16, y0 = c.Y - 2;
                    const aheadA = Math.atan2(p.Y + player.velocity.Y * 14 - y0, p.X + player.velocity.X * 14 - x0);
                    let d = aheadA - m.kameAngle;
                    while (d > Math.PI) d -= Math.PI * 2;
                    while (d < -Math.PI) d += Math.PI * 2;
                    m.kameSweep = Math.sign(d || 1) * 0.0085;
                    sound(Terraria.ID.SoundID.Item15, c.X, c.Y, 0.85, 0.1, 0);
                }
            } else if (m.clock <= 82) {
                // Firing Kamehameha with subtle sweep and recoil
                m.frame = m.flying ? Math.floor(m.clock / 5) % 4 : 18;
                if (m.clock === 46) {
                    bossImpulse(m, 1.32, 0.78, -m.dir * 0.16);
                    bossCameraShake(c, 8, 18);
                    sound(Terraria.ID.SoundID.Item122, c.X, c.Y, 1.0, -0.25, 0);
                }
                m.kameAngle += m.kameSweep;
                // Slight recoil pushback
                npc.velocity = Vector2.new(-Math.cos(m.kameAngle) * 1.1, m.flying ? -Math.sin(m.kameAngle) * 0.7 : npc.velocity.Y);
            } else {
                m.frame = m.flying ? Math.floor(m.clock / 7) % 4 : 20;
            }
            bossAnimStep(npc, m, { bankFactor: 0.015, bobAmp: m.flying ? 2 : 0 });
            if (m.clock >= 92) { m.stage = 'chase'; m.clock = 0; m.cooldown = 40; }
            return;
        }

        // ---- ATTACK: Ki Barrage (curving fan + big finisher, can chain into Zanzoken in P2) ----
        if (m.stage === 'kiCombo') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.74, m.flying ? npc.velocity.Y * 0.74 : npc.velocity.Y);
            m.frame = m.flying ? Math.floor(m.clock / 6) % 4 : (m.clock < 12 ? 16 : 18);
            if (m.clock === 14) { fireKi(npc, player, enraged, -0.11, false); bossImpulse(m, 1.12, 0.90, -m.dir * 0.06); }
            if (m.clock === 23) { fireKi(npc, player, enraged, 0.11, false); bossImpulse(m, 1.12, 0.90, -m.dir * 0.06); }
            if (m.clock === 33) {
                fireKi(npc, player, enraged, 0, true);
                if (enraged) { fireKi(npc, player, enraged, -0.22, false); fireKi(npc, player, enraged, 0.22, false); }
                bossImpulse(m, 1.22, 0.84, -m.dir * 0.12);
            }
            bossAnimStep(npc, m, { bankFactor: 0.02, bobAmp: m.flying ? 2.5 : 0 });
            if (m.clock >= 48) {
                if (enraged && Math.random() < 0.55) { m.teleClock = 0; beginAttack(npc, player, m, 'zanzoken', enraged); }
                else { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 28 : 40; }
            }
            return;
        }

        // ---- ATTACK: 3-Hit Martial Arts Power Pole Combo ----
        if (m.stage === 'poleCombo') {
            if (m.clock < 20) {
                m.frame = 16 + Math.min(4, Math.floor(m.clock / 4));
                npc.velocity = Vector2.new(m.clock >= 7 && m.clock <= 14 ? m.dir * 5.2 : npc.velocity.X * 0.7, m.flying ? npc.velocity.Y * 0.6 : npc.velocity.Y);
                if (m.clock === 8) { bossImpulse(m, 1.18, 0.86, m.dir * 0.14); sound(Terraria.ID.SoundID.Item1, c.X, c.Y, 0.8, 0.08, 0); }
            } else if (m.clock < 40) {
                m.frame = 20 - Math.min(4, Math.floor((m.clock - 20) / 4));
                npc.velocity = Vector2.new(m.clock >= 23 && m.clock <= 30 ? m.dir * 5.8 : npc.velocity.X * 0.7, m.flying ? npc.velocity.Y * 0.6 : npc.velocity.Y);
                if (m.clock === 24) { bossImpulse(m, 1.20, 0.84, -m.dir * 0.12); sound(Terraria.ID.SoundID.Item1, c.X, c.Y, 0.85, -0.05, 0); }
                if (m.clock === 35) {
                    m.dir = p.X >= c.X ? 1 : -1;
                    npc.direction = m.dir; npc.spriteDirection = -m.dir;
                    m.poleAngle = clampPoleAngle(p.X - c.X, p.Y - c.Y, m.dir);
                }
            } else {
                m.frame = 18;
                npc.velocity = Vector2.new(npc.velocity.X * 0.65, m.flying ? npc.velocity.Y * 0.65 : npc.velocity.Y);
                if (m.clock === 46) {
                    bossImpulse(m, 1.26, 0.80, m.dir * 0.12);
                    sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.88, 0.22, 0);
                }
            }
            bossAnimStep(npc, m, { bankFactor: 0.025, recordTrail: m.clock <= 34 || (m.clock >= 46 && m.clock <= 62), trailRate: 2 });
            if (m.clock >= 78) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 26 : 42; }
            return;
        }

        // ---- ATTACK: Angled Power Pole Extend Snipe ----
        if (m.stage === 'extend') {
            if (m.clock <= 13) {
                const leadX = p.X + Math.max(-95, Math.min(95, player.velocity.X * 10));
                const leadY = p.Y + Math.max(-65, Math.min(65, player.velocity.Y * 8));
                m.dir = leadX >= c.X ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir;
                m.poleAngle = clampPoleAngle(leadX - c.X, leadY - c.Y, m.dir);
            }
            npc.velocity = Vector2.new(npc.velocity.X * 0.65, m.flying ? npc.velocity.Y * 0.65 : npc.velocity.Y);
            m.frame = m.clock < 16 ? 16 : 18;
            if (m.clock === 20) {
                bossImpulse(m, 1.30, 0.78, m.dir * 0.14);
                bossCameraShake(c, 3.5, 8, m.poleAngle);
                sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.85, 0.28, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0.015, bobAmp: m.flying ? 2 : 0 });
            if (m.clock >= 54) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 22 : 38; }
            return;
        }

        // ---- CHASE / SPACING ----
        m.cooldown--;
        if (m.teleClock >= (m.flying ? (enraged ? 115 : 155) : (enraged ? 195 : 275)) || (dist > 540 && m.teleClock > 75)) {
            if (m.flying) beginAttack(npc, player, m, 'zanzoken', enraged);
            else { m.stage = 'teleport'; m.clock = 0; m.frame = 21; }
            return;
        }

        if (m.cooldown <= 0) {
            const mode = chooseAttack(dist, Math.abs(p.Y - c.Y), m, enraged);
            if (mode) { beginAttack(npc, player, m, mode, enraged); return; }
        }

        const predictX = p.X + Math.max(-100, Math.min(100, player.velocity.X * 10));
        const predictY = p.Y + Math.max(-80, Math.min(80, player.velocity.Y * 10));
        const dx = predictX - c.X;
        const speed = m.flying ? (enraged ? 8.6 : 7.0) : (enraged ? 5.8 : 4.5);
        const walk = Math.abs(dx) > 36 ? Math.sign(dx) * speed : 0;

        if (m.flying) {
            const dy = (predictY - 32) - c.Y;
            const targetY = Math.max(-7.5, Math.min(7.5, dy * 0.075));
            npc.velocity = Vector2.new(npc.velocity.X * 0.82 + walk * 0.18, npc.velocity.Y * 0.82 + targetY * 0.18);
            // Ride Flying Nimbus in midair instead of ground-running on air!
            m.frame = Math.floor(m.age / 6) % 4;
            bossAnimStep(npc, m, { bankFactor: 0.032, maxBank: 0.28, bobAmp: 3, recordTrail: enraged, trailRate: 4 });
        } else {
            npc.velocity = Vector2.new(npc.velocity.X * 0.80 + walk * 0.20, npc.velocity.Y);
            if (npc.collideY && (npc.collideX || (p.Y < c.Y - 76 && dist < 175))) {
                npc.velocity = Vector2.new(npc.velocity.X, -8.8);
                bossImpulse(m, 0.82, 1.24, 0);
            }
            if (!npc.collideY && Math.abs(npc.velocity.Y) > 1.2) {
                m.frame = npc.velocity.Y < 0 ? 4 : 5;
            } else if (Math.abs(npc.velocity.X) > 0.7) {
                const cadence = Math.max(4, Math.round(7 - Math.abs(npc.velocity.X) * 0.45));
                m.frame = 10 + Math.floor(m.age / cadence) % 6;
            } else {
                m.frame = 6 + Math.floor(m.age / 11) % 4;
            }
            bossAnimStep(npc, m, { bankFactor: 0.022, maxBank: 0.16, recordTrail: enraged && Math.abs(npc.velocity.X) > 4.5, trailRate: 4 });
        }
    }
}
