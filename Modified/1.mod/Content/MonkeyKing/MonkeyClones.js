import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { registerPlayerDrawLayer } from './../Systems/HookHub.js';
import { StickState, easeInOut, hostileNPCs, strikeNPC, GLOBAL_REACH } from './../Sticks/StickProjectile.js';
import { fxTexture, drawFX, drawSmear, glow } from './../Sticks/StickFX.js';
import { dust, sound } from './../Sticks/StickKit.js';
import { smooth, seg } from './../Sticks/StickMoves.js';
import { hostileProjectiles } from './../Sticks/StickTarget.js';
import { drawMonkeyElementPlayerFX } from './MonkeyElements.js';

const { Main } = Terraria;
const { Vector2, Color, Rectangle, Effects } = Modules;

const groups = new Map();
const MAX = 5, HIT_IMMUNITY = 30, ATTACK_INTERVAL = 24;
const COMBO_SEQ = [StickState.Stab, StickState.Swing, StickState.Stab];
const SMEAR_LAYERS = [
    { color: [210, 150, 45], width: 1.8, k: 0.42 },
    { color: [255, 210, 95], width: 1.0, k: 0.28 },
    { color: [150, 35, 30], width: 0.5, k: 0.32 },
];

let rendererReady = false, renderWarned = false, physicsWarned = false, poseWarned = false;
const TILE_COLLISION = 'Vector2 TileCollision(Vector2 oldPosition, Vector2 oldVelocity, int Width, int Height, bool fallThrough, bool fall2, int gravDir, bool ignoreDoors, bool ignoreAetheriumPlatforms, bool hoik)';
const SOLID = 'bool SolidCollision(Vector2 Position, int Width, int Height)';
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

// Captured player attack frames indexed by StickState -> 16 progress buckets
const poseByState = new Map();
const knownLegTextures = new Set();
const knownHeadTextures = new Set();
let poseTick = -1, poseState = StickState.Swing, poseProgress = 0, poseAngle = 0, poseFacing = 1;
let realStaffTex = undefined;

const clock = () => Number(Main.GameUpdateCount) || 0;
const valid = n => n && n.active && n.life > 0 && !n.friendly && !n.dontTakeDamage && n.lifeMax > 5;

function staff(p) {
    try { return p.HeldItem.type === ModItem.getTypeByName('MonkeyKingStaff'); } catch (_) { return false; }
}
function local(p) {
    return p && p.active && !p.dead && p.whoAmI === Main.myPlayer && Main.netMode === 0 && !Main.gameMenu;
}
function center(n) { return n.Center; }

function getStaffTexture() {
    if (realStaffTex !== undefined) return realStaffTex;
    try {
        const t = new ModTexture('Textures/Projectiles/Stick/MonkeyKingStaffProjectile');
        if (t && t.exists && t.texture) { realStaffTex = t.texture; return realStaffTex; }
    } catch (_) { }
    try {
        const type = ModProjectile.getTypeByName('MonkeyKingStaffProjectile');
        const asset = Terraria.GameContent.TextureAssets.Projectile[type];
        if (asset && asset.Value) { realStaffTex = asset.Value; return realStaffTex; }
    } catch (_) { }
    realStaffTex = null;
    return null;
}

export function recordMonkeyLightPose(p, progress, angle, state = StickState.Swing) {
    if (local(p)) {
        poseTick = clock();
        poseState = state || StickState.Swing;
        poseProgress = Math.max(0, Math.min(0.999, progress));
        poseAngle = Number(angle) || 0;
        poseFacing = p.direction < 0 ? -1 : 1;
    }
}

function nearest(x, y, range) {
    let best = null, bd = range * range;
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (!valid(n)) continue;
        const c = center(n), dx = c.X - x, dy = c.Y - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = n; }
    }
    return best;
}

function isSolid(x, y, w, h) {
    try { return !!Terraria.Collision[SOLID](Vector2.new(x - w / 2, y - h / 2), w, h); }
    catch (_) { return false; }
}

/** Finds a grounded standing Y near (worldX, refY) so clones always spawn/land on real floor, never floating or buried. */
function findGroundPosition(x, refY, w, h) {
    let y = refY;
    // If starting inside solid ground, lift up to 8 tiles
    for (let s = 0; s < 16 && isSolid(x, y, w, h); s++) y -= 8;
    if (isSolid(x, y, w, h)) return { x, y: refY, grounded: false };
    // Scan downward up to 14 tiles for a solid floor or platform
    for (let s = 0; s < 28; s++) {
        const allowed = Terraria.Collision[TILE_COLLISION](Vector2.new(x - w / 2, y - h / 2), Vector2.new(0, 8), w, h, false, false, 1, false, false, true);
        const dy = Number(allowed && allowed.Y);
        if (!Number.isFinite(dy)) break;
        y += dy;
        if (dy < 7.9) return { x, y, grounded: true };
    }
    return { x, y: refY, grounded: false };
}

function startCloneAttack(q, state, duration, aimAngle, targetInfo = null) {
    q.attackState = state;
    q.swing = duration;
    q.swingDuration = duration;
    q.heavySwing = state === StickState.HeavySwing;
    q.aimAngle = aimAngle;
    q.hist = [];
    if (state === StickState.HeavySwing) q.heavy = targetInfo;
    else q.normal = targetInfo;
}

export function cloneCount(p) {
    const a = groups.get(p.whoAmI);
    return a ? a.length : 0;
}

export function clearMonkeyClones() {
    groups.clear();
    poseByState.clear();
    poseTick = -1;
}

