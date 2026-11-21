import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { GlobalNPC } from './../../TL/GlobalNPC.js';
import { ModProjectile } from './../../TL/ModProjectile.js';
import { monkeyMode, monkeyElement, monkeyHeld, monkeySay } from './MonkeyMode.js';
import { fxTexture, drawFX, glow } from './../Sticks/StickFX.js';
import { dust } from './../Sticks/StickKit.js';
const { Main }=Terraria, { Vector2, TileData }=Modules;
const wind=new Map(), cool=new Map(), flying=new Map(), grace=new Map(), frozen=new Map();
const time=()=>Number(Main.GameUpdateCount)||0;
function bossPart(n){if(n.boss)return true;try{const i=n.realLife;if(i>=0&&i<Main.maxNPCs&&Main.npc[i]&&Main.npc[i].active&&Main.npc[i].boss)return true;}catch(_){}return false;}
export function freezeMonkeyTarget(n,ticks=120){
 if(Main.netMode!==0||!n||!n.active||n.friendly||n.life<=0||bossPart(n))return false;
 frozen.set(n.whoAmI,{type:n.type,until:time()+ticks});return true;
}
export class MonkeyFreezeGlobal extends GlobalNPC {
 OnSpawn(n){frozen.delete(n.whoAmI);}
 PreAI(n){
  const f=frozen.get(n.whoAmI);if(!f)return true;
  if(!n.active||n.life<=0||n.type!==f.type||bossPart(n)||time()>=f.until){frozen.delete(n.whoAmI);return true;}
  try{n.velocity=Vector2.new(0,0);}catch(_){}return false;
 }
}
export function nearbyWater(p,range=14){
 const c=p.Center,cx=Math.floor(c.X/16),cy=Math.floor(c.Y/16);let best=null,bd=Infinity;
 for(let dx=-range;dx<=range;dx++)for(let dy=-range;dy<=range;dy++){
  const d=dx*dx+dy*dy;if(d>range*range||d>=bd)continue;const x=cx+dx,y=cy+dy;
  if(x<1||y<1||x>=Main.maxTilesX-1||y>=Main.maxTilesY-1)continue;
  try{const tile=new TileData(x,y);if(tile.liquid<32)continue;const raw=tile.tile;if(!raw||raw['byte liquidType()']()!==0)continue;best={X:x*16+8,Y:y*16+8};bd=d;}catch(_){}
 }
 return best;
}
export function castMonkeyElement(stick,proj,p,state){
 if(Main.netMode!==0||monkeyMode()!==2)return;
 const element=monkeyElement(),t=time(),target=stick.targetOf(proj,p,800),tip=stick.tipPos(proj,0.5);
 if(element===1){
  const end=cool.get(p.whoAmI)||0;if(t<end){monkeySay(p,'Wind recharging');return;}
  wind.set(p.whoAmI,t+1800);cool.set(p.whoAmI,t+3000);monkeySay(p,'Wind barrier: 30s');return;
 }
 if(element===3){
  if(flying.get(p.whoAmI)){flying.delete(p.whoAmI);grace.set(p.whoAmI,t+120);monkeySay(p,'Cloud flight off');}
  else{flying.set(p.whoAmI,true);monkeySay(p,'Cloud flight on');}return;
 }
 const origin=element===0?nearbyWater(p):tip;
 if(!origin){monkeySay(p,'No water nearby');return;}
 const dx=target.X-origin.X,dy=target.Y-origin.Y,base=Math.atan2(dy,dx),damage=stick.shareDamage(proj,state,element===0?.34:.4);
 for(let k=-1;k<=1;k++){const a=base+k*.12;stick.shoot(proj,'MonkeyElementBolt',origin.X,origin.Y,Math.cos(a)*12,Math.sin(a)*12,damage,2,0,element,0);}
}
export class MonkeyElementPlayer extends ModPlayer {
 UpdateDead(p){if(p.whoAmI===Main.myPlayer){wind.delete(p.whoAmI);cool.delete(p.whoAmI);flying.delete(p.whoAmI);grace.delete(p.whoAmI);}}
 UpdateEquips(p){
  if(p.whoAmI!==Main.myPlayer||Main.netMode!==0)return;const id=p.whoAmI,t=time();
  if(p.dead||!p.active){wind.delete(id);cool.delete(id);flying.delete(id);grace.delete(id);return;}
  if((wind.get(id)||0)>t){p.endurance+=0.1;p.moveSpeed+=0.08;}else wind.delete(id);
  if(flying.get(id)&&(!monkeyHeld(p)||monkeyMode()!==2||monkeyElement()!==3)){flying.delete(id);grace.set(id,t+120);}
  if(flying.get(id)||(grace.get(id)||0)>t){p.noFallDmg=true;try{p.fallStart=Math.floor(p.position.Y/16);p.fallStart2=p.fallStart;}catch(_){}}
 }
 PostUpdate(p){
  const id=p.whoAmI;if(id!==Main.myPlayer||p.dead||Main.gamePaused||Main.gameInactive)return;
  try{
   const t=time(),c=p.Center;
   if((wind.get(id)||0)>t && t%8===0)for(let i=0;i<4;i++){const a=t*.04+i*Math.PI/2;dust(c.X+Math.cos(a)*38,c.Y+Math.sin(a)*45,Terraria.ID.DustID.Cloud,0,0,.75,true);}
   if(flying.get(id)&&t%8===0)dust(c.X,c.Y+p.height/2,Terraria.ID.DustID.Cloud,0,.3,.9,true);
  }catch(_){}
  if(!flying.get(id))return;
  try{const up=p.controlUp||p.controlJump,down=p.controlDown;let vy=up?-6:down?6:0;p.velocity=Vector2.new(p.velocity.X,vy);p.fallStart=Math.floor(p.position.Y/16);}catch(_){}
 }
}
export class MonkeyElementSystem extends ModSystem {
 OnWorldUnload(){wind.clear();cool.clear();flying.clear();grace.clear();frozen.clear();}
 PreSaveAndQuit(){this.OnWorldUnload();}
}
export class MonkeyElementBolt extends ModProjectile {
 constructor(){super();this.Texture='Projectiles/Stick/'+this.constructor.name;}
 SetDefaults(){const p=this.Projectile;p.width=p.height=18;p.friendly=true;p.melee=true;p.penetrate=1;p.timeLeft=90;p.tileCollide=false;p.ignoreWater=true;p.aiStyle=0;p.usesLocalNPCImmunity=true;p.localNPCHitCooldown=-1;}
 OnHitNPC(p,n){try{if(Math.round(p.ai.get_Item(1))===2)freezeMonkeyTarget(n,120);}catch(_) {}}
 AI(p){p.rotation=Math.atan2(p.velocity.Y,p.velocity.X);}
 PreDraw(p){try{const ice=Math.round(p.ai.get_Item(1))===2, tex=fxTexture(ice?'IceShard':'Bubble');if(!tex)return false;const col=ice?glow(185,235,255,.95):glow(80,170,255,.9);drawFX(tex,p.Center.X,p.Center.Y,col,p.rotation,tex.Width/2,tex.Height/2,.8,.8);return false;}catch(_){return true;}}
}
