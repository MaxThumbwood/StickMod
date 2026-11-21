import { Terraria, Modules } from './../../../TL/ModImports.js';
import { GlobalNPC } from './../../../TL/GlobalNPC.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModSystem } from './../../../TL/ModSystem.js';
import { NPCLoader } from './../../../TL/Loaders/NPCLoader.js';
import { fxTexture, drawFX, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound, dust } from './../../Sticks/StickKit.js';

const { Main } = Terraria;
const { Vector2, Color } = Modules;
const { SoundID } = Terraria.ID;

const NEW_NPC = 'int NewNPC(IEntitySource source, int X, int Y, int Type, int Start, float ai0, float ai1, float ai2, float ai3, int Target)';

// Verified numeric dust IDs
const DUST_CLOUD = 16;
const DUST_GOLD = 159;
const DUST_GOLD2 = 228;

// Exact 1 in 200 chance for any natural vanilla critter after defeating any mechanical boss
const DISGUISE_CHANCE = 1 / 200;

// Tell types (randomized per disguised critter):
//   0 = Golden Monkey Tail
//   1 = Golden Crown / Fillet (Jinguzhou)
//   2 = Fiery Golden Eyes (Huoyan Jinjing)
const TELL_TAIL = 0;
const TELL_CROWN = 1;
const TELL_EYES = 2;

const seenCritters = new Map();   // npc.whoAmI -> npc.type
const disguised = new Map();      // npc.whoAmI -> { type, tell, phase, revealed }
const recentlyRevealed = new Map(); // npc.whoAmI -> tick
let drawHookInstalled = false;

const clock = () => Number(Main.GameUpdateCount) || 0;

function isBossAlive() {
    const bossType = ModNPC.getTypeByName('MonkeyKingBoss');
    if (!bossType) return false;
    for (let i = 0; i < Main.maxNPCs; i++) {
        const n = Main.npc[i];
        if (n && n.active && n.type === bossType) return true;
    }
    return false;
}

function hasActiveDisguise() {
    for (const [idx, info] of Array.from(disguised.entries())) {
        const n = Main.npc[idx];
        if (!n || !n.active || n.type !== info.type) {
            disguised.delete(idx);
        }
    }
    return disguised.size > 0;
}

function wasJustRevealed(npc) {
    if (!npc) return false;
    const t = recentlyRevealed.get(npc.whoAmI);
    if (t === undefined) return false;
    if (Math.abs(clock() - t) <= 2) return true;
    recentlyRevealed.delete(npc.whoAmI);
    return false;
}

function isEligibleVanillaCritter(npc) {
    if (!npc || !npc.active || npc.life <= 0) return false;
    if (NPCLoader.isModType(npc.type)) return false;
    if (npc.boss || npc.townNPC || npc.SpawnedFromStatue) return false;
    try {
        if (Terraria.ID.NPCID.Sets.TownCritter[npc.type]) return false;
        if (Terraria.ID.NPCID.Sets.IsGoldCritter[npc.type]) return false;
        const counts = !!Terraria.ID.NPCID.Sets.CountsAsCritter[npc.type];
        const catchable = (Number(npc.catchItem) || 0) > 0;
        return counts || catchable;
    } catch (_) {
        return (Number(npc.catchItem) || 0) > 0;
    }
}

function getDisguise(npc) {
    if (!npc) return null;
    const d = disguised.get(npc.whoAmI);
    if (!d) return null;
    if (!npc.active || npc.type !== d.type) {
        disguised.delete(npc.whoAmI);
        return null;
    }
    return d;
}