export function summonMonkeyClones(p) {
    if (!local(p) || !staff(p) || !rendererReady) return 0;
    let a = groups.get(p.whoAmI);
    if (!a) { a = []; groups.set(p.whoAmI, a); }
    const num = a.length === 0 ? 2 : 1;
    let damage = 1;
    try { damage = Math.max(1, Number(p.GetWeaponDamage(p.HeldItem)) || 1); }
    catch (_) { damage = Math.max(1, Number(p.HeldItem.damage) || 1); }
    const w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height));
    const c = p.Center;
    for (let k = 0; k < num && a.length < MAX; k++) {
        const i = a.length;
        const rawX = c.X + (i % 2 ? -1 : 1) * (36 + 18 * Math.floor(i / 2));
        const g = findGroundPosition(rawX, c.Y, w, h);
        const sx = isSolid(g.x, g.y, w, h) ? c.X : g.x;
        const sy = isSolid(g.x, g.y, w, h) ? c.Y - 2 : g.y;
        a.push({
            x: sx, y: sy, vx: 0, vy: 0, grounded: g.grounded,
            jumpReady: 0, recallUntil: 0, hp: 3, immunity: 0,
            next: clock() + i * 6, damage,
            heavy: null, normal: null,
            facing: p.direction < 0 ? -1 : 1,
            swing: 0, swingDuration: 14, attackState: 0, comboStep: i % 3,
            aimAngle: p.direction < 0 ? Math.PI : 0,
            lean: 0, walkCounter: i * 11, legFrame: 0,
            hist: [], seen: false, born: clock(),
        });
        for (let d = 0; d < 10; d++) {
            const ang = (Math.PI * 2 * d) / 10;
            dust(sx + Math.cos(ang) * 12, sy + Math.sin(ang) * 16, 159, Math.cos(ang) * 1.6, Math.sin(ang) * 1.6 - 0.5, 1.05, true);
        }
    }
    return a.length;
}

/** Heavy Swing: Clones flank grounded targets on the floor, or leap upward with real gravity against airborne targets. */
export function commandMonkeyHeavy(p, target, damage) {
    const a = groups.get(p.whoAmI);
    if (!local(p) || !a || !a.length) return;
    const t = clock();
    const w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height));
    const hasTarget = valid(target);
    const tc = hasTarget ? center(target) : { X: p.Center.X + (p.direction < 0 ? -90 : 90), Y: p.Center.Y };
    const hitDmg = Math.max(1, Math.round(damage * 0.55));

    for (let i = 0; i < a.length; i++) {
        const q = a[i];
        if (!q.seen) continue;
        const side = i % 2 === 0 ? -1 : 1;
        const flank = 44 + Math.floor(i / 2) * 24;
        const desiredX = tc.X + side * flank;
        const g = findGroundPosition(desiredX, tc.Y, w, h);

        if (!isSolid(g.x, g.y, w, h)) {
            q.x = g.x;
            q.y = g.y;
            q.grounded = g.grounded;
        }
        q.facing = tc.X >= q.x ? 1 : -1;
        q.recallUntil = 0;

        // If target is airborne above the floor, launch the clone into a real gravity jump-slam from the ground!
        const heightDiff = q.y - tc.Y;
        if (heightDiff > 36) {
            q.vy = -Math.min(11.5, Math.max(7.2, Math.sqrt(2 * 0.42 * Math.min(260, heightDiff + 18))));
            q.vx = (tc.X - q.x) * 0.04;
            q.grounded = false;
        } else {
            q.vy = q.grounded ? -2.6 : q.vy; // small hop into the overhead heavy slam
            q.vx = (tc.X >= q.x ? 1 : -1) * 1.8;
        }

        const aim = Math.atan2(tc.Y - q.y, tc.X - q.x);
        startCloneAttack(q, StickState.HeavySwing, 24, aim,
            hasTarget ? { id: target.whoAmI, type: target.type, at: t + 14, damage: hitDmg, kb: 5.5 } : null);
        for (let d = 0; d < 6; d++) {
            dust(q.x, q.y, 159, (Math.random() - 0.5) * 2.5, -1.2 - Math.random() * 1.5, 1.0, true);
        }
    }
}

/** Wide Swing: Regroups clones to grounded spots beside the player and executes a synchronized Wide Swing cleave. */
export function recallMonkeyClones(p, damage = 0) {
    const a = groups.get(p.whoAmI);
    if (!local(p) || !a) return 0;
    const c = p.Center, w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height)), t = clock();
    const pDir = p.direction < 0 ? -1 : 1;
    const baseDmg = damage > 0 ? Math.max(1, Math.round(damage * 0.48)) : 0;

    for (let i = 0; i < a.length; i++) {
        const q = a[i], side = i % 2 ? -1 : 1, gap = 32 + Math.floor(i / 2) * 24;
        const g = findGroundPosition(c.X + side * gap, c.Y, w, h);
        let x = g.x, y = g.y;
        if (isSolid(x, y, w, h)) { x = c.X; y = c.Y - 2; }
        q.x = x; q.y = y; q.vx = 0; q.vy = 0; q.grounded = g.grounded;
        q.facing = pDir;
        q.recallUntil = t + 36;
        q.next = t + 32;
        const target = nearest(q.x, q.y, 130);
        const hitDmg = baseDmg || Math.max(1, Math.round(q.damage * 0.5));
        const aim = target ? Math.atan2(target.Center.Y - q.y, target.Center.X - q.x) : (pDir < 0 ? Math.PI : 0);
        startCloneAttack(q, StickState.WideSwing, 20, aim,
            target ? { id: target.whoAmI, type: target.type, at: t + 9, damage: hitDmg, kb: 4.2 } : null);
    }
    return a.length;
}

function overlaps(q, n) {
    return q.x + 12 > n.position.X && q.x - 12 < n.position.X + n.width &&
           q.y + 20 > n.position.Y && q.y - 20 < n.position.Y + n.height;
}

function hitClone(q) {
    if (q.immunity > 0) { q.immunity--; return; }
    for (const i of hostileNPCs()) {
        const n = Main.npc[i];
        if (valid(n) && n.damage > 0 && overlaps(q, n)) { q.hp--; q.immunity = HIT_IMMUNITY; return; }
    }
    for (const i of hostileProjectiles(2)) {
        const p = Main.projectile[i];
        if (p && p.active && p.hostile && p.damage > 0 && overlaps(q, p)) { q.hp--; q.immunity = HIT_IMMUNITY; return; }
    }
}

