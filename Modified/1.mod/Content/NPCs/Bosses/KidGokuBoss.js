import { surgeBegin, surgeDraw } from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound } from './../../Sticks/StickKit.js';

const { Vector2, Color, Rectangle, Effects } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const NEW_PROJECTILE = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const solid = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const ground = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height, bool acceptTopSurfaces)'];
const state = new Map();
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
let drawErrorLogged = false;
let intro = null;
export function gokuIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('KidGokuBoss') ? intro : null;
}
export function finishGokuIntro(id) { if (intro && intro.id === id) intro.done = true; }
function memory(npc) {
    let m = state.get(npc.whoAmI);
    if (!m) { m = { age: 0, stage: 'ride', clock: 0, frame: 0, cooldown: 65, teleClock: 0, dir: 1, serial: 0, cycle: 0, lastMode: '', scaled: false, flying: false, airTicks: 0, groundTicks: 0 }; state.set(npc.whoAmI, m); }
    return m;
}
// The same current-pose description drives rendering and collision; one attack
// projectile is attached to this exact NPC and serial, never a detached spear.
export function gokuPolePose(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return null;
    const npc = Main.npc[id], m = state.get(id);
    if (!npc || !npc.active || npc.type !== ModNPC.getTypeByName('KidGokuBoss') || !m || m.serial !== serial) return null;
    if (m.stage !== 'sweep' && m.stage !== 'extend' && m.stage !== 'rush' && m.stage !== 'poleCombo' && m.stage !== 'teleCombo') return null;
    const dir = m.dir, c = npc.Center, t = m.clock;
    // Relative to the 96x112 frame center (48,56), measured from the
    // player-width sprite. Flipping the sprite reverses the X offsets.
    const anchors = m.frame === 18 ? [-5, 0, 24, 0]
        : m.frame >= 19 ? [-11, -8, 16, 10] : [-11, -9, 19, 11];
    const x0 = c.X + dir * anchors[0], y0 = c.Y + anchors[1];
    const baseX = c.X + dir * anchors[2], baseY = c.Y + anchors[3];
    let extra = 0, active = false, drawExtra = false;
    if (m.stage === 'sweep') active = t >= 12 && t <= 26;
    else if (m.stage === 'rush') active = t >= 16 && t <= 44;
    else if (m.stage === 'teleCombo') { const phase = (t - 1) % 36; active = phase >= 19 && phase <= 29; }
    else {
        if (m.stage === 'extend') {
            if (t >= 18 && t < 30) extra = 160 * (t - 18) / 12;
            else if (t >= 30 && t <= 39) extra = 160;
            else if (t > 39 && t < 51) extra = 160 * (51 - t) / 12;
            active = t >= 20 && t <= 42;
        } else {
            if (t >= 49 && t < 60) extra = 120 * (t - 49) / 11;
            else if (t >= 60 && t <= 67) extra = 120;
            else if (t > 67 && t < 78) extra = 120 * (78 - t) / 11;
            active = (t >= 8 && t <= 16) || (t >= 26 && t <= 34) || (t >= 51 && t <= 70);
        }
        if (extra > 0) {
            let allowed = extra;
            for (let d = 2; d <= extra; d += 2) {
                if (solid(Vector2.new(baseX + dir * d - 1, baseY - 1), 2, 2)) { allowed = Math.max(0, d - 2); break; }
            }
            extra = Math.min(extra, allowed);
        }
        drawExtra = extra > 1;
    }
    return { npc, mode: m.stage, time: t, dir, x0, y0,
        x1: baseX + dir * extra, y1: baseY, baseX, baseY, extra, active, drawExtra };
}
function spawnPole(npc, m, damage) {
    m.serial++;
    try {
        Terraria.Projectile[NEW_PROJECTILE](npc.GetSpawnSource_ForProjectile(), npc.Center, Vector2.new(0, 0),
            ModProjectile.getTypeByName('PowerPoleThrust'), damage, 4, Main.myPlayer, npc.whoAmI, m.serial, 0, null);
    } catch (e) { tl.log('[Kid Goku] pole attack: ' + e); }
}
function beginAttack(npc, m, mode, enraged) {
    m.stage = mode; m.lastMode = mode; m.clock = 0; m.dir = npc.direction;
    m.frame = mode === 'extend' ? 18 : mode === 'teleCombo' ? 21 : 16;
    if (mode !== 'teleCombo' && mode !== 'kiCombo') {
        const damage = mode === 'extend' ? (enraged ? 112 : 92) : mode === 'rush' ? (enraged ? 96 : 78)
            : mode === 'poleCombo' ? (enraged ? 98 : 80) : (enraged ? 104 : 84);
        spawnPole(npc, m, damage);
        sound(Terraria.ID.SoundID.Item1, npc.Center.X, npc.Center.Y, 0.65, -0.4, 0);
    }
}
function fireKi(npc, player, enraged, shot) {
    const c = npc.Center, p = player.Center, x = c.X + npc.direction * 14, y = c.Y - 2;
    const leadX = Math.max(-100, Math.min(100, player.velocity.X * 12));
    const leadY = Math.max(-80, Math.min(80, player.velocity.Y * 12));
    const a = Math.atan2(p.Y + leadY - y, p.X + leadX - x) + (shot === 0 ? -0.08 : shot === 1 ? 0.08 : 0);
    const speed = shot === 2 ? 9 : 8;
    try {
        Terraria.Projectile[NEW_PROJECTILE](npc.GetSpawnSource_ForProjectile(), Vector2.new(x, y), Vector2.new(Math.cos(a) * speed, Math.sin(a) * speed),
            ModProjectile.getTypeByName('GokuKiBlast'), shot === 2 ? (enraged ? 88 : 72) : (enraged ? 68 : 55), 2, Main.myPlayer, shot === 2 ? 1 : 0, 0, 0, null);
        sound(Terraria.ID.SoundID.Item12, c.X, c.Y, 0.7, shot === 2 ? -0.2 : 0.15, 0);
    } catch (e) { tl.log('[Kid Goku] ki blast: ' + e); }
}

