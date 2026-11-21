import { Terraria, Modules } from './../../../TL/ModImports.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { sound, dust, light } from './../../Sticks/StickKit.js';

const { Vector2, Color, Rectangle, Effects } = Modules;
const { Main } = Terraria;
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';

let camShakeBroken = false;

export function bossCameraShake(pos, strength = 5, frames = 12, angle = Math.PI / 2) {
    if (camShakeBroken || Main.netMode === 2 || !pos) return;
    try {
        const mod = Terraria.Graphics.CameraModifiers.PunchCameraModifier.new(
            Vector2.new(pos.X, pos.Y),
            Vector2.new(Math.cos(angle), Math.sin(angle)),
            strength, 6, frames, 1200, null
        );
        Main.instance.CameraModifiers.Add(mod);
    } catch (e) {
        camShakeBroken = true;
    }
}

export function bossDustBurst(x, y, count, dustId, speed = 4, scale = 1.2, noGravity = true) {
    if (Main.netMode === 2) return;
    for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.45;
        const sp = speed * (0.45 + Math.random() * 0.8);
        try {
            dust(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14, dustId, Math.cos(a) * sp, Math.sin(a) * sp, scale * (0.8 + Math.random() * 0.45), noGravity);
        } catch (e) { break; }
    }
}

export function bossAnimInit(m) {
    m.rot = 0;
    m.sx = 1;
    m.sy = 1;
    m.sxv = 0;
    m.syv = 0;
    m.hitFlash = 0;
    m.bob = 0;
    m.trail = [];
    m.ghostTicks = 0;
    m.anchorShift = 0;
    m.visScale = 1;
    m.visAlpha = 1;
    return m;
}

export function bossImpulse(m, sx = 1.16, sy = 0.86, rotKick = 0) {
    m.sx = sx;
    m.sy = sy;
    m.sxv = 0;
    m.syv = 0;
    if (rotKick) m.rot = (m.rot || 0) + rotKick;
}

export function bossRecordGhost(npc, m, maxLen = 7, alpha = 0.65, overrideX = null, overrideY = null) {
    if (!m.trail) m.trail = [];
    const x = overrideX !== null ? overrideX : npc.Center.X;
    const y = overrideY !== null ? overrideY : (npc.position.Y + npc.height + (m.bob || 0));
    m.trail.push({
        x, y,
        frame: m.frame || 0,
        dir: npc.direction || 1,
        rot: m.rot || 0,
        sx: (m.sx || 1) * (m.visScale || 1),
        sy: (m.sy || 1) * (m.visScale || 1),
        alpha,
        life: 1,
    });
    while (m.trail.length > maxLen) m.trail.shift();
}

export function bossAnimStep(npc, m, opts = {}) {
    if (m.sx === undefined) bossAnimInit(m);
    const {
        bankFactor = 0.032,
        maxBank = 0.24,
        bobAmp = 0,
        bobSpeed = 0.075,
        recordTrail = false,
        trailRate = 2,
        trailMax = 7,
        trailDecay = 0.10,
        targetAnchorShift = 0,
        targetRot = null,
    } = opts;

    // Velocity-based banking tilt (or explicit target tilt during poses/dashes)
    const desiredRot = targetRot !== null
        ? targetRot
        : Math.max(-maxBank, Math.min(maxBank, npc.velocity.X * bankFactor));
    m.rot += (desiredRot - m.rot) * 0.22;

    // Critically damped spring for squash & stretch
    const k = 0.24, damp = 0.68;
    m.sxv = (m.sxv + (1 - m.sx) * k) * damp;
    m.syv = (m.syv + (1 - m.sy) * k) * damp;
    m.sx = Math.max(0.25, Math.min(1.85, m.sx + m.sxv));
    m.sy = Math.max(0.25, Math.min(1.85, m.sy + m.syv));

    // Smooth vertical anchor interpolation (prevents popping between grounded/flying frames)
    m.anchorShift += (targetAnchorShift - m.anchorShift) * 0.24;

    // World-space smooth hover bob (avoids choppy integer pixel bouncing)
    const desiredBob = bobAmp > 0 ? Math.sin((m.age || 0) * bobSpeed) * bobAmp : 0;
    m.bob += (desiredBob - m.bob) * 0.2;

    if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - 1);
    if (m.ghostTicks > 0) m.ghostTicks--;

    // Age and cull afterimage trail
    for (let i = m.trail.length - 1; i >= 0; i--) {
        m.trail[i].life -= trailDecay;
        if (m.trail[i].life <= 0) m.trail.splice(i, 1);
    }
    if ((recordTrail || m.ghostTicks > 0) && ((m.age || 0) % trailRate === 0)) {
        bossRecordGhost(npc, m, trailMax, 0.58);
    }
}