/** Player-accurate grounded walker: gravity, platform fall-through, 1-block auto-step-up, and obstacle jumping. */
function stepGround(q, p, goalX, goalY) {
    const w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height));

    // 1. Eject cleanly if overlapping solid tiles so TileCollision never freezes mid-air
    if (isSolid(q.x, q.y, w, h)) {
        let freed = false;
        for (let step = 4; step <= 32; step += 4) {
            if (!isSolid(q.x, q.y - step, w, h)) { q.y -= step; q.vy = 0; freed = true; break; }
        }
        if (!freed) { q.x = p.Center.X; q.y = p.Center.Y - 2; q.vy = 0; }
    }

    const dx = goalX - q.x;
    const maxSpeed = Math.abs(dx) > 160 ? 4.6 : 3.8;
    const targetVx = Math.abs(dx) > 10 ? Math.max(-maxSpeed, Math.min(maxSpeed, dx * 0.22)) : 0;
    q.vx = (q.vx || 0) * 0.65 + targetVx * 0.35;
    if (Math.abs(q.vx) < 0.15) q.vx = 0;
    if (q.vx !== 0 && q.swing <= 0) q.facing = q.vx < 0 ? -1 : 1;

    // Gravity
    q.vy = Math.min(10, (q.vy || 0) + 0.42);

    // Drop through wooden platforms when the target or player is clearly below the clone
    const fallThrough = goalY > q.y + 28;
    const pos = Vector2.new(q.x - w / 2, q.y - h / 2);
    const velocity = Vector2.new(q.vx, q.vy);
    const allowed = Terraria.Collision[TILE_COLLISION](pos, velocity, w, h, fallThrough, fallThrough, 1, false, false, true);
    if (!allowed || !Number.isFinite(Number(allowed.X)) || !Number.isFinite(Number(allowed.Y))) {
        throw new Error('invalid tile collision result');
    }

    let ax = Number(allowed.X), ay = Number(allowed.Y);
    let blockedX = Math.abs(q.vx) > 0.2 && Math.abs(ax - q.vx) > 0.15;
    const landed = q.vy >= 0 && ay < q.vy - 0.01;

    // 2. Auto-step-up 1 tile (16px) like a real Terraria player when walking into a 1-block step/slope
    if (blockedX && (q.grounded || landed)) {
        for (const stepH of [8, 16, 20]) {
            if (!isSolid(q.x, q.y - stepH, w, h) && !isSolid(q.x + q.vx, q.y - stepH, w, h)) {
                q.y -= stepH;
                ax = q.vx;
                blockedX = false;
                break;
            }
        }
    }

    q.x += ax;
    q.y += ay;
    q.grounded = landed;
    if (Math.abs(ay - q.vy) > 0.01) q.vy = 0;
    if (blockedX) q.vx = 0;

    // 3. Jump over 2+ block walls or jump up toward elevated targets/ledges
    if (q.grounded && clock() >= (q.jumpReady || 0)) {
        const needClimb = goalY < q.y - 44 && Math.abs(dx) < 110;
        if (blockedX || needClimb) {
            q.vy = needClimb ? -8.4 : -7.4;
            q.grounded = false;
            q.jumpReady = clock() + 30;
        }
    }

    // 4. Advance the clone's own Terraria player leg animation (0 = idle, 5 = airborne, 6..19 = 14-frame walk cycle)
    if (!q.grounded) {
        q.legFrame = 5;
    } else if (Math.abs(q.vx) > 0.25) {
        q.walkCounter = (q.walkCounter || 0) + Math.abs(q.vx) * 0.75;
        q.legFrame = 6 + (Math.floor(q.walkCounter / 3) % 14);
    } else {
        q.legFrame = 0;
    }
}

/** Computes the clone's staff pose & body lean for Stab, Swing, WideSwing, and HeavySwing (matching MonkeyKingStaffProjectile). */
function computeCloneAttackPose(q) {
    if (!q.swing || q.swing <= 0) {
        q.lean = (q.lean || 0) * 0.6;
        if (Math.abs(q.lean) < 0.01) q.lean = 0;
        q.hist = [];
        return null;
    }
    const dur = Math.max(1, q.swingDuration || 14);
    const t = Math.max(0, Math.min(1, 1 - q.swing / dur));
    const dir = q.facing < 0 ? -1 : 1;
    const state = q.attackState || (q.heavySwing ? StickState.HeavySwing : StickState.Swing);
    const aim = q.aimAngle !== undefined ? q.aimAngle : (dir < 0 ? Math.PI : 0);

    let angle = aim, handleDist = -4, scale = 1, lean = 0;
    if (state === StickState.Stab) {
        const stab = t < 0.45 ? easeInOut(t / 0.45) : 1 - easeInOut((t - 0.45) / 0.55);
        angle = aim;
        handleDist = -10 + stab * 30;
        scale = 1;
        lean = dir * 0.16 * stab;
    } else if (state === StickState.HeavySwing) {
        const arc = smooth(seg(t, 0.2, 0.76));
        angle = aim - dir * 1.65 + dir * 3.3 * arc;
        handleDist = -6 + Math.sin(Math.PI * t) * 8;
        const grow = Math.sin(Math.PI * Math.min(1, t * 1.15));
        scale = 1 + (1.12 - 1) * Math.max(grow, t > 0.5 ? 0.6 : 0);
        lean = dir * (-0.12 + 0.32 * arc);
    } else if (state === StickState.WideSwing) {
        const arc = 3.8;
        const grow = Math.sin(Math.PI * Math.min(1, t * 1.15));
        scale = 1 + (1.08 - 1) * grow;
        const e = easeInOut(t);
        angle = aim - dir * arc * 0.5 + dir * arc * e;
        handleDist = -4;
        lean = dir * (-0.1 + 0.25 * e) * 1.4 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.9 + 0.3);
    } else {
        const arc = 2.4;
        const e = easeInOut(t);
        angle = aim - dir * arc * 0.5 + dir * arc * e;
        handleDist = -4;
        lean = dir * (-0.1 + 0.25 * e) * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.9 + 0.3);
    }

    q.lean = Math.max(-0.38, Math.min(0.38, lean));

    // Exact StickProjectile.place() math for MonkeyKingStaffProjectile (SizeScale=1.15, StickLength=64, GripBack=14)
    const sizeScale = 1.15 * GLOBAL_REACH;
    const fullScale = scale * sizeScale;
    const length = 64 * fullScale;
    const hd = handleDist * 1.15 - 14 * fullScale;
    const buttX = q.x + Math.cos(angle) * hd;
    const buttY = q.y + Math.sin(angle) * hd;
    const tipX = buttX + Math.cos(angle) * length;
    const tipY = buttY + Math.sin(angle) * length;

    if (!q.hist) q.hist = [];
    q.hist.push({ ends: [{ a: Math.atan2(tipY - q.y, tipX - q.x), d: Math.hypot(tipX - q.x, tipY - q.y) }] });
    if (q.hist.length > 7) q.hist.shift();

    return { state, t, angle, fullScale, buttX, buttY, tipX, tipY };
}