function teleportNear(npc, player) {
    // Search for open standing room with solid ground. Never put the boss inside blocks.
    const p = player.Center, w = npc.width, h = npc.height;
    const offsets = [110, -110, 160, -160, 210, -210];
    for (let n = 0; n < offsets.length; n++) {
        const x = Math.floor(p.X + offsets[n] - w / 2);
        for (let dy = -96; dy <= 240; dy += 8) {
            const y = Math.floor(p.Y + dy);
            if (x < 32 || y < 32 || x + w >= Main.maxTilesX * 16 - 32 || y + h >= Main.maxTilesY * 16 - 32) continue;
            try {
                if (!solid(Vector2.new(x, y), w, h) && ground(Vector2.new(x, y + h), w, 8, true)) {
                    npc.position = Vector2.new(x, y); npc.velocity = Vector2.new(0, 0); return true;
                }
            } catch (e) { return false; }
        }
    }
    return false; // no safe floor: leave Goku where he is and resume the fight
}
function teleportStrike(npc, player, flying, side) {
    const actual = player.Center, w = npc.width, h = npc.height;
    const p = { X: actual.X + Math.max(-28, Math.min(28, player.velocity.X * 5)), Y: actual.Y + Math.max(-20, Math.min(20, player.velocity.Y * 5)) };
    for (const dist of [72, 88, 112, 136]) for (const sign of [side, -side]) {
        const x = Math.floor(p.X + sign * dist - w / 2);
        if (Math.abs(x + w / 2 - actual.X) < 60 || Math.sign(x + w / 2 - actual.X) !== sign) continue;
        const ys = flying ? [p.Y - h / 2, p.Y - h / 2 - 24, p.Y - h / 2 + 24] : [];
        if (!flying) for (let dy = -96; dy <= 160; dy += 8) ys.push(p.Y + dy);
        for (const rawY of ys) {
            const y = Math.floor(rawY);
            if (x < 32 || y < 32 || x + w >= Main.maxTilesX * 16 - 32 || y + h >= Main.maxTilesY * 16 - 32) continue;
            try {
                if (!solid(Vector2.new(x, y), w, h) && (flying || ground(Vector2.new(x, y + h), w, 8, true))) {
                    npc.position = Vector2.new(x, y); npc.velocity = Vector2.new(0, 0); return true;
                }
            } catch (e) { return false; }
        }
    }
    return false;
}
function updateFlight(npc, player, m) {
    let onGround = true;
    try { onGround = ground(Vector2.new(player.position.X, player.position.Y + player.height), player.width, 6, true); } catch (e) { }
    if (onGround) { m.groundTicks++; m.airTicks = 0; }
    else { m.airTicks++; m.groundTicks = 0; }
    if (!m.flying && m.airTicks >= 30) m.flying = true;
    if (m.flying && m.groundTicks >= 25) m.flying = false;
    npc.noGravity = m.flying; npc.noTileCollide = false;
}

