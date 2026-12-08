import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { ProjAI } from './../../TL/ProjAI.js';
import { stickStats, applyHitStats } from './StickStats.js';
import { ModTexture } from './../../TL/ModTexture.js';
import { emitStickEnemyHitFX, emitStickGroundHitFX, getStickChargeDust } from './StickHitProfiles.js';

const { Color, Effects, Rand, Rectangle, Vector2 } = Modules;
const { Main } = Terraria;
const RawNewProjectile = Terraria.Projectile['int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)'];
/** NewProjectile without the aim correction below. */
export function NewProjectileRaw(...args) { return RawNewProjectile(...args); }

// Aim correction (turn 34). Stick shots are aimed from the player's centre (ai2) but spawn at the stick's tip,
// so a shot fired parallel to that line passed above / beside the cursor. Every aimed shot a stick spawns near
// the player is turned to fly from its real spawn point to the cursor; spreads / lobs keep their angle offset.
function wrapA(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function aimAtCursor(pos, vel, owner) {
    if (owner !== Main.myPlayer || Main.netMode === 2 || !pos || !vel) return vel;
    const vx = Number(vel.X), vy = Number(vel.Y), sp = Math.hypot(vx, vy);
    if (!(sp > 0.5)) return vel;
    if (!hasLiveStick(owner)) return vel;
    const player = Main.player[owner], c = player.MountedCenter, m = Main.MouseWorld;
    const px = Number(pos.X), py = Number(pos.Y);
    if (Math.hypot(px - c.X, py - c.Y) > 160) return vel;              // far-away side projectiles: leave alone
    if (Math.hypot(m.X - c.X, m.Y - c.Y) < 60 || Math.hypot(m.X - px, m.Y - py) < 48) return vel;
    const delta = wrapA(Math.atan2(vy, vx) - Math.atan2(m.Y - c.Y, m.X - c.X));
    if (Math.abs(delta) > 0.5) return vel;                                 // not an aimed shot (e.g. sideways / falling)
    const a = Math.atan2(m.Y - py, m.X - px) + delta;
    return Vector2.new(Math.cos(a) * sp, Math.sin(a) * sp);
}
export function NewProjectile(src, pos, vel, type, dmg, kb, owner, a0, a1, a2, mod) {
    let v = vel;
    try { v = aimAtCursor(pos, vel, owner); } catch (e) { v = vel; }
    return RawNewProjectile(src, pos, v, type, dmg, kb, owner, a0, a1, a2, mod);
}
const EntitySpriteDraw = Main['void EntitySpriteDraw(Texture2D texture, Vector2 position, Rectangle sourceRectangle, Color color, float rotation, Vector2 origin, float scale, SpriteEffects effects, float worthless)'];
const SolidCollision = Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const KillTile = Terraria.WorldGen['void KillTile(int i, int j, bool fail, bool effectOnly, bool noItem)'];
let CanCutTile = null, CUT_CONTEXT = null;
try {
    CanCutTile = Terraria.WorldGen['bool CanCutTile(int x, int y, TileCuttingContext context)'];
    CUT_CONTEXT = new globalThis['NativeClass']('Terraria.Enums', 'TileCuttingContext').AttackProjectile;
} catch (e) { CanCutTile = null; }
const CanHit = Terraria.Collision['bool CanHit(Vector2 Position1, int Width1, int Height1, Vector2 Position2, int Width2, int Height2)'];
// NPC.StrikeNPC differs between game builds: the running mobile build has the 7-argument PC 1.4.4 form
// (crit, noEffect, fromNet, owner) - the same one the Thorium port hooks. Try each form once and remember it.
const STRIKES = [
    (npc, d, kb, dir, crit, owner) => npc['double StrikeNPC(int Damage, float knockBack, int hitDirection, bool crit, bool noEffect, bool fromNet, int owner)'](d, kb, dir, crit, false, false, owner),
    (npc, d, kb, dir, crit, owner) => npc['int StrikeNPC(int Damage, float knockBack, int hitDirection, bool crit, bool fromNet, int owner)'](d, kb, dir, crit, false, owner),
    (npc, d, kb, dir, crit, owner) => npc.StrikeNPC(d, kb, dir, crit, false, false, owner),
    (npc, d, kb, dir, crit, owner) => npc['double StrikeNPCNoInteraction(int Damage, float knockBack, int hitDirection, bool crit, bool noEffect, bool fromNet)'](d, kb, dir, crit, false, false),
];
let strikeForm = -1;
function strikeRaw(npc, damage, kb, dir, crit, owner) {
    if (strikeForm >= 0) return STRIKES[strikeForm](npc, damage, kb, dir, crit, owner);
    let err = null;
    for (let i = 0; i < STRIKES.length; i++) {
        try {
            const r = STRIKES[i](npc, damage, kb, dir, crit, owner);
            strikeForm = i;
            tl.log('[Stick] StrikeNPC form ' + i);
            return r;
        } catch (e) { err = e; }
    }
    throw err;
}

/**
 * Stick class - shared held-projectile behaviour for every stick weapon.
 *
 * Controls (one projectile per attack):
 *   Tap (released before TapTicks)         -> combo: Stab -> Swing -> Stab
 *   Hold, release before SpinTicks          -> Wide Swing
 *   Hold past SpinTicks                     -> Twirl around the player while held
 *   Release while twirling                  -> Heavy Swing
 *
 * Hits are checked by the mod itself against the staff exactly as it is drawn (including
 * its bend), so a hit only lands where the stick visibly touches the enemy.
 *
 * Damage is balanced from DPS targets (see TapDPS & the *DPSMult fields) using each
 * stick's own timings, so changing a stick's speed keeps it balanced automatically.
 *
 * Slots:  ai[0] = state, ai[1] = state timer, ai[2] = aim angle (radians)
 *         localAI[0] = hold time, localAI[1] = damage multiplier, localAI[2] = locked facing direction
 */
export const StickState = { Charge: 0, Stab: 1, Swing: 2, WideSwing: 3, Spin: 4, HeavySwing: 5, Recover: 6 };
const ATTACK_STATES = new Set([1, 2, 3, 4, 5]);

const comboMemory = new Map();   // player -> { step, tick }
const lastRotation = new Map();  // proj -> rotation last tick
const attackDamage = new Map();  // proj -> damage of this attack
const staffCenter = new Map();   // proj -> {X, Y} middle of the (straight) staff
const shapeMemory = new Map();   // proj -> { pts: [{X,Y}...], prev: [...] } the staff as drawn
const bendMemory = new Map();    // proj -> { b, v } bend spring
const hitMemory = new Map();     // proj -> Map(npcIndex -> tick)
const groundHit = new Map();     // proj -> true once the staff hit the ground this attack
const leanMemory = new Map();    // player -> lean
const bufferedTap = new Map();
const recoverFrom = new Map();
// Alive stick projectiles per player (avoids scanning all 1000 projectiles every tick): player -> Map(proj -> tick)
const liveSticks = new Map();
const DEBUG_DAMAGE = false;

// ---- smooth bending (turn 33) ----
// Textures/StickStraight/<sprite>.png: a 2x straightened copy of each diagonal stick sprite (made by
// /data/work/art/straighten.py): butt at (8, 30), tip at (136, 30), 144 x 60. The bent stick is drawn as
// thin slices of it laid along the curve, so the sprite itself bends instead of breaking into pieces.
const DRAW_V = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const STRAIGHT = { butt: 8, len: 128, axisY: 30, px: 2, slices: 24 };
const straightTex = {};
let bentDrawBroken = false;
function straightTexture(texPath) {
    const name = String(texPath).split('/').pop();
    if (!(name in straightTex)) {
        try { const t = new ModTexture('Textures/StickStraight/' + name); straightTex[name] = t.exists ? t.texture : null; }
        catch (e) { straightTex[name] = null; }
    }
    return straightTex[name];
}
// point on the bent staff at u (0 butt .. 1 tip; outside = continues straight along the end tangent)
function curvePoint(c, u) {
    const uu = Math.max(0, Math.min(1, u));
    const at = (v) => { const d = (v - c.p) * c.L, phi = c.b * Math.pow(Math.abs(d) / c.longest, 1.6); return { X: c.px + Math.cos(c.rot + phi) * d, Y: c.py + Math.sin(c.rot + phi) * d }; };
    const q = at(uu);
    if (uu === u) return q;
    const e = 0.01, q2 = at(uu === 0 ? e : 1 - e), dx = (q.X - q2.X), dy = (q.Y - q2.Y), dl = Math.hypot(dx, dy) || 1;
    const over = Math.abs(u - uu) * c.L;
    return { X: q.X + dx / dl * over, Y: q.Y + dy / dl * over };
}
export const GLOBAL_REACH = 1.2; // every stick's size / reach (+20%, turn 28)
let compositeArmsBroken = false;
// If the game's StrikeNPC can't be called on this build we fall back to vanilla hit detection.
let manualHitsBroken = false;

// Shared NPC candidate list, rebuilt every few ticks: [npcIndex...]
let npcCache = { tick: -100, list: [] };
export function hostileNPCs() {
    const now = Number(Main.GameUpdateCount);
    if (now - npcCache.tick < 5 && now >= npcCache.tick) return npcCache.list;
    const list = [];
    const max = Main.maxNPCs ?? 200;
    for (let i = 0; i < max; i++) {
        const n = Main.npc[i];
        if (n && n.active && !n.friendly) list.push(i);
    }
    npcCache = { tick: now, list };
    return list;
}

export function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

// Squared distance from a point to a rectangle (0 if inside)
function pointRectDist2(px, py, rx, ry, rw, rh) {
    const dx = Math.max(rx - px, 0, px - (rx + rw));
    const dy = Math.max(ry - py, 0, py - (ry + rh));
    return dx * dx + dy * dy;
}

// Does a polyline (with thickness radius) touch the rectangle? Returns the contact point or null.
export function polylineHitsRect(pts, radius, rx, ry, rw, rh) {
    const r2 = radius * radius;
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = Math.hypot(b.X - a.X, b.Y - a.Y);
        const steps = Math.max(1, Math.ceil(len / 4));
        for (let s = 0; s <= steps; s++) {
            const x = a.X + (b.X - a.X) * s / steps, y = a.Y + (b.Y - a.Y) * s / steps;
            if (pointRectDist2(x, y, rx, ry, rw, rh) <= r2) return { X: x, Y: y };
        }
    }
    return null;
}

