import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { ProjAI } from './../../../TL/ProjAI.js';
import { moonBeamPose, moonBossBeamHit } from './../../NPCs/Bosses/SailorMoonBoss.js';
import { drawFX, fxTexture, glow, drawGlow, drawFlare } from './../../Sticks/StickFX.js';
const { Vector2 } = Modules;
function pose(p) { const a = new ProjAI(p, false); return moonBeamPose(Math.round(a[0]), Math.round(a[1])); }
function intersects(p, r) {
    const pad = 22, xmin = r.X - pad, xmax = r.X + r.Width + pad, ymin = r.Y - pad, ymax = r.Y + r.Height + pad;
    const dx = p.x1 - p.x0, dy = p.y1 - p.y0; let lo = 0, hi = 1;
    for (const [d, q] of [[-dx, p.x0-xmin], [dx, xmax-p.x0], [-dy,p.y0-ymin], [dy,ymax-p.y0]]) {
        if (Math.abs(d) < 0.00001) { if (q < 0) return false; }
        else { const a = q/d; if (d < 0) lo = Math.max(lo,a); else hi = Math.min(hi,a); if (lo > hi) return false; }
    }
    return true;
}
export class MoonBossBeam extends ModProjectile {
    constructor() { super(); this.Texture = 'Projectiles/Bosses/' + this.constructor.name; }
    SetDefaults() {
        const p = this.Projectile;
        p.width = p.height = 1300; p.hostile = true; p.friendly = false; p.penetrate = -1;
        p.timeLeft = 100; p.tileCollide = false; p.ignoreWater = true; p.aiStyle = 0;
    }
    AI(proj) {
        const p = pose(proj); if (!p) { proj.Kill(); return; }
        proj.Center = Vector2.new(p.x0, p.y0); proj.velocity = Vector2.new(0, 0);
    }
    CanDamage(proj) { const p = pose(proj); return !!p && p.active && p.length > 0 && !!fxTexture('BeamBody'); }
    Colliding(proj, myRect, targetRect) { const p = pose(proj); return !!p && p.active && p.length > 0 && intersects(p, targetRect); }
    OnHitPlayer(proj, player) {
        const p = pose(proj); if (!p || !p.active || !p.length) return;
        player.AddBuff(Terraria.ID.BuffID.Confused, 90, false);
        const a = new ProjAI(proj, false);
        moonBossBeamHit(Math.round(a[0]), Math.round(a[1]));
    }
    PreDraw(proj, lightColor) {
        const p = pose(proj), body = fxTexture('BeamBody');
        if (!p || !body || !p.length) return false;
        // Same pink/white beam, travelling rings and gold crescents as the player's wand.
        const active = p.active, a=p.angle, L=p.length;
        if (!active) {
            drawFX(body,p.x0,p.y0,glow(255,110,180,.5),a,0,body.Height/2,L/body.Width,.18);
        } else {
            const age=p.clock-46,breath=1+Math.sin(age*.6)*.1;
            drawFX(body,p.x0,p.y0,glow(255,120,190,.55),a,0,body.Height/2,L/body.Width,1.9*breath);
            drawFX(body,p.x0,p.y0,glow(255,200,230,.6),a,0,body.Height/2,L/body.Width,breath);
            drawFX(body,p.x0,p.y0,glow(255,255,255,.8),a,0,body.Height/2,L/body.Width,.35);
            const ring=fxTexture('Ring'),cres=fxTexture('Crescent'),ux=Math.cos(a),uy=Math.sin(a);
            if(ring)for(let i=0;i<6;i++){const d=(age*9+i*L/6)%L,sc=.18+.25*d/L;drawFX(ring,p.x0+ux*d,p.y0+uy*d,glow(255,170,215,.55*(1-d/L*.5)),a,ring.Width/2,ring.Height/2,sc*.25,sc*breath);}
            if(cres)for(let i=0;i<4;i++){const d=(age*6+i*L/4)%L,sw=Math.sin(age*.25+i*1.6)*18;drawFX(cres,p.x0+ux*d-uy*sw,p.y0+uy*d+ux*sw,glow(255,220,110,.75),a+age*.1+i,cres.Width/2,cres.Height/2,.35,.35);}
            drawGlow(p.x0,p.y0,34*breath,glow(255,200,230,.7));drawFlare(p.x0,p.y0,1.4,glow(255,255,255,.8),age*.08);
        }
        return false;
    }
}