function chooseAttack(dist, height, m) {
    let options = [];
    if (height < 55 && dist < 32) options.push('sweep');
    if (height < 72 && dist < 235) options.push('extend');
    if (height < 72 && dist < 300) options.push('rush');
    if (height < 55 && dist < 48) options.push('poleCombo');
    if (height < 250 && dist < 380) options.push('teleCombo');
    if (height < 400 && dist < 500) options.push('kiCombo');
    if (options.length > 1) options = options.filter(x => x !== m.lastMode);
    if (!options.length) return null;
    if (m.flying && options.includes('teleCombo')) options.push('teleCombo');
    return options[Math.floor(Math.random() * options.length)];
}
function applyProgression(npc, m) {
    if (m.scaled) return;
    m.scaled = true;
    // Applied once after normal difficulty scaling, preserving current health fraction.
    const bosses = Terraria.NPC;
    const factor = bosses.downedPlantBoss ? 2.2 : (bosses.downedMechBoss1 && bosses.downedMechBoss2 && bosses.downedMechBoss3) ? 1.6 : 1;
    if (factor !== 1) {
        npc.lifeMax = Math.max(1, Math.round(npc.lifeMax * factor));
        npc.life = Math.max(1, Math.round(npc.life * factor));
        npc.defLifeMax = npc.lifeMax;
    }
}