/** Dramatic 72-Transformations reveal: vanishes the critter in golden cloud smoke and spawns MonkeyKingBoss! */
export function exposeMonkeyKingDisguise(npc) {
    const d = getDisguise(npc);
    if (!d || d.revealed) return false;
    d.revealed = true;
    disguised.delete(npc.whoAmI);
    seenCritters.delete(npc.whoAmI);
    recentlyRevealed.set(npc.whoAmI, clock());

    const bossType = ModNPC.getTypeByName('MonkeyKingBoss');
    if (!bossType || isBossAlive()) return false;

    const sx = Math.round(npc.Center.X);
    const sy = Math.round(npc.position.Y + npc.height);

    // Burst of golden smoke & sparks masking the shapeshift
    for (let i = 0; i < 18; i++) {
        const ang = (Math.PI * 2 * i) / 18;
        const sp = 2.5 + Math.random() * 3.5;
        dust(sx, sy - 10, DUST_CLOUD, Math.cos(ang) * sp, Math.sin(ang) * sp - 0.8, 1.35, true);
        dust(sx, sy - 10, i % 2 === 0 ? DUST_GOLD : DUST_GOLD2, Math.cos(ang) * (sp + 1.2), Math.sin(ang) * (sp + 1.2) - 1, 1.25, true);
    }
    sound(SoundID.Item82, sx, sy, 0.9, 0.2, 0);

    // Dismiss the disguised critter cleanly without critter gore or loot
    npc.life = 0;
    npc.active = false;

    try {
        const src = npc.GetSpawnSource_ForNPCFromNPCAI ? npc.GetSpawnSource_ForNPCFromNPCAI() : Terraria.NPC.GetSpawnSourceForNaturalSpawn();
        Terraria.NPC[NEW_NPC](src, sx, sy, bossType, 0, 0, 0, 0, 0, 255);
    } catch (e) {
        try {
            Terraria.NPC[NEW_NPC](Terraria.NPC.GetSpawnSourceForNaturalSpawn(), sx, sy, bossType, 0, 0, 0, 0, 0, 255);
        } catch (e2) {
            tl.log('[MonkeyKingDisguise] spawn boss failed: ' + e2);
        }
    }
    return true;
}

export class MonkeyKingDisguiseGlobal extends GlobalNPC {
    OnSpawn(npc) {
        if (!npc) return;
        seenCritters.delete(npc.whoAmI);
        disguised.delete(npc.whoAmI);
        recentlyRevealed.delete(npc.whoAmI);
    }

    PostAI(npc) {
        if (!npc || !npc.active || Main.netMode !== 0 || Main.gameMenu) return;

        const existing = getDisguise(npc);
        if (existing) {
            // Subtle golden sparkle tell every ~36 ticks so observant players notice something magical!
            const t = clock();
            if ((t + npc.whoAmI * 7) % 36 === 0) {
                const dir = (Number(npc.spriteDirection) || Number(npc.direction) || 1) >= 0 ? 1 : -1;
                let tx = npc.Center.X, ty = npc.Center.Y;
                if (existing.tell === TELL_TAIL) {
                    tx = npc.Center.X - dir * Math.max(8, npc.width * 0.55);
                    ty = npc.position.Y + npc.height * 0.45;
                } else if (existing.tell === TELL_CROWN) {
                    tx = npc.Center.X + dir * Math.min(5, npc.width * 0.16);
                    ty = npc.position.Y - 4;
                } else {
                    tx = npc.Center.X + dir * Math.min(7, npc.width * 0.28);
                    ty = npc.position.Y + npc.height * 0.34;
                }
                dust(tx, ty, DUST_GOLD, (Math.random() - 0.5) * 0.5, -0.6, 0.78, true);
            }
            return;
        }

        // Only roll once per spawned critter (first AI tick ensures SpawnedFromStatue & world coords are finalized)
        const prevType = seenCritters.get(npc.whoAmI);
        if (prevType === npc.type) return;
        seenCritters.set(npc.whoAmI, npc.type);

        // Must have defeated at least one mechanical boss
        let mechDown = false;
        try { mechDown = !!Terraria.NPC.downedMechBossAny; } catch (_) { mechDown = false; }
        if (!mechDown) return;

        if (!isEligibleVanillaCritter(npc)) return;
        if (hasActiveDisguise() || isBossAlive()) return;

        if (Math.random() < DISGUISE_CHANCE) {
            const tell = Math.floor(Math.random() * 3); // 0=tail, 1=crown, 2=eyes
            disguised.set(npc.whoAmI, {
                type: npc.type,
                tell,
                phase: Math.random() * Math.PI * 2,
                revealed: false,
            });
        }
    }

    CanBeCaughtBy(npc, player, item) {
        if (getDisguise(npc)) {
            exposeMonkeyKingDisguise(npc);
            return false; // Can't stuff the Great Sage into a Bug Net!
        }
        return true;
    }

    CheckDead(npc) {
        if (getDisguise(npc) || wasJustRevealed(npc)) {
            exposeMonkeyKingDisguise(npc);
            return false;
        }
        return true;
    }

    PreKill(npc) {
        if (getDisguise(npc) || wasJustRevealed(npc)) {
            exposeMonkeyKingDisguise(npc);
            return false;
        }
        return true;
    }

    HitEffect(npc) {
        if (getDisguise(npc)) exposeMonkeyKingDisguise(npc);
    }

    OnHitByPlayer(npc) {
        if (getDisguise(npc)) exposeMonkeyKingDisguise(npc);
    }

    OnHitByProjectile(npc) {
        if (getDisguise(npc)) exposeMonkeyKingDisguise(npc);
    }

