/* Animation authoring source: this rig is sampled by the backend asset baker. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./character-skins.js'));
  else root.YogaSkeletalClips = factory(root.YogaCharacterSkins);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (skins) {
  'use strict';

  const durationMs = {mountain:5300,tree:6200,star:4800,butterfly:5700,garland:5900,savasana:7200,
    chair:5500,'warrior-ii':6000,'upward-salute':5400,'side-bend':5800,'tree-toes':6000,guide:4100};
  const motions = [
    ['mountain','山式','Mountain Pose','Stand tall and bring your palms together.','Stand tall.','脚掌踩稳，双手在胸前合十。','站姿'],
    ['tree','树式','Tree Pose','Balance on one foot. Rest your other foot on your calf.','Grow like a tree.','重心移到支撑脚，另一只脚轻贴小腿内侧，膝盖向外，手臂慢慢打开。','平衡'],
    ['star','星星式','Star Pose','Stand wide and open your arms like a star.','Open your arms.','双脚分开，手臂向两侧伸开，指尖向远处延伸。','站姿'],
    ['butterfly','蝴蝶式','Butterfly Pose','Sit tall, touch the soles of your feet together and let your knees open.','Open your knees.','坐稳，双脚掌相对，膝盖向两侧自然打开，双手轻握脚踝。','坐姿'],
    ['garland','花环式','Garland Pose (Malasana)','Turn your toes out a little and slowly bend your knees.','Lower into a squat.','两脚稍宽，脚尖微向外，膝盖顺着脚尖方向缓缓弯曲，双手合十。','下蹲'],
    ['savasana','仰卧放松式','Savasana','Lie on your back and let your arms and legs rest.','Rest and breathe.','仰卧，手臂与身体留出空隙，双脚自然向外，轻轻呼吸。','仰卧'],
    ['chair','椅子式','Chair Pose','Bend your knees and send your hips back as if sitting on a chair.','Sit back.','从侧面示范屈髋屈膝，臀部向后，双脚踩稳，双臂斜向上。','下蹲'],
    ['warrior-ii','战士二式','Warrior II','Take a wide stance, bend your front knee and reach both arms out.','Reach both ways.','前脚朝侧面，前膝对齐脚踝，后腿伸展，双臂平展。','站姿'],
    ['upward-salute','向上致敬式','Upward Salute','Stand tall and lift both arms overhead.','Reach up.','双脚踩稳，双臂从身体两侧向上画弧，肩膀放松。','站姿'],
    ['side-bend','侧弯式','Side Bend','Reach one arm up and lean gently to the side.','Reach to the side.','两脚踩稳，一侧手臂上举，再随躯干轻柔侧弯。','站姿'],
    ['tree-toes','树式・脚尖点地',null,'Keep your toes on the floor and let your knee turn out.','Touch your toes down.','支撑脚踩稳，另一侧脚跟轻贴脚踝，脚尖留在地面。','平衡'],
    ['guide','招手引导',null,'Wave hello.','Hello!','站稳后抬起一只手，向孩子们招手。','引导']
  ].map(([id,name,pose,instruction,short,teacher,category])=>Object.freeze({id,name,pose,english:pose || (id==='guide'?'Wave':'Supported Tree'),instruction,short,teacher,category,durationMs:durationMs[id]}));

  const RAD = Math.PI/180;
  const floorY = 201;
  const add = (a,b)=>[a[0]+b[0],a[1]+b[1]];
  const lerp = (a,b,t)=>a+(b-a)*t;
  const between = (a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)];
  const clamp = x=>Math.max(0,Math.min(1,x));
  const poseTime = progress => Math.min(.52, clamp(Number(progress) || 0));
  const smooth = x=>{ const t=clamp(x); return t*t*t*(t*(t*6-15)+10); };
  const rotate = ([x,y],angle)=>[Math.cos(angle*RAD)*x-Math.sin(angle*RAD)*y,Math.sin(angle*RAD)*x+Math.cos(angle*RAD)*y];
  const polar = (length,angle)=>[length*Math.sin(angle*RAD),length*Math.cos(angle*RAD)];
  const rounded = n=>+n.toFixed(2);
  const pair = point=>point.map(rounded).join(' ');
  // The curves describe preparation, arrival, a sustained breath and release.
  // A pose can hold its weight-bearing geometry while its chest and hands settle.
  const envelope=(t,start,arrival,release,finish)=>
    smooth((t-start)/(arrival-start))*(1-smooth((t-release)/(finish-release)));
  const manner={
    Poppy:{tempo:.018,breath:1.10,reach:1.0,lead:-1},
    Edi:{tempo:-.008,breath:.90,reach:.76,lead:1},
    Rolly:{tempo:.035,breath:.98,reach:1.20,lead:1},
    Milo:{tempo:-.028,breath:1.12,reach:.71,lead:-1},
    Ace:{tempo:.008,breath:.94,reach:1.18,lead:-1}
  };
  function beats(s,progress) {
    const m=manner[s.id];
    const t=progress + m.tempo*Math.sin(Math.PI*progress)**2;
    const arc=(a,b,c,d)=>envelope(t,a,b,c,d);
    // One unhurried inhale and a longer exhale. The second lift starts the
    // return before the shoulders and wrists have quite finished their arc.
    const breath=m.breath*(arc(.01,.395,.40,.76) + .48*arc(.67,.845,.85,1));
    return {t,arc,m,breath,prepare:arc(0,.10,.12,.26),settle:arc(.27,.43,.44,.62),
      follow:arc(.73,.84,.85,.995)};
  }
  const torsoPoint=(body,point)=>add(body.root,rotate([point[0]*body.scaleX,point[1]*body.scaleY],body.angle));
  const byId = new Map(motions.map(m=>[m.id,m]));

  // Analytic two-link IK. The bend sign is part of the rig, so the knee or
  // elbow cannot suddenly flip sides during interpolation near full extension.
  function bind(a,target,[upper,lower],bend) {
    const dx=target[0]-a[0],dy=target[1]-a[1];
    const requested=Math.hypot(dx,dy);
    const d=Math.min(upper+lower,Math.max(Math.abs(upper-lower)+0.00001,requested));
    const ux=requested?dx/requested:0, uy=requested?dy/requested:1;
    const along=(upper*upper-lower*lower+d*d)/(2*d);
    const normal=bend*Math.sqrt(Math.max(0,upper*upper-along*along));
    return {a,b:[a[0]+ux*along-uy*normal,a[1]+uy*along+ux*normal],c:[a[0]+d*ux,a[1]+d*uy]};
  }
  function fk(a,[upper,lower],u,l) {
    const b=add(a,polar(upper,u));
    return {a,b,c:add(b,polar(lower,l))};
  }
  // Toe contact travels along the rounded sole while the free heel lifts.
  function toeDrop(s,angle) {
    const sine=Math.sin(angle*RAD),cosine=Math.cos(angle*RAD);
    const toe=s.footToeX,depth=s.footDepth;
    if(s.id==='Ace') {
      const radiusX=.73*toe,radiusY=.56*depth;
      return (toe-radiusX)*sine+(depth-radiusY)*cosine+Math.hypot(radiusX*sine,radiusY*cosine);
    }
    const at=1.1*depth*cosine/(.82*toe*sine+1.1*depth*cosine);
    return toe*(1-.41*at*at)*sine+depth*(.45+1.1*at-.55*at*at)*cosine;
  }
  function standing(s,id,beat) {
    const {arc,m,breath,prepare,settle,follow}=beat;
    const w=arc(.11,.42,.71,.975), tree=id==='tree'||id==='tree-toes';
    const L=s.legLengths[0]+s.legLengths[1],feet=s.hips.map(h=>[120+h[0],floorY-s.footDepth]);
    let x=120,angle=0,sink=0;
    const scaleY=1+.018*breath-.017*prepare+.006*follow, scaleX=1-.011*breath+.012*prepare;
    const weights=[true,true];
    if(id==='star' || id==='garland') {
      const spread=L*(id==='star'?.50:.34);
      feet[0][0]-=spread; feet[1][0]+=spread;
      if(id==='garland') sink=(.56*arc(.19,.50,.70,.94)+.03*settle)*L;
    }
    if(id==='mountain'||id==='upward-salute'||id==='star') {
      // Soften the knees first, then grow through the spine into the reach.
      sink=L*(.055*prepare+.028*follow);
      angle=m.lead*(1.65*prepare-.9*settle+.6*follow);
    }
    if(id==='guide') { x-=.11*L*arc(.05,.32,.74,.95); angle=2.6*prepare-3.7*w+1.4*follow; }
    if(id==='side-bend') angle=2.2*prepare-19*arc(.20,.49,.65,.87)-1.6*breath*w;
    if(id==='chair') {
      const hinge=arc(.04,.33,.74,.96),sit=arc(.13,.48,.70,.92);
      x+=.36*L*hinge; angle=-17*hinge-1.5*breath; sink=(.30*sit+.024*settle)*L;
    }
    if(id==='warrior-ii') {
      // End position is built from a vertical front shin and a straight back
      // leg. The entry keeps both feet planted and shifts the pelvis sideways.
      const [thigh,shin]=s.legLengths;
      const backReach=Math.sqrt(L*L-shin*shin);
      const left=s.hips[0][0]-thigh,right=s.hips[1][0]+backReach;
      const center=(left+right)/2;
      feet[0][0]=120+left-center; feet[1][0]=120+right-center;
      x+=.055*L*prepare-center*arc(.12,.43,.69,.94);
    }
    if(tree) {
      const shift=arc(.015,.23,.81,.985);
      x-=s.hips[1][0]*.82*shift;
      angle=2.7*shift-1.3*settle+.85*follow;
      weights[1]=false;
    }
    // A planted ankle must be reachable even after rotating / translating
    // the root. Pin both feet in world space and solve for pelvis height.
    // The pelvis and ribcage articulate independently in a lateral bend.
    const localHips=s.hips.map(h=>id==='side-bend' ? h :
      rotate([h[0]*scaleX,h[1]*scaleY],angle));
    const reachableY=feet.map((f,i)=>{
      const dx=f[0]-x-localHips[i][0];
      return f[1]-localHips[i][1]-Math.sqrt(Math.max(0,L*L-dx*dx));
    });
    let y=Math.max(...reachableY.filter((_,i)=>weights[i]))+sink;
    if(id==='warrior-ii') y+=.45*Math.sin(Math.PI*w);
    if(tree) {
      const lift=arc(.145,.44,.69,.89),support=feet[0];
      const full=id==='tree';
      if(full) {
        const ankle=[support[0]+s.legWidth*.95,support[1]-.44*L];
        feet[1]=between(feet[1],ankle,lift);
      } else {
        // Roll through the toe, keeping the toe contact on the floor as the
        // free heel rises. The supporting leg carries the weight throughout.
        const toe=[s.footToeX??s.legWidth*1.8,s.footDepth];
        const pivot=[feet[1][0]+toe[0],floorY];
        const rolled=rotate(toe,50*lift);
        feet[1]=[pivot[0]-rolled[0],floorY-toeDrop(s,50*lift)];
        const dx=feet[1][0]-x-localHips[1][0];
        const toeReach=feet[1][1]-localHips[1][1]-Math.sqrt(Math.max(0,L*L-dx*dx));
        y=Math.max(y,toeReach);
      }
    }
    if(id==='butterfly') {
      // Start seated with the knees bent, then draw the feet inward. The
      // thighs fan outward as the soles meet. The seat stays on the mat.
      const opening=arc(.10,.415,.78,.99);
      y=floorY-s.footDepth-.25*L; x=120;
      angle=-m.lead*(1.8*prepare-.9*breath*w);
      for(let i=0;i<2;i++){
        const side=i===0?-1:1;
        const ankleX=lerp(Math.abs(s.hips[i][0])+.38*L,s.legWidth*.72,opening);
        feet[i]=[120+side*ankleX,floorY-s.footDepth];
      }
    }
    return {root:[x,y],angle,scaleX,scaleY,feet,tree,w,beat};
  }

  function arms(s,id,body,legs) {
    const L=s.armLengths[0]+s.armLengths[1];
    const bodyPoint=local=>torsoPoint(body,local);
    const {t,arc,m,breath,prepare,settle,follow}=body.beat;
    return s.shoulders.map((socket,i)=>{
      const side=i===0?-1:1;
      // The outer arm usually arrives first, and the wrist catches up to its
      // elbow. Mild offsets are limited to transitions; palm contact realigns.
      const offset=side*m.lead*.016;
      const armBeat=(a,b,c,d)=>envelope(t,a+offset,b+offset,c+offset,Math.min(1,d+offset));
      const a=bodyPoint(socket);
      const restAngles=[side*(13-5*prepare)-body.angle,side*(9+7*prepare)-body.angle];
      const natural=fk(a,s.armLengths,...restAngles);
      let joint=natural,tip,prayer=0;
      // Relative angles keep even a wide arc supple as the elbow unfolds and
      // folds. Peaks happen at different times on entry and on release.
      function reach(u,l,start=.11,arrival=.40,release=.70,finish=.94) {
        const shoulder=armBeat(start,arrival,release,finish);
        const elbow=armBeat(start+.035,arrival+.05,release+.03,Math.min(.98,finish+.04));
        return fk(a,s.armLengths,lerp(restAngles[0],u,shoulder),lerp(restAngles[1],l,elbow));
      }
      let wrist=side*m.reach*(6*prepare-4*settle+7*follow);
      if(id==='mountain'||id==='garland') {
        const contactWeight=armBeat(.055,.33,.77,.95);
        const contact=bodyPoint([side*(s.armWidth*.52),socket[1]+L*(.18-.033*breath)]);
        const target=between(natural.c,contact,contactWeight);
        // Scoop outward on the way up; let the hands separate softly on exit.
        target[0]+=side*L*(.15*m.reach)*Math.sin(Math.PI*contactWeight);
        target[1]-=L*.12*Math.sin(Math.PI*contactWeight);
        joint=bind(a,target,s.armLengths,-side);
        prayer=smooth((contactWeight-.40)/.39);
        tip=side*lerp(12,179,contactWeight);
      } else if(id==='tree'||id==='tree-toes') {
        joint=reach(side*(119+3.1*breath),side*(142+4*breath),.12,.43,.68,.95);
      } else if(id==='star'||id==='warrior-ii') {
        const star=id==='star';
        const lift=star?5:2.7;
        joint=reach(side*(89+lift*breath),side*(91+lift*breath),star?.09:.17,star?.36:.41,.71,.95);
      } else if(id==='upward-salute') {
        joint=reach(side*(155+4*breath),side*(166+3.7*breath),.10,.40,.69,.95);
      } else if(id==='side-bend') {
        joint=i===1?reach(-body.angle+164,-body.angle+188,.055,.285,.78,.956)
          :reach(-11+2*breath,4,.17,.42,.65,.92);
      } else if(id==='chair') {
        // Facing left: reach forward in opposition to the hips travelling back.
        joint=reach(-102-2*breath,-112-4*breath,.13,.41,.70,.95);
      } else if(id==='butterfly') {
        const gather=armBeat(.105,.43,.73,.96);
        // Start with hands on the outer knees; follow the legs with the
        // wrists and let the fingers drape over the ankles at the finish.
        const knee=legs[i].b, ankle=legs[i].c;
        const wristTarget=between([knee[0],knee[1]-s.armWidth], [ankle[0]+side*s.armWidth*.65,ankle[1]-s.armWidth],gather);
        wristTarget[1]-=L*.075*Math.sin(Math.PI*gather);
        joint=bind(a,wristTarget,s.armLengths,-side);
      } else if(id==='guide' && i===1) {
        const gesture=arc(.26,.37,.61,.75);
        const wave=gesture*Math.sin(2*Math.PI*(t-.29)*4.4);
        joint=reach(58+wave*3,146+wave*14*m.reach,.07,.29,.72,.92);
        wrist+=wave*16;
      } else if(id==='guide') {
        joint=reach(-20-2*breath,-15,.20,.39,.72,.96);
      } else if(id==='savasana') {
        joint=fk(a,s.armLengths,side*(16+breath*2.4)-body.angle,side*(19+breath*3.1)-body.angle);
        wrist=side*2.4*breath;
      }
      const forearm=-Math.atan2(joint.c[0]-joint.b[0],joint.c[1]-joint.b[1])/RAD;
      return {...joint,tip:tip ?? forearm+wrist,prayer};
    });
  }
  function sample(characterId,id,progress) {
    if(!byId.has(id)) throw new RangeError('Unknown yoga motion: '+id);
    const view=id==='chair'?'side':'front';
    const s=skins.getSkin(characterId,view);
    const t=poseTime(progress);
    const beat=beats(s,t);
    const body=standing(s,id,beat);
    const world=point=>torsoPoint(body,point);
    let legs;
    if(id==='savasana') {
      const L=s.legLengths[0]+s.legLengths[1];
      // The pelvis rests on the floor; breathing expands the ribcage towards
      // the head, with only a small outward release of the feet.
      body.angle=-82;
      body.root=[120+.49*(s.bodyHeight-L),143];
      body.scaleX=1+.030*beat.breath;
      body.scaleY=1+.022*beat.breath;
      legs=s.hips.map((h,i)=>{
        const side=i===0?-1:1;
        return fk(world(h),s.legLengths,side*(10+beat.breath*.7)-body.angle,side*(13+beat.breath)-body.angle);
      });
    } else {
      legs=body.feet.map((foot,i)=>{
        const bend=(id==='chair'||i===0)?1:-1;
        const a=id==='side-bend'?add(body.root,s.hips[i]):world(s.hips[i]);
        // The close-set hip sockets in a butterfly seat can be directly beside
        // the ankle. The lateral knees stay on either side of the body.
        return bind(a,foot,s.legLengths,bend);
      });
    }
    const poseArms=arms(s,id,body,legs);
    legs.forEach((leg,i)=>{
      leg.flip=id==='chair'?1:(i===0?1:-1);
      leg.angle=id==='savasana'?body.angle:0;
      if(i===1&&id==='tree') { leg.flip=1; leg.angle=-16*beat.arc(.145,.44,.69,.89); }
      if(i===1&&id==='tree-toes') leg.angle=50*beat.arc(.145,.44,.69,.89);
      if(id==='butterfly') { leg.flip=i===0?-1:1;leg.angle=(i===0?-64:64)*beat.arc(.10,.415,.78,.99); }
    });
    return {skin:s,view,root:body.root,angle:body.angle,scaleX:body.scaleX,scaleY:body.scaleY,arms:poseArms,legs};
  }

  function limb(s,joint,i,isArm,shoulder=null) {
    const {a,b,c}=joint, width=isArm?s.armWidth:s.legWidth;
    const outline=s.outline;
    const points=[a,between(a,b,.88),b,between(b,c,.12),c].map(pair);
    const path='M'+points[0]+' L'+points[1]+' Q'+points[2]+' '+points[3]+' L'+points[4];
    const brush=(ink,width,d=path)=>'<path d="'+d+'" fill="none" stroke="'+ink+'" stroke-width="'+rounded(width)+'"/>';
    const rotateTip=isArm?joint.tip:joint.angle,flip=isArm?(i===0?1:-1):joint.flip;
    let shape=isArm?s.hand:s.foot;
    if(isArm&&joint.prayer>0&&s.prayerHand) {
      shape=joint.prayer===1?s.prayerHand:
        '<g opacity="'+rounded(1-joint.prayer)+'">'+s.hand+'</g><g opacity="'+rounded(joint.prayer)+'">'+s.prayerHand+'</g>';
    }
    const tip='<g transform="translate('+pair(c)+') rotate('+rounded(rotateTip)+') scale('+flip+' 1)">'+shape+'</g>';
    let ink=brush(s.ink,width);
    if(shoulder) {
      // The torso occludes the proximal arm outline. Bring the nearer elbow and
      // wrist back across its surface, with two independent tapered ink edges.
      const length=s.armLengths[0], normal=[(a[1]-b[1])/length,(b[0]-a[0])/length];
      const edge=(t,offset)=>pair(add(between(a,b,t),[normal[0]*offset,normal[1]*offset]));
      const radius=width/2, inside=radius-outline;
      const distal='M'+pair(between(a,b,.80))+' L'+points[1]+' Q'+points[2]+' '+points[3]+' L'+points[4];
      const rails=[-1,1].map((side,index)=>{
        const weight=shoulder.edgeWeights[index];
        if(weight<.001) return '';
        const foldStart=side===(i===0?-1:1)?.18:.57;
        const start=lerp(.74,foldStart,weight),outer=inside+weight*outline;
        return 'M'+edge(start,side*inside)+' Q'+edge(lerp(start,.78,.42),side*outer)+' '+edge(.78,side*outer)+
          ' L'+edge(.83,side*outer)+' L'+edge(.83,side*(inside-.5))+' Z';
      }).join(' ');
      ink=(rails.trim()?'<path d="'+rails+'" fill="'+s.ink+'"/>':'')+brush(s.ink,width,distal);
    }
    return '<g stroke-linecap="butt" stroke-linejoin="round">'+ink+tip+brush(s.fill,width-2*outline)+'</g>';
  }

  // Round the two places where the upper arm emerges from the moving torso.
  // Each side can exit at a different height (especially Edi's hourglass
  // waist and Ace's star points). If the elbow stays inside, it has no join.
  function shoulderJoins(s,arm,contour) {
    const length=s.armLengths[0];
    const dir=[(arm.b[0]-arm.a[0])/length,(arm.b[1]-arm.a[1])/length];
    const normal=[-dir[1],dir[0]];
    const move=(p,v,d)=>[p[0]+v[0]*d,p[1]+v[1]*d];
    const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
    const count=contour.length;
    const edgeWeights=[1,1];
    const markup=[-1,1].map((side,rail)=>{
      const start=move(arm.a,normal,side*(s.armWidth-s.outline)/2);
      let hit,edgeIndex,nearest=length*.86;
      for(let k=0;k<count;k++) {
        const p=contour[k],q=contour[(k+1)%count],edge=[q[0]-p[0],q[1]-p[1]];
        const den=cross(dir,edge);
        if(den<=1e-6) continue; // Only follow an inside-to-outside crossing.
        const rel=[p[0]-start[0],p[1]-start[1]],u=cross(rel,dir)/den;
        if(u<0||u>=1) continue;
        const d=cross(rel,edge)/den;
        if(d<0||d>=nearest) continue;
        nearest=d; edgeIndex=k; hit=move(start,dir,d);
      }
      if(!hit) return '';
      edgeWeights[rail]=smooth((nearest/length-.5)/.36);
      // Follow the actual contour around corners rather than extrapolating a
      // tangent off the skin. Fade the blend to zero as it reaches the elbow.
      const reach=Math.min(s.armWidth*.80,length*.86-nearest);
      if(reach<s.outline*.30) return '';
      let bodyEnd=hit,remaining=reach,bodyInward;
      let index=side>0?(edgeIndex+1)%count:edgeIndex;
      while(remaining>0) {
        const next=contour[index],distance=Math.hypot(next[0]-bodyEnd[0],next[1]-bodyEnd[1]);
        if(distance>remaining) {
          bodyInward=[side*(bodyEnd[1]-next[1])/distance,side*(next[0]-bodyEnd[0])/distance];
          bodyEnd=between(bodyEnd,next,remaining/distance);break;
        }
        remaining-=distance; bodyEnd=next; index=(index+side+count)%count;
      }
      const armEnd=move(hit,dir,reach),inside=move(hit,normal,-side*s.outline*1.7);
      const curve='M'+pair(bodyEnd)+' Q'+pair(hit)+' '+pair(armEnd);
      const fill=curve+' L'+pair(move(armEnd,normal,-side*s.outline))+' L'+pair(move(inside,dir,-s.armWidth))+
        ' L'+pair(move(bodyEnd,bodyInward||normal,s.outline*1.5))+' Z';
      return '<path d="'+fill+'" fill="'+s.fill+'"/><path d="'+curve+'" fill="none" stroke="'+s.ink+'" stroke-width="'+rounded(s.outline)+'" stroke-linecap="round"/>';
    }).join('');
    return {markup,edgeWeights};
  }

  function renderFrame(characterId,id,progress) {
    const {skin:s,view,root,angle,scaleX,scaleY,arms,legs}=sample(characterId,id,progress);
    const artwork = s.bodyAt ? s.bodyAt(id,poseTime(progress)) : id==='savasana' ? s.restingBody : s.body;
    const body='<g transform="translate('+pair(root)+') rotate('+rounded(angle)+') scale('+scaleX.toFixed(4)+' '+scaleY.toFixed(4)+')">'+artwork+'</g>';
    const shadows=id==='savasana'?'<ellipse cx="120" cy="157" rx="85" ry="16" fill="#536754" opacity=".13"/>':'<ellipse cx="120" cy="202" rx="46" ry="3" fill="#536754" opacity=".13"/>';
    const armLayers=arms.map((arm,i)=>{
      if(view==='side'&&i===0) return limb(s,arm,i,true);
      // Only the upper-arm silhouette needs a rear pass; the wrist, hand
      // and elbow are painted once in front and can cross the chest.
      return '<path d="M'+pair(arm.a)+' L'+pair(between(arm.a,arm.b,.84))+'" stroke="'+s.ink+'" stroke-width="'+rounded(s.armWidth)+'"/>';
    });
    const legLayers=legs.map((j,i)=>limb(s,j,i,false));
    // Lifting a shin across a broad belly needs a foreground leg. Preserve
    // the far leg behind the body in profile and the relaxed standing poses.
    const frontLegs=legs.map((_,i)=>id==='butterfly'||id==='garland'||(i===1&&id.startsWith('tree'))||((id==='warrior-ii'||id==='chair')&&i===0));
    const rear=legLayers.filter((_,i)=>!frontLegs[i]).join(''),front=legLayers.filter((_,i)=>frontLegs[i]).join('');
    const transform={root,angle,scaleX,scaleY};
    const contour=s.contour.map(p=>torsoPoint(transform,p));
    const near=arms.map((j,i)=>{
      if(view==='side'&&i===0) return '';
      const shoulder=shoulderJoins(s,j,contour);
      return shoulder.markup+limb(s,j,i,true,shoulder);
    }).join('');
    return '<g transform="translate(2.4 2.02) scale(.98)">'+shadows+rear+armLayers.join('')+body+front+near+'</g>';
  }

  return Object.freeze({motions:Object.freeze(motions),viewBox:'0 0 240 218',renderFrame,sample,toeDrop});
});