export function bossOnHit(npc, m, hitDir, damage, opts = {}) {
    if (!m) return;
    const { dustId = 16, r = 255, g = 255, b = 255, deathSound = Terraria.ID.SoundID.Item14 } = opts;
    m.hitFlash = 6;
    const kick = (hitDir || 1) * 0.09;
    // Subtle squash on hit so player strikes feel tactile
    m.sx = 1.12;
    m.sy = 0.90;
    m.rot = (m.rot || 0) + kick;
    bossDustBurst(npc.Center.X, npc.Center.Y, npc.life <= 0 ? 28 : 5, dustId, npc.life <= 0 ? 6.5 : 3.2, npc.life <= 0 ? 1.5 : 1.0);
    if (npc.life <= 0) {
        bossCameraShake(npc.Center, 7, 16);
        sound(deathSound, npc.Center.X, npc.Center.Y, 0.9, -0.15, 0);
        try { light(npc.Center.X, npc.Center.Y, r / 255, g / 255, b / 255); } catch (e) { }
    }
}

export function bossDrawSightline(x0, y0, angle, length, r, g, b, alpha = 0.5, width = 0.14) {
    const body = fxTexture('BeamBody');
    if (!body || length <= 4) return;
    drawFX(body, x0, y0, glow(r, g, b, alpha), angle, 0, body.Height / 2, length / body.Width, width);
    drawFX(body, x0, y0, glow(255, 255, 255, alpha * 0.6), angle, 0, body.Height / 2, length / body.Width, width * 0.35);
}

export function bossDrawSprite(spriteBatch, texture, npc, screenPos, m, spec) {
    const {
        fw = 96,
        fh = 112,
        ox = 48,
        oy = 95,
        trailColor = [200, 220, 255],
        scaleX = 1,
        scaleY = 1,
        alpha = 1,
        extraRot = 0,
        flipOverride = null,
    } = spec;

    // 1. Afterimage ghost trail
    if (m.trail && m.trail.length > 0) {
        const [tr, tg, tb] = trailColor;
        for (let i = 0; i < m.trail.length; i++) {
            const g = m.trail[i];
            const k = Math.max(0, Math.min(1, g.life * g.alpha * alpha));
            if (k <= 0.02) continue;
            const gCol = Color.new(
                Math.round(tr * k),
                Math.round(tg * k),
                Math.round(tb * k),
                Math.round(180 * k)
            );
            const gFrame = Rectangle.new(0, g.frame * fh, fw, fh);
            const gPos = Vector2.new(g.x - screenPos.X, g.y - screenPos.Y);
            spriteBatch[DRAW](
                texture, gPos, gFrame, gCol, g.rot,
                Vector2.new(ox, oy + (m.anchorShift || 0)),
                Vector2.new(g.sx, g.sy),
                g.dir < 0 ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None,
                0
            );
        }
    }

    // 2. Lighting tint + crisp white flash when damaged
    let tint = Color.new(255, 255, 255, 255);
    try {
        tint = Terraria.Lighting['Color GetColor(int x, int y)'](
            Math.floor(npc.Center.X / 16),
            Math.floor(npc.Center.Y / 16)
        );
    } catch (e) { }

    const flash = (m.hitFlash || 0) / 6;
    const effAlpha = Math.max(0, Math.min(1, alpha * (m.visAlpha ?? 1)));
    let drawCol = tint;
    if (flash > 0.01 || effAlpha < 0.99) {
        let cr = 255, cg = 255, cb = 255;
        try { cr = Number(tint.R); cg = Number(tint.G); cb = Number(tint.B); } catch (e) { }
        const mix = flash * 0.72;
        cr = Math.min(255, Math.round((cr + (255 - cr) * mix) * effAlpha));
        cg = Math.min(255, Math.round((cg + (255 - cg) * mix) * effAlpha));
        cb = Math.min(255, Math.round((cb + (255 - cb) * mix) * effAlpha));
        drawCol = Color.new(cr, cg, cb, Math.round(255 * effAlpha));
    }

    const sx = (m.sx || 1) * (m.visScale ?? 1) * scaleX;
    const sy = (m.sy || 1) * (m.visScale ?? 1) * scaleY;
    const frame = Rectangle.new(0, (m.frame || 0) * fh, fw, fh);
    const pos = Vector2.new(
        npc.Center.X - screenPos.X,
        npc.position.Y + npc.height + (m.bob || 0) - screenPos.Y
    );
    const flip = flipOverride !== null ? flipOverride : (npc.direction < 0);
    spriteBatch[DRAW](
        texture, pos, frame, drawCol, (m.rot || 0) + extraRot,
        Vector2.new(ox, oy + (m.anchorShift || 0)),
        Vector2.new(sx, sy),
        flip ? Effects.SpriteEffects.FlipHorizontally : Effects.SpriteEffects.None,
        0
    );
}