    OnKill(npc) {
        if (!npc) return;
        seenCritters.delete(npc.whoAmI);
        disguised.delete(npc.whoAmI);
        recentlyRevealed.delete(npc.whoAmI);
    }
}

function drawDisguiseTells() {
    if (disguised.size === 0 || Main.gameMenu || Main.netMode !== 0) return;
    const t = clock();
    const sX = Main.screenPosition.X, sY = Main.screenPosition.Y;
    const sW = Main.screenWidth, sH = Main.screenHeight;

    for (const [idx, info] of Array.from(disguised.entries())) {
        const npc = Main.npc[idx];
        if (!npc || !npc.active || npc.type !== info.type) {
            disguised.delete(idx);
            continue;
        }
        const px = npc.position.X, py = npc.position.Y, w = npc.width, h = npc.height;
        if (px + w < sX - 48 || px > sX + sW + 48 || py + h < sY - 48 || py > sY + sH + 48) continue;

        const dir = (Number(npc.spriteDirection) || Number(npc.direction) || 1) >= 0 ? 1 : -1;
        const cx = npc.Center.X;
        const sc = Math.max(0.65, Math.min(1.05, Math.max(w, h) / 20));
        const pulse = 0.72 + 0.28 * Math.sin(t * 0.1 + info.phase);

        if (info.tell === TELL_TAIL) {
            // Curled Golden Monkey Tail wagging behind the critter's rear!
            const tailTex = fxTexture('MonkeyTellTail');
            if (tailTex) {
                const tx = cx - dir * Math.max(5, w * 0.44);
                const ty = py + h * 0.68;
                const wag = Math.sin(t * 0.12 + info.phase) * 0.26 * dir;
                const flipH = dir < 0;
                const ox = flipH ? 4 : (tailTex.Width - 4);
                const oy = tailTex.Height - 6;
                drawGlow(tx - dir * 6 * sc, ty - 6 * sc, 14 * sc, glow(255, 200, 55, 0.34 * pulse));
                drawFX(tailTex, tx, ty, Color.new(255, 240, 180, 255), wag, ox, oy, sc, sc, false, flipH);
            }
        } else if (info.tell === TELL_CROWN) {
            // Golden Fillet / Crown (Jinguzhou) perched atop the critter's head!
            const crownTex = fxTexture('MonkeyTellCrown');
            if (crownTex) {
                const hx = cx + dir * Math.min(6, w * 0.16);
                const hy = py - 2 + Math.sin(t * 0.08 + info.phase) * 0.8;
                const tilt = Math.max(-0.2, Math.min(0.2, (Number(npc.velocity?.X) || 0) * 0.04));
                const csc = Math.max(0.62, Math.min(0.92, w / 20));
                drawGlow(hx, hy - 2, 13 * csc, glow(255, 205, 65, 0.38 * pulse));
                drawFX(crownTex, hx, hy, Color.new(255, 245, 200, 255), tilt, crownTex.Width / 2, crownTex.Height - 3, csc, csc, false, dir < 0);
            }
        } else if (info.tell === TELL_EYES) {
            // Fiery Golden Eyes (Huoyan Jinjing) glinting on the critter's face!
            const eyeTex = fxTexture('MonkeyTellEyes');
            if (eyeTex) {
                const ex = cx + dir * Math.min(8, w * 0.26);
                const ey = py + Math.max(4, h * 0.34);
                const esc = Math.max(0.58, Math.min(0.86, w / 21));
                drawGlow(ex, ey, 11 * esc, glow(255, 190, 35, 0.5 * pulse));
                drawFX(eyeTex, ex, ey, Color.new(255, 245, 180, 255), 0, eyeTex.Width / 2, eyeTex.Height / 2, esc, esc, false, dir < 0);
            }
        }
    }
}

export function InitMonkeyKingDisguise() {
    if (drawHookInstalled) return;
    drawHookInstalled = true;
    try {
        Terraria.Main['void DrawNPCs(bool behindTiles)'].hook((original, self, behindTiles) => {
            original(self, behindTiles);
            if (!behindTiles) {
                try { drawDisguiseTells(); } catch (_) { }
            }
        });
    } catch (e) {
        tl.log('[MonkeyKingDisguise] draw hook unavailable: ' + e);
    }
}

export class MonkeyKingDisguiseSystem extends ModSystem {
    OnWorldUnload() { seenCritters.clear(); disguised.clear(); recentlyRevealed.clear(); }
    PreSaveAndQuit() { seenCritters.clear(); disguised.clear(); recentlyRevealed.clear(); }
}