// Stick hits on a "cracked" enemy deal extra damage: npc index -> { until, mult }
const vulnerable = new Map();
export function markVulnerable(npc, ticks, mult) {
    vulnerable.set(npc.whoAmI, { until: Number(Main.GameUpdateCount) + ticks, mult, type: npc.type });
}
export function vulnerabilityOf(npc) {
    const v = vulnerable.get(npc.whoAmI);
    if (!v) return 1;
    const now = Number(Main.GameUpdateCount);
    if (now > v.until || now < v.until - 100000 || v.type !== npc.type || !npc.active) { vulnerable.delete(npc.whoAmI); return 1; }
    return v.mult;
}

// Damages an NPC directly (used by the sticks and the thrown Lightsaber). Returns damage dealt.
export function strikeNPC(player, npc, damage, knockback, direction, canCrit = true, forceCrit = false) {
    const st = stickStats(player);   // Stickwright accessories
    damage = Math.max(1, Math.round(damage * vulnerabilityOf(npc)));
    if (st.pen > 0) damage += Math.round(Math.min(st.pen, Math.max(0, Number(npc.defense) || 0)) * 0.5); // armor penetration
    let crit = !!forceCrit;
    if (!crit && canCrit) try { crit = Math.random() * 100 < player.GetWeaponCrit(player.HeldItem) + st.crit; } catch (e) { crit = Math.random() * 100 < 4 + st.crit; }
    let kb = knockback;
    try { kb = player.GetWeaponKnockback(player.HeldItem, knockback); } catch (e) { }
    kb *= 1 + st.kb;
    const dealt = strikeRaw(npc, damage, kb, direction, crit, player.whoAmI);
    try { applyHitStats(player, npc); } catch (e) { }
    try { player.addDPS(dealt); } catch (e) { }
    if (Main.netMode !== 0) {
        try { Terraria.NetMessage.SendData(28, -1, -1, null, npc.whoAmI, damage, kb, direction, crit ? 1 : 0, 0, 0); } catch (e) { }
    }
    return dealt;
}

export function hasLiveStick(playerId) {
    const m = liveSticks.get(playerId);
    if (!m) return false;
    const now = Number(Main.GameUpdateCount);
    for (const [id, tick] of m) {
        if (now - tick <= 2 && now >= tick) return true;
        m.delete(id);
    }
    return false;
}

export function clearStickBodyIfIdle(player, hasActiveStick) {
    if (hasActiveStick || !leanMemory.has(player.whoAmI)) return;
    try { if (player.mount && player.mount.Active) return; } catch (e) { }
    player.fullRotation = 0;
    leanMemory.delete(player.whoAmI);
}

/** -1 / 1 while the player is walking left / right, else 0 */
export function moveDir(player) {
    try {
        const l = !!player.controlLeft, r = !!player.controlRight;
        if (l !== r) return l ? -1 : 1;
    } catch (e) { }
    return 0;
}
/** mirrors the aim horizontally so it points the way the player walks (unchanged when standing still) */
export function faceMove(player, aim) {
    const md = moveDir(player);
    if (md && (Math.cos(aim) >= 0 ? 1 : -1) !== md) return Math.PI - aim;
    return aim;
}

export class StickProjectile extends ModProjectile {
    // ---- Shape ----
    CutsTiles = true;      // swings cut grass, flowers, vines, pots, cobwebs... (Main.tileCut - never trees/cactus)
    StickLength = 64;      // butt -> tip in pixels at scale 1
    HandleOriginX = 2;     // butt-end pixel in the diagonal sprite (bottom-left)
    HandleOriginY = 47;
    TipOriginX = 47;       // tip pixel in the sprite (top-right)
    TipOriginY = 2;
    GripBack = 14;
    SpinPivot = 0.5;
    SizeScale = 1;
    HitThickness = 6;      // hit radius around the drawn staff (px at scale 1)

    // ---- Bending (the staff flexes with the swing's speed and whips back) ----
    Bend = 0.8;            // 0 = rigid
    WideBend = 1.6;        // extra bend multiplier for the wide swing
    MaxBend = 0.7;         // radians at the tip
    Segments = 4;          // pieces the staff is drawn / hit-tested in

