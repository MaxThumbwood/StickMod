import { Terraria, Modules } from './../../TL/ModImports.js';
import { ModItem } from './../../TL/ModItem.js';
import { ModPlayer } from './../../TL/ModPlayer.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { hostileNPCs, strikeNPC } from './../Sticks/StickProjectile.js';
import { fxTexture, drawFX } from './../Sticks/StickFX.js';
import { hostileProjectiles } from './../Sticks/StickTarget.js';
const { Main } = Terraria;
const { Vector2, Color, Rectangle } = Modules;
const groups = new Map();
const MAX = 5, HIT_IMMUNITY = 30, ATTACK_INTERVAL = 42;
let rendererReady = false, renderWarned = false, physicsWarned = false, poseWarned = false;
const TILE_COLLISION='Vector2 TileCollision(Vector2 oldPosition, Vector2 oldVelocity, int Width, int Height, bool fallThrough, bool fall2, int gravDir, bool ignoreDoors, bool ignoreAetheriumPlatforms, bool hoik)';
const SOLID='bool SolidCollision(Vector2 Position, int Width, int Height)';
const DRAW='void Draw(Texture2D texture, Vector2 position, Nullable`1 sourceRectangle, Color color, float rotation, Vector2 origin, Vector2 scale, SpriteEffects effects, float layerDepth)';
let poseSlots=[], poseTick=-1, poseProgress=0, poseAngle=0, poseFacing=1;
// The player's real light-attack frames are sampled as the weapon animates.
export function recordMonkeyLightPose(p,progress,angle){if(local(p)){poseTick=clock();poseProgress=Math.max(0,Math.min(.999,progress));poseAngle=Number(angle)||0;poseFacing=p.direction<0?-1:1;}}
const clock = () => Number(Main.GameUpdateCount) || 0;
const valid = n => n && n.active && n.life > 0 && !n.friendly && !n.dontTakeDamage && n.lifeMax > 5;
function staff(p) { try { return p.HeldItem.type === ModItem.getTypeByName('MonkeyKingStaff'); } catch (_) { return false; } }
function local(p) { return p && p.active && !p.dead && p.whoAmI === Main.myPlayer && Main.netMode === 0 && !Main.gameMenu; }
function center(n) { return n.Center; }
function nearest(x, y, range) {
 let best = null, bd = range * range;
 for (const i of hostileNPCs()) { const n = Main.npc[i]; if (!valid(n)) continue; const c = center(n), dx = c.X - x, dy = c.Y - y, d = dx*dx + dy*dy; if (d < bd) { bd = d; best = n; } }
 return best;
}
export function cloneCount(p) { const a = groups.get(p.whoAmI); return a ? a.length : 0; }
export function clearMonkeyClones() { groups.clear(); poseSlots=[]; poseTick=-1; }
export function summonMonkeyClones(p) {
 if (!local(p) || !staff(p) || !rendererReady) return 0;
 let a = groups.get(p.whoAmI); if (!a) { a = []; groups.set(p.whoAmI, a); }
 const num = a.length === 0 ? 2 : 1;
 let damage = 1; try { damage = Math.max(1, Number(p.GetWeaponDamage(p.HeldItem)) || 1); } catch (_) { damage = Math.max(1, Number(p.HeldItem.damage) || 1); }
 for (let k = 0; k < num && a.length < MAX; k++) {
  const i = a.length, c = p.Center;
  a.push({x:c.X + (i % 2 ? -1 : 1)*(48 + 16*Math.floor(i/2)), y:c.Y-2, vy:0, grounded:false, jumpReady:0, recallUntil:0, hp:3, immunity:0, next:clock()+i*8, damage, heavy:null, normal:null, facing:1, swing:0, seen:false, born:clock()});
 }
 return a.length;
}
export function commandMonkeyHeavy(p, target, damage) {
 const a = groups.get(p.whoAmI); if (!local(p) || !a || !valid(target)) return;
 const tc = center(target), t = clock();
 for (let i=0; i<a.length; i++) {
  const q=a[i]; if (!q.seen) continue;
  const ang=(Math.PI*2*i/Math.max(1,a.length)), radius=Math.max(50, Math.min(130, Math.max(target.width,target.height)*0.6+30));
  q.x=tc.X+Math.cos(ang)*radius; q.y=tc.Y+Math.sin(ang)*radius; q.vy=0; q.grounded=false; q.recallUntil=0; q.facing=tc.X>=q.x?1:-1;
  q.normal=null; q.heavy={id:target.whoAmI,type:target.type,at:t+15,damage:Math.max(1,Math.round(damage*0.5))}; q.swing=20; q.swingDuration=20; q.heavySwing=true;
 }
}
// Wide swing calls every clone to safe open positions beside the player.
export function recallMonkeyClones(p){
 const a=groups.get(p.whoAmI);if(!local(p)||!a)return 0;
 const c=p.Center,w=Math.max(1,Math.round(p.width)),h=Math.max(1,Math.round(p.height)),t=clock();
 for(let i=0;i<a.length;i++){
  const q=a[i], side=i%2?-1:1, gap=30+Math.floor(i/2)*25;
  let x=c.X+side*gap,y=c.Y-4;
  try{if(Terraria.Collision[SOLID](Vector2.new(x-w/2,y-h/2),w,h)){x=c.X;y=c.Y-4;}}catch(_){x=c.X;y=c.Y-4;}
  q.x=x;q.y=y;q.vy=0;q.grounded=false;q.normal=null;q.heavy=null;q.swing=0;q.recallUntil=t+45;q.next=t+45;
 }
 return a.length;
}
function overlaps(q, n) { return q.x+12 > n.position.X && q.x-12 < n.position.X+n.width && q.y+20 > n.position.Y && q.y-20 < n.position.Y+n.height; }
function hitClone(q) {
 if (q.immunity > 0) { q.immunity--; return; }
 for (const i of hostileNPCs()) { const n=Main.npc[i]; if (valid(n) && n.damage > 0 && overlaps(q,n)) { q.hp--; q.immunity=HIT_IMMUNITY; return; } }
 for (const i of hostileProjectiles(2)) { const p=Main.projectile[i]; if (p && p.active && p.hostile && p.damage>0 && overlaps(q,p)) { q.hp--; q.immunity=HIT_IMMUNITY; return; } }
}
// Grounded walker: real Terraria tile/platform collision, gravity, and a small jump over walls.
function stepGround(q,p,goalX,goalY){
 const w=Math.max(1,Math.round(p.width)),h=Math.max(1,Math.round(p.height));
 const pos=Vector2.new(q.x-w/2,q.y-h/2), dx=goalX-q.x;
 let vx=Math.abs(dx)>9 ? Math.max(-3.5,Math.min(3.5,dx)) : 0;
 if(vx)q.facing=vx<0?-1:1;
 q.vy=Math.min(10,(q.vy||0)+0.4);
 const velocity=Vector2.new(vx,q.vy);
 const allowed=Terraria.Collision[TILE_COLLISION](pos,velocity,w,h,false,false,1,false,false,true);
 if(!allowed || !Number.isFinite(Number(allowed.X)) || !Number.isFinite(Number(allowed.Y)))throw new Error('invalid tile collision result');
 const blocked=Math.abs(vx)>0.1 && Math.abs(allowed.X-vx)>0.1;
 const landed=q.vy>0 && allowed.Y<q.vy-0.01;
 q.x+=allowed.X;q.y+=allowed.Y;
 q.grounded=landed;
 if(Math.abs(allowed.Y-q.vy)>0.01)q.vy=0;
 if(landed && clock()>=(q.jumpReady||0) && (blocked || (goalY<q.y-48 && Math.abs(dx)<90))){q.vy=-7.5;q.grounded=false;q.jumpReady=clock()+35;}
}
function tickClones(p) {
 const a=groups.get(p.whoAmI); if (!a || !a.length) return;
 const t=clock();
 try{
  for (let i=a.length-1;i>=0;i--) {
   const q=a[i]; if (!q.seen) { if(t-q.born>180) a.splice(i,1); continue; }
   hitClone(q); if (q.hp<=0) { a.splice(i,1); continue; }
   if (q.swing>0) q.swing--;
   const pc=p.Center;
   if (Math.hypot(pc.X-q.x,pc.Y-q.y)>1400) { q.x=pc.X+30*(i%2?1:-1);q.y=pc.Y-4;q.vy=0; }
   if (q.heavy) {
    if (t>=q.heavy.at) {
     const h=q.heavy, n=Main.npc[h.id]; q.heavy=null;
     if (valid(n) && n.type===h.type && Math.hypot(n.Center.X-q.x,n.Center.Y-q.y)<220) {
      try { strikeNPC(p,n,h.damage,4,q.facing,false); } catch (_) {}
     }
     q.next=t+ATTACK_INTERVAL;
    }
    stepGround(q,p,q.x,q.y);continue;
   }
   if(q.normal && t>=q.normal.at){
    const h=q.normal, n=Main.npc[h.id];q.normal=null;
    if(valid(n) && n.type===h.type && Math.hypot(n.Center.X-q.x,n.Center.Y-q.y)<140){
     try{strikeNPC(p,n,h.damage,3,q.facing,false);}catch(_){}
    }
   }
   const n=t<(q.recallUntil||0)?null:nearest(q.x,q.y,600);
   if (n) {
    const c=n.Center, dx=c.X-q.x, dy=c.Y-q.y, d=Math.hypot(dx,dy);q.facing=dx>=0?1:-1;
    const goalX=Math.abs(dx)>55?c.X-(dx>=0?48:-48):q.x;
    stepGround(q,p,goalX,c.Y);
    if (d<95 && t>=q.next && !q.normal) { q.normal={id:n.whoAmI,type:n.type,at:t+7,damage:Math.max(1,Math.round(q.damage*0.5))}; q.next=t+ATTACK_INTERVAL+i*2; q.swing=14; q.swingDuration=14; q.heavySwing=false; }
   } else {
    const side=i%2?-1:1, gap=35+Math.floor(i/2)*24;
    stepGround(q,p,pc.X+side*gap,pc.Y);
   }
  }
 }catch(e){groups.delete(p.whoAmI);rendererReady=false;if(!physicsWarned){physicsWarned=true;tl.log('[MonkeyKing] clone ground movement unavailable: '+e);}}
 if (!a.length) groups.delete(p.whoAmI);
}
export class MonkeyClonePlayer extends ModPlayer {
 PostUpdate(p) { if (p.whoAmI !== Main.myPlayer) return; if (!local(p)) { groups.delete(p.whoAmI); return; } if (!Main.gamePaused && !Main.gameInactive) tickClones(p); }
}
export class MonkeyCloneSystem extends ModSystem { OnWorldUnload() { clearMonkeyClones(); } PreSaveAndQuit() { clearMonkeyClones(); } }
function savePose(cache,count,base){
 const parts=[], sx=Main.screenPosition.X, sy=Main.screenPosition.Y;
 for(let i=0;i<count;i++){
  const d=cache[i];if(!d||!d.texture)continue;
  const r=d.sourceRect, p=d.position, o=d.origin, z=d.scale, c=d.color;
  if(!r||!p||!o||!z||!c||r.Width<=0||r.Height<=0)continue;
  parts.push({tex:d.texture,x:p.X-(base.X-sx),y:p.Y-(base.Y-sy),rx:r.X,ry:r.Y,rw:r.Width,rh:r.Height,
   r:c.R,g:c.G,b:c.B,a:c.A,rot:d.rotation,ox:o.X,oy:o.Y,sx:z.X,sy:z.Y,effect:d.effect});
 }
 if(parts.length)poseSlots[Math.min(15,Math.floor(poseProgress*16))]={parts,angle:poseAngle,facing:poseFacing};
}
function drawSavedPose(q){
 if(!q.swing||q.heavySwing)return false;
 const target=Math.min(15,Math.floor((1-q.swing/(q.swingDuration||14))*16));
 let frame=null,dist=99;for(let i=0;i<poseSlots.length;i++){if(poseSlots[i] && Math.abs(i-target)<dist){dist=Math.abs(i-target);frame=poseSlots[i];}}
 if(!frame)return false;
 for(const d of frame.parts){
  Main.spriteBatch[DRAW](d.tex,Vector2.new(q.x-Main.screenPosition.X+d.x,q.y-Main.screenPosition.Y+d.y),
   Rectangle.new(d.rx,d.ry,d.rw,d.rh),Color.new(d.r,d.g,d.b,d.a),d.rot,Vector2.new(d.ox,d.oy),Vector2.new(d.sx,d.sy),d.effect,0);
 }
 return frame;
}
// Reuse Terraria's already-prepared player layers: never invoke DrawPlayer again.
// The native layer array and DrawData offset overload are mobile APIs, so this remains
// experimental until tested on the actual device. Invisible clones cannot attack.
export function initMonkeyCloneRenderer() {
 try {
  const Layers=new NativeClass('Terraria.DataStructures','PlayerDrawLayers');
  const sig='void DrawPlayer_RenderAllLayers(PlayerDrawSet drawinfo, Vector2[] positionalOffsets)';
  Layers[sig].hook((original,info,offsets)=>{
   // Draw the player exactly once, with unmodified native arguments.
   const result=original(info,offsets);
   try {
    const p=info.drawPlayer;
    if(!local(p) || Number(info.shadow)>0.01)return result;
    const a=groups.get(p.whoAmI);if(!a || !a.length)return result;
    const base=p.Center, pos=info.Position;
    if(!base || !pos || Math.hypot(pos.X-p.position.X,pos.Y-p.position.Y)>120)return result;
    const cache=info.DrawDataCache, count=Number(info.DrawDataCacheCount);
    if(!cache || !Number.isInteger(count) || count<=0 || count>2048)throw new Error('player draw layers unavailable');
    if(clock()-poseTick<=1 && clock()>=poseTick){try{savePose(cache,count,base);}catch(e){if(!poseWarned){poseWarned=true;tl.log('[MonkeyKing] light-swing pose capture unavailable: '+e);}}}
    for(const q of a){
     if(q.immunity>0 && q.immunity%6<3)continue;
     const offset=Vector2.new(q.x-base.X,q.y-base.Y);
     let layers=0, saved=false;
     try{saved=drawSavedPose(q);if(saved)layers=1;}catch(e){poseSlots=[];if(!poseWarned){poseWarned=true;tl.log('[MonkeyKing] light-swing replay unavailable: '+e);}}
     if(!saved)for(let i=0;i<count;i++){
      const d=cache[i];if(!d || !d.texture)continue;
      d['void Draw(SpriteBatch sb, Vector2 offset)'](Main.spriteBatch,offset); layers++;
     }
     if(!layers)throw new Error('player draw layers empty');
     q.seen=true;
     // Staff swings are independent of the copied player animation.
     const tex=fxTexture('MonkeyStaff');
     if(tex){
      const duration=q.swingDuration || 12;
      const progress=q.swing>0 ? 1-Math.max(0,Math.min(1,q.swing/duration)) : -1;
      const ease=progress<0 ? 0 : progress*progress*(3-2*progress);
      const arc=q.heavySwing?3.2:2.45;
      const side=q.facing<0?-1:1;
      let rot=(side>0?0:Math.PI)+(progress<0 ? -.35*side : side*(-arc*.5+arc*ease));
      if(saved && !q.heavySwing){const right=saved.facing<0?Math.PI-saved.angle:saved.angle;rot=side<0?Math.PI-right:right;}
      drawFX(tex,q.x,q.y,Color.new(235,205,155,255),rot,tex.Width*.42,tex.Height/2,55/tex.Width,.8);
     }
    }
   }catch(e){
    groups.clear();rendererReady=false;
    if(!renderWarned){renderWarned=true;tl.log('[MonkeyKing] clone layers unavailable: '+e);}
   }
   return result;
  });
  rendererReady=true;
 }catch(e){rendererReady=false;tl.log('[MonkeyKing] player-layer hook unavailable: '+e);}
}
export function cloneRendererAvailable() { return rendererReady; }