function tickClones(p) {
    const a = groups.get(p.whoAmI);
    if (!a || !a.length) return;
    const t = clock();
    try {
        for (let i = a.length - 1; i >= 0; i--) {
            const q = a[i];
            if (!q.seen) { if (t - q.born > 180) a.splice(i, 1); continue; }
            hitClone(q);
            if (q.hp <= 0) {
                for (let d = 0; d < 12; d++) dust(q.x, q.y, 159, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 1.0, true);
                a.splice(i, 1);
                continue;
            }
            if (q.swing > 0) q.swing--;

            const pc = p.Center;
            if (Math.hypot(pc.X - q.x, pc.Y - q.y) > 1200) {
                const w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height));
                const g = findGroundPosition(pc.X + 30 * (i % 2 ? 1 : -1), pc.Y, w, h);
                q.x = g.x; q.y = g.y; q.vx = 0; q.vy = 0; q.grounded = g.grounded;
            }

            if (q.heavy) {
                const h = q.heavy, n = Main.npc[h.id];
                if (valid(n) && n.type === h.type) {
                    q.facing = n.Center.X >= q.x ? 1 : -1;
                    q.aimAngle = Math.atan2(n.Center.Y - q.y, n.Center.X - q.x);
                }
                if (t >= h.at) {
                    q.heavy = null;
                    if (valid(n) && n.type === h.type && Math.hypot(n.Center.X - q.x, n.Center.Y - q.y) < 220) {
                        try { strikeNPC(p, n, h.damage, h.kb || 5, q.facing, true); } catch (_) { }
                    }
                    q.next = t + ATTACK_INTERVAL;
                }
                stepGround(q, p, q.x, q.y);
                computeCloneAttackPose(q);
                continue;
            }

            if (q.normal && t >= q.normal.at) {
                const h = q.normal, n = Main.npc[h.id];
                q.normal = null;
                if (valid(n) && n.type === h.type && Math.hypot(n.Center.X - q.x, n.Center.Y - q.y) < 150) {
                    try { strikeNPC(p, n, h.damage, h.kb || 3, q.facing, true); } catch (_) { }
                }
            }

            const n = t < (q.recallUntil || 0) ? null : nearest(q.x, q.y, 650);
            if (n) {
                const c = n.Center, dx = c.X - q.x, dy = c.Y - q.y, d = Math.hypot(dx, dy);
                q.facing = dx >= 0 ? 1 : -1;
                const standOff = 44 + (i % 2) * 10;
                const goalX = Math.abs(dx) > standOff + 8 ? c.X - (dx >= 0 ? standOff : -standOff) : q.x;
                stepGround(q, p, goalX, c.Y);

                // Autonomous 3-hit Stab -> Swing -> Stab combo (matching the player's tap combo!)
                if (d < 105 && t >= q.next && !q.normal && q.swing <= 0) {
                    const step = (q.comboStep || 0) % COMBO_SEQ.length;
                    const state = COMBO_SEQ[step];
                    q.comboStep = (step + 1) % COMBO_SEQ.length;
                    const dur = state === StickState.Stab ? 12 : 16;
                    const weight = state === StickState.Swing ? 0.56 : 0.42;
                    const hitDmg = Math.max(1, Math.round(q.damage * weight));
                    const aim = Math.atan2(dy, dx);
                    startCloneAttack(q, state, dur, aim, {
                        id: n.whoAmI, type: n.type, at: t + Math.round(dur * 0.45),
                        damage: hitDmg, kb: state === StickState.Swing ? 3.5 : 2.5,
                    });
                    if (state === StickState.Stab) q.vx += q.facing * 2.4; // slight forward lunge like player Stab
                    q.next = t + dur + 6 + (step === 2 ? 12 : 0) + (i % 3) * 2;
                }
            } else {
                const side = i % 2 ? -1 : 1, gap = 36 + Math.floor(i / 2) * 24;
                stepGround(q, p, pc.X + side * gap, pc.Y);
            }
            computeCloneAttackPose(q);
        }
    } catch (e) {
        groups.delete(p.whoAmI);
        rendererReady = false;
        if (!physicsWarned) { physicsWarned = true; tl.log('[MonkeyKing] clone ground movement unavailable: ' + e); }
    }
    if (!a.length) groups.delete(p.whoAmI);
}

export class MonkeyClonePlayer extends ModPlayer {
    PostUpdate(p) {
        if (p.whoAmI !== Main.myPlayer) return;
        if (!local(p)) { groups.delete(p.whoAmI); return; }
        if (!Main.gamePaused && !Main.gameInactive) tickClones(p);
    }
}