    // ---- Damage: DPS targets (before the player's melee bonuses) ----
    TapDPS = 18;           // tap combo DPS
    WideDPSMult = 1.35;    // wide swing DPS (incl. its hold time) vs tap
    HeavyDPSMult = 2.0;    // heavy swing DPS (incl. the charge) vs tap -> one huge hit
    SpinDPSMult = 1.0;     // twirl DPS vs tap
    SwingWeight = 1.5;     // a combo swing hits this much harder than a combo stab
    DamageSpread = 0.1;    // +-10% per hit
    SpinHitCooldown = 15;  // twirl hits each enemy every 0.25s

    // ---- Knockback ----
    BaseKnockback = 4;
    KnockbackMult = { 1: 0.7, 2: 1, 3: 1.35, 4: 0.5, 5: 2.2 };

    // ---- Timing ----
    TapTicks = 12;
    SpinTicks = 36;
    ComboResetTicks = 45;
    Combo = [StickState.Stab, StickState.Swing, StickState.Stab];
    StabTime = 14;  StabReach = 30;
    SwingTime = 18; SwingArc = 2.4;
    WideTime = 24;  WideArc = 4.2;  WideScale = 1.2;   // wide swing grows to this size mid-swing
    HeavyTime = 26; HeavyArc = 5.4; HeavyScale = 1.3;
    SpinSpeed = 0.32; SpinScale = 1.1;
    StabRecovery = 6; SwingRecovery = 8; WideRecovery = 12; HeavyRecovery = 16;
    TwirlDepthOffset = 6;
    TwirlBob = 4;
    BackTurnShade = 0.7;

    SetDefaults() {
        this.Projectile.width = this.Projectile.height = 16;
        this.Projectile.friendly = false; // hits are done manually (see doHits)
        this.Projectile.melee = true;
        this.Projectile.penetrate = -1;
        this.Projectile.tileCollide = false;
        this.Projectile.ignoreWater = true;
        this.Projectile.aiStyle = 0;
        this.Projectile.usesLocalNPCImmunity = true;
        this.Projectile.localNPCHitCooldown = 60;
        this.Projectile.ownerHitCheck = true;
        this.Projectile.drawLayer = 8;
    }

    // ---------- damage model ----------
    attackTicks(state) { return this.durationFor(state) + this.recoveryFor(state) + 1; }

    damageValueFor(state) {
        if (state === StickState.Stab || state === StickState.Swing) {
            let ticks = 0, weight = 0;
            for (const s of this.Combo) {
                ticks += this.attackTicks(s);
                weight += s === StickState.Swing ? this.SwingWeight : 1;
            }
            const unit = this.TapDPS * ticks / 60 / weight;
            return state === StickState.Swing ? unit * this.SwingWeight : unit;
        }
        if (state === StickState.WideSwing) return this.WideDPSMult * this.TapDPS * (this.TapTicks + this.attackTicks(state)) / 60;
        if (state === StickState.Spin) return this.SpinDPSMult * this.TapDPS * this.SpinHitCooldown / 60;
        return this.HeavyDPSMult * this.TapDPS * (this.SpinTicks + this.attackTicks(StickState.HeavySwing)) / 60;
    }

    damageRangeFor(state) {
        const v = this.damageValueFor(state);
        return [Math.max(1, Math.round(v * (1 - this.DamageSpread))), Math.max(1, Math.round(v * (1 + this.DamageSpread)))];
    }

    // Damage shown on the item (= combo swing damage). The item reads this, so they always match.
    baseDamage() { return Math.max(1, Math.round(this.damageValueFor(StickState.Swing))); }

    rollDamageValue(range, mult) {
        const rolled = Rand.Next(range[0], range[1] + 1);
        return Math.max(1, Math.round(rolled * mult));
    }

    knockbackFor(state) { return this.BaseKnockback * (this.KnockbackMult[state] ?? 1); }

    recoveryFor(state) {
        switch (state) {
            case StickState.Stab: return this.StabRecovery;
            case StickState.Swing: return this.SwingRecovery;
            case StickState.WideSwing: return this.WideRecovery;
            default: return this.HeavyRecovery;
        }
    }

    durationFor(state) {
        switch (state) {
            case StickState.Stab: return this.StabTime;
            case StickState.Swing: return this.SwingTime;
            case StickState.WideSwing: return this.WideTime;
            case StickState.HeavySwing: return this.HeavyTime;
            default: return 1;
        }
    }

    updateAim(proj, player) {
        const ai = new ProjAI(proj);
        if (proj.owner === Main.myPlayer) {
            const mouse = Main.MouseWorld;
            const c = player.MountedCenter;
            const aim = Math.atan2(mouse.Y - c.Y, mouse.X - c.X);
            if (aim !== ai[2]) {
                ai[2] = aim;
                proj.netUpdate = true;
            }
        }
        return ai[2];
    }

    // Starts an attack as a FRESH projectile (changing proj.damage on a live projectile is unreliable).
    beginState(proj, player, state, followMove = false) {
        const lai = new ProjAI(proj, true);
        let aim = this.updateAim(proj, player);
        // released while walking: the attack goes the way the player walks (no snapping back to face the aim)
        if (followMove) aim = faceMove(player, aim);
        if (proj.owner !== Main.myPlayer) return;
        const mult = lai[1] > 0 ? lai[1] : 1;
        const dmg = this.rollDamageValue(this.damageRangeFor(state), mult * this.damageBonus(player, state));
        if (DEBUG_DAMAGE) tl.log(`[Stick] state ${state} damage ${dmg}`);
        NewProjectile(
            proj.GetProjectileSource_FromThis(), player.MountedCenter, Vector2.new(0, 0),
            this.Type, dmg, this.knockbackFor(state), proj.owner,
            state, mult, aim, null
        );
        proj.Kill();
    }

    setupState(proj, player) {
        const ai = new ProjAI(proj);
        const lai = new ProjAI(proj, true);
        const state = ai[0];
        lai[1] = ai[1] > 0 ? ai[1] : 1;
        ai[1] = 0;
        const aim = ai[2];
        lai[2] = Math.cos(aim) >= 0 ? 1 : -1;
        player.ChangeDir(lai[2]);
        proj.drawLayer = 8;
        proj.rotation = aim;
        attackDamage.set(proj.whoAmI, proj.damage);
        if (proj.owner === Main.myPlayer) this.OnAttackStart(proj, player, state);
        if (state !== StickState.Spin) {
            try { this.attackSound(proj, player, state); } catch (e) { }
        }
    }

    nextComboState(player) {
        const now = Number(Main.GameUpdateCount);
        let mem = comboMemory.get(player.whoAmI);
        if (!mem || now - mem.tick > this.ComboResetTicks) mem = { step: 0, tick: now };
        const state = this.Combo[mem.step % this.Combo.length];
        mem.step = (mem.step + 1) % this.Combo.length;
        comboMemory.set(player.whoAmI, mem);
        return state;
    }

    markComboTime(player) {
        const mem = comboMemory.get(player.whoAmI);
        if (mem) mem.tick = Number(Main.GameUpdateCount);
    }

    staffMid(proj) {
        return staffCenter.get(proj.whoAmI) ?? { X: proj.Center.X, Y: proj.Center.Y };
    }

