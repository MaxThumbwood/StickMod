import { surgeBegin, surgeDraw } from './BossSurge.js';
import { Terraria, Modules } from './../../../TL/ModImports.js';
import { ModNPC } from './../../../TL/ModNPC.js';
import { ModItem } from './../../../TL/ModItem.js';
import { ModProjectile } from './../../../TL/ModProjectile.js';
import { drawFX, fxTexture, drawGlow, glow } from './../../Sticks/StickFX.js';
import { sound } from './../../Sticks/StickKit.js';
const { Vector2, Color, Rectangle, Effects } = Modules;
const { Main } = Terraria;
const { ItemDropRule } = Terraria.GameContent.ItemDropRules;
const NEW = 'int NewProjectile(IEntitySource spawnSource, Vector2 position, Vector2 velocity, int Type, int Damage, float KnockBack, int Owner, float ai0, float ai1, float ai2, NewProjectileModifier modifer)';
const DRAW = 'void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
const states = new Map(); let intro = null, drawError = false;
export function dumbledoreIntro() { if (!intro || Main.gameMenu) return null; const n=Main.npc[intro.id]; return n && n.active && n.type === ModNPC.getTypeByName('DumbledoreBoss') ? intro : null; }
export function finishDumbledoreIntro(id) { if (intro && intro.id === id) intro.done=true; }
function memory(n) { let m=states.get(n.whoAmI); if (!m) { m={stage:'arrival',clock:0,age:0,cooldown:70,last:'',frame:0,routeTime:0,route:-1,rx:220,ry:-100}; states.set(n.whoAmI,m); } return m; }
const tipCoords=[[68,67],[72,62],[77,53],[69,32]];
function tip(n,m) { const a=tipCoords[Math.floor(m.frame/4)], bob=[0,-1,-2,-1][m.frame%4]; return {X:n.Center.X+(a[0]-48)*(n.direction||1),Y:n.position.Y+n.height+a[1]-95+bob}; }
function fire(n,m,a,speed,damage,mode) { const p=tip(n,m); try { Terraria.Projectile[NEW](n.GetSpawnSource_ForProjectile(),Vector2.new(p.X,p.Y),Vector2.new(Math.cos(a)*speed,Math.sin(a)*speed),ModProjectile.getTypeByName('DumbledoreBolt'),damage,mode===1?8:2,Main.myPlayer,0,mode,0,null); } catch(e) {tl.log('[Dumbledore] spell failed: '+e);} }
function route(n,p,m) { const spots=[[-230,-80],[230,-80],[-160,-190],[160,-190],[-270,15],[270,15]]; let choices=spots.map((_,i)=>i).filter(i=>i!==m.route); let other=choices.filter(i=>Math.sign(spots[i][0])!==Math.sign(n.Center.X-p.Center.X)); if (other.length && Math.random()<.7) choices=other; m.route=choices[Math.floor(Math.random()*choices.length)]; [m.rx,m.ry]=spots[m.route]; m.routeTime=55+Math.floor(Math.random()*45); }
// Only damaging player shots; never minions, sentries, held tools or fishing projectiles.
function shieldCenter(n){return {X:n.Center.X+(n.direction||1)*36,Y:n.Center.Y};}
function blockPlayerShots(n,player){
 const c=shieldCenter(n);
 for(let i=0;i<Main.maxProjectiles;i++){
  const q=Main.projectile[i];
  if(!q||!q.active||!q.friendly||q.hostile||q.owner!==player.whoAmI||q.damage<=0||q.minion||q.sentry||q.bobber||q.whoAmI===player.heldProj)continue;
  const dx=q.Center.X-c.X,dy=q.Center.Y-c.Y;
  if(dx*dx+dy*dy<40*40){try{q.Kill();}catch(e){}}
 }
}
// Music is allowed only after the arrival and dialogue have completed.
export function dumbledoreFightReady(npc) { const m=states.get(npc.whoAmI); return !!m && !['arrival','dialogue'].includes(m.stage); }
export class DumbledoreBoss extends ModNPC {
 constructor(){super();this.Texture='NPCs/Bosses/'+this.constructor.name;}
 SetStaticDefaults(){Main.npcFrameCount[this.Type]=16;Terraria.ID.NPCID.Sets.BossBestiaryPriority.Add(this.Type);this.Music = Terraria.ID.MusicID.None;this.BestiaryRarityStars=3;}
 SetDefaults(){const n=this.NPC;n.width=32;n.height=56;n.aiStyle=-1;n.boss=true;n.lifeMax=3900;n.defense=10;n.damage=0;n.knockBackResist=0;n.noGravity=true;n.noTileCollide=true;n.npcSlots=10;n.dontTakeDamage=true;n.HitSound=Terraria.ID.SoundID.NPCHit1;n.DeathSound=Terraria.ID.SoundID.NPCDeath1;n.value=ModNPC.NPCValue(0,4,0,0);}
 OnSpawn(n){states.delete(n.whoAmI);if(intro && intro.id===n.whoAmI)intro=null;}
 OnKill(n){states.delete(n.whoAmI);if(intro && intro.id===n.whoAmI)intro=null;}
 CheckActive(n){return false;}
 ModifyNPCLoot(loot){loot.Add(ItemDropRule.Common(ModItem.getTypeByName('ElderWandStick'),1,1,1));}
 FindFrame(n,h){const f=n.frame;f.Y=memory(n).frame*h;n.frame=f;}
 PreDraw(n,sb,screen){const m=memory(n);try { const tex=Terraria.GameContent.TextureAssets.Npc[n.type].Value;if(!tex)return true;
 if(m.stage==='arrival'){const ring=fxTexture('Ring'),a=Math.min(1,m.clock/20)*Math.min(1,Math.max(0,(90-m.clock)/18));drawGlow(n.Center.X,n.Center.Y,58*a,glow(145,170,255,.45*a));if(ring)drawFX(ring,n.Center.X,n.Center.Y,glow(180,190,255,.8*a),m.clock*.04,ring.Width/2,ring.Height/2,.8*a,.8*a);if(m.clock<15)return false;}
 let color=Color.new(255,255,255,255);try{color=Terraria.Lighting['Color GetColor(int x, int y)'](Math.floor(n.Center.X/16),Math.floor(n.Center.Y/16));}catch(e){}
 const scale=m.stage==='arrival'?Math.max(.15,Math.min(1,(m.clock-15)/25)):1;
 sb[DRAW](tex,Vector2.new(n.Center.X-screen.X,n.position.Y+n.height-screen.Y),Rectangle.new(0,m.frame*112,96,112),color,0,Vector2.new(48,95),Vector2.new(scale,scale),n.direction<0?Effects.SpriteEffects.FlipHorizontally:Effects.SpriteEffects.None,0);
 surgeDraw(n,m,160,195,255);
 if(m.stage==='avada'&&m.clock>=25&&m.clock<58){
  const target=n.target>=0&&n.target<Main.maxPlayers?Main.player[n.target]:null,body=fxTexture('BeamBody');
  if(target&&target.active&&!target.dead&&body){const p=tip(n,m),dx=target.Center.X-p.X,dy=target.Center.Y-p.Y,len=Math.min(560,Math.hypot(dx,dy)),a=Math.atan2(dy,dx);drawFX(body,p.X,p.Y,glow(80,255,110,.25+.25*(m.clock-25)/33),a,0,body.Height/2,len/body.Width,.15);}
 }
 if(m.stage==='stupefy'||m.stage==='expelliarmus'||m.stage==='avada'){
  const p=tip(n,m),col=m.stage==='avada'?[60,255,90]:m.stage==='expelliarmus'?[255,110,40]:[255,50,40];
  drawGlow(p.X,p.Y,m.stage==='avada' ? 10+Math.min(1,m.clock/58)*22 : 14,glow(col[0],col[1],col[2],.65));
 }
 if(m.stage==='protego' && m.clock>=18 && m.clock<=75){const ring=fxTexture('Ring'),c=shieldCenter(n);drawGlow(c.X,c.Y,44,glow(150,190,255,.25));if(ring){drawFX(ring,c.X,c.Y,glow(130,180,255,.45),0,ring.Width/2,ring.Height/2,.625,.625);drawFX(ring,c.X,c.Y,glow(190,215,255,.85),0,ring.Width/2,ring.Height/2,.28,.625);drawFX(ring,c.X,c.Y,glow(255,255,255,.4),0,ring.Width/2,ring.Height/2,.17,.55);}}
 return false;
 }catch(e){if(!drawError){drawError=true;tl.log('[Dumbledore] draw: '+e);}return true;}}
 AI(n){if(n.target<0||n.target>=Main.maxPlayers||!Main.player[n.target]||!Main.player[n.target].active||Main.player[n.target].dead)n.TargetClosest(true);const p=n.target>=0&&n.target<Main.maxPlayers?Main.player[n.target]:null,m=memory(n);
 if(!p||!p.active||p.dead){if(intro&&intro.id===n.whoAmI)intro=null;n.damage=0;n.dontTakeDamage=true;n.velocity=Vector2.new(0,-8);n.EncourageDespawn(10);return;}
 const phase=n.life<n.lifeMax*.5;m.age++;m.clock++;n.damage=0;n.direction=p.Center.X>=n.Center.X?1:-1;n.spriteDirection=-n.direction;
 if(m.stage==='arrival'){n.dontTakeDamage=true;n.velocity=Vector2.new(0,0);m.frame=Math.floor(m.clock/12)%4;if(m.clock===1)sound(Terraria.ID.SoundID.Item29,n.Center.X,n.Center.Y,.7,-.1,0);if(m.clock>=90){m.stage='dialogue';m.clock=0;intro={id:n.whoAmI,done:false};}return;}
 if(m.stage==='dialogue'){n.dontTakeDamage=true;n.velocity=Vector2.new(0,0);m.frame=Math.floor(m.clock/12)%4;if(intro&&(intro.done||(m.clock>600&&!intro.rendered))){intro=null;m.stage='move';m.cooldown=60;m.routeTime=0;m.clock=0;}return;}
 n.dontTakeDamage=false;
 surgeBegin(n,m,'move');
 if(m.stage==='surge'){n.velocity=Vector2.new(n.velocity.X*.8,n.velocity.Y*.8);m.frame=12+Math.floor(m.clock/10)%4;if(m.clock>=62){m.stage='move';m.clock=0;m.routeTime=0;m.cooldown=35;}return;}
 if(m.stage==='move'){if(--m.routeTime<=0)route(n,p,m);let dx=p.Center.X+m.rx-n.Center.X,dy=p.Center.Y+m.ry-n.Center.Y;let sx=Math.max(-7.4,Math.min(7.4,dx*.06)),sy=Math.max(-6,Math.min(6,dy*.06));n.velocity=Vector2.new(n.velocity.X*.86+sx*.14,n.velocity.Y*.86+sy*.14);m.frame=4+Math.floor(m.age/8)%4;if(--m.cooldown<=0){const options=['stupefy','expelliarmus','protego','avada'].filter(v=>v!==m.last);m.stage=options[Math.floor(Math.random()*options.length)];m.last=m.stage;m.clock=0;}return;}
 n.velocity=Vector2.new(n.velocity.X*.85,n.velocity.Y*.85);
 if(m.stage==='stupefy'){
  m.frame=8+Math.floor(m.clock/6)%4;
  if(m.clock===26||m.clock===41||(phase&&m.clock===56)){const t=tip(n,m),a=Math.atan2(p.Center.Y-t.Y,p.Center.X-t.X);fire(n,m,a,phase?9:8,phase?29:24,0);sound(Terraria.ID.SoundID.Item8,t.X,t.Y,.7,.3,0);}
  if(m.clock>=(phase?72:57)){m.stage='move';m.routeTime=0;m.cooldown=phase?32:48;}
 } else if(m.stage==='expelliarmus'){
  m.frame=8+Math.floor(m.clock/7)%4;
  if(m.clock===36){const t=tip(n,m),a=Math.atan2(p.Center.Y-t.Y,p.Center.X-t.X);fire(n,m,a,phase?10:9,phase?34:28,1);sound(Terraria.ID.SoundID.Item8,t.X,t.Y,.9,-.1,0);}
  if(m.clock>=58){m.stage='move';m.routeTime=0;m.cooldown=phase?32:48;}
 } else if(m.stage==='protego'){
  m.frame=8+Math.floor(m.clock/8)%4;
  if(m.clock===18)sound(Terraria.ID.SoundID.Item29,n.Center.X,n.Center.Y,.7,-.2,0);
  if(m.clock>=18&&m.clock<=75)blockPlayerShots(n,p);
  if(phase&&m.clock===77){const t=tip(n,m),a=Math.atan2(p.Center.Y-t.Y,p.Center.X-t.X);fire(n,m,a,8,24,0);sound(Terraria.ID.SoundID.Item8,t.X,t.Y,.7,.3,0);}
  if(m.clock>=82){m.stage='move';m.routeTime=0;m.cooldown=phase?25:38;}
 } else if(m.stage==='avada'){
  m.frame=m.clock<58?12+Math.floor(m.clock/10)%4:8+Math.floor(m.clock/8)%4;
  if(m.clock===58){const t=tip(n,m),a=Math.atan2(p.Center.Y-t.Y,p.Center.X-t.X);fire(n,m,a,phase?10:9,phase?48:40,2);sound(Terraria.ID.SoundID.Item117,t.X,t.Y,.8,-.4,0);}
  if(m.clock>=85){m.stage='move';m.routeTime=0;m.cooldown=phase?42:58;}
 }
 }
}
