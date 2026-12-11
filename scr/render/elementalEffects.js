import { slowFactor } from "../systems/statusEffects.js";
// Lightweight procedural placeholders. Art can be replaced here without changing combat.
function ellipse(ctx,x,y,rx,ry,color) {
  ctx.strokeStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.stroke();
}
function flame(ctx,x,y,r,phase) {
  ctx.fillStyle="#ff702d";
  ctx.beginPath();ctx.moveTo(x-r,y);ctx.quadraticCurveTo(x-r*1.4,y-r,x+r*.25,y-r*(2.2+phase));ctx.quadraticCurveTo(x+r*.1,y-r*.7,x+r,y-r);ctx.quadraticCurveTo(x+r*1.5,y-r*.3,x+r,y);ctx.closePath();ctx.fill();
  ctx.fillStyle="#ffe1a0";ctx.beginPath();ctx.moveTo(x-r*.45,y);ctx.lineTo(x+r*.2,y-r*1.1);ctx.lineTo(x+r*.6,y);ctx.closePath();ctx.fill();
}
export function drawFireWalls(ctx,walls=[],time=0) {
  if(!walls.length)return;
  // All active walls share the same strip. Draw it once to avoid excess alpha.
  const wall=walls.reduce((a,b)=>a.remaining>b.remaining?a:b);
  ctx.save();
  const width=ctx.canvas.width, y=wall.y, half=wall.half;
  ctx.globalAlpha=Math.min(1,wall.remaining*5);
  ctx.fillStyle="#d54a252e";ctx.fillRect(0,y-half,width,half*2);
  ctx.strokeStyle="#ffb04b";ctx.lineWidth=1;ctx.strokeRect(.5,y-half,width-1,half*2);
  for(let x=7,i=0;x<width;x+=17,i++) flame(ctx,x,y+half*.65,7,Math.sin(time*9+i*1.7)*.65);
  ctx.restore();
}
function statusMark(ctx,x,y,kind) {
  ctx.fillStyle="#172029";ctx.fillRect(x-5,y-5,10,10);
  ctx.strokeStyle=kind==="burn"?"#ff9b4a":kind==="rewind"?"#c399ff":"#9eeeff";
  ctx.lineWidth=1.3;ctx.beginPath();
  if(kind==="frozen") {
    ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);
    ctx.moveTo(x-2.5,y-2.5);ctx.lineTo(x+2.5,y+2.5);ctx.moveTo(x+2.5,y-2.5);ctx.lineTo(x-2.5,y+2.5);
  } else if(kind==="slow") {
    ctx.moveTo(x-3,y-2);ctx.lineTo(x,y+1);ctx.lineTo(x+3,y-2);
    ctx.moveTo(x-3,y+1);ctx.lineTo(x,y+4);ctx.lineTo(x+3,y+1);
  } else if(kind==="rewind") {
    ctx.arc(x,y,3,0,Math.PI*1.8);ctx.moveTo(x-3,y-1);ctx.lineTo(x-3,y-4);ctx.lineTo(x,y-4);
  } else {
    ctx.moveTo(x,y-4);ctx.lineTo(x+3,y+1);ctx.lineTo(x,y+4);ctx.lineTo(x-3,y+1);ctx.closePath();
  }
  ctx.stroke();
}
export function drawZombieStatus(ctx,z,size=40) {
  const s=z.status, slow=slowFactor(z)<.9999, frozen=s?.frozen>0, burn=s?.burn, rewind=s?.rewindFx;
  if(!slow&&!frozen&&!burn&&!rewind&&!(s?.rewindImmunity>0)&&!s?.bossRewound&&!(s?.thawFx>0))return;
  const r=size*.43,x=z.x,y=z.y;
  ctx.save();ctx.lineWidth=1.5;
  if(slow&&!frozen) {
    ellipse(ctx,x,y+r*.85,r,r*.26,"#74dff4");
    ctx.strokeStyle="#b4efff";ctx.beginPath();ctx.moveTo(x-r,y-r*.2);ctx.lineTo(x-r*1.35,y-r*.2);ctx.moveTo(x-r,y+r*.15);ctx.lineTo(x-r*1.5,y+r*.15);ctx.stroke();
  }
  if(frozen) {
    ctx.fillStyle="#81e8ff48";ctx.strokeStyle="#c6f8ff";ctx.beginPath();
    ctx.moveTo(x-r,y-r*.6);ctx.lineTo(x-r*.5,y-r*1.1);ctx.lineTo(x+r*.65,y-r);ctx.lineTo(x+r,y-r*.15);ctx.lineTo(x+r*.65,y+r);ctx.lineTo(x-r*.7,y+r);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle="#e0faff";ctx.beginPath();ctx.moveTo(x-r*.5,y-r*1.1);ctx.lineTo(x,y);ctx.lineTo(x+r,y-r*.15);ctx.moveTo(x,y);ctx.lineTo(x-r*.7,y+r);ctx.stroke();
  }
  if(s?.thawFx>0) {
    const t=1-s.thawFx/.35;
    ctx.globalAlpha=1-t;ctx.fillStyle="#d4f9ff";
    for(let i=0;i<6;i++){const a=i*Math.PI/3,px=x+Math.cos(a)*r*(.7+t),py=y+Math.sin(a)*r*(.7+t);ctx.fillRect(px-2,py-2,4,4);}
    ctx.globalAlpha=1;
  }
  if(burn) { flame(ctx,x+r*.78,y+r*.65,4,.3);flame(ctx,x-r*.78,y+r*.8,4,-.2); }
  if(rewind) {
    ctx.globalAlpha=Math.max(0,rewind.remaining/rewind.duration);
    ellipse(ctx,rewind.x,rewind.y,r,r,"#c399ff");
    ctx.strokeStyle="#d9b8ff";ctx.beginPath();ctx.moveTo(rewind.x,rewind.y);ctx.lineTo(x,y);ctx.stroke();
    ellipse(ctx,x,Math.max(0,y),r,r,"#d9b8ff");ctx.globalAlpha=1;
  }
  const marks=[...(slow?["slow"]:[]),...(frozen?["frozen"]:[]),...(burn?["burn"]:[]),...(s?.rewindImmunity>0||s?.bossRewound?["rewind"]:[])];
  marks.forEach((kind,i)=>statusMark(ctx,x+(i-(marks.length-1)/2)*12,y-size*.50-(z.moveType==="air"?11:7)-9,kind));
  ctx.restore();
}