    // Places the (straight) stick: handleDist = handle distance from the player's center along `angle`.
    place(proj, player, angle, handleDist, scale, offsetX = 0, offsetY = 0) {
        const m = player.MountedCenter;
        const c = { X: m.X + offsetX, Y: m.Y + offsetY };
        scale *= this.SizeScale * this.effSizeMult(proj);
        handleDist *= this.SizeScale;
        const half = this.StickLength * scale / 2;
        handleDist -= this.GripBack * scale;
        const cx = c.X + Math.cos(angle) * (handleDist + half);
        const cy = c.Y + Math.sin(angle) * (handleDist + half);
        staffCenter.set(proj.whoAmI, { X: cx, Y: cy });
        proj.rotation = angle;
        proj.scale = scale;
        const dir = player.direction;
        player.itemRotation = Math.atan2(Math.sin(angle) * dir, Math.cos(angle) * dir);
    }

    // Places the stick freely in the world (not in the hands): its middle at (x, y).
    placeAt(proj, player, x, y, angle, scale = 1) {
        scale *= this.SizeScale * this.effSizeMult(proj);
        staffCenter.set(proj.whoAmI, { X: x, Y: y });
        proj.rotation = angle;
        proj.scale = scale;
    }
    // Places the stick so that the point `along` (-0.5 butt .. 0.5 tip) sits at (x, y).
    placePoint(proj, player, x, y, angle, along = -0.5, scale = 1) {
        const L = this.StickLength * scale * this.SizeScale * this.effSizeMult(proj);
        this.placeAt(proj, player, x - Math.cos(angle) * along * L, y - Math.sin(angle) * along * L, angle, scale);
    }
    // Lets the same attack hit every enemy again (multi-hit moves).
    resetHits(proj) { hitMemory.delete(proj.whoAmI); }
    // Applies a pose { a, d, s, ox, oy } or a free pose { x, y, a, s, along }.
    applyPose(proj, player, pose) {
        if (pose.x !== undefined) this.placePoint(proj, player, pose.x, pose.y, pose.a, pose.along ?? 0, pose.s ?? 1);
        else this.place(proj, player, pose.a, pose.d ?? -4, pose.s ?? 1, pose.ox ?? 0, pose.oy ?? 0);
    }

    // ---------- shape (bend) ----------
    bendFor(state) {
        if (state === StickState.WideSwing) return this.Bend * this.WideBend;
        if (state === StickState.Stab || state === StickState.Charge) return this.Bend * 0.4;
        return this.Bend;
    }

    // Builds the drawn staff: Segments+1 points from butt to tip, bent by a spring that
    // follows the swing speed (the tip lags behind, then whips through when the swing stops).
    updateShape(proj, state) {
        const mid = this.staffMid(proj);
        const rot = proj.rotation;
        const L = this.StickLength * proj.scale;
        let prevRot = lastRotation.get(proj.whoAmI);
        if (prevRot === undefined) prevRot = rot;
        const omega = wrapAngle(rot - prevRot);
        let sp = bendMemory.get(proj.whoAmI);
        if (!sp) { sp = { b: 0, v: 0 }; bendMemory.set(proj.whoAmI, sp); }
        const strength = this.bendFor(state);
        if (strength > 0) {
            const target = Math.max(-this.MaxBend, Math.min(this.MaxBend, -omega * 2.6 * strength));
            sp.v = (sp.v + (target - sp.b) * 0.35) * 0.62;
            sp.b += sp.v;
        } else { sp.b = 0; sp.v = 0; }
        const p = state === StickState.Spin ? this.SpinPivot : Math.min(0.45, this.GripBack / this.StickLength);
        const px = mid.X + Math.cos(rot) * (p - 0.5) * L, py = mid.Y + Math.sin(rot) * (p - 0.5) * L;
        const longest = L * Math.max(p, 1 - p);
        const pts = [];
        const n = this.Segments;
        for (let i = 0; i <= n; i++) {
            const d = (i / n - p) * L;
            const phi = sp.b * Math.pow(Math.abs(d) / longest, 1.6);
            pts.push({ X: px + Math.cos(rot + phi) * d, Y: py + Math.sin(rot + phi) * d });
        }
        const old = shapeMemory.get(proj.whoAmI);
        shapeMemory.set(proj.whoAmI, { pts, prev: old ? old.pts : pts, curve: { px, py, rot, L, p, b: sp.b, longest } });
        return pts;
    }

    shapePoints(proj) {
        const s = shapeMemory.get(proj.whoAmI);
        if (s) return s.pts;
        const mid = this.staffMid(proj), L = this.StickLength * proj.scale, r = proj.rotation;
        return [{ X: mid.X - Math.cos(r) * L / 2, Y: mid.Y - Math.sin(r) * L / 2 }, { X: mid.X + Math.cos(r) * L / 2, Y: mid.Y + Math.sin(r) * L / 2 }];
    }

    // Point on the drawn staff: along = -0.5 (butt) .. 0.5 (tip)
    tipPos(proj, along = 0.5) {
        const pts = this.shapePoints(proj);
        const f = Math.max(0, Math.min(1, along + 0.5)) * (pts.length - 1);
        const i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
        return { X: pts[i].X + (pts[i + 1].X - pts[i].X) * k, Y: pts[i].Y + (pts[i + 1].Y - pts[i].Y) * k };
    }

    // ---------- hits ----------
    hitRadius(proj) { return this.HitThickness * proj.scale; }

    doHits(proj, player, state) {
        const shape = shapeMemory.get(proj.whoAmI);
        if (!shape) return;
        const cur = shape.pts, prev = shape.prev;
        // halfway between last frame and this frame, so fast swings can't skip an enemy
        const half = cur.map((p, i) => ({ X: (p.X + prev[i].X) / 2, Y: (p.Y + prev[i].Y) / 2 }));
        const r = this.hitRadius(proj);
        const useStaff = this.staffHits(proj, state);
        const extra = this.extraHitShapes(proj, state) || [];
        if (!useStaff && extra.length === 0) return;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const grow = (pts, rr) => {
            for (const p of pts) {
                minX = Math.min(minX, p.X - rr); maxX = Math.max(maxX, p.X + rr);
                minY = Math.min(minY, p.Y - rr); maxY = Math.max(maxY, p.Y + rr);
            }
        };
        if (useStaff) grow(cur.concat(half), r);
        for (const e of extra) grow(e.pts, e.r);
        let mem = hitMemory.get(proj.whoAmI);
        if (!mem) { mem = new Map(); hitMemory.set(proj.whoAmI, mem); }
        const now = Number(Main.GameUpdateCount);
        for (const idx of hostileNPCs()) {
            const npc = Main.npc[idx];
            if (!npc || !npc.active) continue;
            const last = mem.get(idx);
            if (last !== undefined && (state !== StickState.Spin || now - last < this.SpinHitCooldown)) continue;
            const pos = npc.position, w = npc.width, h = npc.height;
            if (pos.X > maxX || pos.X + w < minX || pos.Y > maxY || pos.Y + h < minY) continue;
            let contact = useStaff ? (polylineHitsRect(cur, r, pos.X, pos.Y, w, h) ?? polylineHitsRect(half, r, pos.X, pos.Y, w, h)) : null;
            if (!contact) for (const e of extra) { contact = polylineHitsRect(e.pts, e.r, pos.X, pos.Y, w, h); if (contact) break; }
            if (!contact) continue;
            if (npc.dontTakeDamage || npc.life <= 0) continue;
            if (!npc.noTileCollide && !this.PhaseThroughWalls) {
                try { if (!CanHit(player.position, player.width, player.height, pos, w, h)) continue; } catch (e) { }
            }
            mem.set(idx, now);
            const mult = new ProjAI(proj, true)[1] || 1;
            const dmg = this.rollDamageValue(this.damageRangeFor(state), mult * this.damageBonus(player, state, npc)) + Math.round(this.hitFlat(player, state, npc));
            const dir = npc.Center.X >= player.Center.X ? 1 : -1;
            try {
                strikeNPC(player, npc, dmg, this.knockbackFor(state), dir);
            } catch (e) {
                manualHitsBroken = true;
                tl.log('[Stick] manual hits unavailable, using vanilla hit detection: ' + e);
                return;
            }
            proj.damage = dmg;
            try { emitStickEnemyHitFX(this, proj, player, state, npc, contact); } catch (e) { }
            try { this.impactFX(proj, player, state, npc, contact); } catch (e) { }
            this.OnStickHit(proj, npc, contact);
        }
    }

