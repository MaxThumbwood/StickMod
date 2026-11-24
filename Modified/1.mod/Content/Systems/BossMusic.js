import { Terraria } from './../../TL/ModImports.js';
import { ModNPC } from './../../TL/ModNPC.js';
import { ModSystem } from './../../TL/ModSystem.js';
import { gokuFightReady } from './../NPCs/Bosses/KidGokuBoss.js';
import { sailorFightReady } from './../NPCs/Bosses/SailorMoonBoss.js';
import { dumbledoreFightReady } from './../NPCs/Bosses/DumbledoreBoss.js';
import { namiFightReady } from './../NPCs/Bosses/NamiBoss.js';
import { monkeyFightReady } from './../NPCs/Bosses/MonkeyKingBoss.js';
import { reimuFightReady } from './../NPCs/Bosses/ReimuBoss.js';
import { gilgameshFightReady } from './../NPCs/Bosses/GilgameshBoss.js';
import { isFnfDuelActive } from './../FNF/FnfRhythmUI.js';
const { Main } = Terraria;
const entries = [
 { name:'KidGokuBoss', path:'Audio/Bosses/KidGoku.mp3', ready:gokuFightReady, fallback:'Boss3' },
 { name:'SailorMoonBoss', path:'Audio/Bosses/SailorMoon.mp3', ready:sailorFightReady, fallback:'EmpressOfLight' },
 { name:'DumbledoreBoss', path:'Audio/Bosses/Dumbledore.mp3', ready:dumbledoreFightReady, fallback:'OtherworldBoss2' },
 { name:'NamiBoss', path:'Audio/Bosses/Nami.mp3', ready:namiFightReady, fallback:'DukeFishron' },
 { name:'MonkeyKingBoss', path:'Audio/Bosses/MonkeyKing.mp3', ready:monkeyFightReady, fallback:'Boss2' },
 { name:'ReimuBoss', path:'Audio/Bosses/Reimu.mp3', ready:reimuFightReady, fallback:'EmpressOfLight' },
 { name:'GilgameshBoss', path:'Audio/Bosses/Gilgamesh.mp3', ready:gilgameshFightReady, fallback:'EmpressOfLight' }
];
let current=null, installed=false, warned=false, muteHookInstalled=false;
const failed = new Set();
// Android native playback follows the AndroidSound pattern used by the bundled Thorium-FM reference.
// All Java objects are initialized lazily and every failure is contained; the game track is the fallback.
function playerFor(path){
 let player=null,api=null;
 try {
  const A=new NativeClass('System','Array'), T=new NativeClass('System','Type');
  const objectType=T['Type GetType(string typeName)']('System.Object');
  const create=A['Array CreateInstance(Type elementType, int length)'],set=A['void SetValue(object value, int index)'];
  const Java=new NativeClass('UnityEngine','AndroidJavaObject'),File=new NativeClass('System.IO','File');
  const full=tl.mod.path+'/'+path;
  if(!File['bool Exists(string path)'](full))throw new Error('Track file is missing');
  const ctor=Java['void .ctor(string className, object[] args)'],call=Java['void Call(string methodName, object[] args)'];
  const args=(items)=>{const a=create(objectType,items.length);for(let i=0;i<items.length;i++)set(a,NativeObject.wrap(items[i][0],items[i][1]),i);return a;};
  player=Java.new();api={player,call,args};ctor(player,'android.media.MediaPlayer',args([]));
  call(player,'setDataSource',args([[full,'string']]));call(player,'prepare',args([]));call(player,'setLooping',args([[true,'bool']]));
  return api;
 }catch(e){if(api){try{api.call(player,'release',api.args([]));}catch(_) {}}throw e;}
}
function invoke(api,method,items=[]){api.call(api.player,method,api.args(items));}
function setMusic(entry,id){try{const mod=ModNPC.getByName(entry.name);if(mod)mod.Music=id;}catch(e){}}
function resetFallback(entry){if(entry)setMusic(entry,Terraria.ID.MusicID.None);}
export function stopBossMusic(){
 if(!current)return;const c=current;current=null;
 if(c.api){try{invoke(c.api,'pause');}catch(e){}try{invoke(c.api,'release');}catch(e){}}
 resetFallback(c.entry);
}
function volume(){try{return Math.max(0,Math.min(1,Number(Main.musicVolume)||0));}catch(e){return 0;}}
function eligible(n,entry){return n&&n.active&&n.life>0&&n.type===ModNPC.getTypeByName(entry.name)&&entry.ready(n);}
function findBoss(){
 if(current){const n=Main.npc[current.id];if(eligible(n,current.entry))return {n,entry:current.entry};}
 for(let i=0;i<Main.maxNPCs;i++){const n=Main.npc[i];if(!n||!n.active||n.life<=0)continue;for(const entry of entries)if(eligible(n,entry))return {n,entry};}
 return null;
}
// While our boss is on-screen, mute only Terraria's music *during its audio update*.
// Restore the setting immediately; the custom player continues at the user's real volume.
function muteVanillaMusic(){
 try{
  const p=Main.LocalPlayer;
  if(Main.gameMenu||Main.netMode!==0||!p||!p.active||p.dead)return false;
  if(isFnfDuelActive())return true;
  if(current&&current.fallback)return false;
  for(let i=0;i<Main.maxNPCs;i++){
   const n=Main.npc[i];if(!n||!n.active||n.life<=0)continue;
   for(const e of entries)if(n.type===ModNPC.getTypeByName(e.name))return true;
  }
 }catch(e){}
 return false;
}
function fallback(c,e){
 if(c.api){try{invoke(c.api,'pause');}catch(_){}try{invoke(c.api,'release');}catch(_){}c.api=null;}
 failed.add(c.entry.path);c.fallback=true;setMusic(c.entry,Terraria.ID.MusicID[c.entry.fallback]);
 if(!warned){warned=true;tl.log('[BossMusic] Custom audio unavailable; using Terraria music: '+e);}
}
// Called after UI updates, including while the game is paused or in the menu.
export function updateBossMusic(){
 try{
  const local=Main.LocalPlayer;
  if(Main.gameMenu||Main.netMode!==0||!local||!local.active||local.dead||isFnfDuelActive()){stopBossMusic();return;}
  const found=findBoss();if(!found){stopBossMusic();return;}
  if(current&&(current.id!==found.n.whoAmI||current.entry!==found.entry))stopBossMusic();
  const paused=!!Main.gamePaused||!!Main.gameInactive;
  if(!current){
   if(paused)return;
   const c={id:found.n.whoAmI,entry:found.entry,api:null,fallback:false,paused:false,volume:-1};current=c;
   if(!muteHookInstalled||failed.has(c.entry.path)){fallback(c,!muteHookInstalled?'music isolation unavailable':'previous playback failure');return;}
   try{c.api=playerFor(c.entry.path);const v=volume();invoke(c.api,'setVolume',[[v,'float'],[v,'float']]);c.volume=v;invoke(c.api,'start');}
   catch(e){fallback(c,e);}return;
  }
  if(current.fallback)return;
  try{
   if(paused&&!current.paused){invoke(current.api,'pause');current.paused=true;}
   else if(!paused&&current.paused){invoke(current.api,'start');current.paused=false;}
   const v=volume();if(Math.abs(v-current.volume)>.001){invoke(current.api,'setVolume',[[v,'float'],[v,'float']]);current.volume=v;}
  }catch(e){fallback(current,e);}
 }catch(e){stopBossMusic();if(!warned){warned=true;tl.log('[BossMusic] update failed: '+e);}}
}
export function InitBossMusic(){
 if(installed)return;
 try{
  Main['void UpdateAudio()'].hook((original,...args)=>{
   if(!muteVanillaMusic())return original(...args);
   const saved=Main.musicVolume;
   try{Main.musicVolume=0;return original(...args);}finally{Main.musicVolume=saved;}
  });muteHookInstalled=true;
 }catch(e){tl.log('[BossMusic] music isolation unavailable: '+e);}
 try{Main['void UpdateUIStates(GameTime gameTime)'].hook((original,...args)=>{const result=original(...args);updateBossMusic();return result;});installed=true;}
 catch(e){tl.log('[BossMusic] update hook unavailable: '+e);}
}
export class BossMusicSystem extends ModSystem {
 PreSaveAndQuit(){stopBossMusic();}
 OnWorldUnload(){stopBossMusic();}
}
