import { Terraria, Modules } from './../../../../TL/ModImports.js';
import { StickState } from './../../../Sticks/StickProjectile.js';
import { KitStick, sound } from './../../../Sticks/StickKit.js';
import { smooth, seg } from './../../../Sticks/StickMoves.js';
import { monkeyMode, monkeySize, triggerMonkeySize } from './../../../MonkeyKing/MonkeyMode.js';
import { commandMonkeyHeavy, recallMonkeyClones, recordMonkeyLightPose } from './../../../MonkeyKing/MonkeyClones.js';
import { castMonkeyElement } from './../../../MonkeyKing/MonkeyElements.js';
const { Main }=Terraria, { Rand }=Modules, { SoundID }=Terraria.ID;
// A distinct martial-arts staff: broad arcs and an overhead strike, not Goku's extend thrust.
export class MonkeyKingStaffProjectile extends KitStick {
 constructor(){super();this.Texture='Projectiles/Stick/'+this.constructor.name;}
 TapDPS=220; BaseKnockback=7; SizeScale=1.15; Bend=0; WideBend=0;
 StabTime=12;SwingTime=17;WideTime=29;HeavyTime=34;
 StabRecovery=6;SwingRecovery=7;WideRecovery=13;HeavyRecovery=18;
 WideDPSMult=1.2;HeavyDPSMult=1.5;WideArc=3.8;HeavyArc=4.4;
 WideScale=1.08;HeavyScale=1.12; SpinSpeed=.34;Colors=[[210,150,45],[255,210,95],[150,35,30]];
 sizeMult(proj){return proj.owner===Main.myPlayer?monkeySize():1;}
 timeMult(proj){const n=proj.owner===Main.myPlayer?monkeySize():1;return n>=2?1.45:n>1?1.2:n<1?.82:1;}
 attackPose(proj,player,state,t,aim,dir){
  if(state!==StickState.HeavySwing)return null;
  const arc=smooth(seg(t,.2,.76));return {a:aim-dir*1.65+dir*3.3*arc,d:-6+Math.sin(Math.PI*t)*8,s:1};
 }
 OnMoveStart(proj,player,state){
  if(state===StickState.HeavySwing||state===StickState.WideSwing)triggerMonkeySize(player,state===StickState.HeavySwing);
  if(state===StickState.WideSwing && monkeyMode()===0)recallMonkeyClones(player);
  if(state===StickState.HeavySwing){const target=this.targetOf(proj,player,900).npc;if(target)commandMonkeyHeavy(player,target,proj.damage);}
  const c=player.Center;if(state===StickState.HeavySwing||state===StickState.WideSwing)sound(SoundID.Item1,c.X,c.Y,.8,-.22,0);
 }
 OnAttackTick(proj,player,state,t,prev){
  if(state===StickState.Stab||state===StickState.Swing)recordMonkeyLightPose(player,t,proj.rotation);
  if((state===StickState.WideSwing||state===StickState.HeavySwing)&&Rand.Next(0,3)===0){const p=this.tipPos(proj,.5);this.dustAt(p.X,p.Y,159,0,-1,.9);this.light(p.X,p.Y,.45,.25,.05);}
 }
 Signature(proj,player,state,t,prev){if(state===StickState.WideSwing&&this.crossed(prev,t,.48)&&this.once(proj,'monkey-element'))castMonkeyElement(this,proj,player,state);}
}
