import {
    bossAnimInit, bossAnimStep, bossImpulse, bossDrawSprite, bossDustBurst
} from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';
import { startFnfDuel, isFnfDuelActive, abortFnfDuel } from './../../FNF/FnfRhythmUI.js';

const { Vector2 } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const { SoundID } = Terraria.ID;
const NEW_ITEM = 'int NewItem(int X, int Y, int Width, int Height, int Type, int Stack, bool noBroadcast, int pfix, NewItemOwnership ownership)';

// Verified numeric dust IDs (avoid missing mobile DustID static fields!)
const DUST_CYAN = 172;
const DUST_GOLD = 159;
const DUST_RED = 60;

const state = new Map();
let intro = null;

export function boyfriendIntro() {
    if (!intro || Main.gameMenu) return null;
    const npc = Main.npc[intro.id];
    return npc && npc.active && npc.type === ModNPC.getTypeByName('BoyfriendBoss') ? intro : null;
}

export function finishBoyfriendIntro(id) {
    if (intro && intro.id === id) intro.done = true;
}

function memory(npc) {
    let m = state.get(npc.whoAmI);
    if (!m) {
        m = bossAnimInit({
            age: 0,
            stage: 'arrive', // 'arrive' | 'dialogue' | 'duel' | 'victory' | 'failed'
            clock: 0,
            frame: 0,
            dir: 1,
            duelStarted: false,
            rewardDropped: false,
        });
        state.set(npc.whoAmI, m);
    }
    return m;
}

function dropVictoryLoot(npc) {
    try {
        const micType = ModItem.getTypeByName('BoyfriendMicStick');
        const x = Math.round(npc.position.X), y = Math.round(npc.position.Y);
        if (micType > 0) {
            Terraria.Item[NEW_ITEM](x, y, npc.width, npc.height, micType, 1, false, 0, null);
        }
        Terraria.Item[NEW_ITEM](x, y, npc.width, npc.height, Terraria.ID.ItemID.GoldCoin, 12, false, 0, null);
        for (let i = 0; i < 4; i++) {
            Terraria.Item[NEW_ITEM](x, y, npc.width, npc.height, Terraria.ID.ItemID.Heart, 1, false, 0, null);
        }
    } catch (e) {
        tl.log('[BoyfriendBoss] victory loot drop failed: ' + e);
    }
}

function vanishBoyfriend(npc, victory) {
    const c = npc.Center;
    bossDustBurst(c.X, c.Y, 24, victory ? DUST_CYAN : DUST_RED, 5.2, 1.35, true);
    bossDustBurst(c.X, c.Y, 14, DUST_GOLD, 4.0, 1.15, true);
    sound(victory ? SoundID.Item4 : SoundID.Item8, c.X, c.Y, 0.9, victory ? 0.2 : -0.25, 0);
    state.delete(npc.whoAmI);
    if (intro && intro.id === npc.whoAmI) intro = null;
    npc.life = 0;
    npc.active = false;
}

export class BoyfriendBoss extends ModNPC {
    constructor() { super(); this.Texture = 'NPCs/Bosses/' + this.constructor.name; }