// Phase-2 awakening transition: unmistakable buildup, converging aura dust, and shockwave burst.
export function surgeBegin(n, m, moveStage, dustId = 228) {
    if (m.phaseShown || n.life >= n.lifeMax * 0.5 || m.stage !== moveStage) return false;
    m.phaseShown = true;
    m.stage = 'surge';
    m.clock = 0;
    m.surgeDust = dustId;
    bossImpulse(m, 0.84, 1.22, 0);
    sound(Terraria.ID.SoundID.Item29, n.Center.X, n.Center.Y, 0.95, -0.25, 0);
    return true;
}

export function surgeTick(n, m, r, g, b, dustId = 228) {
    if (m.stage !== 'surge') return false;
    const c = n.Center;
    try { light(c.X, c.Y, (r / 255) * 1.1, (g / 255) * 1.1, (b / 255) * 1.1); } catch (e) { }
    // Converging energy sparks pulling inward during buildup
    if (m.clock < 46 && m.clock % 2 === 0 && Main.netMode !== 2) {
        const a = Math.random() * Math.PI * 2;
        const dist = 68 * (1 - m.clock / 55) + 16;
        try {
            dust(c.X + Math.cos(a) * dist, c.Y + Math.sin(a) * dist, dustId, -Math.cos(a) * 3.2, -Math.sin(a) * 3.2, 1.25, true);
        } catch (e) { }
    }
    // Shockwave pop at peak of phase transition
    if (m.clock === 48) {
        bossImpulse(m, 1.32, 0.78, 0);
        bossCameraShake(c, 6.5, 14);
        bossDustBurst(c.X, c.Y, 24, dustId, 6.2, 1.45);
        sound(Terraria.ID.SoundID.Item74, c.X, c.Y, 0.95, 0.05, 0);
    }
    return true;
}

export function surgeDraw(n, m, r, g, b) {
    if (m.stage !== 'surge') return;
    const c = n.Center;
    const ring = fxTexture('Ring');
    const sigil = fxTexture('Sigil');
    const t = Math.max(0, Math.min(1, m.clock / 58));
    const fade = Math.min(1, m.clock / 10) * Math.min(1, Math.max(0, (62 - m.clock) / 12));
    drawGlow(c.X, c.Y, 32 + 34 * t, glow(r, g, b, 0.55 * fade));
    if (sigil && m.clock < 48) {
        const sc = 0.45 + 0.35 * (m.clock / 48);
        drawFX(sigil, c.X, c.Y, glow(r, g, b, 0.48 * fade), m.clock * 0.05, sigil.Width / 2, sigil.Height / 2, sc, sc);
    }
    if (ring) {
        for (let i = 0; i < 2; i++) {
            const s = 0.25 + ((t + i * 0.5) % 1) * 0.95;
            drawFX(ring, c.X, c.Y, glow(r, g, b, 0.75 * fade * (1 - s * 0.35)), (i ? 1 : -1) * m.clock * 0.045, ring.Width / 2, ring.Height / 2, s, s);
        }
        // Expanding burst shockwave after tick 48
        if (m.clock >= 48) {
            const bt = (m.clock - 48) / 14;
            const bs = 0.35 + bt * 1.45;
            drawFX(ring, c.X, c.Y, glow(255, 255, 255, 0.85 * (1 - bt)), 0, ring.Width / 2, ring.Height / 2, bs, bs);
            drawFlare(c.X, c.Y, 1.6 * (1 - bt), glow(r, g, b, 0.9), bt * 0.6);
        }
    }
}
