import { Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { gokuPolePose } from './../../NPCs/Bosses/KidGokuBoss.js';

const { Vector2 } = Modules;

function pose(proj) {
    const ai = new ProjAI(proj, false);
    return gokuPolePose(Math.round(ai[0]), Math.round(ai[1]));
}

// Segment vs expanded player bounding rectangle; tracks angled Power Pole thrusts.
function intersects(p, r) {
    const pad = 7, xmin = r.X - pad, xmax = r.X + r.Width + pad;
    const ymin = r.Y - pad, ymax = r.Y + r.Height + pad;
    const dx = p.x1 - p.x0, dy = p.y1 - p.y0;
    let lo = 0, hi = 1;
    for (const [d, q] of [[-dx, p.x0 - xmin], [dx, xmax - p.x0], [-dy, p.y0 - ymin], [dy, ymax - p.y0]]) {
        if (Math.abs(d) < 0.00001) { if (q < 0) return false; }
        else {
            const a = q / d;
            if (d < 0) lo = Math.max(lo, a);
            else hi = Math.min(hi, a);
            if (lo > hi) return false;
        }
    }
    return true;
}

export class PowerPoleThrust extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }

    SetDefaults() {
        const p = this.Projectile;
        p.width = 440; p.height = 440;
        p.hostile = true; p.friendly = false;
        p.penetrate = -1; p.timeLeft = 110; p.alpha = 255;
        p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }

    AI(proj) {
        const p = pose(proj);
        if (!p) { proj.Kill(); return; }
        proj.Center = p.npc.Center;
        proj.velocity = Vector2.new(0, 0);
    }

    CanDamage(proj) { const p = pose(proj); return !!p && p.active; }
    Colliding(proj, myRect, targetRect) { const p = pose(proj); return !!p && p.active && intersects(p, targetRect); }
    PreDraw(proj, lightColor) { return false; }
}
