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
const NEW_PROJ = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const SOLID = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const memories = new Map();
let intro = null;
export function sailorIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('SailorMoonBoss') ? intro : null;
}
export function finishSailorIntro(id) { if (intro && intro.id === id) intro.done = true; }
function memory(npc) {
    let m = memories.get(npc.whoAmI);
    if (!m) { m = { stage: 'portal', clock: 0, age: 0, cooldown: 72, last: '', serial: 0, angle: 0, dir: 1, frame: 0, routeTime: 0, routeIndex: -1, rx: 180, ry: -90 }; memories.set(npc.whoAmI, m); }
    return m;
}
// Frame-local wand-tip pixels relative to the 96x112 sprite and its bottom anchor.
// Kept together so artwork and both collision/visual beam origin can stay aligned.
const WAND_TIPS = [[59,49],[59,49],[59,49],[59,49],[59,49],[59,48],[59,47],[59,48],[71,62],[71,61],[71,60],[71,61],[77,42],[75,38],[73,36],[71,35],[79,55],[79,56],[79,59],[79,60]];
function wandTip(npc, m) {
    const tip = WAND_TIPS[m.frame] || WAND_TIPS[4], dir = npc.direction || 1;
    return { X: npc.Center.X + (tip[0] - 48) * dir, Y: npc.position.Y + npc.height + tip[1] - 95 };
}
export function moonBeamPose(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return null;
    const npc = Main.npc[id], m = memories.get(id);
    if (!npc || !npc.active || npc.type !== ModNPC.getTypeByName('SailorMoonBoss') || !m || m.stage !== 'beam' || m.serial !== serial) return null;
    const a = m.angle, tip = wandTip(npc, m), x0 = tip.X, y0 = tip.Y;
    let length = 560;
    for (let d = 8; d <= 560; d += 8) {
        try { if (SOLID(Vector2.new(x0 + Math.cos(a) * d - 2, y0 + Math.sin(a) * d - 2), 4, 4)) { length = Math.max(0, d - 8); break; } }
        catch (e) { length = 0; break; }
    }
    return { x0, y0, x1: x0 + Math.cos(a) * length, y1: y0 + Math.sin(a) * length, angle: a, length, active: m.clock >= 46 && m.clock <= 72, clock: m.clock };
}
// A successful beam hit heals the caster like the player's Moon Stick (max 14 per cast).
export function moonBossBeamHit(id, serial) {
    if (id < 0 || id >= Main.maxNPCs) return;
    const npc = Main.npc[id], m = memories.get(id);
    if (!npc || !npc.active || npc.life <= 0 || npc.type !== ModNPC.getTypeByName('SailorMoonBoss') || !m || m.stage !== 'beam' || m.serial !== serial || m.clock < 46 || m.clock > 72) return;
    const heal = Math.max(0, Math.min(2, 14 - (m.healed || 0), npc.lifeMax - npc.life));
    if (!heal) return;
    npc.life += heal; m.healed = (m.healed || 0) + heal;
    try { npc.HealEffect(heal, true); } catch (e) { }
}
function shot(npc, player, m, offset, speed, damage, small) {
    const p = player.Center, tip = wandTip(npc, m);
    const angle = Math.atan2(p.Y - tip.Y, p.X - tip.X) + offset;
    try {
        Terraria.Projectile[NEW_PROJ](npc.GetSpawnSource_ForProjectile(), Vector2.new(tip.X, tip.Y), Vector2.new(Math.cos(angle) * speed, Math.sin(angle) * speed),
            ModProjectile.getTypeByName('MoonBossStar'), damage, 2, Main.myPlayer, small ? 1 : 0, 0, 0, null);
    } catch (e) { tl.log('[Sailor Moon] crescent attack failed: ' + e); }
}
function begin(npc, player, m, next) {
    m.stage = next; m.last = next; m.clock = 0; m.dir = player.Center.X >= npc.Center.X ? 1 : -1;
    if (next !== 'beam') return;
    npc.direction = m.dir; m.frame = 12; m.healed = 0;
    const p = wandTip(npc, m);
    m.angle = Math.atan2(player.Center.Y - p.Y, player.Center.X - p.X); m.serial++;
    try {
        Terraria.Projectile[NEW_PROJ](npc.GetSpawnSource_ForProjectile(), npc.Center, Vector2.new(0, 0), ModProjectile.getTypeByName('MoonBossBeam'),
            npc.life < npc.lifeMax * 0.5 ? 46 : 38, 2, Main.myPlayer, npc.whoAmI, m.serial, 0, null);
    } catch (e) { tl.log('[Sailor Moon] beam attack failed: ' + e); }
}
function pickRoute(npc, player, m) {
    // Repeatedly move to both sides and above/below rather than locking to one side.
    const positions = [[-230,-110], [230,-110], [-150,-200], [150,-200], [-250,20], [250,20]];
    let choices = positions.map((p, i) => i).filter(i => i !== m.routeIndex);
    const otherSide = choices.filter(i => Math.sign(positions[i][0]) !== Math.sign(npc.Center.X - player.Center.X));
    if (otherSide.length && Math.random() < 0.65) choices = otherSide;
    m.routeIndex = choices[Math.floor(Math.random() * choices.length)];
    m.rx = positions[m.routeIndex][0]; m.ry = positions[m.routeIndex][1];
    m.routeTime = 65 + Math.floor(Math.random() * 56);
}
function chooseMove(m) {
    const opts = ['volley', 'charged', 'beam'].filter(v => v !== m.last);
    return opts[Math.floor(Math.random() * opts.length)];
}
let drawError = false;
// Music is allowed only after the arrival and dialogue have completed.
export function sailorFightReady(npc) { const m=memories.get(npc.whoAmI); return !!m && !['portal','dialogue'].includes(m.stage); }
export class SailorMoonBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }
    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 20;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None; this.BestiaryRarityStars = 2;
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
    PreDraw(npc, spriteBatch, screenPos) {
        const m = memory(npc);
        try {
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;
            if (m.stage === 'portal') {
                const ring = fxTexture('Ring'), c = npc.Center;
                const appear = Math.min(1, m.clock / 20), vanish = Math.min(1, Math.max(0, (100 - m.clock) / 18));
                const alpha = appear * vanish;
                drawGlow(c.X, c.Y, 55 * alpha, glow(255, 120, 220, 0.4 * alpha));
                if (ring) {
                    drawFX(ring, c.X, c.Y, glow(255, 165, 235, 0.9 * alpha), m.clock * 0.045, ring.Width / 2, ring.Height / 2, 0.8 * alpha, 0.8 * alpha);
                    drawFX(ring, c.X, c.Y, glow(255, 225, 150, 0.55 * alpha), -m.clock * 0.035, ring.Width / 2, ring.Height / 2, 0.58 * alpha, 0.58 * alpha);
                }
                if (m.clock < 16) return false;
            }
            let tint = Color.new(255, 255, 255, 255);
            try { tint = Terraria.Lighting['Color GetColor(int x, int y)'](Math.floor(npc.Center.X / 16), Math.floor(npc.Center.Y / 16)); } catch (e) { }
            const frame = Rectangle.new(0, m.frame * 112, 96, 112);
            const scale = m.stage === 'portal' ? Math.max(0.15, Math.min(1, (m.clock - 16) / 25)) : 1;
            spriteBatch[DRAW](texture, Vector2.new(npc.Center.X - screenPos.X, npc.position.Y + npc.height - screenPos.Y), frame, tint, 0,
                Vector2.new(48, 95), Vector2.new(scale, scale), npc.direction < 0 ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None, 0);
            surgeDraw(npc, m, 255, 150, 215);
            if (m.stage === 'volley' || m.stage === 'charged' || m.stage === 'beam') {
                const tip = wandTip(npc, m);
                drawGlow(tip.X, tip.Y, m.stage === 'beam' ? 23 : 12, glow(255, 150, 205, 0.55));
            }
            return false;
        } catch (e) { if (!drawError) { drawError = true; tl.log('[Sailor Moon] draw unavailable: ' + e); } return true; }
    }
    AI(npc) {
        if (npc.target < 0 || npc.target >= Main.maxPlayers || !Main.player[npc.target] || !Main.player[npc.target].active || Main.player[npc.target].dead) npc.TargetClosest(true);
        const player = npc.target >= 0 && npc.target < Main.maxPlayers ? Main.player[npc.target] : null;
        const m = memory(npc);
        if (!player || !player.active || player.dead) {
            if (intro && intro.id === npc.whoAmI) intro = null;
            npc.damage = 0; npc.dontTakeDamage = true; npc.velocity = Vector2.new(0, -8); npc.EncourageDespawn(10); return;
        }
        const phase2 = npc.life < npc.lifeMax * 0.5;
        m.age++; m.clock++; npc.damage = 0;
        npc.direction = m.stage === 'beam' ? m.dir : (player.Center.X >= npc.Center.X ? 1 : -1);
        npc.spriteDirection = -npc.direction;
        if (m.stage === 'portal') {
            npc.dontTakeDamage = true; npc.velocity = Vector2.new(0, 0); m.frame = Math.min(3, Math.floor(m.clock / 22));
            if (m.clock === 1) sound(Terraria.ID.SoundID.Item29, npc.Center.X, npc.Center.Y, 0.8, 0.25, 0);
            if (m.clock >= 100) { m.stage = 'dialogue'; m.clock = 0; intro = { id: npc.whoAmI, done: false }; }
            return;
        }
        if (m.stage === 'dialogue') {
            npc.dontTakeDamage = true; npc.velocity = Vector2.new(0, 0); m.frame = 4 + Math.floor(m.clock / 12) % 4;
            if (intro && (intro.done || (m.clock > 600 && !intro.rendered))) {
                if (!intro.rendered) tl.log('[Sailor Moon] dialogue UI unavailable; starting fight');
                intro = null; m.stage = 'hover'; m.clock = 0; m.cooldown = 65; m.routeTime = 0;
            }
            return;
        }
        npc.dontTakeDamage = false;
        surgeBegin(npc, m, 'hover');
        if (m.stage === 'surge') {
            npc.velocity = Vector2.new(npc.velocity.X * .8, npc.velocity.Y * .8); m.frame = 12 + Math.floor(m.clock / 10) % 4;
            if (m.clock >= 62) { m.stage = 'hover'; m.clock = 0; m.routeTime = 0; m.cooldown = 35; }
            return;
        }
        if (m.stage === 'hover') {
            if (--m.routeTime <= 0) pickRoute(npc, player, m);
            const desiredX = player.Center.X + m.rx, desiredY = player.Center.Y + m.ry;
            const vx = Math.max(-6.4, Math.min(6.4, (desiredX - npc.Center.X) * 0.055));
            const vy = Math.max(-5.2, Math.min(5.2, (desiredY - npc.Center.Y) * 0.055));
            npc.velocity = Vector2.new(npc.velocity.X * 0.87 + vx * 0.13, npc.velocity.Y * 0.87 + vy * 0.13);
            m.frame = Math.hypot(npc.velocity.X, npc.velocity.Y) > 1.0 ? 8 + Math.floor(m.age / 7) % 4 : 4 + Math.floor(m.age / 10) % 4;
            if (--m.cooldown <= 0) begin(npc, player, m, chooseMove(m));
            return;
        }
        npc.velocity = Vector2.new(npc.velocity.X * 0.88, npc.velocity.Y * 0.88);
        if (m.stage === 'volley') {
            m.frame = 16 + Math.min(3, Math.floor((m.clock % 14) / 3));
            if (m.clock === 24 || m.clock === 38 || m.clock === 52 || (phase2 && m.clock === 66)) {
                shot(npc, player, m, 0, 11, phase2 ? 30 : 24, true);
                if (phase2 && m.clock === 52) { shot(npc, player, m, -.23, 10, 25, true); shot(npc, player, m, .23, 10, 25, true); }
                sound(Terraria.ID.SoundID.Item9, npc.Center.X, npc.Center.Y, 0.6, 0.3, 0);
            }
            if (m.clock >= (phase2 ? 82 : 68)) { m.stage = 'hover'; m.cooldown = phase2 ? 30 : 48; m.routeTime = 0; }
        } else if (m.stage === 'charged') {
            // The same larger charged crescent the Moon Stick casts on release.
            m.frame = (m.clock < 35 || (phase2 && m.clock >= 46 && m.clock < 59)) ? 12 + Math.min(3, Math.floor((m.clock % 24) / 6)) : 16 + Math.min(3, Math.floor((m.clock % 20) / 5));
            if (m.clock === 35 || (phase2 && m.clock === 59)) {
                shot(npc, player, m, 0, 12, phase2 ? 36 : 30, false);
                sound(Terraria.ID.SoundID.Item8, npc.Center.X, npc.Center.Y, 0.7, 0.3, 0);
            }
            if (m.clock >= (phase2 ? 76 : 58)) { m.stage = 'hover'; m.cooldown = phase2 ? 30 : 48; m.routeTime = 0; }
        } else if (m.stage === 'beam') {
            m.frame = m.clock < 32 ? 12 + Math.min(3, Math.floor(m.clock / 8)) : 16 + Math.min(3, Math.floor((m.clock - 32) / 10));
            if (m.clock === 45) sound(Terraria.ID.SoundID.Item72, npc.Center.X, npc.Center.Y, 0.8, 0.2, 0);
            if (m.clock >= 90) { m.stage = 'hover'; m.cooldown = phase2 ? 40 : 60; m.routeTime = 0; }
        }
    }
}