    SetStaticDefaults() {
        Main.npcFrameCount[this.Type] = 10;
        Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);
        this.Music = Terraria.ID.MusicID.None;
        this.BestiaryRarityStars = 5;
    }

    SetDefaults() {
        const n = this.NPC;
        n.width = 28;
        n.height = 46;
        n.aiStyle = -1;
        n.boss = true;
        n.dontTakeDamage = true;
        n.immortal = true;
        n.lifeMax = 1000;
        n.damage = 0;
        n.defense = 999;
        n.knockBackResist = 0;
        n.noGravity = false;
        n.noTileCollide = false;
        n.npcSlots = 10;
        n.HitSound = SoundID.NPCHit1;
        n.DeathSound = SoundID.NPCDeath1;
        n.value = ModNPC.NPCValue(0, 12, 0, 0);
    }

    OnSpawn(npc) {
        state.delete(npc.whoAmI);
    }

    ModifyNPCLoot(loot) {
        loot.Add(ItemDropRule.Common(ModItem.getTypeByName('BoyfriendMicStick'), 1, 1, 1));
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

    PreDraw(npc, spriteBatch, screenPos) {
        const m = state.get(npc.whoAmI);
        if (!m) return true;
        try {
            const texture = Terraria.GameContent.TextureAssets.Npc[npc.type].Value;
            if (!texture) return true;
            drawGlow(npc.Center.X, npc.Center.Y, 36, glow(65, 225, 255, m.stage === 'victory' ? 0.55 : 0.28));
            bossDrawSprite(spriteBatch, texture, npc, screenPos, m, {
                fw: 96, fh: 112, ox: 48, oy: 95,
                trailColor: [70, 230, 255],
            });
            return false;
        } catch (_) {
            return true;
        }
    }

    AI(npc) {
        const m = memory(npc);
        m.age++;
        m.clock++;
        npc.dontTakeDamage = true;
        npc.damage = 0;
        npc.timeLeft = 180;

        npc.TargetClosest(false);
        const player = Main.player[npc.target];
        if (!player || !player.active || player.dead) {
            if (isFnfDuelActive()) abortFnfDuel(false);
            vanishBoyfriend(npc, false);
            return;
        }

        const c = npc.Center, p = player.Center;
        m.dir = p.X >= c.X ? 1 : -1;
        npc.direction = m.dir;
        npc.spriteDirection = m.dir;
        light(c.X, c.Y, 0.2, 0.65, 0.85);

        // 1. Arrival drop-in with musical sparkles
        if (m.stage === 'arrive') {
            npc.velocity = Vector2.new(npc.velocity.X * 0.8, npc.velocity.Y);
            m.frame = Math.floor(m.age / 7) % 4;
            if (m.clock === 1) {
                bossImpulse(m, 0.82, 1.24, 0);
                bossDustBurst(c.X, c.Y, 16, DUST_CYAN, 4.0, 1.2, true);
                sound(SoundID.Item4, c.X, c.Y, 0.85, 0.2, 0);
            }
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            if (m.clock >= 20) {
                m.stage = 'dialogue';
                m.clock = 0;
                intro = { id: npc.whoAmI, done: false, rendered: false };
            }
            return;
        }

        // 2. Short intro dialogue before opening the full-screen FNF rhythm battle
        if (m.stage === 'dialogue') {
            npc.velocity = Vector2.new(0, npc.velocity.Y);
            m.frame = Math.floor(m.age / 7) % 4;
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            if (!intro || intro.id !== npc.whoAmI || intro.done || (m.clock > 600 && !intro.rendered)) {
                intro = null;
                m.stage = 'duel';
                m.clock = 0;
                m.duelStarted = false;
            }
            return;
        }

        // 3. Active FNF Blammed (Hard) rhythm duel
        if (m.stage === 'duel') {
            npc.velocity = Vector2.new(0, npc.velocity.Y);
            m.frame = Math.floor(m.age / 6) % 4;
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            if (!m.duelStarted) {
                m.duelStarted = true;
                const npcId = npc.whoAmI;
                startFnfDuel(npcId, (won) => {
                    const targetNpc = Main.npc[npcId];
                    const cur = state.get(npcId);
                    if (!targetNpc || !targetNpc.active || !cur) return;
                    if (won) {
                        cur.stage = 'victory';
                        cur.clock = 0;
                        cur.frame = 8;
                        if (!cur.rewardDropped) {
                            cur.rewardDropped = true;
                            dropVictoryLoot(targetNpc);
                        }
                        bossImpulse(cur, 1.28, 0.78, 0);
                    } else {
                        // Instant-fail rule: Boyfriend immediately disappears on the first miss!
                        cur.stage = 'failed';
                        cur.clock = 0;
                        cur.frame = 9;
                        vanishBoyfriend(targetNpc, false);
                    }
                });
            } else if (!isFnfDuelActive() && m.clock > 15) {
                // Safety fallback if the FNF UI closed unexpectedly
                vanishBoyfriend(npc, false);
            }
            return;
        }

        // 4. Victory celebration in-world after returning from Full Combo!
        if (m.stage === 'victory') {
            npc.velocity = Vector2.new(0, npc.velocity.Y);
            m.frame = 8; // Victory peace sign
            if (m.clock % 6 === 0) {
                dust(c.X + (Math.random() - 0.5) * 32, c.Y - 12, m.clock % 12 === 0 ? DUST_CYAN : DUST_GOLD, (Math.random() - 0.5) * 2, -2.4, 1.25, true);
            }
            bossAnimStep(npc, m, { bankFactor: 0, targetRot: 0 });
            // Wait until the player dismisses the victory modal, then hold a brief peace-sign pose and vanish!
            if (!isFnfDuelActive() && m.clock >= 50) {
                vanishBoyfriend(npc, true);
            }
            return;
        }

        // 5. Failed safety cleanup
        vanishBoyfriend(npc, false);
    }
}