export class MonkeyCloneSystem extends ModSystem {
    OnWorldUnload() { clearMonkeyClones(); }
    PreSaveAndQuit() { clearMonkeyClones(); }
}

function texHash(tex) {
    try { return Number(tex['int GetHashCode()']()) || 0; } catch (_) { return 0; }
}

function getAssetTexHash(arr, idx) {
    try {
        if (!arr || idx < 0) return 0;
        const a = arr[idx];
        const v = a && a.Value;
        return v ? texHash(v) : 0;
    } catch (_) { return 0; }
}

function getPlayerTexHash(skinVar, partIdx) {
    try {
        const players = Terraria.GameContent.TextureAssets.Players;
        if (!players) return 0;
        let a = null;
        try { a = players['object GetValue(int index1, int index2)'](skinVar, partIdx); } catch (_) { }
        if (!a) { try { a = players.GetValue(skinVar, partIdx); } catch (_) { } }
        const v = a && a.Value;
        return v ? texHash(v) : 0;
    } catch (_) { return 0; }
}

let lastGearKey = '';
function syncCloneGearCache(p, info) {
    const key = `${p.head}|${p.body}|${p.legs}|${p.shoe}|${p.hair}|${p.skinVariant}|${info.fullHair ? 1 : 0}|${info.hatHair ? 1 : 0}`;
    if (key !== lastGearKey) {
        lastGearKey = key;
        poseByState.clear();
        knownLegTextures.clear();
        knownHeadTextures.clear();
    }
}

/**
 * Identifies which layers in DrawDataCache[0..count-1] are leg/shoe layers, and which
 * bare-head/hair layers should be suppressed when wearing a closed armor helmet.
 * Explicitly protects all head/face/eyes/hair/helmet layers from ever being flagged as legs!
 */
function classifyPlayerLayers(p, info, cache, count) {
    const legFlags = new Array(count).fill(false);
    const skipFlags = new Array(count).fill(false);
    const TA = Terraria.GameContent.TextureAssets;
    const skinVar = Number(p.skinVariant) || 0;
    const headId = Number(p.head) || 0;
    const legsId = Number(p.legs) || 0;
    const shoeId = Number(p.shoe) || 0;
    const hairId = Number(p.hair) || 0;

    // Exact texture hashes for legs/shoes vs head/face/hair/helmet
    const exactLeg = new Set();
    const exactHead = new Set();
    const exactBareHead = new Set();
    const addIf = (set, h) => { if (h) set.add(h); };

    if (legsId > 0) addIf(exactLeg, getAssetTexHash(TA.ArmorLeg, legsId));
    if (shoeId > 0) addIf(exactLeg, getAssetTexHash(TA.AccShoes, shoeId));
    for (const part of [10, 11, 12, 13, 14]) addIf(exactLeg, getPlayerTexHash(skinVar, part));

    const armorHeadHash = headId > 0 ? getAssetTexHash(TA.ArmorHead, headId) : 0;
    addIf(exactHead, armorHeadHash);
    addIf(exactHead, getAssetTexHash(TA.PlayerHair, hairId));
    addIf(exactHead, getAssetTexHash(TA.PlayerHairAlt, hairId));
    addIf(exactBareHead, getAssetTexHash(TA.PlayerHair, hairId));
    addIf(exactBareHead, getAssetTexHash(TA.PlayerHairAlt, hairId));
    for (const part of [0, 1, 2, 15]) {
        const h = getPlayerTexHash(skinVar, part);
        addIf(exactHead, h);
        addIf(exactBareHead, h);
    }

    // Locate ArmorHead index & composite torso bounds in DrawDataCache so head layers never leak into leg range
    let armorHeadIdx = -1;
    let firstComp = -1, secondCompGroup = -1, seen40AfterFirstComp = false;
    for (let i = 0; i < count; i++) {
        const d = cache[i];
        if (!d || !d.texture || !d.sourceRect) continue;
        const h = texHash(d.texture);
        if (armorHeadHash && h === armorHeadHash && armorHeadIdx < 0) armorHeadIdx = i;
        const tw = Number(d.texture.Width) || 0, th = Number(d.texture.Height) || 0;
        const rw = Number(d.sourceRect.Width) || 0, rh = Number(d.sourceRect.Height) || 0;
        const isComp = tw > 40 && rw === 40 && rh === 56;
        const isSheet40 = tw === 40 && th === 1120 && rw === 40 && rh === 56;
        if (isComp) {
            if (firstComp < 0) firstComp = i;
            else if (seen40AfterFirstComp && secondCompGroup < 0) secondCompGroup = i;
        } else if (isSheet40 && firstComp >= 0 && secondCompGroup < 0 && !exactHead.has(h)) {
            seen40AfterFirstComp = true;
        }
    }

    // If wearing a closed helmet (not fullHair/hatHair), find the torso boundary right before 21_Head
    // and ensure no bare skin-head/eyes/hair texture can poke out or be misclassified as legs.
    const legY = Number(p.legFrame?.Y) || 0;
    const bodyY = Number(p.bodyFrame?.Y) || 0;
    const closedHelmet = headId > 0 && !info.fullHair && !info.hatHair && armorHeadIdx >= 0;

    for (let i = 0; i < count; i++) {
        const d = cache[i];
        if (!d || !d.texture || !d.sourceRect) continue;
        const r = d.sourceRect;
        const h = texHash(d.texture);

        // If wearing a closed armor helmet, never render bare hair/face layers that could bleed through on clones
        if (closedHelmet && i < armorHeadIdx && exactBareHead.has(h)) {
            skipFlags[i] = true;
            continue;
        }
        // Fallback if TextureAssets.Players[,] GetValue wasn't resolved: 40x56 sheets immediately preceding ArmorHead (within 4 slots) after torso are TheFace (skin head + eyes)
        if (closedHelmet && i >= armorHeadIdx - 4 && i < armorHeadIdx &&
            r.Width === 40 && r.Height === 56 && Number(d.texture.Width) === 40 && Number(d.texture.Height) === 1120 &&
            !exactLeg.has(h)) {
            skipFlags[i] = true;
            continue;
        }

        if (r.Width !== 40 || r.Height !== 56 || r.X !== 0) continue;
        const tw = Number(d.texture.Width) || 0, th = Number(d.texture.Height) || 0;
        if (tw !== 40 || th !== 1120) continue;

        // Head/face/hair/helmet layers are NEVER legs
        if (exactHead.has(h) || (armorHeadIdx >= 0 && i >= armorHeadIdx - 4)) {
            legFlags[i] = false;
            if (h) knownHeadTextures.add(h);
            continue;
        }
        if (exactLeg.has(h)) {
            legFlags[i] = true;
            if (h) knownLegTextures.add(h);
            continue;
        }
        if (legY !== bodyY) {
            if (r.Y === legY) {
                legFlags[i] = true;
                if (h) knownLegTextures.add(h);
                continue;
            }
            if (r.Y === bodyY) {
                legFlags[i] = false;
                if (h) knownHeadTextures.add(h);
                continue;
            }
        }
        if (h && knownLegTextures.has(h)) { legFlags[i] = true; continue; }
        if (h && knownHeadTextures.has(h)) { legFlags[i] = false; continue; }
        if (firstComp >= 0 && secondCompGroup > firstComp && i > firstComp && i < secondCompGroup) {
            // Only trust the composite-span fallback if it is strictly before the head layer
            if (armorHeadIdx < 0 || secondCompGroup < armorHeadIdx) {
                legFlags[i] = true;
            }
        }
    }
    return { legFlags, skipFlags };
}

