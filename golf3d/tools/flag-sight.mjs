#!/usr/bin/env node
/* Does the flag show from the tee? For each hole of the courses named, a line
   of sight from the tee's camera to ten points up the flagstick, and what stops
   the ones that are stopped (a rock, a tree, the ground):

     node golf3d/tools/flag-sight.mjs alpine whinstone

   Added after the owner asked "Is the flag inside the rock?" of a boulder that
   stood on the line (High Pasture). A bend whose wood hides the flag is meant
   to; a straight hole at 0/10 is not. An estimate: trees are taken as 1.4 wide,
   and a flag that only just shows needs looking at in the game. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const js = join(dirname(fileURLToPath(import.meta.url)), '..', 'js') + '/';
const ctx={console,atob,performance:{now:()=>Date.now()}};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};',ctx);
for(const f of ['config.js','physics.js','courses.js','portals.js']) vm.runInContext(readFileSync(js+f,'utf8'),ctx,{filename:f});
const G3=ctx.G3,P=G3.physics,H=1.4;
for(const id of process.argv.slice(2)){const c=G3.COURSES.find(c=>c.id===id)||(G3.courseById&&G3.courseById(id));if(!c){console.log('no',id);continue;}
c.holes.forEach((h,k)=>{const t=h.tee,u=h.cup,ty=P.surfaceTop(h,t.x,t.z).y,uy=P.surfaceTop(h,u.x+0.4,u.z).y,D=Math.hypot(u.x-t.x,u.z-t.z),dx=(u.x-t.x)/D,dz=(u.z-t.z)/D;
 const E=[t.x-dx*3.9,ty+1.15,t.z-dz*3.9];let seen=0,N=10;const why={};
 for(let i=1;i<=N;i++){const T=[u.x,uy+H*i/N,u.z];let blk=null;for(let s=2;s<D+3.5&&!blk;s+=0.15){const f=s/(D+3.9),x=E[0]+(T[0]-E[0])*f,y=E[1]+(T[1]-E[1])*f,z=E[2]+(T[2]-E[2])*f;const g=s>5&&P.surfaceTop(h,x,z);if(g&&g.y>y+0.02){blk='ground z'+z.toFixed(0);break;}
   for(const w of h.walls){if(w.sails)continue;let b=w.base||0;if(w.seat&&w.base===undefined){b=P.surfaceTop(h,w.x+w.w/2,w.z+w.d/2);b=b?b.y-w.seat:0;}let r=0,top=b+w.h;const tree=w.kind==='tree';if(tree)top=b+(w.crown?w.crown+3:6);if(y>top||y<b)continue;const B={cx:w.x+w.w/2,cz:w.z+w.d/2,hw:w.w/2,hd:w.d/2,yaw:w.yaw||0};if(P.circleBox(x,z,tree?0.7:0.05,B)){blk=(w.kind||'rail')+' @'+B.cx.toFixed(0)+','+B.cz.toFixed(0);break;}}}
  if(blk)why[blk]=(why[blk]||0)+1;else seen++;}
 console.log(id,k+1,h.name,'shows',seen+'/'+N,D.toFixed(0),seen<N?JSON.stringify(why):'');});}
