import { Terraria } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, drawFlare, glow } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
const { Main } = Terraria;
const COLORS = [[255,50,40],[255,110,40],[60,255,90]];
const trails = new Map();
// Hostile equivalents of the Elder Wand's Stupefy, Expelliarmus and Avada.
// The killing curse deals high ordinary damage; it never instantly kills a player.
function mode(p){return Math.max(0,Math.min(2,Math.round(p.ai.get_Item(1))));}
export class DumbledoreBolt extends ModProjectile {
 constructor(){super();this.Texture='Projectiles/Bosses/'+this.constructor.name;}
 SetDefaults(){const p=this.Projectile;p.width=p.height=14;p.hostile=true;p.friendly=false;p.penetrate=1;p.timeLeft=150;p.aiStyle=0;p.tileCollide=true;p.ignoreWater=true;}
 OnSpawn(p){trails.delete(p.whoAmI);}
 AI(p){p.rotation=Math.atan2(p.velocity.Y,p.velocity.X);let t=trails.get(p.whoAmI);if(!t){t=[];trails.set(p.whoAmI,t);}t.push({X:p.Center.X,Y:p.Center.Y});if(t.length>12)t.shift();}
 OnHitPlayer(p,player){if(mode(p)===0)player.AddBuff(Terraria.ID.BuffID.Confused,90,false);}
 OnKill(p){trails.delete(p.whoAmI);}
 PreDraw(p){try {const body=fxTexture('BeamBody');if(!body)return true;const t=trails.get(p.whoAmI)||[],[r,g,b]=COLORS[mode(p)],big=mode(p)===2?1.4:1;
 for(let i=1;i<t.length;i++){const A=t[i-1],B=t[i],f=i/(t.length-1),len=Math.hypot(B.X-A.X,B.Y-A.Y);if(len<.5)continue;const angle=Math.atan2(B.Y-A.Y,B.X-A.X);drawFX(body,A.X,A.Y,glow(r,g,b,.65*f),angle,0,body.Height/2,(len+1)/body.Width,.8*big*f);drawFX(body,A.X,A.Y,glow(255,255,255,.5*f),angle,0,body.Height/2,(len+1)/body.Width,.22*big*f);}
 if(t.length>1){const a=t[0],z=t[t.length-1];drawBolt(a.X,a.Y,z.X,z.Y,glow(r,g,b,.6),.15*big,4,5,Math.floor(Number(Main.GameUpdateCount)/2));}
 drawGlow(p.Center.X,p.Center.Y,16*big,glow(r,g,b,.8));drawFlare(p.Center.X,p.Center.Y,.6*big,glow(255,255,255,.9),p.rotation);return false;
 }catch(e){return true;}}
}