function isWalkBobFrame(frameIdx) {
    return (frameIdx >= 7 && frameIdx <= 9) || (frameIdx >= 14 && frameIdx <= 16);
}

function savePose(cache, count, legFlags, skipFlags, pScreenX, pScreenY, pRot, rotOx, rotOy, pLegFrameIdx) {
    const parts = [];
    const cos = Math.cos(-pRot), sin = Math.sin(-pRot);
    const pBob = isWalkBobFrame(pLegFrameIdx) ? -2 : 0;

    for (let i = 0; i < count; i++) {
        if (skipFlags[i]) continue;
        const d = cache[i];
        if (!d || !d.texture) continue;
        const r = d.sourceRect, p = d.position, o = d.origin, z = d.scale, c = d.color;
        if (!r || !p || !o || !z || !c || r.Width <= 0 || r.Height <= 0) continue;

        let px = Number(p.X), py = Number(p.Y), rot = Number(d.rotation) || 0;
        if (Math.abs(pRot) > 0.001 && !d.ignorePlayerRotation) {
            const dx = px - rotOx, dy = py - rotOy;
            px = rotOx + dx * cos - dy * sin;
            py = rotOy + dx * sin + dy * cos;
            rot -= pRot;
        }
        const relX = px - pScreenX, relY = py - pScreenY;
        const leg = !!legFlags[i];

        parts.push({
            tex: d.texture,
            x: relX,
            y: leg ? relY : (relY - pBob),
            rx: r.X, ry: r.Y, rw: r.Width, rh: r.Height,
            r: c.R, g: c.G, b: c.B, a: c.A,
            rot, ox: o.X, oy: o.Y, sx: z.X, sy: z.Y,
            effect: d.effect,
            leg,
        });
    }
    if (parts.length) {
        let slots = poseByState.get(poseState);
        if (!slots) { slots = []; poseByState.set(poseState, slots); }
        slots[Math.min(15, Math.floor(poseProgress * 16))] = { parts, angle: poseAngle, facing: poseFacing };
    }
}

function flipEffectH(eff) {
    const SE = Effects.SpriteEffects;
    try {
        const v = Number(eff.value__);
        if (v === 1) return SE.None;
        if (v === 0) return SE.FlipHorizontally;
    } catch (_) { }
    return SE.FlipHorizontally;
}

function drawCloneFromParts(q, parts, srcFacing, cloneLean) {
    const cx = q.x - Main.screenPosition.X, cy = q.y - Main.screenPosition.Y;
    const flip = (q.facing < 0 ? -1 : 1) !== (srcFacing < 0 ? -1 : 1);
    const cBob = isWalkBobFrame(q.legFrame || 0) ? -2 : 0;
    const cos = Math.cos(cloneLean), sin = Math.sin(cloneLean);

    for (let i = 0; i < parts.length; i++) {
        const d = parts[i];
        let dx = flip ? -d.x : d.x;
        let dy = d.y + (d.leg ? 0 : cBob);
        let ox = flip ? (d.rw - d.ox) : d.ox;
        let oy = d.oy;
        let rot = flip ? -d.rot : d.rot;
        let eff = flip ? flipEffectH(d.effect) : d.effect;
        let ry = d.leg ? ((q.legFrame || 0) * 56) : d.ry;

        if (Math.abs(cloneLean) > 0.001) {
            const rx = dx * cos - dy * sin;
            const rY = dx * sin + dy * cos;
            dx = rx; dy = rY;
            rot += cloneLean;
        }

        Main.spriteBatch[DRAW](
            d.tex,
            Vector2.new(cx + dx, cy + dy),
            Rectangle.new(d.rx, ry, d.rw, d.rh),
            Color.new(d.r, d.g, d.b, d.a),
            rot,
            Vector2.new(ox, oy),
            Vector2.new(d.sx, d.sy),
            eff,
            0
        );
    }
}

