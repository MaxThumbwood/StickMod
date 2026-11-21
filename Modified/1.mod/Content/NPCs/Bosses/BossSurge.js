import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound } from './../../Sticks/StickKit.js';
import { Terraria } from './../../../TL/ModImports.js';
// A harmless, interrupt-free warning before each boss enters its faster half-health phase.
export function surgeBegin(n,m,moveStage){
 if(m.phaseShown || n.life>=n.lifeMax*.5 || m.stage!==moveStage)return false;
 m.phaseShown=true;m.stage='surge';m.clock=0;sound(Terraria.ID.SoundID.Item29,n.Center.X,n.Center.Y,.9,-.25,0);return true;
}
export function surgeDraw(n,m,r,g,b){
 if(m.stage!=='surge')return;
 const t=Math.max(0,Math.min(1,m.clock/58)),ring=fxTexture('Ring');
 const fade=Math.min(1,m.clock/10)*Math.min(1,Math.max(0,(62-m.clock)/12));
 drawGlow(n.Center.X,n.Center.Y,35+25*t,glow(r,g,b,.45*fade));
 if(ring){for(let i=0;i<2;i++){const s=.3+((t+i*.5)%1)*.8;drawFX(ring,n.Center.X,n.Center.Y,glow(r,g,b,.7*fade*(1-s*.35)),(i?1:-1)*m.clock*.035,ring.Width/2,ring.Height/2,s,s);}}
}