    // Ground contact: first time the outer half of the staff touches solid tiles this attack.
    checkGround(proj, player, state) {
        if (state === StickState.Spin || groundHit.get(proj.whoAmI)) return;
        for (const along of [0.5, 0.25]) {
            const p = this.tipPos(proj, along);
            let solid = false;
            try { solid = SolidCollision(Vector2.new(p.X - 3, p.Y - 3), 6, 6); } catch (e) { return; }
            if (solid) {
                groundHit.set(proj.whoAmI, true);
                try { emitStickGroundHitFX(this, proj, player, state, p); } catch (e) { }
                try { this.groundFX(proj, player, state, p); } catch (e) { }
                this.OnGroundHit(proj, player, state, p);
                return;
            }
        }
    }

    // Fallback (if manual hits are unavailable): tight box around the drawn staff
    applyHitbox(proj) {
        const pts = this.shapePoints(proj);
        const r = this.hitRadius(proj);
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of pts) {
            minX = Math.min(minX, p.X); maxX = Math.max(maxX, p.X);
            minY = Math.min(minY, p.Y); maxY = Math.max(maxY, p.Y);
        }
        proj.width = Math.max(8, Math.ceil(maxX - minX + r * 2));
        proj.height = Math.max(8, Math.ceil(maxY - minY + r * 2));
        proj.position = Vector2.new(minX - r, minY - r);
    }

    Colliding(proj, myRect, targetRect) {
        if (!manualHitsBroken) return false;
        const state = new ProjAI(proj)[0];
        if (!ATTACK_STATES.has(state)) return false;
        return polylineHitsRect(this.shapePoints(proj), this.hitRadius(proj), targetRect.X, targetRect.Y, targetRect.Width, targetRect.Height) !== null;
    }

    OnHitNPC(proj, npc) {
        // only used by the vanilla fallback
        const contact = { X: npc.Center.X, Y: npc.Center.Y };
        const state = new ProjAI(proj)[0];
        const player = Main.player[proj.owner];
        try { emitStickEnemyHitFX(this, proj, player, state, npc, contact); } catch (e) { }
        try { this.impactFX(proj, player, state, npc, contact); } catch (e) { }
        this.OnStickHit(proj, npc, contact);
        const mult = new ProjAI(proj, true)[1] || 1;
        const dmg = this.rollDamageValue(this.damageRangeFor(state), mult);
        attackDamage.set(proj.whoAmI, dmg);
        proj.damage = dmg;
    }

    spawnDust(proj, count) {
        const mid = this.tipPos(proj, 0);
        const did = getStickChargeDust(this);
        for (let i = 0; i < count; i++) this.dustAt(mid.X, mid.Y, did, Rand.NextFloat(-2, 2), Rand.NextFloat(-2, 2), 1);
    }

    // Cuts "cuttable" tiles (Main.tileCut: grass plants, flowers, vines, mushrooms, pots, cobwebs...) along the staff.
    // Trees, cactus and other blocks are not tileCut, so they are never touched. Same rules as vanilla sword swings.
    cutTiles(proj, player) {
        try {
            const sh = shapeMemory.get(proj.whoAmI);
            let pts = sh && sh.pts && sh.pts.length > 1 ? sh.pts : null;
            if (!pts) {
                const mid = this.staffMid(proj), half = this.StickLength * proj.scale / 2;
                const cx = Math.cos(proj.rotation) * half, cy = Math.sin(proj.rotation) * half;
                pts = [{ X: mid.X - cx, Y: mid.Y - cy }, { X: mid.X + cx, Y: mid.Y + cy }];
            }
            let ignore = null;
            try { ignore = player['bool[] GetTileCutIgnorance(bool allowRegrowth, bool fromTrap)'](false, false); } catch (e) { }
            const seen = new Set();
            const tileCut = Main.tileCut, GetTile = Main.tile.get_Item;
            const maxX = Main.maxTilesX - 2, maxY = Main.maxTilesY - 2;
            for (let k = 0; k < pts.length - 1; k++) {
                const a = pts[k], b = pts[k + 1];
                const steps = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Y - a.Y) / 8));
                for (let s = 0; s <= steps; s++) {
                    const tx = Math.floor((a.X + (b.X - a.X) * s / steps) / 16), ty = Math.floor((a.Y + (b.Y - a.Y) * s / steps) / 16);
                    if (tx < 1 || ty < 1 || tx > maxX || ty > maxY) continue;
                    const key = tx * 65536 + ty;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const tile = GetTile(tx, ty);
                    if (!tile || !tile['bool active()']()) continue;
                    const type = tile.type;
                    if (!tileCut[type] || (ignore && ignore[type])) continue;
                    if (CanCutTile && CUT_CONTEXT !== null && !CanCutTile(tx, ty, CUT_CONTEXT)) continue;
                    KillTile(tx, ty, false, false, false);
                    if (Main.netMode !== 0) { try { Terraria.NetMessage.SendData(17, -1, -1, null, 0, tx, ty, 0, 0, 0, 0); } catch (e) { } }
                }
            }
        } catch (e) { }
    }

    // ---------- AI ----------
    AI(proj) {
        const player = Main.player[proj.owner];
        if (!player.active || player.dead || player.noItems || player.CCed) {
            proj.Kill();
            return;
        }
        let m = liveSticks.get(proj.owner);
        if (!m) { m = new Map(); liveSticks.set(proj.owner, m); }
        m.set(proj.whoAmI, Number(Main.GameUpdateCount));

        const before = new ProjAI(proj)[0];
        this.runState(proj, player);
        if (!proj.active) return;

        let state = new ProjAI(proj)[0];
        // the last frame of an attack (which just switched to Recover) still counts as the attack
        if (state === StickState.Recover && ATTACK_STATES.has(before)) state = before;
        this.updateShape(proj, state);
        lastRotation.set(proj.whoAmI, proj.rotation);
        const attacking = ATTACK_STATES.has(state);
        if (attacking && proj.owner === Main.myPlayer) {
            this.checkGround(proj, player, state);
            if (this.CutsTiles) this.cutTiles(proj, player);
            if (!manualHitsBroken) this.doHits(proj, player, state);
        }
        proj.friendly = manualHitsBroken && attacking;
        if (manualHitsBroken) this.applyHitbox(proj);
        else {
            const mid = this.staffMid(proj);
            proj.position = Vector2.new(mid.X - proj.width / 2, mid.Y - proj.height / 2);
        }
    }

    runState(proj, player) {
        const ai = new ProjAI(proj);
        const lai = new ProjAI(proj, true);
        if (lai[1] === 0) {
            if (ai[0] === StickState.Charge) {
                // + the Stickwright accessories' stick damage (carried to every state / side projectile via this multiplier)
                lai[1] = Math.max(0.1, proj.damage / this.baseDamage() * (1 + stickStats(player).damage));
            } else {
                this.setupState(proj, player);
            }
        }
        const dmg = attackDamage.get(proj.whoAmI);
        if (dmg !== undefined && proj.damage !== dmg) proj.damage = dmg;

        proj.velocity = Vector2.new(0, 0);
        proj.timeLeft = 2;
        proj.direction = player.direction;
        player.heldProj = proj.whoAmI;
        player.itemTime = player.itemAnimation = 2;

        const state = ai[0];

        if (state === StickState.Charge) {
            const rawAim = this.updateAim(proj, player);
            // holding: walking left/right turns the player (and the stick) that way
            const aim = player.channel && lai[0] >= this.TapTicks ? faceMove(player, rawAim) : rawAim;
            player.ChangeDir(Math.cos(aim) >= 0 ? 1 : -1);
            if (player.channel) {
                lai[0] = lai[0] + 1;
                const hold = lai[0];
                const pull = Math.min(1, hold / this.SpinTicks);
                this.chargePose(proj, player, aim, pull);
                this.animateBody(proj, player, -player.direction * 0.14 * pull);
                if (hold === this.TapTicks) this.spawnDust(proj, 4);
                if (hold >= this.SpinTicks && this.canHoldAttack(player)) {
                    if (this.canTwirl(player)) {
                        this.spawnDust(proj, 8);
                        this.beginState(proj, player, StickState.Spin);
                    } else if (hold === this.SpinTicks) {
                        this.spawnDust(proj, 8);
                        this.OnFullCharge(proj, player);
                    }
                }
            } else {
                const hold = lai[0];
                if (hold < this.TapTicks || !this.canHoldAttack(player)) this.beginState(proj, player, this.nextComboState(player));
                else if (hold >= this.SpinTicks && !this.canTwirl(player)) this.beginState(proj, player, StickState.HeavySwing, true);
                else this.beginState(proj, player, StickState.WideSwing, true);
            }
            return;
        }

        if (state === StickState.Spin) {
            // twirling: walking left/right turns the player and the twirl that way
            const md = moveDir(player);
            if (md && md !== lai[2]) lai[2] = md;
            const dir = lai[2];
            if (ai[1] === 0) proj.rotation = ai[2];
            ai[1] = ai[1] + 1;
            const turnTicks = Math.round((Math.PI * 2) / this.SpinSpeed);
            const inFront = Math.floor((ai[1] - 1) / turnTicks) % 2 === 0;
            proj.drawLayer = inFront ? 8 : 0;
            const phase = ai[1] * this.SpinSpeed;
            const offsetX = (inFront ? 1 : -1) * dir * this.TwirlDepthOffset;
            const offsetY = -Math.abs(Math.sin(phase / 2)) * this.TwirlBob;
            const angle = proj.rotation + dir * this.SpinSpeed;
            const sp = this.spinPose(proj, player, ai[1], dir);
            if (sp) {
                this.applyPose(proj, player, sp);
                if (sp.back !== undefined) proj.drawLayer = sp.back ? 0 : 8;
            } else this.place(proj, player, angle, (this.GripBack - this.StickLength * this.SpinPivot) * this.SpinScale, this.SpinScale, offsetX, offsetY);
            player.ChangeDir(dir);
            player.itemRotation = 0;
            if (ai[1] % Math.round(Math.PI / this.SpinSpeed) === 1) this.spinSound(player);
            this.OnSpinTick(proj, player, ai[1]);
            this.animateBody(proj, player, Math.sin(phase) * 0.07 * this.BodyLean, true);
            this.applyBodyRotation(proj, player, StickState.Spin, ai[1]);
            if (!player.channel) this.beginState(proj, player, StickState.HeavySwing, true);
            return;
        }

        if (state === StickState.Recover) {
            ai[1] = ai[1] + 1;
            const from = recoverFrom.get(proj.whoAmI) ?? StickState.Swing;
            const total = Math.max(1, Math.round(this.recoveryFor(from) * this.effTimeMult(proj)));
            const t = Math.min(1, ai[1] / total);
            const dir = lai[2];
            const startRot = lai[0];
            const rest = ai[2] + dir * 0.9;
            const delta = wrapAngle(rest - startRot);
            const scale = proj.scale / (this.SizeScale * this.effSizeMult(proj));
            this.place(proj, player, startRot + delta * easeInOut(t), -4, scale + (1 - scale) * t);
            this.animateBody(proj, player, this.lastLean(player) * (1 - easeInOut(t)));
            if (this.canBufferTap(player) && player.controlUseItem && player.releaseUseItem) bufferedTap.set(proj.whoAmI, true);
            if (ai[1] >= total) {
                const queued = bufferedTap.get(proj.whoAmI);
                bufferedTap.delete(proj.whoAmI);
                if (queued) this.beginState(proj, player, this.nextComboState(player));
                else proj.Kill();
            }
            return;
        }

        // Timed attacks
        ai[1] = ai[1] + 1;
        const duration = Math.max(1, Math.round(this.durationFor(state) * this.effTimeMult(proj)));
        const t = Math.min(1, ai[1] / duration);
        const aim = ai[2];
        const dir = lai[2];
        const prevT = Math.max(0, (ai[1] - 1) / duration);

        const pose = this.attackPose(proj, player, state, t, aim, dir);
        if (pose) {
            this.applyPose(proj, player, pose);
        } else if (state === StickState.Stab) {
            this.place(proj, player, aim, -10 + this.stabMotion(t) * this.StabReach, 1);
        } else {
            let arc = this.SwingArc, scale = 1;
            // wide / heavy swings grow to their full size in the middle of the swing
            const grow = Math.sin(Math.PI * Math.min(1, t * 1.15));
            if (state === StickState.WideSwing) { arc = this.WideArc; scale = 1 + (this.WideScale - 1) * grow; }
            if (state === StickState.HeavySwing) { arc = this.HeavyArc; scale = 1 + (this.HeavyScale - 1) * Math.max(grow, t > 0.5 ? 0.6 : 0); }
            const sweep = this.swingReversed(state) ? -dir : dir;
            const start = aim - sweep * arc * this.swingStartBias(state);
            const angle = start + sweep * arc * this.swingEase(state, t) + sweep * this.swingAngleOffset(state, t);
            this.place(proj, player, angle, -4, scale);
        }

        this.bodyForAttack(proj, player, state, t, prevT);
        this.applyBodyRotation(proj, player, state, t);
        this.OnAttackTick(proj, player, state, t, prevT);

        if (this.canBufferTap(player) && player.controlUseItem && player.releaseUseItem) bufferedTap.set(proj.whoAmI, true);

        if (ai[1] >= duration) {
            this.markComboTime(player);
            recoverFrom.set(proj.whoAmI, state);
            lai[0] = proj.rotation;
            ai[0] = StickState.Recover;
            ai[1] = 0;
        }
    }

    OnSpawn(proj) { this.forget(proj); }

    forget(proj) {
        for (const m of [lastRotation, attackDamage, staffCenter, shapeMemory, bendMemory, hitMemory, groundHit, recoverFrom, bufferedTap]) m.delete(proj.whoAmI);
    }

    // ---------- Body animation ----------
    BodyLean = 1;
    LungeSpeed = 3;
    HeavyHop = 0;

    lastLean(player) { return leanMemory.get(player.whoAmI) ?? 0; }

    animateBody(proj, player, lean, spinning = false) {
        try { if (player.mount && player.mount.Active) return; } catch (e) { }
        lean = Math.max(-0.4, Math.min(0.4, lean));
        leanMemory.set(player.whoAmI, lean);
        player.fullRotation = lean * player.gravDir;
        player.fullRotationOrigin = Vector2.new(player.width / 2, player.height / 2);
        // TL Pro cannot cast raw JS numbers to CompositeArmStretchAmount.
        // Keep the safe simple pose; do not invoke the native enum overload.

    }

    bodyForAttack(proj, player, state, t, prevT) {
        const dir = player.direction;
        const owner = proj.owner === Main.myPlayer;
        let lean = 0;
        if (state === StickState.Stab) {
            lean = dir * 0.16 * this.stabMotion(t);
            if (owner && prevT < 0.08 && t >= 0.08) this.lunge(player, this.LungeSpeed);
        } else {
            const e = Math.max(-0.2, Math.min(1.2, this.swingEase(state, t)));
            const amount = state === StickState.Swing ? 1 : state === StickState.WideSwing ? 1.4 : 1.8;
            lean = dir * (-0.1 + 0.25 * e) * amount * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.9 + 0.3);
            if (state === StickState.HeavySwing && owner) {
                if (prevT === 0 && this.HeavyHop > 0 && player.velocity.Y === 0) {
                    player.velocity = Vector2.new(player.velocity.X, -this.HeavyHop * player.gravDir);
                }
                if (prevT < 0.4 && t >= 0.4) this.lunge(player, this.LungeSpeed * 1.3);
            }
        }
        this.animateBody(proj, player, lean * this.BodyLean);
    }

    // full-body rotation override (rolls, spins): bodyRotation() returns radians or null
    applyBodyRotation(proj, player, state, t) {
        const r = this.bodyRotation(proj, player, state, t);
        if (r === null || r === undefined) return;
        try { if (player.mount && player.mount.Active) return; } catch (e) { }
        player.fullRotation = r * player.gravDir;
        player.fullRotationOrigin = Vector2.new(player.width / 2, player.height / 2);
        leanMemory.set(player.whoAmI, 0);
    }

    lunge(player, speed) {
        if (speed <= 0) return;
        const vx = player.velocity.X;
        if (Math.abs(vx) < 5) player.velocity = Vector2.new(vx + player.direction * speed, player.velocity.Y);
    }

    resetBody(player) {
        try { if (player.mount && player.mount.Active) return; } catch (e) { }
        player.fullRotation = 0;
        leanMemory.delete(player.whoAmI);
    }

    OnKill(proj, timeLeft) {
        this.resetBody(Main.player[proj.owner]);
        liveSticks.get(proj.owner)?.delete(proj.whoAmI);
        this.forget(proj);
    }

    // ---- Per-stick animation (override) ----
    chargePose(proj, player, aim, pull) {
        this.place(proj, player, aim - player.direction * (0.4 + pull * 1.4), -6, 1);
    }
    stabMotion(t) {
        return t < 0.45 ? easeInOut(t / 0.45) : 1 - easeInOut((t - 0.45) / 0.55);
    }
    swingEase(state, t) { return easeInOut(t); }
    swingStartBias(state) { return 0.5; }
    swingReversed(state) { return false; }
    swingAngleOffset(state, t) { return 0; }
    // ---- sounds (turn 35): a wooden-staff whoosh (Monk's Staff) instead of the sword swing / scythe sounds ----
    SwingSoundPitch = 0;      // < 0 heavier / bigger sticks, > 0 lighter / faster
    SwingSoundVolume = 1;
    BladeSounds = false;      // true: sword-shaped sticks keep the sword swing sounds
    attackSound(proj, player, state) {
        const S = Terraria.ID.SoundID, c = player.Center, p = this.SwingSoundPitch, v = this.SwingSoundVolume;
        if (this.BladeSounds) { Effects.PlaySound(state === StickState.HeavySwing ? S.Item71 : S.Item1, c.X, c.Y); return; }
        if (state === StickState.Stab) Effects.PlaySound(S.DD2_MonkStaffSwing, c.X, c.Y, 1, Math.min(1, 0.35 + p), 0.55 * v);
        else if (state === StickState.Swing) Effects.PlaySound(S.DD2_MonkStaffSwing, c.X, c.Y, 1, Math.max(-1, Math.min(1, 0.05 + p)), 0.8 * v);
        else if (state === StickState.WideSwing) Effects.PlaySound(S.DD2_MonkStaffSwing, c.X, c.Y, 1, Math.max(-1, -0.2 + p), 0.9 * v);
        else if (state === StickState.HeavySwing) Effects.PlaySound(S.DD2_MonkStaffSwing, c.X, c.Y, 1, Math.max(-1, -0.45 + p), 1 * v);
    }
    spinSound(player) {
        Effects.PlaySound(Terraria.ID.SoundID.DD2_MonkStaffSwing, player.Center.X, player.Center.Y, 1, Math.max(-1, Math.min(1, 0.2 + this.SwingSoundPitch)), 0.4 * this.SwingSoundVolume);
    }

    dustAt(x, y, type, vx = 0, vy = 0, scale = 1, noGravity = true) {
        const d = Terraria.Dust.NewDustPerfect(Vector2.new(x, y), type, Vector2.new(vx, vy), 0, Color.White, scale);
        d.noGravity = noGravity;
        return d;
    }
    light(x, y, r, g, b) {
        Terraria.Lighting['void AddLight(Vector2 position, float r, float g, float b)'](Vector2.new(x, y), r, g, b);
    }

    // ---- Per-stick modifiers (override) ----
    PhaseThroughWalls = false;           // true: hits enemies behind walls
    // Damage for a side projectile worth k x this attack's hit (keeps the player's damage bonuses).
    shareDamage(proj, state, k) {
        const mult = proj.localAI.get_Item(1) || 1;
        let bonus = 1;
        try { bonus = this.damageBonus(Main.player[proj.owner], state); } catch (e) { }
        return Math.max(1, Math.round(this.damageValueFor(state) * mult * bonus * k));
    }

    // Spawns a side projectile (owner only). Returns its index or -1.
    shoot(proj, name, x, y, vx, vy, dmg, kb, a0 = 0, a1 = 0, a2 = 0) {
        if (proj.owner !== Main.myPlayer) return -1;
        try {
            return NewProjectile(proj.GetProjectileSource_FromThis(), Vector2.new(x, y), Vector2.new(vx, vy),
                ModProjectile.getTypeByName(name), dmg, kb, proj.owner, a0, a1, a2, null);
        } catch (e) { tl.log('[Stick] spawn ' + name + ' failed: ' + e); return -1; }
    }

    sizeMult(proj) { return 1; }         // extra stick size (range)
    timeMult(proj) { return 1; }         // >1 = slower attacks (animation + recovery)
    // with the Stickwright accessories (attack speed / reach)
    effTimeMult(proj) { return this.timeMult(proj) / (1 + Math.max(-0.5, stickStats(Main.player[proj.owner]).speed)); }
    effSizeMult(proj) { return GLOBAL_REACH * this.sizeMult(proj) * (1 + stickStats(Main.player[proj.owner]).reach); }
    damageBonus(player, state, npc) { return 1; }   // npc is given for staff hits only
    hitFlat(player, state, npc) { return 0; }        // flat damage added to a staff hit (e.g. defense ignore)
    canBufferTap(player) { return true; } // weapons may opt out of free buffered repeats
    canHoldAttack(player) { return true; } // false: holding can't start wide / twirl / heavy
    canTwirl(player) { return true; }      // false: a full hold goes straight to the heavy swing on release
    OnFullCharge(proj, player) { }         // (no-twirl sticks) the hold reached heavy-swing charge

    // ---- Per-stick animation hooks (return null for the default motion) ----
    // attackPose: { a, d, s, ox, oy } held in the hands, or { x, y, a, s, along } placed freely in the world
    attackPose(proj, player, state, t, aim, dir) { return null; }
    // spinPose: same, plus optional back: true/false (drawn behind / in front of the player)
    spinPose(proj, player, ticks, dir) { return null; }
    armPose(proj, player) { return null; }                 // { front, back } composite arm angles
    bodyRotation(proj, player, state, t) { return null; }  // full-body rotation (radians)
    ghostTrail(proj, state) { return true; }               // straight ghost copies behind big swings

    // ---- Per-stick extension points ----
    OnAttackTick(proj, player, state, t, prevT) { }
    OnSpinTick(proj, player, ticks) { }
    OnAttackStart(proj, player, state) { }
    // Called (owner only) when the stick hits an NPC. point = where the staff touched it.
    OnStickHit(proj, npc, point) { }
    // Called (owner only) once per attack when the staff first touches the ground.
    OnGroundHit(proj, player, state, point) { }
    // Shared visuals (KitStick) for a staff hit / the first ground touch. Owner only.
    impactFX(proj, player, state, npc, point) { }
    groundFX(proj, player, state, point) { }

    staffHits(proj, state) { return true; }          // false: the drawn staff itself doesn't hit
    extraHitShapes(proj, state) { return null; }     // extra hit polylines: [{ pts: [{X,Y}...], r }]

    isSwingState(state) {
        return state === StickState.Swing || state === StickState.WideSwing || state === StickState.HeavySwing;
    }

    // Draws the staff in Segments pieces that follow the bent shape.
    PreDraw(proj, lightColor) {
        try {
            const ai = new ProjAI(proj);
            const lai = new ProjAI(proj, true);
            const texture = Terraria.GameContent.TextureAssets.Projectile[this.Type].Value;
            if (!texture) return true;
            const none = Effects.SpriteEffects.None;
            const state = ai[0];
            const sx = Main.screenPosition.X, sy = Main.screenPosition.Y;
            const pts = this.shapePoints(proj);
            const shade = (state === StickState.Spin && proj.drawLayer === 0) ? this.BackTurnShade : 1;
            const color = shade === 1 ? lightColor : Color.Multiply(lightColor, shade);
            const hx = this.HandleOriginX, hy = this.HandleOriginY;
            const ax = this.TipOriginX - hx, ay = this.TipOriginY - hy; // sprite axis butt -> tip
            const W = texture.Width, H = texture.Height;

            // Motion trail for the big attacks (straight ghost copies)
            if (this.ghostTrail(proj, state) && (state === StickState.WideSwing || state === StickState.HeavySwing || state === StickState.Spin)) {
                const dir = lai[2];
                const full = Rectangle.new(0, 0, W, H);
                const base = Vector2.new(pts[0].X - sx, pts[0].Y - sy);
                for (let k = 3; k >= 1; k--) {
                    EntitySpriteDraw(texture, base, full, Color.Multiply(lightColor, 0.1 * (4 - k)),
                        proj.rotation + Math.PI / 4 - dir * k * 0.14, Vector2.new(hx, hy), proj.scale, none, 0);
                }
            }

            const sp = bendMemory.get(proj.whoAmI);
            if (!sp || Math.abs(sp.b) < 0.02 || pts.length <= 2) {
                EntitySpriteDraw(texture, Vector2.new(pts[0].X - sx, pts[0].Y - sy), Rectangle.new(0, 0, W, H), color,
                    Math.atan2(pts[pts.length - 1].Y - pts[0].Y, pts[pts.length - 1].X - pts[0].X) + Math.PI / 4,
                    Vector2.new(hx, hy), proj.scale, none, 0);
                return false;
            }
            // smooth bend: slices of the straightened sprite laid along the curve
            const shape = shapeMemory.get(proj.whoAmI);
            const st = !bentDrawBroken && shape && shape.curve ? straightTexture(this.Texture) : null;
            if (st) {
                try {
                    const c = shape.curve, S = STRAIGHT, N = S.slices, sb = Main.spriteBatch;
                    const k = proj.scale / S.px;   // straight texture is 2x
                    for (let i = 0; i < N; i++) {
                        const xa = i === 0 ? 0 : S.butt + S.len * i / N;
                        const xb = i === N - 1 ? st.Width : S.butt + S.len * (i + 1) / N;
                        const A = curvePoint(c, (xa - S.butt) / S.len), B = curvePoint(c, (xb - S.butt) / S.len);
                        const len = Math.hypot(B.X - A.X, B.Y - A.Y);
                        if (len < 0.01) continue;
                        const x0 = Math.floor(xa), w = Math.max(1, Math.ceil(xb) - x0);
                        // + a hair of overlap so no gaps show between slices
                        sb[DRAW_V](st, Vector2.new(A.X - sx, A.Y - sy), Rectangle.new(x0, 0, w, st.Height), color,
                            Math.atan2(B.Y - A.Y, B.X - A.X), Vector2.new(0, S.axisY), Vector2.new((len + 0.6) / w, k), none, 0);
                    }
                    return false;
                } catch (e) { bentDrawBroken = true; tl.log('[Stick] smooth bend draw failed: ' + e); }
            }
            const n = pts.length - 1;
            for (let i = 0; i < n; i++) {
                const f0 = i / n, f1 = (i + 1) / n;
                const x0 = hx + ax * f0, y0 = hy + ay * f0, x1 = hx + ax * f1, y1 = hy + ay * f1;
                const rx = Math.max(0, Math.floor(Math.min(x0, x1)) - 3), ry = Math.max(0, Math.floor(Math.min(y0, y1)) - 3);
                const rw = Math.min(W, Math.ceil(Math.max(x0, x1)) + 4) - rx, rh = Math.min(H, Math.ceil(Math.max(y0, y1)) + 4) - ry;
                const a = pts[i], b = pts[i + 1];
                const rot = Math.atan2(b.Y - a.Y, b.X - a.X) + Math.PI / 4;
                EntitySpriteDraw(texture, Vector2.new(a.X - sx, a.Y - sy), Rectangle.new(rx, ry, rw, rh), color,
                    rot, Vector2.new(x0 - rx, y0 - ry), proj.scale, none, 0);
            }
            return false;
        } catch (e) {
            tl.log('Stick draw failed: ' + e);
            return true;
        }
    }
}