function drawSavedPose(q) {
    if (!q.swing || q.swing <= 0) return null;
    const state = q.attackState || (q.heavySwing ? StickState.HeavySwing : StickState.Swing);
    const slots = poseByState.get(state) || poseByState.get(StickState.Swing) || poseByState.get(StickState.Stab);
    if (!slots) return null;
    const target = Math.min(15, Math.floor((1 - q.swing / (q.swingDuration || 14)) * 16));
    let frame = null, dist = 99;
    for (let i = 0; i < slots.length; i++) {
        if (slots[i] && Math.abs(i - target) < dist) { dist = Math.abs(i - target); frame = slots[i]; }
    }
    if (!frame) return null;
    drawCloneFromParts(q, frame.parts, frame.facing, q.lean || 0);
    return frame;
}

/** Draws the clone's actual Ruyi Jingu Bang staff + swing smear during active attacks. */
function drawCloneStaff(q, pose) {
    if (!pose) return;
    if (q.hist && q.hist.length >= 2) {
        drawSmear(q.x, q.y, q.hist, SMEAR_LAYERS);
    }
    const staffTex = getStaffTexture();
    if (staffTex) {
        // Diagonal 50x50 stick sprite: butt at (2, 47), tip at (47, 2) -> rotation = angle + PI/4
        const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
        const rot = pose.angle + Math.PI / 4;
        if (pose.state === StickState.WideSwing || pose.state === StickState.HeavySwing) {
            const dir = q.facing < 0 ? -1 : 1;
            for (let k = 2; k >= 1; k--) {
                Main.spriteBatch[DRAW](
                    staffTex,
                    Vector2.new(pose.buttX - sx, pose.buttY - sy),
                    Rectangle.new(0, 0, staffTex.Width, staffTex.Height),
                    Color.new(255, 210, 110, 45 * (3 - k)),
                    rot - dir * k * 0.14,
                    Vector2.new(2, 47),
                    Vector2.new(pose.fullScale, pose.fullScale),
                    Effects.SpriteEffects.None,
                    0
                );
            }
        }
        Main.spriteBatch[DRAW](
            staffTex,
            Vector2.new(pose.buttX - sx, pose.buttY - sy),
            Rectangle.new(0, 0, staffTex.Width, staffTex.Height),
            Color.new(255, 245, 225, 255),
            rot,
            Vector2.new(2, 47),
            Vector2.new(pose.fullScale, pose.fullScale),
            Effects.SpriteEffects.None,
            0
        );
        return;
    }
    const fallback = fxTexture('MonkeyStaff');
    if (fallback) {
        drawFX(fallback, q.x, q.y, Color.new(235, 205, 155, 255), pose.angle, fallback.Width * 0.25, fallback.Height / 2, (64 * pose.fullScale) / fallback.Width, 0.9);
    }
}

// ---- FNF Stage Player Snapshot (renders the real local player on the right side of the FNF duel) ----
let fnfCaptureEnabled = false;
let fnfPlayerSnap = null; // { parts, facing, height, maxBright }

export function setFnfPlayerCapture(active) {
    fnfCaptureEnabled = !!active;
    if (!fnfCaptureEnabled) fnfPlayerSnap = null;
}

export function drawFnfPlayerAt(feetX, feetY, scaleX, scaleY, tilt = 0, targetFacing = -1, failTint = false) {
    if (!fnfPlayerSnap || !fnfPlayerSnap.parts.length) return false;
    const { parts, facing, height, maxBright } = fnfPlayerSnap;
    const flip = (targetFacing < 0 ? -1 : 1) !== (facing < 0 ? -1 : 1);
    const boost = maxBright > 20 && maxBright < 210 ? Math.min(2.3, 225 / maxBright) : 1;
    const halfH = (height || 42) * 0.5;
    const centerY = feetY - halfH * scaleY;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);

    for (let i = 0; i < parts.length; i++) {
        const d = parts[i];
        let dx = (flip ? -d.x : d.x) * scaleX;
        let dy = d.y * scaleY;
        let ox = flip ? (d.rw - d.ox) : d.ox;
        let oy = d.oy;
        let rot = (flip ? -d.rot : d.rot) + tilt;
        let eff = flip ? flipEffectH(d.effect) : d.effect;

        if (Math.abs(tilt) > 0.001) {
            // Pivot lean naturally from the player's feet!
            const py = dy - halfH * scaleY;
            const rx = dx * cos - py * sin;
            const ry = dx * sin + py * cos + halfH * scaleY;
            dx = rx;
            dy = ry;
        }

        let cr = Math.min(255, Math.round(d.r * boost));
        let cg = Math.min(255, Math.round(d.g * boost));
        let cb = Math.min(255, Math.round(d.b * boost));
        if (failTint) {
            cr = Math.min(255, Math.round(cr * 1.15 + 40));
            cg = Math.round(cg * 0.48);
            cb = Math.round(cb * 0.52);
        }
        Main.spriteBatch[DRAW](
            d.tex,
            Vector2.new(feetX + dx, centerY + dy),
            Rectangle.new(d.rx, d.ry, d.rw, d.rh),
            Color.new(cr, cg, cb, d.a),
            rot,
            Vector2.new(ox, oy),
            Vector2.new(d.sx * scaleX, d.sy * scaleY),
            eff,
            0
        );
    }
    return true;
}

