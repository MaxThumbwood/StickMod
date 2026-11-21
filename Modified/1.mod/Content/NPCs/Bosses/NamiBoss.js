import { surgeBegin, surgeDraw } from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound } from './../../Sticks/StickKit.js';
const {Vector2,Color,Rectangle,Effects}=Modules, {Main}=Terraria;
const NEW='int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const DRAW='void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const states=new Map(), tips=[[69,66],[81,77],[83,77],[60,27]]; let intro=null, drawError=false;
export function namiIntro(){if(!intro||Main.gameMenu)return null;const n=Main.npc[intro.id];return n&&n.active&&n.type===ModNPC.getTypeByName('NamiBoss')?intro:null;}
export function finishNamiIntro(id){if(intro&&intro.id===id)intro.done=true;}
function mem(n){let m=states.get(n.whoAmI);if(!m){m={stage:'arrival',clock:0,age:0,frame:0,cooldown:65,last:'',route:-1,routeTime:0,rx:220,ry:-70};states.set(n.whoAmI,m);}return m;}
function tip(n,m){const t=tips[Math.floor(m.frame/4)],bob=[0,-1,-2,-1][m.frame%4];return {X:n.Center.X+(t[0]-56)*(n.direction||1),Y:n.position.Y+n.height+t[1]-113+bob};}
function spawn(n,type,x,y,vx,vy,damage,ai0,ai1){try{Terraria.Projectile[NEW](n.GetSpawnSource_ForProjectile(),Vector2.new(x,y),Vector2.new(vx,vy),ModProjectile.getTypeByName(type),damage,(type==='NamiWeatherBall'&&ai1===3)?10:2,Main.myPlayer,ai0,ai1,0,null);}catch(e){tl.log('[Nami] attack failed: '+e);}}
function ball(n,p,m,kind,speed,damage){const t=tip(n,m),a=Math.atan2(p.Center.Y-t.Y,p.Center.X-t.X);spawn(n,'NamiWeatherBall',t.X,t.Y,Math.cos(a)*speed,Math.sin(a)*speed,damage,0,kind);sound(Terraria.ID.SoundID.Item85,t.X,t.Y,.6,.3,0);}
function route(n,p,m){const spots=[[-240,-80],[240,-80],[-160,-180],[160,-180],[-250,15],[250,15]];let opts=spots.map((_,i)=>i).filter(i=>i!==m.route),opposite=opts.filter(i=>Math.sign(spots[i][0])!==Math.sign(n.Center.X-p.Center.X));if(opposite.length&&Math.random()<.7)opts=opposite;m.route=opts[Math.floor(Math.random()*opts.length)];[m.rx,m.ry]=spots[m.route];m.routeTime=60+Math.floor(Math.random()*40);}
// Music is allowed only after the arrival and dialogue have completed.
export function namiFightReady(npc) { const m=states.get(npc.whoAmI); return !!m && !['arrival','dialogue'].includes(m.stage); }
export class NamiBoss extends ModNPC{
 constructor(){super();this.Texture='NPCs/Bosses/'+this.constructor.name;}
 SetStaticDefaults(){Main.npcFrameCount[this.Type]=16;Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);this.Music = Terraria.ID.MusicID.None;this.BestiaryRarityStars=3;}
 SetDefaults(){const n=this.NPC;n.width=32;n.height=54;n.aiStyle=-1;n.boss=true;n.lifeMax=4200;n.defense=10;n.damage=0;n.knockBackResist=0;n.noGravity=true;n.noTileCollide=true;n.npcSlots=10;n.dontTakeDamage=true;n.HitSound=Terraria.ID.SoundID.NPCHit1;n.DeathSound=Terraria.ID.SoundID.NPCDeath1;n.value=ModNPC.NPCValue(0,4,0,0);}
 OnSpawn(n){states.delete(n.whoAmI);if(intro&&intro.id===n.whoAmI)intro=null;}
 OnKill(n){states.delete(n.whoAmI);if(intro&&intro.id===n.whoAmI)intro=null;}
 CheckActive(){return false;}
 ModifyNPCLoot(loot){loot.Add(Terraria.GameContent.ItemDropRules.ItemDropRule.Common(ModItem.getTypeByName('ClimaTactStick'),1,1,1));}
 FindFrame(n,h){const f=n.frame;f.Y=mem(n).frame*h;n.frame=f;}
 PreDraw(n,sb,screen){const m=mem(n);try{const tex=Terraria.GameContent.TextureAssets.Npc[n.type].Value;if(!tex)return true;
 if(m.stage==='arrival'){const a=Math.min(1,m.clock/20)*Math.min(1,Math.max(0,(90-m.clock)/18)),ring=fxTexture('Ring');drawGlow(n.Center.X,n.Center.Y,55*a,glow(100,180,255,.5*a));if(ring)drawFX(ring,n.Center.X,n.Center.Y,glow(180,230,255,.8*a),m.clock*.04,ring.Width/2,ring.Height/2,.8*a,.8*a);if(m.clock<15)return false;}
 let col=Color.new(255,255,255,255);try{col=Terraria.Lighting['Color GetColor(int x, int y)'](Math.floor(n.Center.X/16),Math.floor(n.Center.Y/16));}catch(e){}const scale=m.stage==='arrival'?Math.max(.15,Math.min(1,(m.clock-15)/25)):1;
 sb[DRAW](tex,Vector2.new(n.Center.X-screen.X,n.position.Y+n.height-screen.Y),Rectangle.new(0,m.frame*128,112,128),col,0,Vector2.new(56,113),Vector2.new(scale,scale),n.direction<0?Effects.SpriteEffects.FlipHorizontally:Effects.SpriteEffects.None,0);
 surgeDraw(n,m,120,200,255);
 if(m.stage==='balls'||m.stage==='cyclone'||m.stage==='tempo'){const t=tip(n,m);drawGlow(t.X,t.Y,m.stage==='tempo'?20:12,glow(180,220,255,.6));}return false;}catch(e){if(!drawError){drawError=true;tl.log('[Nami] draw: '+e);}return true;}}
 AI(n){if(n.target<0||n.target>=Main.maxPlayers||!Main.player[n.target]||!Main.player[n.target].active||Main.player[n.target].dead)n.TargetClosest(true);const p=n.target>=0&&n.target<Main.maxPlayers?Main.player[n.target]:null,m=mem(n);if(!p||!p.active||p.dead){if(intro&&intro.id===n.whoAmI)intro=null;n.damage=0;n.dontTakeDamage=true;n.velocity=Vector2.new(0,-8);n.EncourageDespawn(10);return;}
 const phase=n.life<n.lifeMax*.5;m.age++;m.clock++;n.damage=0;n.direction=p.Center.X>=n.Center.X?1:-1;n.spriteDirection=-n.direction;
 if(m.stage==='arrival'){n.dontTakeDamage=true;n.velocity=Vector2.new(0,0);m.frame=Math.floor(m.clock/12)%4;if(m.clock===1)sound(Terraria.ID.SoundID.Item29,n.Center.X,n.Center.Y,.7,.1,0);if(m.clock>=90){m.stage='dialogue';m.clock=0;intro={id:n.whoAmI,done:false};}return;}
 if(m.stage==='dialogue'){n.dontTakeDamage=true;n.velocity=Vector2.new(0,0);m.frame=Math.floor(m.clock/12)%4;if(intro&&(intro.done||(m.clock>600&&!intro.rendered))){intro=null;m.stage='move';m.cooldown=60;m.routeTime=0;m.clock=0;}return;}
 n.dontTakeDamage=false;
 surgeBegin(n,m,'move');
 if(m.stage==='surge'){n.velocity=Vector2.new(n.velocity.X*.8,n.velocity.Y*.8);m.frame=12+Math.floor(m.clock/10)%4;if(m.clock>=62){m.stage='move';m.clock=0;m.routeTime=0;m.cooldown=35;}return;}
 if(m.stage==='move'){if(--m.routeTime<=0)route(n,p,m);const dx=p.Center.X+m.rx-n.Center.X,dy=p.Center.Y+m.ry-n.Center.Y,vx=Math.max(-6.5,Math.min(6.5,dx*.055)),vy=Math.max(-5.3,Math.min(5.3,dy*.055));n.velocity=Vector2.new(n.velocity.X*.87+vx*.13,n.velocity.Y*.87+vy*.13);m.frame=4+Math.floor(m.age/8)%4;if(--m.cooldown<=0){const options=['balls','cyclone','tempo'].filter(s=>s!==m.last);m.stage=options[Math.floor(Math.random()*options.length)];m.last=m.stage;m.clock=0;}return;}
 n.velocity=Vector2.new(n.velocity.X*.86,n.velocity.Y*.86);
 if(m.stage==='balls'){m.frame=8+Math.floor(m.clock/6)%4;if(m.clock===24)ball(n,p,m,0,3.5,phase?27:22);if(m.clock===37)ball(n,p,m,1,5.5,phase?27:22);if(m.clock===52)ball(n,p,m,2,7,phase?30:25);if(phase&&m.clock===67)ball(n,p,m,2,7,30);if(m.clock>=(phase?84:70)){m.stage='move';m.routeTime=0;m.cooldown=phase?30:48;}}
 else if(m.stage==='cyclone'){m.frame=8+Math.floor(m.clock/7)%4;if(m.clock===34||(phase&&m.clock===50)){ball(n,p,m,3,9,phase?38:31);sound(Terraria.ID.SoundID.Item34,n.Center.X,n.Center.Y,.8,.2,0);}if(m.clock>=(phase?76:60)){m.stage='move';m.routeTime=0;m.cooldown=phase?32:50;}}
 else if(m.stage==='tempo'){m.frame=12+Math.floor(m.clock/9)%4;if(m.clock===38){spawn(n,'NamiThunderCloud',p.Center.X,p.Center.Y-170,0,0,phase?38:32,p.whoAmI+1,0);sound(Terraria.ID.SoundID.Item8,n.Center.X,n.Center.Y,.7,-.4,0);}if(m.clock>=70){m.stage='move';m.routeTime=0;m.cooldown=phase?48:65;}}
 }
}
