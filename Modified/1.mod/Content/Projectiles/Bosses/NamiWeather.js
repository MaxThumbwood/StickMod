import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, glow, drawFrame } from './../../Sticks/StickFX.js';
import { drawBolt } from './../../Sticks/StickMoves.js';
import { sound } from './../../Sticks/StickKit.js';
const {Vector2,Color}=Modules,{Main}=Terraria;
const NEW='int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const SOLID=Terraria.Collision['bool SolidCollision(Vector2 Position, int Width, int Height)'];
const COLORS=[[90,170,255],[255,120,40],[255,235,80]];
function mode(p){return Math.max(0,Math.min(3,Math.round(p.ai.get_Item(1))));}
function spawn(p,name,x,y,damage,a,b){try{Terraria.Projectile[NEW](p.GetProjectileSource_FromThis(),Vector2.new(x,y),Vector2.new(0,0),ModProjectile.getTypeByName(name),damage,2,Main.myPlayer,a,b,0,null);}catch(e){tl.log('[Nami] weather spawn: '+e);}}
function ball(x,y,kind,s){const c=COLORS[kind],t=fxTexture('Bubble');drawGlow(x,y,16*s,glow(c[0],c[1],c[2],.55));drawGlow(x,y,6*s,glow(255,255,255,.6));if(t)drawFX(t,x,y,glow(Math.min(255,c[0]+80),Math.min(255,c[1]+80),Math.min(255,c[2]+80),.9),0,t.Width/2,t.Height/2,.75*s,.75*s);}
export class NamiWeatherBall extends ModProjectile{
 constructor(){super();this.Texture='Projectiles/Bosses/'+this.constructor.name;}
 SetDefaults(){const p=this.Projectile;p.width=p.height=16;p.friendly=false;p.hostile=true;p.penetrate=1;p.timeLeft=160;p.aiStyle=0;p.tileCollide=true;p.ignoreWater=true;}
 AI(p){const k=mode(p),age=160-p.timeLeft;if(k===3){if(p.timeLeft>=159)p.timeLeft=54; if(p.width!==44){const c=p.Center;p.width=p.height=44;p.Center=c;}return;}
 p.velocity=Vector2.new(p.velocity.X*.985,p.velocity.Y*.985+Math.sin(age*.12)*.03);
 if(k===1&&age>6){for(let i=0;i<Main.maxProjectiles;i++){const q=Main.projectile[i];if(!q||!q.active||q.whoAmI===p.whoAmI||q.type!==p.type||mode(q)!==0)continue;const dx=q.Center.X-p.Center.X,dy=q.Center.Y-p.Center.Y;if(dx*dx+dy*dy>34*34)continue;spawn(p,'NamiThunderCloud',(p.Center.X+q.Center.X)/2,(p.Center.Y+q.Center.Y)/2,Math.round(p.damage*.75),0,1);q.Kill();p.Kill();return;}}
 }
 OnHitPlayer(p,player){const k=mode(p);if(k===0)player.AddBuff(Terraria.ID.BuffID.Frostburn,120,false);if(k===1)player.AddBuff(Terraria.ID.BuffID.OnFire,180,false);if(k===2)player.AddBuff(Terraria.ID.BuffID.Electrified,180,false);}
 PreDraw(p){try{const k=mode(p),x=p.Center.X,y=p.Center.Y,age=160-p.timeLeft;if(k===3){const sw=fxTexture('Swirl');if(sw)drawFX(sw,x,y,glow(200,230,255,.6),-age*.45,sw.Width/2,sw.Height/2,.9,.9);let a=age*.5;ball(x+Math.cos(a)*14,y+Math.sin(a)*8,1,.8);ball(x-Math.cos(a)*14,y-Math.sin(a)*8,0,.8);}else{ball(x,y,k,1);if(k===2){const a=age*.8;drawBolt(x,y,x+Math.cos(a)*14,y+Math.sin(a)*14,glow(255,245,140,.8),.12,3,4,age);}}return false;}catch(e){return true;}}
}
export class NamiThunderCloud extends ModProjectile{
 constructor(){super();this.Texture='Projectiles/Bosses/'+this.constructor.name;}
 SetDefaults(){const p=this.Projectile;p.width=p.height=20;p.friendly=false;p.hostile=false;p.penetrate=-1;p.timeLeft=96;p.aiStyle=0;p.tileCollide=false;p.ignoreWater=true;}
 AI(p){const small=mode(p)===1,age=96-p.timeLeft;if(small&&p.timeLeft>=95)p.timeLeft=70;const a=small?70-p.timeLeft:age;p.velocity=Vector2.new(0,0);
 const id=Math.round(p.ai.get_Item(0))-1,player=id>=0&&id<Main.maxPlayers?Main.player[id]:null;if(!small&&player&&player.active&&!player.dead){const c=p.Center;p.Center=Vector2.new(c.X+(player.Center.X-c.X)*.06,c.Y+(player.Center.Y-170-c.Y)*.04);}
 if((small?[22,44]:[34,50,66]).includes(a)){const x=p.Center.X,y=p.Center.Y+(small?8:14);let len=0;for(let d=8;d<=500;d+=8){try{if(SOLID(Vector2.new(x-2,y+d),4,4))break;len=d;}catch(e){break;}}if(len>=8)spawn(p,'NamiLightning',x,y+4,p.damage,len,0);sound(Terraria.ID.SoundID.Item122,x,y,.8,.1,.2);}}
 PreDraw(p){try{const tex=fxTexture('ThunderCloud');if(!tex)return false;const small=mode(p)===1,age=(small?70:96)-p.timeLeft,k=(small?1.2:2.2)*Math.min(1,Math.max(.1,age/18));
 const times=small?[22,44]:[34,50,66],next=times.find(t=>t>age),wait=next===undefined?99:next-age;
 if(wait<=14){const x=p.Center.X,y=p.Center.Y+(small?8:14),body=fxTexture('BeamBody');let len=0;for(let d=8;d<=500;d+=8){try{if(SOLID(Vector2.new(x-2,y+d),4,4))break;len=d;}catch(e){break;}}if(body&&len>0)drawFX(body,x,y,glow(255,225,100,.18+.22*(14-wait)/14),Math.PI/2,0,body.Height/2,len/body.Width,.12);}
 drawFrame(tex,3,Math.floor(age/8),p.Center.X,p.Center.Y,Color.new(135,135,150,255),0,k);return false;}catch(e){return true;}}
}
export class NamiLightning extends ModProjectile{
 constructor(){super();this.Texture='Projectiles/Bosses/'+this.constructor.name;}
 SetDefaults(){const p=this.Projectile;p.width=18;p.height=8;p.friendly=false;p.hostile=true;p.penetrate=-1;p.timeLeft=6;p.aiStyle=0;p.tileCollide=false;p.ignoreWater=true;}
 AI(p){const len=Math.max(8,Math.min(500,Math.round(p.ai.get_Item(0))));if(p.height!==len){const pos=p.position;p.height=len;p.position=pos;}p.velocity=Vector2.new(0,0);}
 OnHitPlayer(p,player){player.AddBuff(Terraria.ID.BuffID.Electrified,180,false);}
 PreDraw(p){try{const x=p.Center.X,y=p.position.Y,len=p.height,seed=Math.floor(Number(Main.GameUpdateCount)/2);drawBolt(x,y,x,y+len,glow(255,230,90,.8),.55,9,18,seed);drawBolt(x,y,x,y+len,glow(255,255,240,1),.22,9,18,seed);drawGlow(x,y+len,30,glow(255,240,150,.8));return false;}catch(e){return false;}}
}