export function initMonkeyCloneRenderer() {
    try {
        registerPlayerDrawLayer((info) => {
            try {
                const p = info.drawPlayer;
                if (!local(p) || Number(info.shadow) > 0.01) return;
                try { drawMonkeyElementPlayerFX(p); } catch (_) { }

                // Snapshot the real player's layers whenever the FNF rhythm duel is active!
                if (fnfCaptureEnabled) {
                    try {
                        const pos = info.Position;
                        const cache = info.DrawDataCache, count = Number(info.DrawDataCacheCount);
                        if (pos && cache && Number.isInteger(count) && count > 0 && count <= 2048 &&
                            Math.hypot(pos.X - p.position.X, pos.Y - p.position.Y) <= 120) {
                            const sp = Main.screenPosition;
                            const sx = sp.X, sy = sp.Y;
                            const pScreenX = Number(pos.X) + p.width * 0.5 - sx;
                            const pScreenY = Number(pos.Y) + p.height * 0.5 - sy;
                            const snapParts = [];
                            let maxBright = 0;
                            for (let i = 0; i < count; i++) {
                                const d = cache[i];
                                if (!d || !d.texture) continue;
                                const r = d.sourceRect, dp = d.position, o = d.origin, z = d.scale, c = d.color;
                                if (!r || !dp || !o || !z || !c || r.Width <= 0 || r.Height <= 0) continue;
                                const cr = Number(c.R) || 0, cg = Number(c.G) || 0, cb = Number(c.B) || 0, ca = Number(c.A) || 0;
                                if (ca > 40) maxBright = Math.max(maxBright, cr, cg, cb);
                                snapParts.push({
                                    tex: d.texture,
                                    x: Number(dp.X) - pScreenX,
                                    y: Number(dp.Y) - pScreenY,
                                    rx: r.X, ry: r.Y, rw: r.Width, rh: r.Height,
                                    r: cr, g: cg, b: cb, a: ca,
                                    rot: Number(d.rotation) || 0,
                                    ox: o.X, oy: o.Y, sx: z.X, sy: z.Y,
                                    effect: d.effect,
                                });
                            }
                            if (snapParts.length) {
                                fnfPlayerSnap = { parts: snapParts, facing: p.direction < 0 ? -1 : 1, height: p.height, maxBright };
                            }
                        }
                    } catch (_) { }
                }

                const a = groups.get(p.whoAmI);
                if (!a || !a.length) return;
                const pos = info.Position;
                if (!pos || Math.hypot(pos.X - p.position.X, pos.Y - p.position.Y) > 120) return;
                const cache = info.DrawDataCache, count = Number(info.DrawDataCacheCount);
                if (!cache || !Number.isInteger(count) || count <= 0 || count > 2048) throw new Error('player draw layers unavailable');

                syncCloneGearCache(p, info);
                const { legFlags, skipFlags } = classifyPlayerLayers(p, info, cache, count);

                const sp = Main.screenPosition;
                const sx = sp.X, sy = sp.Y;
                const pScreenX = Number(pos.X) + p.width * 0.5 - sx;
                const pScreenY = Number(pos.Y) + p.height * 0.5 - sy;
                const pRot = Number(info.rotation) || Number(p.fullRotation) || 0;
                const rotOx = Number(pos.X) - sx + (Number(info.rotationOrigin?.X) || p.width * 0.5);
                const rotOy = Number(pos.Y) - sy + (Number(info.rotationOrigin?.Y) || p.height * 0.5);
                const pLegIdx = Math.round((Number(p.legFrame?.Y) || 0) / 56);

                if (clock() - poseTick <= 1 && clock() >= poseTick) {
                    try { savePose(cache, count, legFlags, skipFlags, pScreenX, pScreenY, pRot, rotOx, rotOy, pLegIdx); }
                    catch (e) { if (!poseWarned) { poseWarned = true; tl.log('[MonkeyKing] pose capture unavailable: ' + e); } }
                }

                // Build upright normalized parts from current player frame for clones not using a saved swing snapshot
                const liveParts = [];
                const cos = Math.cos(-pRot), sin = Math.sin(-pRot);
                const pBob = isWalkBobFrame(pLegIdx) ? -2 : 0;
                for (let i = 0; i < count; i++) {
                    if (skipFlags[i]) continue;
                    const d = cache[i];
                    if (!d || !d.texture) continue;
                    const r = d.sourceRect, dp = d.position, o = d.origin, z = d.scale, c = d.color;
                    if (!r || !dp || !o || !z || !c || r.Width <= 0 || r.Height <= 0) continue;
                    let px = Number(dp.X), py = Number(dp.Y), rot = Number(d.rotation) || 0;
                    if (Math.abs(pRot) > 0.001 && !d.ignorePlayerRotation) {
                        const dx = px - rotOx, dy = py - rotOy;
                        px = rotOx + dx * cos - dy * sin;
                        py = rotOy + dx * sin + dy * cos;
                        rot -= pRot;
                    }
                    const relX = px - pScreenX, relY = py - pScreenY;
                    const leg = !!legFlags[i];
                    liveParts.push({
                        tex: d.texture,
                        x: relX,
                        y: leg ? relY : (relY - pBob),
                        rx: r.X, ry: r.Y, rw: r.Width, rh: r.Height,
                        r: c.R, g: c.G, b: c.B, a: c.A,
                        rot, ox: o.X, oy: o.Y, sx: z.X, sy: z.Y,
                        effect: d.effect,
                        leg,
                    });
                }

                if (!liveParts.length) throw new Error('player draw layers empty');

                for (let ci = 0; ci < a.length; ci++) {
                    const q = a[ci];
                    if (q.immunity > 0 && q.immunity % 6 < 3) continue;
                    let saved = null;
                    try { saved = drawSavedPose(q); }
                    catch (e) { poseByState.clear(); if (!poseWarned) { poseWarned = true; tl.log('[MonkeyKing] pose replay unavailable: ' + e); } }
                    if (!saved) {
                        drawCloneFromParts(q, liveParts, p.direction < 0 ? -1 : 1, q.lean || 0);
                    }
                    q.seen = true;
                    if (q.swing > 0) {
                        const pose = computeCloneAttackPose(q);
                        drawCloneStaff(q, pose);
                    }
                }
            } catch (e) {
                groups.clear();
                rendererReady = false;
                if (!renderWarned) { renderWarned = true; tl.log('[MonkeyKing] clone layers unavailable: ' + e); }
            }
        });
        rendererReady = true;
    } catch (e) {
        rendererReady = false;
        tl.log('[MonkeyKing] player-layer hook unavailable: ' + e);
    }
}

export function cloneRendererAvailable() { return rendererReady; }