// Music is allowed only after the arrival and dialogue have completed.
export function gokuFightReady(npc) { const m=state.get(npc.whoAmI); return !!m && !['ride','land','dialogue'].includes(m.stage); }
export class KidGokuBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }
    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 24;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None; this.BestiaryRarityStars = 4;
    }
    SetDefaults() {
        this.NPC.width = 20; this.NPC.height = 38; this.NPC.aiStyle = -1;
        this.NPC.boss = true; this.NPC.dontTakeDamage = true;
        this.NPC.lifeMax = 18000; this.NPC.damage = 80; this.NPC.defense = 30;
        this.NPC.knockBackResist = 0; this.NPC.noGravity = true; this.NPC.noTileCollide = true;
        this.NPC.npcSlots = 10; this.NPC.HitSound = Terraria.ID.SoundID.NPCHit1;
        this.NPC.DeathSound = Terraria.ID.SoundID.NPCDeath1; this.NPC.value = ModNPC.NPCValue(0, 5, 0, 0);
    }
    OnSpawn(npc) { state.delete(npc.whoAmI); }
    ModifyNPCLoot(loot) { loot.Add(ItemDropRule.Common(ModItem.getTypeByName('PowerPoleStick'), 1, 1, 1)); }
    OnKill(npc) { state.delete(npc.whoAmI); if (intro && intro.id === npc.whoAmI) intro = null; }
    CheckActive(npc) { return false; }
    FindFrame(npc, frameHeight) { const f = npc.frame; f.Y = memory(npc).frame * frameHeight; npc.frame = f; }
    PreDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI); if (!m) return true;
        try {
            // Use an explicit bottom anchor: the mobile renderer's placement
            // of tall transparent frames differs from the desktop assumption.
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;
            let tint = Color.new(255, 255, 255, 255);
            try { tint = Terraria.Lighting['Color GetColor(int x, int y)'](Math.floor(npc.Center.X / 16), Math.floor(npc.Center.Y / 16)); } catch (e) { }
            const frame = Rectangle.new(0, m.frame * 112, 96, 112);
            const position = Vector2.new(npc.Center.X - screenPos.X, npc.position.Y + npc.height - screenPos.Y);
            spriteBatch[DRAW](texture, position, frame, tint, 0, Vector2.new(48, 75), Vector2.new(1, 1),
                npc.direction < 0 ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0);
            surgeDraw(npc, m, 255, 180, 70);
            // The TL hook calls PostDraw only when PreDraw returns true.
            this.PostDraw(npc, spriteBatch, screenPos);
            return false;
        } catch (e) {
            if (!drawErrorLogged) { drawErrorLogged = true; tl.log('[Kid Goku] custom draw unavailable: ' + e); }
            return true; // don't make the boss invisible if this renderer fails
        }
    }
    PostDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI); if (!m) return;
        if (m.stage === 'teleCombo') {
            const phase = (m.clock - 1) % 36;
            if (phase >= 7 && phase < 19) drawGlow(npc.Center.X, npc.Center.Y, 15, glow(90, 190, 255, 0.55));
        }
        const p = gokuPolePose(npc.whoAmI, m.serial);
        if (!p || !p.drawExtra) return;
        try {
            const shaft = fxTexture('PoleShaft'), cap = fxTexture('PoleCap');
            if (!shaft || !cap) return;
            const length = Math.max(0, Math.abs(p.x1 - p.baseX));
            const rot = p.dir > 0 ? 0 : Math.PI;
            drawFX(shaft, p.baseX, p.baseY, Color.new(255, 255, 255, 255), rot, 0, shaft.Height / 2, length / shaft.Width, 0.28);
            drawFX(cap, p.x1, p.y1, Color.new(255, 255, 255, 255), rot + Math.PI, 0, cap.Height / 2, 3 / cap.Width, 0.28);
            drawGlow(p.x1, p.y1, 7, glow(255, 190, 80, 0.45));
        } catch (e) { }
    }
    AI(npc) {
        if (npc.target < 0 || npc.target >= Main.maxPlayers || !Main.player[npc.target] || !Main.player[npc.target].active || Main.player[npc.target].dead) npc.TargetClosest(true);
        const player = npc.target >= 0 && npc.target < Main.maxPlayers ? Main.player[npc.target] : null;
        const m = memory(npc);
        applyProgression(npc, m);
        if (!player || !player.active || player.dead) {
            if (intro && intro.id === npc.whoAmI) intro = null;
            npc.dontTakeDamage = true; npc.damage = 0; npc.noGravity = true; npc.noTileCollide = true;
            npc.velocity = Vector2.new(0, -8); npc.EncourageDespawn(10); return;
        }
        const p = player.Center, c = npc.Center;
        const locked = m.stage === 'sweep' || m.stage === 'extend' || m.stage === 'rush' || m.stage === 'poleCombo' || m.stage === 'teleCombo';
        npc.direction = locked ? m.dir : (p.X >= c.X ? 1 : -1); npc.spriteDirection = -npc.direction;
        m.age++; m.clock++;
        if (m.stage === 'ride') {
            npc.dontTakeDamage = true; npc.damage = 0;
            const dx = p.X + 120 - c.X, dy = p.Y - 145 - c.Y, len = Math.max(1, Math.hypot(dx, dy));
            npc.velocity = Vector2.new((npc.velocity.X * 14 + dx / len * Math.min(8, len / 12)) / 15,
                (npc.velocity.Y * 14 + dy / len * Math.min(8, len / 12)) / 15);
            m.frame = Math.floor(m.clock / 8) % 4;
            if (m.clock >= 105) { m.stage = 'land'; m.clock = 0; npc.noGravity = false; npc.noTileCollide = false; npc.velocity = Vector2.new(0, 0); }
            return;
        }
        if (m.stage === 'land') {
            npc.dontTakeDamage = true; npc.damage = 0; m.frame = 4 + Math.floor(m.clock / 9) % 2;
            npc.noGravity = false; npc.noTileCollide = false;
            npc.velocity = Vector2.new(npc.velocity.X * 0.8, npc.velocity.Y);
            let supported = false;
            try { supported = ground(Vector2.new(npc.position.X, npc.position.Y + npc.height), npc.width, 4, true); } catch (e) { }
            if (m.clock > 8 && npc.collideY && supported) {
                m.stage = 'dialogue'; m.clock = 0; intro = { id: npc.whoAmI, done: false };
            } else if (m.clock >= 180) {
                // Never start dialogue in midair on timeout. Try an open spot
                // near the player, then let normal gravity finish the landing.
                teleportNear(npc, player); m.clock = 100;
            }
            return;
        }
        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true; npc.damage = 0; npc.velocity = Vector2.new(0, npc.velocity.Y);
            m.frame = 6 + Math.floor(m.clock / 12) % 4;
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                // If the UI layer could not be installed, do not trap the player indefinitely.
                if (!intro.rendered) tl.log('[Kid Goku] dialogue UI unavailable; starting fight');
                intro = null; m.stage = 'chase'; m.clock = 0; m.cooldown = 55;
            }
            return;
        }
        npc.dontTakeDamage = false; npc.damage = npc.defDamage;
        const enraged = npc.life < npc.lifeMax * 0.5;
        surgeBegin(npc, m, 'chase');
        if (m.stage === 'surge') {
            npc.damage = 0; npc.velocity = Vector2.new(npc.velocity.X * .8, m.flying ? npc.velocity.Y * .8 : npc.velocity.Y);
            m.frame = 6 + Math.floor(m.clock / 10) % 4;
            if (m.clock >= 62) { m.stage = 'chase'; m.clock = 0; m.cooldown = 32; m.teleClock = 0; }
            return;
        }
        updateFlight(npc, player, m);
        m.teleClock++;
        const dist = Math.abs(p.X - c.X);
        if (m.stage === 'teleport') {
            npc.velocity = Vector2.new(0, npc.velocity.Y); m.frame = 21 + Math.min(2, Math.floor(m.clock / 9));
            if (m.clock === 22) { if (m.flying) teleportStrike(npc, player, true, m.dir); else teleportNear(npc, player); }
            if (m.clock >= 36) { m.stage = 'chase'; m.clock = 0; m.teleClock = 0; m.cooldown = 18; }
            return;
        }
        if (m.stage === 'teleCombo') {
            const phase = (m.clock - 1) % 36, strike = Math.floor((m.clock - 1) / 36);
            // No contact damage during the reposition or the visible warning.
            if (phase < 19 || phase > 29) npc.damage = 0;
            if (phase < 7) {
                npc.velocity = Vector2.new(npc.velocity.X * 0.5, m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y);
                m.frame = 21 + Math.min(2, Math.floor(phase / 3));
            } else if (phase === 7) {
                teleportStrike(npc, player, m.flying, strike % 2 === 0 ? -1 : 1);
                m.dir = player.Center.X >= npc.Center.X ? 1 : -1;
                npc.direction = m.dir; npc.spriteDirection = -m.dir; m.frame = 16;
                spawnPole(npc, m, enraged ? 95 : 78);
                sound(Terraria.ID.SoundID.Item7, npc.Center.X, npc.Center.Y, 0.85, 0.2, 0);
            } else if (phase < 19) {
                m.frame = 16;
                npc.velocity = Vector2.new(npc.velocity.X * 0.5, m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y);
            } else if (phase <= 29) {
                m.frame = 16 + Math.min(4, Math.floor((phase - 19) / 2));
                if (phase === 19) sound(Terraria.ID.SoundID.Item1, npc.Center.X, npc.Center.Y, 0.8, 0.05, 0);
                const vx = phase <= 25 ? m.dir * (enraged ? 8.5 : 7) : npc.velocity.X * 0.6;
                npc.velocity = Vector2.new(vx, m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y);
            } else { m.frame = 20; npc.velocity = Vector2.new(npc.velocity.X * 0.6, m.flying ? npc.velocity.Y * 0.5 : npc.velocity.Y); }
            if (m.clock >= 144) { m.stage = 'chase'; m.clock = 0; m.teleClock = 0; m.cooldown = enraged ? 45 : 60; }
            return;
        }
        if (m.stage === 'kiCombo') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.7, m.flying ? npc.velocity.Y * 0.7 : npc.velocity.Y);
            m.frame = m.clock < 12 ? 16 : 18;
            if (m.clock === 16 || m.clock === 26 || m.clock === 36 || (enraged && m.clock === 46)) fireKi(npc, player, enraged, m.clock === 46 ? 0 : (m.clock - 16) / 10);
            if (m.clock >= 53) {
                if (enraged) { m.teleClock = 0; beginAttack(npc, m, 'teleCombo', enraged); }
                else { m.stage = 'chase'; m.clock = 0; m.cooldown = 40; }
            }
            return;
        }
        if (m.stage === 'poleCombo') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.7, m.flying ? npc.velocity.Y * 0.6 : npc.velocity.Y);
            if (m.clock < 22) m.frame = 16 + Math.min(4, Math.floor(m.clock / 4));
            else if (m.clock < 44) m.frame = 20 - Math.min(4, Math.floor((m.clock - 22) / 4));
            else m.frame = 18;
            if (m.clock === 8 || m.clock === 26) sound(Terraria.ID.SoundID.Item1, c.X, c.Y, 0.8, 0.05, 0);
            if (m.clock === 49) sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.85, 0.2, 0);
            if (m.clock >= 82) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 30 : 46; }
            return;
        }
        if (m.stage === 'sweep') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.7, npc.velocity.Y);
            m.frame = m.clock < 10 ? 16 : 16 + Math.min(4, Math.floor((m.clock - 10) / 5));
            if (m.clock === 12) sound(Terraria.ID.SoundID.Item1, c.X, c.Y, 0.9, -0.05, 0);
            if (m.clock >= 38) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 22 : 38; }
            return;
        }
        if (m.stage === 'extend') {
            if (m.clock <= 12) {
                const leadX = p.X + Math.max(-100, Math.min(100, player.velocity.X * 10));
                m.dir = leadX >= c.X ? 1 : -1; npc.direction = m.dir; npc.spriteDirection = -m.dir;
            }
            npc.velocity = Vector2.new(npc.velocity.X * 0.6, npc.velocity.Y);
            m.frame = 18; // two-handed horizontal pose during the visible extension
            if (m.clock === 18) sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.8, 0.25, 0);
            if (m.clock >= 56) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 26 : 43; }
            return;
        }
        if (m.stage === 'rush') {
            if (m.clock < 15) { npc.velocity = Vector2.new(npc.velocity.X * 0.7, npc.velocity.Y); m.frame = 16; }
            else if (m.clock <= 44) {
                npc.velocity = Vector2.new(m.dir * (enraged ? 10.2 : 8.4), npc.velocity.Y);
                m.frame = 16 + Math.floor((m.clock - 15) / 4) % 5;
                if (m.clock === 15) sound(Terraria.ID.SoundID.Item7, c.X, c.Y, 0.8, 0.1, 0);
                if (m.clock > 19 && npc.collideX) m.clock = 45;
            } else { npc.velocity = Vector2.new(npc.velocity.X * 0.65, npc.velocity.Y); m.frame = 20; }
            if (m.clock >= 54) { m.stage = 'chase'; m.clock = 0; m.cooldown = enraged ? 24 : 42; }
            return;
        }
        m.cooldown--;
        if (m.teleClock >= (m.flying ? (enraged ? 105 : 140) : (enraged ? 190 : 270)) || (dist > 520 && m.teleClock > 80)) {
            if (m.flying) beginAttack(npc, m, 'teleCombo', enraged);
            else { m.stage = 'teleport'; m.clock = 0; m.frame = 21; }
            return;
        }
        // Select from attacks appropriate to range and height; avoid immediate repeats.
        if (m.cooldown <= 0) {
            const mode = chooseAttack(dist, Math.abs(p.Y - c.Y), m);
            if (mode) { beginAttack(npc, m, mode, enraged); return; }
        }
        const predictX = p.X + Math.max(-100, Math.min(100, player.velocity.X * 10));
        const predictY = p.Y + Math.max(-80, Math.min(80, player.velocity.Y * 10));
        const dx = predictX - c.X;
        const speed = m.flying ? (enraged ? 8.0 : 6.7) : (enraged ? 5.2 : 4.0);
        const walk = Math.abs(dx) > 30 ? Math.sign(dx) * speed : 0;
        if (m.flying) {
            const dy = predictY - c.Y, targetY = Math.max(-7, Math.min(7, dy * 0.07));
            npc.velocity = Vector2.new(npc.velocity.X * 0.8 + walk * 0.2, npc.velocity.Y * 0.8 + targetY * 0.2);
        } else {
            npc.velocity = Vector2.new(npc.velocity.X * 0.8 + walk * 0.2, npc.velocity.Y);
            if (npc.collideY && (npc.collideX || (p.Y < c.Y - 80 && dist < 160))) npc.velocity = Vector2.new(npc.velocity.X, -8);
        }
        m.frame = walk || m.flying ? 10 + Math.floor(m.age / 6) % 6 : 6 + Math.floor(m.age / 12) % 4;
    }
}
