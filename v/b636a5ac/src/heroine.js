// Три клиентки. Метр, +Z вперёд. Движения заданы в координатах фигуры и не требуют внешних клипов.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TAU, clamp, smooth, damp, log } from './util.js';
import { hasSleeve, sleeveSpan, shoulderOf, neckHeight } from './garment-form.js';

const CFG = {
  // Для рук — наибольший сгиб локтя в градусах и скорости вращения (рад/с).
  arm: { bend:144, upper:8, fore:13, wrist:7 },
  duration: { look:1.9, happy:1.7, wow:1.6, curtsy:2 },
  waveRate: Math.PI*112/60, // два удара (112 в минуту) на полный взмах
  walk:1.16, stride:1.16, // м/с и расстояние за два шага в reveal
  pivotPitch:.258, pivotYaw:.045, // полупальцы при вращении
  shrink: .008, // запас под тканью, м
  underEdge:.012, // отступ маски от выреза в garment.cover
  sideRise:.85, // высота бокового столбца закрытого лифа в долях высоты до шеи
  lowSleeve:.8, // на бюстье спуск 0,6…1 неразличим по вырезу. Середина, как в «Лунном бале»
};
const KEYS = { hips:'Hips', spine:'Spine', spine1:'Spine1', chest:'Spine2', neck:'Neck', head:'Head' };
for (const s of ['L','R']) for (const [k,v] of Object.entries({ shoulder:'Shoulder', arm:'Arm', fore:'ForeArm', hand:'Hand', thigh:'UpLeg', shin:'Leg', foot:'Foot', toe:'ToeBase' })) KEYS[k+s]=(s==='L'?'Left':'Right')+v;
const V = THREE.Vector3;
async function model(id) {
  if(!['iris','yuna','amara','dummy'].includes(id))throw Error('Неизвестная клиентка '+id);
  const base=new URL('../../../a/cc7854e4/heroines/'+id+'/',import.meta.url);
  const [{scene:group},fit]=await Promise.all([new GLTFLoader().loadAsync(base+'model.glb'),fetch(base+'fit.json').then(r=>r.json())]);
  let mesh;group.traverse(o=>{if(o.isSkinnedMesh&&!mesh)mesh=o;});
  const bones={};
  for(const k in KEYS)bones[k]=mesh.skeleton.bones.find(o=>o.name.replace(/^mixamorig:?/,'')===KEYS[k]);
  return {group,mesh,fit,bones};
}

// Материал. Общая программа для трёх клиенток, одна текстура и один вызов на фигуру.
// Зоны GLB: тело 0, голова 1, пряди 2, глаз 3, зубы 4, рот 5, мост шеи 6, ресницы 7.
const SURFACE_VS = `
attribute vec3 aCut;
uniform float edgeY[64];
uniform vec4 dress;
float underCloth(){
  if(dress.x < .5 || aCut.y > 1.1) return 0.;
  float c = aCut.x;
  int i = int(c)%64;
  float top = mix(edgeY[i],edgeY[(i+1)%64],fract(c));
  // В боковом шве ворот подогнут. Под мышкой кожа на руке поднимается,
  // а нижняя часть складки должна оставаться внутри лифа.
  float x=abs(position.x);
  float pit=smoothstep(.058,.107,x)*(1.-smoothstep(.128,.155,x))
    *smoothstep(1.195,1.255,top)*(1.-smoothstep(1.327,1.39,top))
    *(1.-smoothstep(.62,.95,aCut.z));
  float torso = smoothstep(-.006,.010,top-position.y+.016*pit)*smoothstep(-.004,.012,position.y-dress.y);
  float sleeve = smoothstep(-.012,.025,dress.z-aCut.y)*smoothstep(-.012,.025,aCut.y-dress.w);
  return mix(torso,sleeve,aCut.z*(1.-pit));
}
`;
const SURFACE_FS = `
varying vec4 vRest, vDetail; varying float vArm;
varying vec3 vComb;
varying vec3 vForward;
uniform vec3 faceFrame, skinTint, irisTint, lips;
uniform vec4 dress;
uniform vec3 bodyAlbedo;
uniform vec4 shoulderForm, armJoints, lining;
uniform vec4 eyeShape, bodyShape;
uniform vec2 pieces;
uniform float ankleX;
uniform vec2 gaze;
uniform vec3 makeup;
uniform float lid;
uniform float expression, mouthOpen;
float sq(float f){return f*f;}
float oval(vec2 st,vec2 origin,vec2 size){vec2 d=(st-origin)/size;return exp(-dot(d,d));}
float grain(vec2 a){
  vec3 p=fract(vec3(a.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
// Веснушки в координатах головы: не плывут за камерой. На дальнем плане пятнышки затухают.
float speckles(vec2 p,float width){
  vec2 c=floor(p), d=fract(p)-.5;
  float rnd=grain(c);
  d+=.62*vec2(grain(c+.8)-.5,grain(c+.4)-.5);
  float r=.035+.116*rnd;
  return (1.-smoothstep(r*.4,r+width+.018,length(d)))*rnd*(1.-smoothstep(.19,.62,width));
}
// Рисунок радужки, тёмный лимб и зрачок. Затенение верхним веком остаётся на месте.
vec3 cornea(vec3 p,vec3 N,vec3 V,vec3 L,vec3 key){
  float side=sign(p.x);
  vec2 st=(p.xy-vec2(side*eyeShape.x,eyeShape.y))/eyeShape.w;
  vec2 q=st-gaze;
  float r=length(q), a=atan(q.y,q.x), fw=clamp(fwidth(r),.014,.32);
  float rays=.095*sin(a*37.+sin(29.*a-r*4.))+.065*sin(a*61.+sin(a*25.)+r*3.);
  vec3 col=irisTint*(1.14-.77*q.y+rays);
  col+=vec3(.119,.067,.012)*exp(-sq((r-.62)/.18))*(.77+3.*rays);
  col=mix(col,vec3(.014,.007,.012),.92*smoothstep(.71,.97,r));
  col=mix(vec3(.005,.002,.006),col,smoothstep(.43-fw,.485+fw,r));
  vec3 sclera=mix(vec3(.82,.75,.70),vec3(.41,.21,.17),smoothstep(.85,2.,abs(st.x)));
  col=mix(col,sclera,smoothstep(.94-fw,1.+fw,r));
  float occl=mix(.91,.25,smoothstep(-.42,.84,st.y+lid*1.35));
  vec3 eye=col*occl*(.72+max(0.,dot(N,L))*.29)*mix(vec3(1.),key,.15);
  // Два отражения окна на выпуклой роговице, отдельно от вращения радужки.
  vec3 H=normalize(V+L);
  vec2 refr=st+1.18*(vForward.xy-V.xy)-.14*gaze;
  float soft=pow(max(0.,dot(N,H)),58.);
  float light=1.-smoothstep(.11,.15+fw*.55,length(refr-.52*L.xy));
  float second=1.-smoothstep(.04,.087+fw*.33,length(refr-vec2(.42,.12)));
  float window=oval(refr,vec2(-.34,.26),vec2(.25,.36));
  return eye+vec3(.87,.95,1.)*(.05*soft+.92*light+.53*second+.09*window)*(1.-lid);
}
vec3 character(vec3 tex,vec3 N,vec3 V,float shadow){
  vec3 P=vRest.xyz, p=(P-vec3(0.,faceFrame.x,faceFrame.z))/faceFrame.y;
  vec2 a=vec2(abs(p.x),p.y);
  float zone=vRest.w;
  bool head=zone>.5&&zone<1.5;
  bool lock=zone>1.5&&zone<2.5;
  bool eye=zone>2.5&&zone<3.5;
  bool body=zone<.5;
  vec3 L=normalize(vec3(-.6,.59,.56)), K=vec3(1.,.86,.75);
  vec3 F=normalize(vec3(.7,.19,.4)), C=vec3(.7,.8,1.);
  vec3 R=normalize(vec3(.54,.52,-.65)), B=vec3(1.,.76,.53);
  #if NUM_DIR_LIGHTS > 0
    L=directionalLights[0].direction;
    K=directionalLights[0].color;
    K=mix(K/max(.45,max(max(K.r,K.g),K.b)),vec3(1.),.40);
  #endif
  #if NUM_DIR_LIGHTS > 1
    F=directionalLights[1].direction;
    C=directionalLights[1].color;
    C=C/max(.36,max(max(C.r,C.g),C.b));
  #endif
  #if NUM_DIR_LIGHTS > 2
    R=directionalLights[2].direction;
    B=directionalLights[2].color;
    B=B/max(1.,max(max(B.r,B.g),B.b));
  #endif
  float nv=max(0.,dot(N,V)),nl=dot(L,N),nf=max(0.,dot(N,F)),nr=max(0.,dot(N,R));
  float visible=mix(.4,1.,shadow);
  vec3 H=normalize(V+L);
  float shine=max(dot(H,N),0.);
  float edge=sq(1.-nv);
  if(eye)return cornea(p,N,V,L,K);
  if(zone>6.5)return vec3(.024,.008,.006)*(.52+.28*nl+.35*nr);
  if(zone>3.5 && zone<4.5) {
    float q=abs(p.x)/lips.y;
    float seam=pow(max(0.,cos(q*25.13)),23.)*.065;
    return mix(vec3(.077,.009,.011),vec3(.94,.82,.71)*(.66+.12*nl-.53*q*q-seam)*(1.-smoothstep(.002,.019,p.y-lips.x)*.48),smoothstep(.087,.38,mouthOpen));
  }
  if(zone>4.5 && zone<5.5)return vec3(.061,.007,.012)+vec3(.106,.02,.025)*oval(p.xy,vec2(0.,lips.x-.02),vec2(.064,.013));
  // Независимое освещение волос. Продольный блик и сдвинутый широкий отблеск.
  float hair=lock?1.:0.;
  if(head){
    float hairline=1.-smoothstep(.56,.82,tex.r/skinTint.r);
    float hairZone=max(smoothstep(.655,.73,p.y),max(smoothstep(.18,.235,a.x),1.-smoothstep(-.09,.06,p.z)));
    hair=max(hair,hairline*hairZone);
  }
  vec3 fiber=vec3(0.);
  if(hair>.001){
    vec3 T=normalize(vComb-N*dot(vComb,N)+.001);
    float h=dot(T,H);
    float spec=exp(-sq((h-.15)*8.))*.069+exp(-sq((h+.22)*5.))*.036;
    float gloss=smoothstep(.01,.25,tex.r);
    fiber=tex*(.39+K*(.65*max(nl,0.)+.12)*visible+C*.21*nf+B*.62*nr)
      +K*spec*(.36+.64*gloss)*smoothstep(-.25,.62,nl)*visible
      +B*edge*nr*(.09+.085*gloss);
    fiber*=1.-.33*vDetail.x;
    if(hair>.999)return fiber;
  }
  // Одинаковый тон в месте соединения шеи, плавный возврат к исходным картам.
  float dist=abs(P.y-(faceFrame.x+faceFrame.y*.127));
  if((head||body||zone>5.5)&&abs(P.x)<.086&&abs(P.z)<.074){
    float band=1.-smoothstep(.011,.041,dist);
    tex=mix(tex,skinTint,band);
  }
  float uniformCloth=0.,shoe=0.,nail=0.,shoulder=0.,bone=0.,softHem=0.,warmLining=0.;
  if(body){
    float x=abs(P.x),y=P.y,z=P.z;
    float front=smoothstep(.005,.048,z);
    // Приводим только базу разных съёмок к тону лица, оставляя розоватые
    // участки кожи. Светлую ткань у выреза не переносим в открытое декольте.
    vec3 base=tex/bodyAlbedo;
    float chroma=base.b-base.r;
    float keep=(1.-smoothstep(.21,.48,chroma))*(1.-smoothstep(.17,.55,abs(base.r-1.)));
    float reach=smoothstep(.15,.202,x)*smoothstep(.817,.93,y);
    float bareY=shoulderForm.y-.053*(1.-front);
    keep*=max(reach,max(1.-smoothstep(shoulderForm.z-.052,shoulderForm.z-.019,y),smoothstep(.005,.031,y-bareY)));
    float hand=smoothstep(.298,.352,x)*(1.-smoothstep(.956,1.038,y));
    keep*=1.-.976*hand;
    vec2 xy=vec2(x,y);
    float neck=smoothstep(.014,.049,dist);
    float elbow=oval(xy,armJoints.xy,vec2(.055,.058));
    float wrist=oval(xy,armJoints.zw,vec2(.043,.046));
    float knuckle=oval(xy,armJoints.zw+vec2(.045,-.07),vec2(.079,.045));
    float knee=oval(xy,vec2(.083,.535),vec2(.076,.056));
    float joint=min(1.,.87*elbow+.72*knee+.4*wrist+.86*knuckle);
    shoulder=oval(xy,bodyShape.xy+vec2(.017,.014),vec2(.073,.064));
    tex=skinTint*mix(vec3(1.),clamp(base,vec3(.69),vec3(1.22)),keep*.78*neck);
    float exposed=max(reach,1.-smoothstep(.76,1.35,y));
    vec3 balance=mix(vec3(1.026,1.123,1.16),vec3(1.024,1.115,1.198),bodyShape.w);
    tex*=mix(vec3(1.),balance,neck*(.44+.56*exposed));
    tex*=mix(vec3(1.),vec3(.955,.859,.889),joint);
    tex*=1.-hand*vec3(.018,.064,.043);
    float dy=y-shoulderForm.x;
    if(dy>-.13 && dy<.089 && x<.208){
      float u=x/.147;
      float arch=.022*u-.006*sin(5.2*u)+.003;
      float span=smoothstep(.004,.023,x)*(1.-smoothstep(.105,.156,x));
      float line=dy-arch;
      float notch=oval(vec2(x,dy),vec2(0.,.009),vec2(.015,.014));
      float rim=exp(-sq(line/.009))*span;
      float hollow=exp(-sq((line-.014)/.016))*span;
      float tendons=exp(-sq((x-.013-.38*dy)/.009))*smoothstep(-.008,.024,dy);
      float redness=notch+.61*hollow+.26*exp(-sq((line+.011)/.01))*span;
      bone=(rim+.56*tendons)*front;
      tex*=1.+bone*.106*neck-redness*vec3(.143,.208,.228)*front*neck;
      float spine=exp(-sq(x/.015)-sq((dy+.013)/.073));
      tex*=1.-(1.-front)*spine*neck*.084;
      vec2 st=mat2(.782,.623,-.623,.782)*vec2(x-.64*P.z+sign(P.x)*.24,P.y+P.z*.245);
      float w=max(fwidth(st.x),fwidth(st.y))*163.;
      float freckles=speckles(st*163.,w)*smoothstep(.32,.68,grain(floor(st*163.)+.313))
        +.54*speckles(st*226.+.728,w*1.35);
      tex*=1.-makeup.x*freckles*neck*(shoulder+.17)*vec3(.106,.182,.147);
    }
    float neckY=shoulderForm.y-.046*(1.-front)-.009*smoothstep(.079,.147,x)
      -bodyShape.w*(.002+.025*smoothstep(.096,.174,x)+.028*vArm);
    float shortY=shoulderForm.w+.005*cos(x*36.);
    float armX=mix(.224,.187,smoothstep(1.02,1.22,y));
    float sd=min(min(neckY-y,armX-x),.036*(.71-vArm));
    float width=clamp(fwidth(sd),.00042,.005);
    // У цветной подкладки нет канта, низ мягко уходит в полутон кожи.
    float low=y-shortY;
    float lined=max(lining.w,pieces.y);
    float hemWidth=max(width,.049*lined);
    float liningMask=smoothstep(-width,width,sd)*smoothstep(-hemWidth,hemWidth,low);
    softHem=lined*(1.-smoothstep(.021,.078,abs(low)))*(1.-vArm);
    sd=min(sd,low);
    float openNeck=pieces.x*smoothstep(1.15,1.183,y);
    float hideHem=pieces.y*smoothstep(.63,.69,dress.y)*(1.-smoothstep(.775,.826,y));
    uniformCloth=liningMask*(1.-max(openNeck,hideHem));
    float cuff=1.-smoothstep(.005,.0065,sd);
    float seam=1.-smoothstep(.00045,.0011+width,abs(sd-.0063));
    float knit=.992+.016*cos(x*3310.)*(1.-smoothstep(.001,.002,fwidth(x)));
    vec3 ivory=vec3(.883,.754,.599);
    // Ткань и фазу волны выбирает garment. У основы без красителя —
    // тёплая айвори, а для шифона берём заданный тон без сдвига оттенка.
    warmLining=pieces.y*(1.-smoothstep(1.02,1.12,y))*(1.-lining.w);
    vec3 linen=mix(ivory*(knit+(1.-lined)*(.052*cuff-.171*seam)),lining.rgb,lining.w);
    tex=mix(tex,linen,uniformCloth);
    if(y<1.01 && x>.23){
      vec2 uv=(vDetail.yz-.5)*8.;
      float r=length(uv*vec2(1.+.095*uv.y,1.));
      float px=clamp(fwidth(r),.03,1.);
      nail=(1.-smoothstep(1.-px,1.+px,r))*smoothstep(.26,.64,vDetail.w);
      vec3 shell=mix(tex,vec3(.83,.361,.305),mix(.5,.31,bodyShape.w));
      shell+=vec3(.146,.125,.11)*smoothstep(.58,.78,uv.y+.2*sq(uv.x));
      tex=mix(tex,shell,nail);
    }
    // Вырез в туфельке между мысом и задником, узкая окантовка.
    if(y<.162){
      float zFoot=(z+.017)/bodyShape.z;
      float shoeY=.045+.052*(1.-smoothstep(-.30,.287,zFoot))+.018*smoothstep(.51,.845,zFoot);
      shoeY+=.016*smoothstep(.021,.041,abs(x-ankleX));
      shoe=smoothstep(-.002,.002,shoeY-y);
      vec3 leather=skinTint*vec3(.70,.775,.82)+vec3(.016,.008,.006);
      float welt=1.-smoothstep(.0008,.0022,abs(shoeY-y-.0024));
      leather=mix(leather,vec3(.86,.504,.253),welt*.72);
      leather*=.27+.73*smoothstep(.0025,.0055,y);
      tex=mix(tex,leather,shoe);
    }
  }
  float lip=0.,cheek=0.;
  if(head && p.z>.16){
    cheek=oval(a,vec2(eyeShape.x+.04,eyeShape.y-.09),vec2(.072,.055));
    lip=oval(a,vec2(.0,lips.x),vec2(lips.y*1.22,.046))*smoothstep(.64,.84,1.-tex.g/max(tex.r,.001));
    float spot=oval(a,vec2(eyeShape.x,eyeShape.y-.075),vec2(.091,.045));
    float freckles=speckles(p.xy*58.,fwidth(p.x)*55.)+.53*speckles(p.xy*95.+36.,fwidth(p.x)*90.);
    tex*=1.-makeup.x*freckles*spot*vec3(.32,.54,.52);
    tex=mix(tex,tex*vec3(1.09,.75,.77),cheek*(.48+expression*.45));
    tex*=1.+lip*vec3(.06,-.07,-.04);
  }
  // Полутень теплее ключа. Блик зависит от положения камеры и зоны лица.
  float wrap=max(0.,(nl+.31)/1.31);
  if(body)visible=mix(visible,1.,vArm*.29);
  vec3 scatter=vec3(1.,.28,.17)*(.082*exp(-sq((nl+.015)*3.))+.13*nr*edge);
  if(body)scatter*=1.-.52*smoothstep(.011,.051,dist);
  // Полусфера задаёт оттенок неба и пола, яркость кожи сохраняем при смене места.
  vec3 amb=vec3(.32,.33,.365);
  #if NUM_HEMI_LIGHTS > 0
    vec3 hs=hemisphereLights[0].skyColor,hg=hemisphereLights[0].groundColor;
    hs/=max(.01,dot(hs,vec3(.3,.55,.15)));hg/=max(.01,dot(hg,vec3(.3,.55,.15)));
    amb*=mix(vec3(1.),mix(hg,hs,.5+.5*dot(N,hemisphereLights[0].direction)),.42);
  #endif
  vec3 lighting=amb+nf*C*.30+K*wrap*visible*.745+B*nr*(.24+1.05*edge);
  // Тёплый свет, прошедший через ткань. Смягчает тёмный стык по бедру.
  lighting=mix(lighting,lighting*vec3(1.,.945,.84)+vec3(.031,.012,.004),
    warmLining*uniformCloth);
  float spec=(.007+.014*cheek+.012*lip)*pow(shine,23.)+(.012+.048*cheek+.14*lip)*pow(shine,122.);
  // На тёмной коже уже пятно отражения и сильнее перенос света на край.
  float temple=oval(a,vec2(eyeShape.x+.051,eyeShape.y-.075),vec2(.078,.039));
  float film=head ? temple*.038+.021*lip+.012 : .009;
  spec+=film*pow(shine,mix(18.,34.,bodyShape.w))*(1.-uniformCloth);
  spec+=(.061*shoulder+.028*bone+.018*vArm)*pow(shine,mix(11.,23.,bodyShape.w));
  spec+=shoe*(.039*pow(shine,17.)+.101*pow(shine,89.));
  spec+=nail*(.055*pow(shine,18.)+.195*pow(shine,112.));
  vec3 ct=tex*(lighting+scatter*(1.-uniformCloth)) + K*spec*visible*makeup.y + B*nr*edge*.07*makeup.z;
  ct*=1.-vDetail.x*(1.-.91*softHem)*mix(vec3(.24,.28,.3),vec3(.52,.61,.64),body?1.:0.);
  return max(mix(ct,fiber,hair),vec3(0.));
}
`;

// Координата выреза считается один раз в покое по тем же центрам колец, что и у платья.
function surface(mesh, fit, id) {
  const geo=mesh.geometry, A=geo.attributes, t=fit.torso, f=mesh.userData.face;
  if(!f||!A._zone)return {cover(){},slip(){},gaze:new THREE.Vector2(),blink:{value:0},flush:{value:0}};
  const a=new Float32Array(A.position.count*3), sk=mesh.skeleton.bones;
  const keys=sk.map(x=>x.name.replace(/^mixamorig:?/,''));
  const arms=keys.map(n=>/^(Left|Right)(Arm|ForeArm|Hand)/.test(n));
  const ax=new V(),v=new V(),origin=new V();
  // Координата ползунка не равна длине рукава. Берём ту же шкалу,
  // что в крое, включая бретель, окат и манжету у запястья.
  const len=fit.armL.s.at(-1),cut={sleeve:0,drop:0};
  const upper=ax.fromArray(fit.bones.armL).distanceTo(v.fromArray(fit.bones.foreL))/len;
  // Спущенный рукав держится на двух резинках. Границы считаем при
  // загрузке, чтобы не создавать объекты в кадре при движении ручки.
  const starts=new Float32Array(21),ends=new Float32Array(21*101);
  for(let row=0;row<21;row++){
    cut.drop=row/20;
    for(let i=0;i<=100;i++){
      cut.sleeve=i/100;
      const span=sleeveSpan(cut,len,.53*len);
      starts[row]=span.a/len;
      ends[row*101+i]=span.b/len;
    }
  }
  const low=neckHeight(.25,[1,0,0,0],0,0,fit.levels)-CFG.underEdge;
  const rise=(fit.levels.neck-CFG.underEdge-low)*CFG.sideRise;
  function fromNeckline(top){
    // В старом стыке нет drop. По бокам вырез почти не зависит
    // от формы горловины. Восстанавливаем спуск из подъёма плеча.
    cut.drop=0;
    if(!top||!hasSleeve(cut))return 0;
    const height=clamp((max(top[16],top[48])-low)/rise),full=shoulderOf(cut);
    if(height>=full)return 0;
    let a=0,b=1;
    for(let j=0;j<8;j++){
      cut.drop=(a+b)*.5;
      if(shoulderOf(cut)>height)a=cut.drop;else b=cut.drop;
    }
    return mix((a+b)*.5,CFG.lowSleeve,smooth(.025,0,height/full));
  }
  function along(k,l,x,y,z){
    origin.fromArray(fit.bones[k]);ax.fromArray(fit.bones[l]).sub(origin);
    v.set(x,y,z).sub(origin);return v.dot(ax)/ax.lengthSq();
  }
  for(let i=0;i<A.position.count;i++){
    const x=A.position.getX(i),y=A.position.getY(i),z=A.position.getZ(i),n=i*3;
    let r=0;
    while(r<t.y.length-2&&t.y[r+1]<y)r++;
    const k=clamp((y-t.y[r])/(t.y[r+1]-t.y[r]));
    const cx=t.cx[r]*(1-k)+t.cx[r+1]*k,cz=t.cz[r]*(1-k)+t.cz[r+1]*k;
    a[n]=((Math.atan2(x-cx,z-cz)/TAU+1)%1)*64;
    let w=0;
    for(let j=0;j<4;j++)if(arms[A.skinIndex.getComponent(i,j)])w+=A.skinWeight.getComponent(i,j);
    const s=x>0?'L':'R';
    const u=along('arm'+s,'fore'+s,x,y,z),d=u<1?upper*u:upper+(1-upper)*along('fore'+s,'hand'+s,x,y,z);
    a[n+1]=A._zone.getX(i)!==0||y<.1||w>.52&&d>1.02?2:w>.03?clamp(d):0;
    a[n+2]=smooth(.07,.91,w);
  }
  geo.setAttribute('aCut',new THREE.BufferAttribute(a,3));
  if(!A._detail)geo.setAttribute('_detail',new THREE.BufferAttribute(new Uint8Array(A.position.count*4),4,true));
  const u={ edgeY:{value:new Float32Array(64)}, dress:{value:new THREE.Vector4(0,0,0,0)},
    faceFrame:{value:new V(...f.base)},skinTint:{value:new THREE.Color(f.skin)},irisTint:{value:new THREE.Color(f.iris)},
    bodyAlbedo:{value:new THREE.Color(f.albedo||f.skin)},
    lining:{value:new THREE.Vector4(0,0,0,0)},
    shoulderForm:{value:new THREE.Vector4(f.notch,f.band,f.hem||.73,(fit.levels.crotch+fit.levels.knee)*.5+.012)},
    armJoints:{value:new THREE.Vector4(fit.bones.foreL[0],fit.bones.foreL[1],fit.bones.handL[0],fit.bones.handL[1])},
    pieces:{value:new THREE.Vector2()},ankleX:{value:fit.bones.footL[0]},
    bodyShape:{value:new THREE.Vector4(fit.bones.armL[0],fit.bones.armL[1],fit.bones.toeL[2]-fit.bones.footL[2],id==='amara'?1:0)},
    lips:{value:new V(...f.mouth)},eyeShape:{value:new THREE.Vector4(...f.eye)},gaze:{value:new THREE.Vector2()},
    mouthOpen:{get value(){return mesh.morphTargetInfluences[2];}},lid:{value:0},expression:{value:0},makeup:{value:new V(id==='iris'?1:.1,id==='amara'?1.45:1,1)} };
  const old=mesh.material;
  const mat=new THREE.MeshLambertMaterial({map:old.map,side:THREE.DoubleSide});
  mat.name='Atelier · '+id;
  mat.map.anisotropy=4;
  function vertex(src,beauty){
    let vs=SURFACE_VS+src.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed -= normal * (${CFG.shrink.toFixed(5)}*underCloth());
    `);
    if(beauty){
      vs='attribute float _zone; attribute vec4 _detail; varying vec4 vRest, vDetail; varying float vArm; varying vec3 vComb, vForward; uniform vec3 faceFrame;\n'+vs;
      vs=vs.replace('#include <skinning_vertex>',`
        #include <skinning_vertex>
        vRest=vec4(position,_zone); vArm=aCut.z; vDetail=_detail;
        vec3 pH=(position-vec3(0.,faceFrame.x,faceFrame.z))/faceFrame.y;
        vec3 comb=vec3(0.,.78,-.31)-pH;
        if(_zone>1.5 && _zone<2.5)comb=mix(comb,vec3(.01,1.,.04),smoothstep(.08,.2,pH.z)*(1.-smoothstep(.47,.67,pH.y)));
        vComb=normalMatrix*mat3(skinMatrix)*comb;
        vForward=normalize(normalMatrix*mat3(skinMatrix)*vec3(0.,0.,1.));
      `);
    }
    return vs;
  }
  // На шее расстояние до подбородка больше, чем у прядей на висках.
  // Расширяем полутень только здесь, без размытия глаз и всего света сцены.
  const mask=THREE.ShaderChunk.shadowmask_pars_fragment
    .replace('float getShadowMask()', 'float getShadowMask(float penumbra)')
    .replace('directionalLight.shadowRadius,','directionalLight.shadowRadius*penumbra,');
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,u);
    shader.vertexShader=vertex(shader.vertexShader,true);
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',mask+'\n'+SURFACE_FS+'\nvoid main() {')
      .replace(/#include <lights_lambert_fragment>[\s\S]*?#include <envmap_fragment>/,
        `float underChin=(1.-smoothstep(.043,.106,abs(vRest.x)))
           *(1.-smoothstep(.022,.106,abs(vRest.y-faceFrame.x-.013)));
         vec3 outgoingLight=character(diffuseColor.rgb,normal,normalize(vViewPosition),getShadowMask(1.+1.82*underChin));`);
  };
  mat.customProgramCacheKey=()=> 'atelierHeroine';
  mesh.material=mat;old.dispose();
  const depth=mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  depth.onBeforeCompile=shader=>{
    shader.uniforms.edgeY=u.edgeY;shader.uniforms.dress=u.dress;
    shader.vertexShader=vertex(shader.vertexShader,false);
  };
  depth.customProgramCacheKey=()=> 'atelierHeroineDepth';
  function cover({top,bottom,sleeve=0,drop}={}){
    if(top)u.edgeY.value.set(top);
    else u.edgeY.value.fill(bottom==null?-2:fit.levels.waist);
    u.pieces.value.set(top?1:0,bottom==null?0:1);
    cut.sleeve=clamp(sleeve);cut.drop=drop==null?fromNeckline(top):clamp(drop);
    let start=0,end=-1;
    if(hasSleeve(cut)){
      const x=cut.sleeve*100,j=min(99,Math.floor(x)),y=cut.drop*20,k=min(19,Math.floor(y)),i=101*k+j;
      start=mix(starts[k],starts[k+1],y-k);
      end=mix(mix(ends[i],ends[i+1],x-j),mix(ends[i+101],ends[i+102],x-j),y-k);
    }
    u.dress.value.set(top||bottom!=null||sleeve>0?1:0,bottom??(top?fit.levels.waist:2),end,start);
  }
  const dye=new THREE.Color();
  function slip(color){
    if(color==null){u.lining.value.w=0;return;}
    dye.set(color);
    u.lining.value.set(dye.r,dye.g,dye.b,1);
  }
  return {cover,slip,gaze:u.gaze.value,blink:u.lid,flush:u.expression};
}

// Каждый конец капсулы лежит в локальной системе своей кости. Радиусы по меркам
// конкретной модели, а не от единого манекена. Внешний код может хранить ссылку.
function colliders(b,fit,sole) {
  function row(ring,at){
    let k=0;
    const axis=ring.y||ring.s;
    for(let i=1;i<axis.length;i++)if(Math.abs(axis[i]-at)<Math.abs(axis[k]-at))k=i;
    return k;
  }
  function radius(ring,at){
    const k=row(ring,at);let r=0;
    for(let i=0;i<64;i++)r+=ring.r[k*64+i];
    return r/64;
  }
  const ends=[],t=fit.torso,l=fit.levels;
  function end(key,r,dx=0,dy=0,dz=0){
    ends.push({m:b[key].matrixWorld.elements,r,x:dx,y:dy,z:dz});
  }
  // Центры сечений могут отстоять от оси авторига на несколько сантиметров.
  function ring(key,data,at,r=radius(data,at)){
    const k=row(data,at),p=fit.bones[key],v=data.p;
    if(v)end(key,r,v[3*k]-p[0],v[3*k+1]-p[1],v[3*k+2]-p[2]);
    else end(key,r,data.cx[k]-p[0],at-p[1],data.cz[k]-p[2]);
  }
  ring('hips',t,l.hips+.064);
  ring('spine1',t,l.waist);
  ring('spine1',t,l.waist);
  ring('chest',t,l.bust);
  ring('chest',t,l.shoulder-.05,.095);
  end('neck',.044,0,.035,.01);
  end('head',.075,0,.047,.018);
  end('head',.091,0,fit.height-.094-fit.bones.head[1],0);
  for(const s of ['L','R']){
    const leg=fit.legs[s],arm=fit['arm'+s],len=arm.s.at(-1),sign=s==='L'?1:-1;
    ring('thigh'+s,leg,l.hips-.025);
    ring('shin'+s,leg,l.knee);
    ring('shin'+s,leg,l.knee-.053,radius(leg,l.knee-.097));
    ring('foot'+s,leg,.139,radius(leg,.205));
    ring('arm'+s,arm,.026,radius(arm,.08));
    ring('fore'+s,arm,len*.474);
    ring('fore'+s,arm,len*.57,radius(arm,len*.62));
    ring('hand'+s,arm,len);
    const ty=fit.bones['foot'+s][1];
    end('foot'+s,.045,0,.047-ty);
    end('foot'+s,.036,sign*.002,.036-ty,-sole.pivotZ-.008);
  }
  const out=new Float32Array(ends.length*4);
  return ()=>{
    for(let i=0;i<ends.length;i++){
      const e=ends[i],k=4*i,m=e.m;
      out[k]  =m[12]+m[0]*e.x+m[4]*e.y+m[8]*e.z;
      out[k+1]=m[13]+m[1]*e.x+m[5]*e.y+m[9]*e.z;
      out[k+2]=m[14]+m[2]*e.x+m[6]*e.y+m[10]*e.z;
      out[k+3]=e.r;
    }
    return out;
  };
}

const Q=THREE.Quaternion;
const {sin,cos,sqrt,abs,min,max}=Math;

const pulse=(a,b,c,d,t)=>smooth(a,b,t)*smooth(d,c,t);
const mix=(x,y,k)=>x+(y-x)*k;

// Две кости, заданный полюс сгиба. Цель в системе таза или грудной клетки.
// Решаем локально, до обновления matrixWorld. В кадре нет проходов по скелету на сустав.
function chain(root,mid,end,bendLimit=180) {
  const upper=mid.position.clone(),lower=end.position.clone(),a=upper.length(),b=lower.length();
  const near=sqrt(a*a+b*b+2*a*b*cos(bendLimit*RAD))+1e-5;
  upper.normalize(); lower.normalize();
  const axis=new V(), bend=new V(), u=new V(), v=new V(),qa=new Q(),qb=new Q(),turn=new Q();
  return {length:a+b,solve(offset,pole,parent,roll=0,twist=0,orient=null){
    const d=clamp(offset.length(),near,a+b-.00001);
    axis.copy(offset).normalize();
    bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize();
    const along=(a*a+d*d-b*b)/(2*d);
    u.copy(axis).multiplyScalar(along).addScaledVector(bend,sqrt(max(0,a*a-along*along)));
    v.copy(axis).multiplyScalar(d).sub(u).normalize();
    qa.setFromUnitVectors(upper,u.normalize());
    // Сгиб в плоскости локтя не меняет сторону при поднятой к лицу ладони.
    qb.setFromUnitVectors(lower,u).premultiply(turn.setFromUnitVectors(u,v));
    if(roll)qa.multiply(turn.setFromAxisAngle(upper,roll));
    if(twist)qb.multiply(turn.setFromAxisAngle(lower,twist));
    root.quaternion.copy(parent).invert().multiply(qa);
    mid.quaternion.copy(qa).invert().multiply(qb);
    if(orient)end.quaternion.copy(qb).invert().multiply(orient);
    return qb;
  }};
}

// Опорная точка меняется по ходу переката. При малом повороте dθ лодыжка
// проходит H(θ)·dθ по горизонтали, где H — высота над реальной подошвой.
// Интеграл готовим при загрузке, в кадре остаётся одна интерполяция.
function shoe(mesh,foot) {
  const heel=foot.getWorldPosition(new V()),meta=mesh.userData.face;
  const sole=(heel.x<0&&meta?.soleR)||meta?.sole||[-.04,0,.165,0];
  const n=250,zero=50,curve=new Float32Array(211);
  function height(sn,cs){
    let h=-1;
    for(let i=0;i<sole.length;i+=2)h=max(h,sole[i]*sn-sole[i+1]*cs);
    return heel.y*cs+h;
  }
  for(let i=1;i<curve.length;i++){
    const t=(i-zero-.5)/n;
    curve[i]=curve[i-1]+height(sin(t),cos(t))/n;
  }
  function roll(pitch){
    const u=clamp(pitch*n+zero,0,curve.length-1.00001),j=Math.floor(u);
    return mix(curve[j],curve[j+1],u-j)-curve[zero];
  }
  // При поднятой пятке именно вершина подошвы, а не условный центр стопы,
  // должна оказаться на оси вращения. У туфель разные длина и подъём.
  const sn=sin(CFG.pivotPitch),cs=cos(CFG.pivotPitch),pos=mesh.geometry.attributes.position;
  let x=0,z=.16,y0=Infinity;
  for(let i=0;i<pos.count;i++){
    if(pos.getX(i)*heel.x<=0||pos.getY(i)>.07)continue;
    const dy=pos.getY(i)-heel.y,dz=pos.getZ(i)-heel.z,y=dy*cs-dz*sn;
    if(y>=y0)continue;
    y0=y;x=pos.getX(i)-heel.x;z=dz*cs+dy*sn+roll(CFG.pivotPitch);
  }
  const c=cos(CFG.pivotYaw),s=sin(CFG.pivotYaw);
  return {height,roll,pivotX:-c*x-s*z,pivotZ:s*x-c*z};
}

// При смене опоры пальцев решение IK может резко повернуться. Ограничиваем
// путь за секунду, сохраняя длину костей. Сгиб и осевой поворот раздельны:
// кратчайший путь между полными вращениями может пройти через вывернутый локоть.
function armMotion(arm,fore,hand){
  const axis=fore.position.clone().normalize(),bind=new Q().setFromUnitVectors(axis,hand.position.clone().normalize());
  const inverse=bind.clone().invert(),swing=new Q(),turn=new Q();
  const lastArm=new Q(),lastBend=new Q(),lastHand=new Q();
  let lastTwist=0;
  return dt=>{
    swing.multiplyQuaternions(fore.quaternion,bind);
    if(swing.w<0)swing.set(-swing.x,-swing.y,-swing.z,-swing.w);
    const twist=2*Math.atan2(axis.x*swing.x+axis.y*swing.y+axis.z*swing.z,swing.w);
    swing.multiply(turn.setFromAxisAngle(axis,-twist));
    const arc=Math.acos(clamp(lastBend.dot(swing),-1,1));
    const step=dt==null?1:min(1,dt*CFG.arm.upper/max(1e-6,lastArm.angleTo(arm.quaternion)),
      dt*CFG.arm.fore/max(1e-6,2*arc+abs(twist-lastTwist)));
    if(step<1){
      arm.quaternion.copy(lastArm.slerp(arm.quaternion,step));
      // Оба сгиба меньше 180°. Остаёмся в этой полусфере и на всей дуге,
      // даже если для этого надо сначала распрямить руку.
      if(arc>1e-6){
        const a=sin(arc*(1-step))/sin(arc),b=sin(arc*step)/sin(arc);
        swing.set(a*lastBend.x+b*swing.x,a*lastBend.y+b*swing.y,a*lastBend.z+b*swing.z,a*lastBend.w+b*swing.w);
      }
      fore.quaternion.copy(swing).multiply(turn.setFromAxisAngle(axis,mix(lastTwist,twist,step))).multiply(inverse);
    }
    if(dt!=null)hand.quaternion.copy(lastHand.rotateTowards(hand.quaternion,CFG.arm.wrist*dt));
    lastTwist=mix(lastTwist,twist,step);
    lastArm.copy(arm.quaternion);lastBend.copy(swing);lastHand.copy(hand.quaternion);
  };
}

function limb(mesh,b,key,roll,fit) {
  const sign=key==='L'?1:-1;
  const thigh=b['thigh'+key],shin=b['shin'+key],foot=b['foot'+key];
  const shoulder=b['shoulder'+key],arm=b['arm'+key],fore=b['fore'+key],hand=b['hand'+key];
  const leg=chain(thigh,shin,foot),reach=chain(arm,fore,hand,CFG.arm.bend),sole=shoe(mesh,foot);
  const a=new V(),pole=new V(),axis=new V(),anchor=new V(),spot=new V(),goal=new V(),drift=new V(),tip=new V(),push=new V(),lead=new V(),end=new Q(),e=new THREE.Euler();
  // Базис ладони строится по пястным костям, а не по осям модели.
  // Это сохраняет направление сгиба пальцев при разном развороте исходных рук.
  const prefix=sign>0?'LeftHand':'RightHand',digits=[];
  const knuckle=k=>mesh.skeleton.bones.find(x=>x.name.endsWith(prefix+k));
  const digit=k=>knuckle(k)?.position||hand.position;
  const chains=names=>names.map(k=>[1,2,3,4].map(j=>knuckle(k+j))).filter(f=>f.every(Boolean));
  const tips=chains(['Index','Middle']),nails=[...chains(['Index','Middle','Ring','Pinky','Thumb']),...[['Index1'],['Pinky1'],['Thumb1','Thumb2']].map(f=>f.map(knuckle)).filter(f=>f.every(Boolean))],links=[hand,fore,arm,shoulder];
  const d=digit('Middle1').clone().add(digit('Middle2')).normalize();
  const palm=new V().crossVectors(d,a.subVectors(digit('Index1'),digit('Pinky1'))).normalize().multiplyScalar(sign);
  if(palm.lengthSq()<.5)palm.crossVectors(d,a.set(0,0,sign)).normalize();
  const delta=new Q(),fanQ=new Q();
  const across=new V().crossVectors(palm,d).multiplyScalar(sign);
  const sweep=[.038,0,-.021,-.077,.39];
  for(const bone of mesh.skeleton.bones){
    const m=/^(?:mixamorig:?)?(Left|Right)Hand(Index|Middle|Ring|Pinky|Thumb)([123])$/.exec(bone.name);
    if(!m||m[1]!== (sign>0?'Left':'Right'))continue;
    const i=['Index','Middle','Ring','Pinky','Thumb'].indexOf(m[2]),j=+m[3];
    const dir=j===1?digit(m[2]+'2'):bone.position;
    const curl=new V().crossVectors(dir,i===4?digit('Index1'):palm).normalize();
    const flex=(i===4?.167:.157+i*.056)*(j===2?1.07:.67);
    // Угол каждой фаланги в собственной плоскости ладони. Исходная A-поза
    // с широко разведёнными пальцами не должна становиться позой покоя.
    const fan=sign*Math.atan2(dir.dot(across),dir.dot(d));
    const spread=j===1?sign*sweep[i]-fan:0;
    digits.push({bone,curl,flex,spread});
  }
  return {sole,follow:armMotion(arm,fore,hand),
    support(p,root,rot,level){
      const pitch=p.angles.x,yaw=p.angles.y;
      const dz=sole.roll(pitch),height=sole.height(sin(pitch),cos(pitch));
      anchor.set(p.foot.x+sin(yaw)*dz,p.foot.y+height,p.foot.z+cos(yaw)*dz);
      if(level)anchor.applyQuaternion(level);
      a.copy(thigh.position).applyQuaternion(rot).add(root);
      axis.subVectors(anchor,a);
      const vertical=sqrt(max(.01,(leg.length-.0004)**2-axis.x**2-axis.z**2));
      return anchor.y+vertical-(a.y-root.y);
    },
    pose(p,root,rot,level){
      a.copy(thigh.position).applyQuaternion(rot).add(root);
      axis.subVectors(anchor,a);
      end.setFromEuler(e.set(p.angles.x,p.angles.y,0,'YXZ'));
      if(level)end.premultiply(level);
      leg.solve(axis,pole.set(sign*.125+p.angles.y,.025,1),rot,0,0,end);
      shoulder.rotation.set(0,-sign*p.shoulder.y,sign*p.shoulder.x);
      for(let i=0;i<digits.length;i++){
        const d=digits[i];
        delta.setFromAxisAngle(d.curl,d.flex*p.angles.z);
        if(d.spread)delta.premultiply(fanQ.setFromAxisAngle(palm,d.spread*(.88+.113*p.angles.z)));
        d.bone.quaternion.copy(delta);
      }
      a.set(sign*p.hand.x,p.hand.y,p.hand.z);
      aim(p);
      goal.set(sign*p.hand.x,p.hand.y,p.hand.z);
      if(!tips.length)return;
      // Рука у волос и щеки держится за голову, рука на талии и за спиной — за поясницу, а не за грудь: кончики пальцев
      // лежат в одной точке, как бы голова ни повернулась и куда бы ни ушёл таз.
      const w=p.touch.w**3,v=p.belt.w**3;
      if(w<=.002&&v<=.002){clear(p);return;}
      drift.set(0,0,0);
      if(w>.002){
        spot.set(sign*p.touch.x,p.touch.y,p.touch.z);
        for(const x of [b.head,b.neck])spot.applyQuaternion(x.quaternion).add(x.position);
        hold(p,w);
      }
      if(v>.002){
        if(w>.002){a.set(sign*p.hand.x,p.hand.y,p.hand.z);aim(p);}
        spot.set(sign*p.belt.x,p.belt.y,p.belt.z);
        for(const x of [b.spine1,b.chest])spot.sub(x.position).applyQuaternion(delta.copy(x.quaternion).conjugate());
        hold(p,v);
      }
      if(w+v!==1||w*v){a.copy(goal.set(sign*p.hand.x,p.hand.y,p.hand.z).add(drift));aim(p);}
      clear(p);
    }};
  // Кисть тела не пересекает — ни в покое, ни на пути из-за спины к груди. Тело — кольца обмера:
  // у груди они едут с ней, у талии — с поясницей.
  function clear(p){
    if(up(tip.set(0,0,0)).x**2+tip.z**2>.12)return;
    for(let i=0;i<3;i++){
      let deep=.0005;
      const test=d=>{if(d>deep){deep=d;push.set(tip.x,0,tip.z).normalize();}};
      test(sink(up(tip.set(0,0,0)))+.012);
      for(const f of nails)test(sink(up(nail(f,tip))));
      if(deep===.0005)return;
      a.copy(goal.addScaledVector(push,deep/reach.length));aim(p);
    }
  }
  // Насколько точка (оси груди) глубже поверхности, м. Запас — палец.
  function sink(q){
    const T=fit.torso,B=fit.bones,low=smooth(.02,-.16,q.y);
    spot.copy(q);
    for(const x of [b.chest,b.spine1])spot.applyQuaternion(x.quaternion).add(x.position);
    const x=mix(q.x+B.chest[0],spot.x+B.spine[0],low),y=mix(q.y+B.chest[1],spot.y+B.spine[1],low),z=mix(q.z+B.chest[2],spot.z+B.spine[2],low);
    const row=(y-T.y[0])/(T.y[1]-T.y[0]);
    if(row<0||row>T.y.length-2)return -1;
    const k=row|0,t=row-k,dx=x-mix(T.cx[k],T.cx[k+1],t),dz=z-mix(T.cz[k],T.cz[k+1],t),i=Math.round((Math.atan2(dx,dz)/TAU+1)*64)%64;
    q.set(dx,0,dz);   // отсюда же направление наружу
    return mix(T.r[k*64+i],T.r[k*64+64+i],t)+.011-Math.hypot(dx,dz);
  }
  function nail(f,out){
    out.copy(f.at(-1).position);
    for(let j=f.length-2;j>=0;j--)out.applyQuaternion(f[j].quaternion).add(f[j].position);
    return out;
  }
  function up(v){for(const x of links)v.applyQuaternion(x.quaternion).add(x.position);return v;}
  // Подвести кончики пальцев к spot. Предплечье довернулось — кисть уехала, поэтому подводим несколько раз,
  // а длину шага берём из того, как сработал прошлый: у сложенного локтя простое повторение расходится.
  function hold(p,w){
    goal.set(sign*p.hand.x,p.hand.y,p.hand.z);
    let gain=.8;
    axis.subVectors(spot,fingers());
    for(let i=0;i<7&&axis.lengthSq()>4e-7;i++){
      a.copy(goal.addScaledVector(axis,gain/reach.length));
      aim(p);
      const was=pole.copy(axis),d=axis.subVectors(spot,fingers()).distanceToSquared(was);
      if(d>1e-9)gain=clamp(gain*(was.lengthSq()-was.dot(axis))/d,.2,1.5);
    }
    drift.addScaledVector(goal,w);
    drift.x-=w*sign*p.hand.x;drift.y-=w*p.hand.y;drift.z-=w*p.hand.z;
  }
  // Середина между кончиками указательного и среднего, в осях груди.
  function fingers(){
    anchor.set(0,0,0);
    for(const f of tips)anchor.addScaledVector(nail(f,tip),1/tips.length);
    return up(anchor);
  }
  // Кисть — в точку a от плеча: длины руки, оси груди.
  function aim(p){
    // Мягкий предел разгибания. Локоть не бьёт в стопор на дуге между двумя позами.
    const distance=a.length();
    const ratio=distance>.948?(.948+.038*(1-.038/(distance-.91)))/distance:1;
    a.multiplyScalar(reach.length*ratio);
    // Переносим поперечный базис с оси X на луч от плеча к кисти.
    // Если смешивать векторы полюса напрямую, в середине перехода они
    // могут совпасть с лучом и локоть перескочит на другую сторону.
    const y=cos(p.angles.w),z=sin(p.angles.w),len=distance*reach.length*ratio;
    const f=(a.y*y+a.z*z)/len;
    pole.set(-sign*f,y-a.y*f/(len+sign*a.x),z-a.z*f/(len+sign*a.x));
    // В движении локоть ведёт направление, а не угол: кисть ещё держится за тело или уже тянется к нему, и угол был бы не тот.
    const g=p.elbow;
    if(g.w>0){
      lead.set(sign*g.x,g.y,g.z);lead.addScaledVector(a,-lead.dot(a)/(len*len));
      const l=lead.length();
      if(l>.001)pole.lerp(lead.multiplyScalar(1/l),g.w*min(1,l*6));
    }
    reach.solve(a,pole,shoulder.quaternion,sign*(p.shoulder.z+roll),sign*p.wrist.y);
    hand.rotation.set(p.wrist.x,0,sign*p.wrist.z);
    if(p.wrist.w)hand.quaternion.multiply(delta.setFromAxisAngle(palm,p.wrist.w));
  }
}

function half() {
  return {foot:new V(),angles:new THREE.Vector4(),hand:new V(),shoulder:new V(),wrist:new THREE.Vector4(),touch:new THREE.Vector4(),belt:new THREE.Vector4(),elbow:new THREE.Vector4()};
}
function pose(){
  const p={hips:new V(),tilt:new V(),back:new V(),head:new V(),left:half(),right:half()};
  p.parts=[p.hips,p.tilt,p.back,p.head,...Object.values(p.left),...Object.values(p.right)];
  return p;
}
function copyPose(a,b) {
  for(let i=0;i<a.parts.length;i++)a.parts[i].copy(b.parts[i]);
}

// Карты поз. Стороны анатомические: L видна справа. Координаты кисти от
// плеча в длинах руки (X наружу, Y вверх, Z к зрителю). Дальше — угол
// локтя вокруг оси плечо–кисть, поворот предплечья и два сгиба запястья, хват, три угла плеча.
// Последние четыре числа — смещение кисти и разворот локтя у широкой юбки. Углы в градусах.
const RAD=Math.PI/180;
function arm(x,y,z, bend, twist,flex,tip,grip, lift,front,roll, dx=0,dy=0,dz=0,db=0){
  return {x,y,z,bend:bend*RAD,db:db*RAD,twist:twist*RAD,flex:flex*RAD,tip:tip*RAD,grip,
    lift:lift*RAD,front:front*RAD,roll:roll*RAD,dx,dy,dz,touch:FREE,belt:ASIDE,wide:NIL};
}
// Рука у головы: touch — где на голове лежат кончики указательного и среднего, мм от её сустава, X наружу.
const FREE=new THREE.Vector4(.09,.08,0,0);
function near(a,x,y,z,stroke=1){
  a.touch=new THREE.Vector4(x,y,z,1000).multiplyScalar(.001);a.stroke=stroke;return a;
}
// Рука на теле: belt — где лежат те же кончики, мм от сустава поясницы, X наружу. Вторая тройка — у широкой юбки.
const ASIDE=new THREE.Vector4(0,0,0,0),NIL=new V();
function onto(a,x,y,z,X=x,Y=y,Z=z){
  a.belt=new THREE.Vector4(x,y,z,1000).multiplyScalar(.001);a.wide=new V(X-x,Y-y,Z-z).multiplyScalar(.001);return a;
}
// Одна рука за спину: ладонь на пояснице, у каждой своей глубины.
const behind=z=>onto(arm(-.083,-.616,-.169, 22, -77,17,12,1.04, 0,-3,8, .044,.185,.044,0), -60,-90,z, -50,40,z+44);
const A={
  // Около бокового шва, за юбкой, на талии, у подола.
  loose:  arm(.367,-.88,.059, -80, 36,-4,9,.99, 0,2,7, .222,.164,.158,-9),
  trail:  arm(.298,-.892,-.226, -56, 39,-6,9,.72, 0,-6,7, .3,.171,-.107,-1),
  side:   arm(.469,-.811,.184, -89, 32,-7,3,.68, 0,4,7, .183,.144,.13,-9),
  reach:  arm(.643,-.623,.253, -110, 31,-11,-5,.59, 1,2,6, .087,.091,.092,-5),
  fan:    arm(.758,-.474,-.14, -123, 32,-5,-4,.71, 3,-4,4, .037,.044,0,-3),
  seam:   arm(.439,-.838,.184, -82, 43,-7,5,.79, -1,4,9, .184,.19,.106,-8),
  pinch:  arm(.537,-.737,.17, -71, 52,-8,2,1.29, 1,0,9, .145,.126,.118,-12),
  skirt:  arm(.676,-.618,.155, -82, 38,-9,-5,1.12, 3,2,7, .086,.118,.1,-8),
  // Спина и сложенные кисти.
  back:   onto(arm(-.154,-.444,-.215, 40, -33,-20,-10,1.25, 0,-3,8, .016,.125,.023,5), -53,-31,-121, -60,40,-121),
  clasp:  onto(arm(-.161,-.754,-.342, 26, 14,-18,-15,1.23, 0,-3,8, -.085,.29,-.017,1), -60,-90,-116, -60,41,-78),
  irisAway:  behind(-160),
  yunaAway:  behind(-158),
  amaraAway: behind(-171),
  // У головы пальцы касаются по-настоящему: локон, висок, щека, коса. Подобрано по сетке головы каждой:
  // лицо открыто, ладонь к голове, локоть не сложен сильнее, чем у живой руки.
  // К локону подходим спереди. С локтем за спиной запястье приходилось
  // выворачивать, а плечо в проекции закрывало половину предплечья.
  irisCurl:   near(arm(.13,.319,.117, -200, -36,-4,6,.95, 1,-2,4), 100,68,21,.45),
  irisTemple: near(arm(.043,.431,.220, -214, -13,-1,19,.64, 5,-4,1), 97,126,0),
  irisHair:   near(arm(.059,.341,.141, -217, 19,19,27,1.46, 1,7,-9), 103,95,-15),
  irisCheek:  near(arm(.184,.313,.126, -192, -34,-17,5,1.41, 1,4,7), 68,45,76),
  yunaEar:    near(arm(.134,.384,-.024, -204, -42,-6,14,1.12, 1,4,4), 96,96,-10),
  yunaLock:   near(arm(.132,.325,-.022, -192, -87,22,14,1.34, 1,14,13), 94,123,-5),
  yunaHair:   near(arm(.093,.348,.072, -221, -1,-7,-10,1.36, 6,-4,13), 98,104,9),
  yunaCheek:  near(arm(.067,.170,.289, -174, -13,-3,18,1.56, -1,-9,-23), 83,47,74),
  amaraBraid: near(arm(.065,.408,-.065, -203, -99,22,-4,1.24, 0,3,-4), 105,124,-15),
  amaraTemple:near(arm(.092,.299,.253, -199, -8,-11,4,.91, 1,-2,10), 80,117,14),
  amaraCheek: near(arm(.176,.315,.063, -183, -42,-22,5,1.50, 1,8,6), 66,47,71),
  // Ладонь на талии: пальцы лежат на лифе выше шва — ниже юбка в твирле взлетит. Тоже по сетке каждой.
  irisWaist:  arm(.096,-.342,.135, -56, 66,-2,7,.52, 1,-2,6),
  yunaWaist:  arm(.101,-.403,.048, -43, 71,-11,27,.93, 1,-2,6),
  amaraWaist: arm(.122,-.377,.111, -49, 78,-20,17,1.1, 1,-2,6),
  // Рука на талии держится за поясницу: Hip — пальцы назад, перед платья открыт; Belt — пальцы вперёд. Обе выше шва.
  irisHip:    onto(arm(.022,-.336,-.075, 38, 17,-19,3,.77, 1,-2,6), -10,68,-83),
  yunaHip:    onto(arm(-.022,-.301,-.142, 45, 25,-28,9,.62, 1,-2,6), 2,64,-91),
  amaraHip:   onto(arm(.052,-.298,-.126, 44, 30,-21,-3,.63, 1,-2,6), 13,44,-88),
  irisBelt:   onto(arm(.079,-.413,.128, -69, 78,-24,9,.52, 1,-2,6), 41,102,124),
  yunaBelt:   onto(arm(.136,-.464,.073, -63, 86,-24,21,.83, 1,-2,6), 52,90,130),
  // Перед корпусом: ладонь на сердце, пальцы у ключицы, рука поперёк талии. До тела — толщина платья и пальца.
  irisHeart:  arm(-.060,-.125,.35, -95, 64,-24,1,.61, 3,3,5),
  yunaHeart:  arm(-.093,-.196,.39, -103, 73,-27,-5,.51, 1,8,2),
  amaraHeart: arm(-.163,-.163,.348, -97, 61,-18,-10,.56, 3,4,4),
  yunaPearl:  arm(-.099,-.241,.346, -81, 52,-25,6,1.01, 1,8,4),
  amaraPearl: arm(-.132,-.203,.35, -89, 42,-34,0,.79, 4,7,6),
  irisWrap:   onto(arm(-.01,-.356,.269, -75, 64,-8,-16,.62, 0,8,8), -7,87,133),
  yunaWrap:   onto(arm(-.068,-.416,.307, -65, 83,-16,-10,1.15, 0,8,8), -35,80,139),
  amaraWrap:  onto(arm(-.064,-.402,.298, -60, 75,-22,-10,.86, 0,8,8), -102,86,141),
  // Сложенные руки: Under прижата к корпусу, Over лежит на ней ладонью у локтя. Подобраны парой.
  yunaUnder:  arm(-.282,-.403,.35, -29, 69,-10,-8,.99, 3,4,9),
  yunaOver:   arm(-.309,-.373,.452, -59, 62,-6,-9,.58, 3,6,7),
  amaraUnder: arm(-.267,-.255,.377, -74, 68,-16,-11,1.20, 3,6,8),
  amaraOver:  arm(-.274,-.371,.453, -72, 77,-21,-5,1, 3,5,10),
  // Более крупный рисунок на снимке.
  palm:   arm(.51,-.175,.38, -157, 2,3,7,1.19, 4,6,-14),
  show:   arm(.629,-.315,.286, -120, 45,13,-12,.98, 3,6,2),
  bloom:  arm(.372,.423,.271, -162, 46,18,26,1.42, 9,3,-4),
  sky:    arm(.286,.623,.213, -157, 64,18,29,1.1, 17,3,-11),
  arc:    arm(.102,.646,.182, -153, 34,16,31,1.02, 16,0,-12),
  open:   arm(.778,-.365,.29, -157, 17,-6,-12,.72, 6,4,8),
  low:    arm(.742,-.499,.238, -130, 18,-7,-8,.75, 4,2,6),
  float:  arm(.872,-.108,.163, -138, 29,-9,-18,.61, 8,4,9),
  greet:  arm(.38,.343,.285, -161, -3,17,13,.26, 9,4,-28),
  salute: arm(.285,.221,.393, -164, 40,22,10,.34, 5,7,-24),
  queen:  arm(.451,.256,.351, -152, -2,20,27,.29, 8,4,-17),
};

// Фигуры твирла. Ведущая рука — та, куда её несёт поворот. Спина и голова добавляются
// к общему развороту: кивок, поворот и наклон к ведущей руке в градусах.
// Ниже пояса в полёте рук нет: там разлетается юбка. Ни одна ладонь не закрывает лицо.
const top=arm(.184,.748,.071, -153, 34,14,27,1.02, 17,0,-12),high=arm(.572,.722,.083, -149, 26,6,7,.74, 16,1,-6),slant=arm(.893,-.293,.104, -146, 21,-7,-12,.64, 2,1,9);
const TURNS={
  wide: null,                                                                                               // обе раскрыты
  arch: {lead:top,trail:arm(.872,.026,.236, -152, 17,-4,-12,.66, 6,2,6),back:[-1,0,-4],head:[-2,0,-5]},   // одна дугой над головой
  crown:{lead:top,trail:arm(.203,.731,.088, -153, 34,14,29,1.02, 17,0,-12),back:[-3,0,0],head:[-6,0,-2]}, // обе короной
  line: {lead:high,trail:slant,back:[-1,0,-9],head:[-5,0,5]},                                               // длинная диагональ
  waist:{lead:high,trail:'Waist',back:[-2,0,-7],head:[-4,0,4]},                                               // рука на талии, другая вверх
  hips: {lead:'Waist',trail:'Waist',back:[-3,0,-2],head:[-5,0,6]},                                              // обе на талии, подбородок выше
  tuck: {lead:'Heart',trail:'Wrap',back:[1,0,-3],head:[0,0,-8]},                                            // собралась: ладонь на сердце, другая поперёк талии
};

// Туфля: отступ наружу и вперёд в мм, разворот и подъём пятки.
// У соседних стоек цикла общая опора. Стопу переставляем только в воздухе.
const F={
  firm:[68,-47,14,0], close:[48,-37,7,0], stage:[81,-64,21,0],
  point:[91,109,33,16], spring:[107,-111,38,21], tap:[46,72,19,11],
  cross:[12,136,18,10], front:[32,146,17,5], off:[169,84,38,12],
  step:[99,136,28,8], line:[55,64,12,0],
};
const IDLES=['idle1','idle2','idle3','idle4','idle5'];
const RESTS=['rest1','rest2','rest3','rest4','rest5'];
const SNAPS=['pose1','pose2','pose3','pose4','pose5'];
const POSES=['idle',...IDLES,'rest',...RESTS,...SNAPS,'wave','arms','walk','curtsy','look','happy','wow'];
// Таз: перенос веса в мм, поворот и крен. Корпус и голова — наклон,
// абсолютный азимут и крен. Локальные углы выводятся один раз при загрузке.
function stance(shift,yaw,roll, torso,head, L,R, left,right, move=0){
  return {shift:shift*.001,yaw:yaw*RAD,roll:roll*RAD,
    bend:torso[0]*RAD,turn:(torso[1]-yaw)*RAD,lean:(torso[2]-roll)*RAD,
    nod:(head[0]-torso[0])*RAD,look:(head[1]-torso[1])*RAD,tilt:(head[2]-torso[2])*RAD,
    L:A[L],R:A[R],left:F[left],right:F[right],move};
}
const STANCES={
  iris:{
    // Нетерпение: за спиной, локон, на носке, за оба края, «уже?».
    idle1:stance( 52,-12, 4, [ 6,-29,-4],[ 1, 4,-10], 'back','clasp','firm','spring', 0),
    idle2:stance( 50,-15, 5, [ 2,-24,-6],[-3,-7,  8], 'irisCurl','loose','firm','firm', 1),
    idle3:stance(-57, 14,-5, [-2, 24, 7],[-2, 7, -6], 'trail','irisHip','point','firm',1),
    idle4:stance(-49,  9,-4, [ 3, 18, 5],[ 3,-4, 10], 'skirt','pinch','firm','firm',1),
    idle5:stance( 56,-12, 4, [-3,-28,-5],[ 1, 8,  7], 'loose','irisAway','firm','tap',1),
    rest1:stance( 55,-13, 5, [ 5,-23,-6],[ 0, 3,-11], 'irisHeart','irisAway','firm','tap',0),
    rest2:stance( 48, -9, 4, [-1,-18,-4],[-3,13,  9], 'irisTemple','irisBelt','firm','firm',1),
    rest3:stance(-59, 15,-4, [ 2, 28, 6],[ 1,-6,  6], 'irisBelt','back','spring','firm',1),
    rest4:stance(-52, 10,-5, [ 5, 19, 6],[ 4,-9, -9], 'irisWrap','irisCheek','firm','firm',-1),
    rest5:stance( 52,-12, 4, [ 1,-29,-7],[-2,10,  7], 'irisAway','skirt','firm','point',1),
    pose1:stance( 59,-16, 5, [-2,-27,-7],[-4, 5,-11], 'irisBelt','reach','firm','point'),
    pose2:stance(-52, 16,-5, [ 3, 24, 8],[ 2,-6, 10], 'skirt','irisHair','cross','firm'),
    pose3:stance( 56,  7, 4, [-2, 24,-6],[-5, 3, 10], 'bloom','irisBelt','firm','spring'),
    pose4:stance(-55, 11,-4, [ 3, 26, 7],[-4, 8, -8], 'sky','fan','off','firm'),
    pose5:stance( 57,-19, 4, [ 2,-34,-7],[ 0,-4,  7], 'irisCurl','irisBelt','firm','cross'),
    wave: stance( 39,  4, 4, [-1,-13,-5],[-3, 3,  7], 'greet','trail','firm','tap'),
    arms: stance( 24,  4, 2, [ 0,-11,-4],[ 2, 6,  9], 'open','float','firm','firm'),
    curtsy:stance(35, 4, 2, [ 1,-13,-3],[ 1, 3,  5], 'skirt','reach','firm','firm'),
    look: stance(-35, -6,-3, [ 2, 13, 5],[ 2,-4, -5], 'pinch','reach','firm','firm'),
    happy:stance( 32,  4, 3, [ 2,-16,-5],[ 0, 6, -6], 'irisCheek','irisHeart','firm','firm'),
    wow:  stance(-41, -6,-4, [-1, 17, 4],[-1,-6,  8], 'irisCheek','palm','tap','firm'),
  },
  yuna:{
    // Сдержанные длинные линии, закрытый локоть и точные касания.
    idle1:stance(-51, 13,-4, [ 1, 27, 4],[ 3,-4, -6], 'loose','yunaEar','front','close',-1),
    idle2:stance(-43, 11,-3, [ 0, 19, 5],[ 2, 8,  6], 'yunaAway','loose','close','close',0),
    idle3:stance( 53,-12, 4, [-2,-23,-4],[ 1,-5,  5], 'seam','trail','close','line',1),
    idle4:stance( 46,-17, 4, [ 1,-28,-5],[ 3, 3, -6], 'yunaLock','back','close','close',1),
    idle5:stance(-52, 14,-4, [ 3, 23, 4],[ 0,-7,  4], 'trail','yunaHip','cross','close',1),
    rest1:stance(-43, 11,-4, [ 1, 17, 4],[ 2, 2, -6], 'yunaOver','yunaUnder','close','close',0),
    rest2:stance( 54,-12, 4, [ 0,-19,-4],[ 0,-8,  6], 'yunaCheek','yunaWrap','close','cross',1),
    rest3:stance( 46,-17, 4, [-2,-29,-5],[ 1, 1, -3], 'trail','yunaPearl','close','close',-1),
    rest4:stance(-51,  9,-4, [ 3, 21, 4],[ 3,-3, -7], 'trail','yunaBelt','tap','close',1),
    rest5:stance(-46, 18,-3, [ 0, 34, 5],[ 3,-5,  4], 'back','clasp','close','close',0),
    pose1:stance(-54, 13,-5, [ 0, 27, 5],[ 2,-4, -8], 'yunaWrap','yunaHair','front','close'),
    pose2:stance( 55,-18, 4, [-2,-32,-5],[-1, 3,  7], 'yunaBelt','fan','close','cross'),
    pose3:stance(-52, 20,-4, [ 2, 30, 4],[ 1,-8, -6], 'show','yunaPearl','cross','close'),
    pose4:stance( 48,-14, 4, [ 0,-21,-4],[ 1,12,  6], 'arc','yunaWrap','close','line'),
    pose5:stance(-50,  9,-4, [ 0, 20, 5],[ 3, 4,  7], 'bloom','side','tap','close'),
    wave: stance(-34, -6,-3, [ 2, 17, 3],[ 2,-1, -5], 'seam','salute','line','close'),
    arms: stance(-25, -5,-2, [ 2, 12, 4],[ 2,-4, -5], 'low','open','close','close'),
    curtsy:stance(27, 3, 2, [ 1, 12,-4],[ 3,-4, -3], 'seam','pinch','close','close'),
    look: stance( 33,  7, 3, [ 2,-16,-4],[ 2, 3,  4], 'loose','seam','close','close'),
    happy:stance(-36, -4,-3, [ 0, 17, 3],[ 2,-2,  4], 'yunaWrap','yunaPearl','line','close'),
    wow:  stance( 34,  6, 3, [ 1,-18,-5],[ 0,-5, -6], 'yunaWrap','yunaCheek','close','line'),
  },
  amara:{
    // Поднятый подбородок, сильное бедро, длинная линия противоположного плеча.
    idle1:stance( 60,-12, 6, [-4,-26,-7],[-6, 4,  5], 'amaraHip','trail','stage','step',-1),
    idle2:stance( 54,-16, 5, [-3,-30,-5],[-5,-8, -6], 'amaraAway','back','stage','stage',1),
    idle3:stance(-56, 14,-5, [-3, 26, 7],[-5, 5, -7], 'skirt','side','off','stage',1),
    idle4:stance(-52, 18,-5, [-2, 31, 6],[-6,-4,  4], 'fan','amaraAway','stage','stage',-1),
    idle5:stance( 61,-14, 6, [-4,-28,-6],[-6, 7,  7], 'amaraBraid','back','stage','front',1),
    rest1:stance( 60,-13, 6, [-3,-28,-8],[-6, 2,  5], 'amaraHip','amaraPearl','stage','step',-1),
    rest2:stance( 57,-12, 6, [-4,-21,-6],[-6, 9, -4], 'amaraUnder','amaraOver','stage','stage',0),
    rest3:stance(-57, 14,-6, [-2, 28, 7],[-7,-1, -5], 'reach','amaraHip','front','stage',1),
    rest4:stance(-50, 11,-5, [-3, 21, 7],[-6, 6,  5], 'back','amaraCheek','stage','stage',-1),
    rest5:stance( 59,-14, 5, [-4,-29,-5],[-4,-3, -8], 'amaraHeart','skirt','stage','tap',1),
    pose1:stance(-61, 14,-6, [-3, 28, 8],[-6,-5, -6], 'reach','amaraWrap','off','stage'),
    pose2:stance( 60,-12, 5, [-3,-26,-6],[-4, 6,  8], 'amaraPearl','show','stage','front'),
    pose3:stance(-59, 19,-5, [-4, 32, 5],[-6, 2, -7], 'amaraAway','amaraBraid','step','stage'),
    pose4:stance( 58,-14, 6, [-2,-27,-8],[-6,-9,  6], 'show','arc','stage','point'),
    pose5:stance(-60, 13,-6, [-5, 23, 7],[-6, 2, -5], 'amaraTemple','fan','cross','stage'),
    wave: stance( 60,  9, 6, [-3,-21,-7],[-6, 2,  5], 'queen','back','stage','line'),
    arms: stance( 38,  6, 3, [-3,-15,-4],[-6, 3,  4], 'float','low','stage','stage'),
    curtsy:stance(42, 6, 4, [-3,-15,-4],[-6, 3,  4], 'amaraHeart','fan','stage','stage'),
    look: stance(-42, -7,-4, [-4, 21, 6],[-5,-4,  6], 'show','amaraHip','stage','stage'),
    happy:stance( 44,  8, 4, [-3,-19,-5],[-5, 6, -5], 'reach','amaraPearl','stage','line'),
    wow:  stance(-53, -7,-5, [-4, 22, 6],[-6,-2,  5], 'amaraCheek','amaraHip','front','stage'),
  },
};

const STYLE={
  iris:{roll:0,rest:6.42,cross:1.23,sway:.008,breath:2.22,bob:.014,carry:.078,heel:.56,width:.046,arc:.038,swing:.351,hip:.168,drop:.115,bow:.27,scan:.41,greet:1,wave:.478,turns:['wide','tuck','line','hips','crown','waist','arch']},
  yuna:{roll:-13,rest:7.33,cross:1.32,sway:.004,breath:1.91,bob:.003,carry:.032,heel:.386,width:.041,arc:.021,swing:.184,hip:.089,drop:.073,bow:.293,scan:.344,greet:-1,wave:.245,turns:['arch','crown','waist','tuck','wide','hips','line']},
  amara:{roll:-15,rest:7.91,cross:1.38,sway:.006,breath:1.69,bob:.005,carry:.052,heel:.447,width:.031,arc:.046,swing:.268,hip:.182,drop:.089,bow:.18,scan:.29,greet:1,wave:.325,turns:['hips','crown','line','tuck','arch','wide','waist']},
};

function lean(p,x,y,z,k) {
  p.x=mix(p.x,x,k);p.y=mix(p.y,y,k);p.z=mix(p.z,z,k);
}
function feet(p,s,phase,style) {
  // Длина шага у всех музыкальная. Во время опоры подошва проходит
  // ровно столько, сколько проехала группа, даже при переменной скорости.
  const x=(phase+(s>0?0:.5))%1,t=clamp((x-.5)*2),flight=sin(Math.PI*t)**2;
  const z=CFG.stride*(.25-x+smooth(0,1,t));
  const toe=pulse(.375,.57,.60,.84,x),heel=pulse(.77,.94,1,1.08,x)+smooth(.089,0,x);
  p.foot.set(s*(style.width+style.arc*flight),style.carry*flight,z-.017);
  p.angles.x=style.heel*(toe-.265*heel);p.angles.y=s*.045;
}
// В reveal группа подъезжает до z=0 с торможением. Шаг укорачивается
// по оставшемуся расстоянию и доигрывается даже при ранней смене клипа на idle.
function stopStep(p,phase,z,style){
  const half=CFG.stride*.5;
  feet(p.left,1,phase,style);feet(p.right,-1,phase,style);
  if(z<-.5*half)return;
  const u=clamp(1+z/(.5*half)),s=smooth(0,1,u),fly=sin(Math.PI*u)**2;
  p.left.foot.set(style.width,0,-.017-z);
  p.left.angles.x=0;p.left.angles.y=.045;
  p.right.foot.set(-style.width-.02*s-style.arc*fly,style.carry*fly,-.017-half-z+(half-.051)*s);
  p.right.angles.x=style.heel*pulse(-.5,.28,.39,1,u);p.right.angles.y=-.045-.205*s;
}
function gesture(g,p,s,t) {
  const wave=sin(t*1.63+s*.48+g.offset),style=g.style;
  const row=g.row,a=s>0?row.L:row.R,foot=s>0?row.left:row.right;
  const spread=g.spread,room=g.room;
  p.foot.set(s*mix(68,foot[0],room)*.001,0,mix(-20,foot[1],room)*.001);
  p.angles.set(foot[3]*room*RAD,foot[2]*s*RAD,a.grip+.049*wave,a.bend+a.db*spread);
  p.hand.set(a.x+a.dx*spread,a.y+a.dy*spread,a.z+a.dz*spread);
  p.shoulder.set(a.lift+.016*g.breath,a.front,a.roll);
  p.wrist.set(a.flex,a.twist,a.tip,0);p.touch.copy(a.touch);p.belt.copy(a.belt);p.elbow.set(0,0,0,0);
  p.belt.x+=a.wide.x*spread;p.belt.y+=a.wide.y*spread;p.belt.z+=a.wide.z*spread;

  // При вдохе ведёт ключица. Кисти не раскачиваются одинаковым маятником.
  p.hand.y+=.007*wave;p.wrist.z+=.021*wave;
  if(g.walk){
    p.touch.w=p.belt.w=0;
    const c=s*cos(TAU*g.phase-.12),swing=.078-style.swing*c;
    if(g.royal&&s>0){
      p.hand.y+=.027*c;p.shoulder.y-=.03*c;
    }else{
      const dx=.198+.032*(1-c*c)+spread*.319+g.ease;
      p.hand.set(dx,-sqrt(.959-dx*dx-swing*swing),swing+.06*spread);
      p.angles.w=-1.38-.16*swing;p.wrist.set(-.055,.69,.072,0);p.angles.z=.84;
      p.shoulder.set(.011,-.081*c,.17);
    }
    feet(p,s,g.phase,style);
  }else if(g.name==='wave'&&s===style.greet){
    // Локоть опережает запястье, кончики пальцев догоняют его на полудоле.
    const phi=g.greet,lead=cos(phi+.51),lag=cos(phi-.16);
    p.hand.x+=.143*style.wave*lead;p.hand.y-=.022*lead*lead;p.hand.z+=.022*sin(phi);
    p.shoulder.x+=.025*lead;p.angles.z+=.087*sin(phi-.41);
    p.wrist.w=-s*min(style.wave,.30)*lag;
  }else if(g.name==='arms'){
    p.hand.y-=.027*wave;
  }else if(g.fidget>0&&row.move===s){
    // Уже поднятая рука трогает прядь, опущенная ведёт вдоль бокового шва.
    const k=g.fidget,high=a.y>-.13;
    p.hand.x+=k*(high?-.018:.04);p.hand.y+=k*(high?.049:.072);
    p.hand.z+=k*(high?.018:.045);p.wrist.z+=k*(high?.083:-.069);
    p.angles.z+=k*(high?.22:-.13);
    if(a.touch.w){p.touch.y+=.021*k*a.stroke;p.touch.z-=.013*k*a.stroke;}
  }
  if(g.curtsy>0&&s<0){
    p.foot.x+=.094*g.curtsy;
    p.foot.y=.048*g.step;
    p.foot.z-=.242*g.curtsy;
    p.angles.x+=.49*g.curtsy;
    p.angles.y+=.026*g.curtsy;
  }
  if(g.bow>0){
    p.hand.x+=.064*g.bow;p.hand.y+=.04*g.bow;p.shoulder.y+=.063*g.bow;
  }
  if(g.peek>0){
    const free=g.peek*(1-p.belt.w);   // рука на талии остаётся на талии
    p.hand.x+=(.069+.048*s*g.scan)*free;
    p.hand.y+=.061*free;p.hand.z+=(.079-.047*s*g.scan)*free;
    p.shoulder.y+=.077*g.peek;
  }
  if(g.joy>0){
    const open=g.joy*(1-g.tuck);
    lean(p.hand,.68-.18*g.soft,-.48+.134*s*g.royal,.391,open);
    p.angles.w=mix(p.angles.w,-2.36,open);p.touch.w*=1-open;p.belt.w*=1-open;
    p.hand.y+=.037*g.joy*g.bounce;
    p.shoulder.x+=.055*g.joy;p.angles.z-=.16*g.joy;
  }
  if(g.wow>0){
    p.shoulder.x+=.056*g.wow;p.shoulder.y+=.064*g.wow;
  }
}
function spinArm(g,p,s,t){
  const wave=sin(t*1.63+s*.48+g.offset);
  if(g.twirl>0){
    const v=g.twirl,a=s*g.direction;
    // Ускорение идёт от корпуса к кончикам пальцев. Ладони выходят
    // на полную ширину чуть позже раскрытия юбки и отхода камеры.
    const opening=smooth(.41,.89,g.opening),f=g.figure;
    let x=.711+.184*opening,y=.042+.128*a+.068*wave,z=.188+.162*a,bend=-2.65;
    let flex=-.057,twist=mix(.66,.267,opening),tip=-.217,lift=.12,front=.02,roll=mix(-.246,.159,opening);
    if(f){
      // Сперва руки раскрываются, потом складываются в фигуру: из любой стойки путь один.
      const k=g.form*smooth(.2,.62,g.opening),lead=.5+.5*a,L=f.lead,T=f.trail,own=q=>mix(T[q],L[q],lead),to=(u,q)=>mix(u,own(q),k),room=k*g.spread;
      x=to(x,'x')+room*own('dx');y=to(y,'y')+room*own('dy')+(L.y>0?.021*k*lead*wave:0);z=to(z,'z')+room*own('dz');bend=to(bend,'bend');   // дышит только поднятая рука: та, что лежит на платье, по нему не ездит
      flex=to(flex,'flex');twist=to(twist,'twist');tip=to(tip,'tip');
      lift=to(lift,'lift');front=to(front,'front');roll=to(roll,'roll');
      p.angles.z=mix(p.angles.z,own('grip'),k*v);
    }
    away.copy(p.hand);const was=p.angles.w;
    p.hand.set(x,y,z);p.angles.w=bend;swing(p,away,was,v,g.spread);
    p.wrist.w*=1-v;p.touch.w*=1-v;p.belt.w*=1-v;
    lean(p.wrist,flex,twist,tip,v);
    lean(p.shoulder,lift,front,roll,v);
  }
  if(g.plant>0){
    // Сначала левая нога переступает на ось. Правая сохраняет точку опоры
    // в мире до переноса веса, затем уходит за спину. На выходе — наоборот.
    const k=smooth(0,.61,g.plant),lift=smooth(.61,1,g.plant);
    if(s>0){
      lean(p.foot,g.sole.pivotX,0,g.sole.pivotZ,k);
      p.foot.y+=.034*4*k*(1-k);
      lean(p.angles,CFG.pivotPitch,CFG.pivotYaw,.52,k);
    }else{
      const delta=clamp(g.yaw-g.stepYaw,-1.2,1.2),c=cos(delta),sn=sin(delta);
      const x=p.foot.x,z=p.foot.z;
      p.foot.set(c*x-sn*z,p.foot.y,sn*x+c*z);
      p.angles.y-=delta;
      lean(p.foot,-.099,.044+.053*g.twirl,-.244,lift);
      lean(p.angles,.38+.124*g.twirl,-.32,.52,lift);
    }
  }
}

function collect(g,t,age,travel) {
  const name=g.name;
  g.phase=(travel/CFG.stride+.25)%1;
  g.walk=name==='walk'?1:0;
  g.breath=sin(t*g.style.breath+g.offset)+.14*sin(t*3.98+g.offset);
  g.bow=name==='curtsy'?pulse(.045,.87,1.11,1.94,age):0;
  g.curtsy=name==='curtsy'?pulse(0,.64,1.24,2,age):0;
  g.step=g.curtsy*(1-g.curtsy)*4;
  g.peek=name==='look'?pulse(0,.51,1.3,1.9,age):0;
  g.scan=sin(age*3.42-1.42);
  g.joy=name==='happy'?pulse(0,.38,1.16,1.70,age):0;
  g.tuck=name==='happy'?pulse(.17,.61,1.02,1.56,age):0;
  g.bounce=sin(age*12.7-4.1);
  g.wow=name==='wow'?pulse(.014,.24,.944,1.6,age):0;
  g.greet=name==='wave'?age*CFG.waveRate:0;
  g.fidget=g.auto?pulse(2.28,3.05,3.39,4.23,age)*g.free:0;
  g.glance=g.auto?pulse(2.02,2.7,3.41,4.41,age)*g.free:0;
}
function posture(p,g,t) {
  const row=g.row,style=g.style,phase=g.phase*TAU;
  const swing=sin(t*.923+g.offset*.67),breath=g.breath,rock=sin(t*.69+g.offset);
  const {bow,peek,joy,wow,soft,royal}=g;
  const dip=style.drop*bow+(.013-.005*soft-.006*royal)*joy*(1-g.bounce);
  const check=g.glance*(row.move?.47:1);
  // Длинной юбке оставляем меньше хода внизу. Недостающий поворот таза
  // берёт на себя спина, чтобы плечи и взгляд сохранили свой азимут.
  const calm=g.auto?g.calm:0,yaw=row.yaw+.013*swing,turn=.6*calm*yaw;
  g.room=1-.65*calm;
  p.hips.set((row.shift+style.sway*rock)*g.room+.021*bow,-.006-dip-.005*peek+.0018*breath,.019*bow+.012*peek);
  p.tilt.set(-.022+.008*breath,yaw-turn,row.roll+.011*rock+.022*bow);
  p.back.set(.022+row.bend-.019*breath+style.bow*bow+.091*peek-.046*wow+.037*check,
    row.turn+turn-.023*swing-.094*peek*g.scan,row.lean+.016*swing+.048*joy);
  p.head.set(row.nod+.022*swing-.15*bow+style.scan*peek-.052*joy-.046*wow+.094*check,
    row.look+.049*cos(t*1.37+g.offset)+.25*peek*g.scan+.097*g.glance*row.move,
    row.tilt-.032*rock-.077*joy+.073*peek*g.scan+.066*wow+.042*g.glance);
  if(g.walk){
    const stride=cos(phase),sway=sin(phase);
    p.hips.set((.022-.012*soft+.009*royal)*sway,-.006-style.bob*(1+cos(2*phase)),0);
    p.tilt.set(-.022,-style.hip*stride,(.048-.022*soft+.025*royal)*sway);
    p.back.set(.027-.029*royal+.011*cos(2*phase),(style.hip+.087-.04*soft)*stride,(-.082+.032*soft-.036*royal)*sway);
    p.head.set(.006+.014*cos(phase*2)-.05*royal,(-.069+.027*soft)*stride,.021*sway);
  }
  if(g.name==='wave'){
    p.back.z+=.014*cos(g.greet+.75);
    p.head.z-=.017*cos(g.greet);
  }
  gesture(g,p.left,1,t);gesture(g,p.right,-1,t);
}
const NONE=[0,0,0];
function spinPose(p,g,t){
  const tw=g.twirl;
  if(tw){
    const spot=clamp(-1.07*sin(g.yaw),-.647,.647);
    lean(p.hips,.003,.022,0,tw);
    lean(p.tilt,-.035,.053*g.direction,.019*g.direction,tw);
    const f=g.figure,k=f?g.form*smooth(.2,.62,g.opening)*RAD:0,B=f?f.back:NONE,H=f?f.head:NONE;
    lean(p.back,-.016+k*B[0],-.14*g.direction,(-.059+k*B[2])*g.direction,tw);
    lean(p.head,-.043+k*H[0],spot,(.069+k*H[2])*g.direction,tw);
  }
  spinArm(g,p.left,1,t);spinArm(g,p.right,-1,t);
}

// Смена стойки. В первой половине шага свободна прежняя нога, во второй
// переносим прежнюю опору. В начале и конце каждого переноса скорость нулевая.
function place(to,from,t,first){
  const step=first?smooth(.012,.455,t):smooth(.545,.988,t);
  const dist=from.foot.distanceTo(to.foot)+.13*(abs(from.angles.x-to.angles.x)+abs(from.angles.y-to.angles.y));
  to.foot.lerp(from.foot,1-step);
  to.foot.y+=min(.026,dist*.31)*4*step*(1-step);
  to.angles.x=mix(from.angles.x,to.angles.x,step);
  to.angles.y=mix(from.angles.y,to.angles.y,step);
}
// Рука между двумя позами. Плечо и предплечье идут каждое своей дугой, как кости. Если вести кисть по прямой, а локоть
// крутить вокруг неё, на полпути он взлетает выше плеча, а кисть повисает под ним.
const UPPER=.53;   // доля плеча в длине руки
// Опоры дуги, направления плеча и предплечья, X наружу. Из-за спины рука сперва отходит назад и в сторону (rear), потом идёт
// вдоль бока вперёд (low) или выносит кисть перед собой, к голове (high). Если начало и конец смотрят врозь — через сторону (wide).
const VIA={rear:[.13,-.8,-.38, .82,-.02,-.87],low:[.36,-1.13,.36, .51,-.57,.57],high:[.5,-1.23,.11, .71,.12,1.14],wide:[.94,-.19,.45, .93,.23,.97],fold:.75,skirt:[.22,0,.3,.6]};
const D0=new V(),D1=new V(),F0=new V(),F1=new V(),bone=new V(),away=new V();
function split(h,w,d,f){
  const n=h.length(),l=min(n,.985),c=(UPPER*UPPER-(1-UPPER)**2+l*l)/(2*l),r=sqrt(max(0,UPPER*UPPER-c*c));
  const y=cos(w),z=sin(w),k=(h.y*y+h.z*z)/n,q=k/(n+h.x);
  bone.set(-k,y-h.y*q,z-h.z*q).multiplyScalar(r);
  d.copy(h).multiplyScalar(c/n).add(bone).multiplyScalar(1/UPPER);
  f.copy(h).multiplyScalar((l-c)/n).sub(bone).multiplyScalar(1/(1-UPPER));
}
// Рука за спиной или на бедре пальцами назад.
const rear=h=>smooth(.02,-.12,h.z)*smooth(-.1,-.28,h.y)*smooth(.27,.13,h.x);
// Кубическая дуга между направлениями a и b. rear > 0 — из-за спины вперёд, < 0 — вперёд-назад, 0 — напрямик.
function between(d,a,b,u,rear,high,side,i,out,up){
  const k=1-u,m=3*u*k,via=abs(rear),flip=rear<0,L=VIA.low,H=VIA.high,B=VIA.rear,W=VIA.wide,far=4*u*k*(1-via)*.25*(1-a.dot(b))**2;
  const one=j=>{
    const x=j<1?a.x:j<2?a.y:a.z,y=j<1?b.x:j<2?b.y:b.z,q=j<1?out:j<2?up:0;
    const back=B[i+j]+q,front=mix(mix(L[i+j],H[i+j],high)+q,flip?x:y,side),line=mix(x,y,u);
    return line+via*(m*(k*((flip?front:back)-mix(x,y,1/3))+u*((flip?back:front)-mix(x,y,2/3))))+far*W[i+j];
  };
  return d.set(one(0),one(1),one(2)).normalize();
}
// p.hand и p.angles.w становятся рукой на доле u пути из a (локоть wa). Возвращает, насколько рука сейчас опущена.
function swing(p,a,wa,u,spread){
  const h=p.hand,arc=4*u*(1-u),via=rear(a)-rear(h),high=smooth(-.2,.3,max(a.y,h.y)),K=VIA.skirt;
  const side=smooth(.12,-.12,(via>0?h:a).z)*(1-high);   // рука и так опущена вдоль бока: вперёд ей не нужно
  split(a,wa,D0,F0);split(h,p.angles.w,D1,F1);
  between(D1,D0,D1,u,via,high,side,0,K[0]*spread,K[1]*spread);
  between(F1,F0,F1,u,via,high,side,3,K[2]*spread,K[3]*spread);
  // Локоть не складывается сильнее, чем у живой руки.
  const fold=-D1.dot(F1)-VIA.fold;
  if(fold>0&&arc>0)F1.addScaledVector(D1,min(1,arc*4)*fold*1.6).normalize();
  h.copy(D1).multiplyScalar(UPPER).addScaledVector(F1,1-UPPER);
  // По пути от талии к виску огибаем плечо снаружи.
  const detour=arc*smooth(.57,.19,h.length());
  h.x+=detour*.29;h.z+=detour*.13;
  const n=bone.copy(h).normalize(),k=D1.x+(D1.y*n.y+D1.z*n.z)/(1+n.x);
  p.angles.w=Math.atan2(D1.z-k*n.z,D1.y-k*n.y);p.elbow.set(D1.x,D1.y,D1.z,smooth(0,.3,arc));
  return arc*abs(via);
}
function pass(to,from,u,spread){
  const k=1-u,c=to.wrist,o=from.wrist,x=(c.x+o.x)*.5,y=(c.y+o.y)*.5,z=(c.z+o.z)*.5,via=swing(to,from.hand,from.angles.w,u,spread);
  c.lerp(o,k);c.x+=via*(-.07-x);c.y+=via*(.63-y);c.z+=via*(.16-z);   // опущенная ладонь смотрит на бедро
  to.shoulder.lerp(from.shoulder,k);to.touch.lerp(from.touch,k);
  to.angles.z=mix(from.angles.z,to.angles.z,u);
  // Место касания на теле не ползёт: прежнее отпускаем, новое берём. С одного на другое — по воздуху.
  const p=from.belt,q=to.belt,both=p.w>0&&q.w>0,far=both?min(1,12*Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)):0;
  const old=both?u<.5:p.w>0,w=both?mix(mix(p.w,q.w,u),old?p.w*(1-2*u):q.w*(2*u-1),far):old?p.w*k:q.w*u;
  if(both&&far<1)q.lerp(p,k);else if(old)q.copy(p);
  q.w=w;
}
function transfer(p,from,age,fade,legs,curtsy,spread){
  if(age<fade){
    const u=smooth(0,fade,age);
    p.head.lerp(from.head,1-u);p.back.lerp(from.back,1-u);
    pass(p.left,from.left,u,spread);pass(p.right,from.right,u,spread);
  }
  if(age<legs){
    const t=age/legs,u=smooth(0,1,t),first=curtsy||from.hips.x<0;
    p.hips.lerp(from.hips,1-u);p.tilt.lerp(from.tilt,1-u);
    place(p.left,from.left,t,first);place(p.right,from.right,t,!first);
  }
}

// Веки, улыбка, челюсть, губы, брови, румянец, наклон, кивок, взгляд по Y,
// асимметрия бровей, растерянность, взгляд по X и поворот головы.
const MOODS={
  neutral:[0,0,0,0,0,0,0,0,0,0,0,0,0],
  smile:[.048,.81,0,0,.113,.39,-.029,-.006,.006,0,0,0,0],
  joy:[.126,1,.81,0,.261,.87,-.065,-.028,.037,0,0,0,0],
  wow:[0,.09,.928,.918,.965,.35,.017,-.036,.016,0,0,0,0],
  shy:[.126,.648,0,.042,.044,.96,.095,.113,-.194,0,0,0,0],
  doubt:[.079,0,0,.129,0,.04,-.097,.042,.065,.98,0,.615,-.107],
  oops:[0,0,.397,.57,.45,.53,.105,.063,.078,0,.84,-.114,.062],
};
function mimic(mesh,group,fit,skin) {
  const values=mesh.morphTargetInfluences,m=new Float64Array(MOODS.neutral.length);
  const goal=m.slice(),speed=m.slice();
  let tracking=0,start=0,at=0,dur=0,target=null,ay=0,ax=0,gx=0,gy=0;
  const inv=new THREE.Matrix4(),local=new V();
  const face=mesh.userData.face;
  const eyeY=face?face.base[0]+face.base[1]*face.eye[1]:fit.height*.92;
  const eyeZ=face?face.base[2]+face.base[1]*face.eye[2]:.124;
  function set(name,sec,now,amount){
    // У числовой шкалы ноль — лёгкая улыбка, единица — открытая радость.
    const warm=typeof name==='number'||(amount!=null&&(name==='smile'||name==='joy'));
    if(warm){
      const k=clamp(typeof name==='number'?name:amount);
      for(let i=0;i<m.length;i++)goal[i]=mix(MOODS.smile[i],MOODS.joy[i],k);
    }else goal.set(MOODS[name]||MOODS.neutral);
    at=start=now;dur=sec;
    if(!(sec>0)){m.set(goal);speed.fill(0);dur=0;}
  }
  function approach(t){
    if(!dur)return;
    if(t-start>=dur){m.set(goal);speed.fill(0);dur=0;return;}
    // Точное решение пружины с критическим затуханием. При смене цели
    // сохраняются и значение, и скорость. Частые вызовы не замораживают улыбку.
    const dt=max(0,t-at),k=7.6/dur,e=Math.exp(-k*dt);
    at=t;
    for(let i=0;i<m.length;i++){
      const gap=m[i]-goal[i],s=speed[i]+k*gap;
      m[i]=goal[i]+e*(gap+dt*s);
      speed[i]=e*(speed[i]-k*dt*s);
    }
  }
  function apply(g,p,dt,t){
    approach(t);
    const happy=max(g.joy,g.twirl*.81);
    const strength=max(happy,g.wow,g.peek*.684,g.bow*.694);
    const auto=g.wow>0?MOODS.wow:g.bow>0?MOODS.shy:g.peek>0?MOODS.smile:MOODS.joy;
    const blush=mix(m[5],auto[5],strength);
    p.head.z+=mix(m[6],auto[6],strength);
    p.head.x+=mix(m[7],auto[7],strength);
    let pitch=0,yaw=0;
    if(target){
      group.updateWorldMatrix(true,false);
      local.copy(target).applyMatrix4(inv.copy(group.matrixWorld).invert());
      local.x-=p.hips.x;local.y-=eyeY+p.hips.y;local.z-=eyeZ+p.hips.z;
      // Точка на юбке бывает прямо под глазами и даже позади них.
      // Смягчаем азимут у вертикали, чтобы взгляд не метался от шва к шву.
      const z=max(local.z,.064,.30*abs(local.y));
      yaw=clamp(Math.atan2(local.x,z),-1.11,1.11);
      const down=-Math.atan2(local.y,Math.hypot(local.x,max(.36,local.z)));
      pitch=clamp(down-.32*max(0,down-.61),-.73,1.15);
    }
    const dampHead=1-Math.exp(-dt*9.1);
    tracking=mix(tracking,target?1:0,dampHead);
    p.head.y*=1-tracking;p.head.x*=1-.75*tracking;
    yaw-=g.chestYaw*tracking*.63;
    const reading=smooth(.15,.83,pitch);
    ax=mix(ax,pitch*(.54-.201*reading),dampHead);ay=mix(ay,yaw*.562,dampHead);
    p.head.x+=ax;p.head.y+=ay+m[12]*(1-strength);
    // Глаза переводятся раньше поворота головы и ненадолго задерживаются
    // на предмете. Микросаккады в покое повторяются вместе с записью.
    const s=(t+g.offset)%7.317;
    const dart=pulse(.82,.89,1.28,1.4,s)-pulse(4.4,4.52,5.47,5.58,s);
    const ref=target?0:1-g.twirl;
    // Сомневаясь, отводит глаза в сторону, пока подбородок следует за тканью.
    const doubt=m[9]*(1-strength);
    const side=m[11]*(1-strength);
    const dx=(yaw-ay)*(1.51-.67*doubt)+g.peek*g.scan*.54+ref*(dart*.188+.052*sin(2.16*t))-.28*g.twirl*sin(g.yaw)+side;
    const dy=(ax-pitch)*(1.04-(.422+.081*doubt+.134*m[3])*reading)-.046*g.royal+mix(m[8],auto[8],strength)-g.peek*.32-.11*g.bow-.154*g.glance+ref*(.044*cos(t*2.39)-.05*dart);
    gx=damp(gx,clamp(dx,-.765,.765),31,dt);
    gy=damp(gy,clamp(dy,-.566,.48),29,dt);
    skin.gaze.set(gx,gy);
    const clock=t%10.817;
    const blink=max(pulse(.667,.742,.774,.91,clock),pulse(4.03,4.103,4.14,4.309,clock),
      pulse(4.369,4.44,4.452,4.574,clock)*.8,pulse(7.885,7.955,7.983,8.124,clock));
    const blinkLead=max(blink,g.bow**5*.85,g.joy*max(0,g.bounce)**4*.45);
    const squint=clamp(mix(m[0],auto[0],strength)+max(0,-gy)*.109);
    skin.blink.value=mix(squint,1,blinkLead);
    skin.flush.value=clamp(blush);
    if(values){
      values[0]=skin.blink.value;
      values[1]=clamp(mix(m[1],auto[1],strength)*(1-.16*g.soft));
      values[2]=clamp(mix(m[2],auto[2],strength)*(1-.1*g.soft)+g.joy*g.bounce*.061);
      values[3]=clamp(mix(m[3],auto[3],strength));
      values[4]=clamp(mix(m[4],auto[4],strength)*(1-blink*.88)+max(0,gy)*.35);
      if(values.length>=7){
        values[5]=clamp(m[9]*(1-strength));
        values[6]=clamp(m[10]*(1-strength));
      }
    }
  }
  return {set,apply,look(v){target=v;}};
}

export async function loadHeroine(id,{stage}={}) {
  const turn=(big)=>stage?.turn?.(big);   // между кусками сборки кадр отдаём игре
  const {group,mesh,fit,bones:b}=await model(id);
  await turn(true);group.name='heroine:'+id;
  mesh.geometry.computeBoundingSphere();mesh.boundingSphere=mesh.geometry.boundingSphere.clone();   // по нему three только сортирует; сам он счёл бы его по костям, а это десятки миллисекунд
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;
  const skin=surface(mesh,fit,id);await turn();
  const expression=mimic(mesh,group,fit,skin);await turn();
  const rows=STANCES[id]||STANCES.iris,style=STYLE[id]||STYLE.iris;
  const roll=style.roll*RAD;
  const left=limb(mesh,b,'L',roll,fit);await turn();const right=limb(mesh,b,'R',roll,fit);await turn();
  const caps=colliders(b,fit,left.sole),raw=pose(),turned=pose(),startPose=pose(),headPose={head:new V(),hips:null},base=b.hips.position.clone();
  const g={name:'idle',row:rows.idle1,style,free:1,auto:IDLES,twirl:0,drive:0,plant:0,stepYaw:0,opening:0,sole:left.sole,spread:0,direction:1,soft:id==='yuna'?1:0,royal:id==='amara'?1:0,
    figure:null,form:0,calm:0,room:1,ease:.026*smooth(.88,1.01,fit.measure?.hips||.91),
    offset:id==='yuna'?1.82:id==='amara'?4.17:0};
  const travel=new V(),from=new V(),forward=new V();
  const levelFoot=new Q(),axisZ=new V(0,0,1);
  let start=0,now=0,rate=1,fade=0,done=null,spin=0,spread=0,moving=false,walkStart=null,runway=false,finishing=false,disposed=false;
  let snapArms=true;
  // Два независимых цикла. play("idle") оставляет платье открытым для руки,
  // play("rest") разрешает свободные жесты. Именованная стойка остаётся для фото.
  let calm=0,landing=0,idle=-1,rest=-1,stanceName='idle1',until=0,next=style.rest,legs=0;
  // Каждый новый взмах — следующая фигура. Сменилась на лету — руки проходят через раскрытые.
  let turns=0,want=null,whirling=false;
  const mine=a=>typeof a==='string'?A[id+a]:a,round=style.turns.map(n=>TURNS[n]&&{...TURNS[n],lead:mine(TURNS[n].lead),trail:mine(TURNS[n].trail)});
  const figure=()=>round[turns%round.length];
  function select(name){
    g.auto=name==='idle'?IDLES:name==='rest'?RESTS:null;
    if(g.auto){
      const i=name==='idle'?(idle=(idle+1)%IDLES.length):(rest=(rest+1)%RESTS.length);
      stanceName=g.auto[i];
      next=now+style.rest+(i*3%5)*.39;
    }else{
      stanceName=name;
      const i=IDLES.indexOf(name),r=RESTS.indexOf(name);
      if(i>=0)idle=i;
      if(r>=0)rest=r;
    }
    g.row=rows[stanceName]||rows.idle1;
  }
  function play(name,{fade:f=.35,speed=1}={}){
    done?.();
    copyPose(startPose,raw);
    if(runway&&(g.name==='walk'||finishing)&&abs(group.position.z)<.001){
      // Сцена может поставить группу в 0 и тут же включить поклон, минуя
      // последний update() walk. В начальную позу перехода берём завершённый шаг.
      stopStep(startPose,.25,0,style);
    }
    finishing=runway&&g.name==='walk'&&(name==='idle'||name==='rest')&&group.position.z>-.44&&group.position.z<-.001;
    const changing=g.auto&&(name==='idle'||name==='rest');
    g.name=name;start=now;rate=max(.01,speed);
    fade=f?max(f,changing?style.cross:name==='wave'?.46:SNAPS.includes(name)?.32:.47):0;
    if(!fade)snapArms=true;
    landing=0;
    legs=name==='walk'?fade:!f||name==='curtsy'?f:max(.97,fade);
    select(name);
    if(name==='walk'){
      moving=false;walkStart=null;from.copy(group.position);forward.set(0,0,1).applyQuaternion(group.quaternion);
      runway=group.position.z<-.4&&forward.z>.999;
    }
    log('event','heroine.play',name);
    return new Promise(resolve=>{done=resolve;});
  }
  function update(dt,t) {
    if(disposed)return;
    now=t;
    g.calm=damp(g.calm,calm,6,dt);
    g.free=damp(g.free,now<until||g.focus?0:1,12,dt);
    if(g.auto&&now>=next&&now>=until&&abs(spin)<.03&&g.twirl<.01&&!finishing){
      copyPose(startPose,raw);
      start=now;rate=1;landing=0;legs=fade=style.cross*(1+.4*g.calm);select(g.name);
    }
    const age=max(0,t-start),u=age*rate,dur=CFG.duration[g.name];
    if(done&&(dur?u>=dur:age>=fade)){
      const resolve=done;done=null;resolve();
    }
    if(g.plant===0||g.plant===1)g.stepYaw=group.rotation.y;
    if(spin)group.rotation.y+=spin*dt;
    g.yaw=group.rotation.y;
    const turning=abs(spin)>(g.plant>0?.36:.92);
    g.plant=clamp(g.plant+(turning?5.2:-3.86)*dt);
    if(!whirling&&abs(spin)>1.8){whirling=true;want=figure();turns++;}
    else if(whirling&&!turning&&g.twirl<.03)whirling=false;
    if(g.figure!==want){
      g.form=g.twirl<.03?0:damp(g.form,0,8,dt);
      if(g.form<.04){g.figure=want;g.form=0;}
    }else g.form=damp(g.form,1,7,dt);
    if(abs(spin)>.02)g.direction=damp(g.direction,Math.sign(spin),13,dt);
    g.drive=damp(g.drive,smooth(.23,4.4,abs(spin)),spin?6.6:6.8,dt);
    g.twirl=damp(g.twirl,g.drive,9.3,dt);
    g.opening=damp(g.opening,g.twirl,2.38,dt);
    g.spread=damp(g.spread,spread,10,dt);
    const distance=travel.subVectors(group.position,from).dot(forward);
    if(abs(distance)>.0001)moving=true;
    if(walkStart===null)walkStart=t;
    collect(g,t,u,moving?max(0,distance):max(0,t-walkStart)*rate*CFG.walk);
    if(runway&&(moving||t===walkStart)&&(g.name==='walk'||finishing)){
      g.phase=(group.position.z/CFG.stride+.25+100)%1;
    }
    posture(raw,g,t);
    if(age<fade||age<legs)transfer(raw,startPose,age,fade,legs,g.curtsy>0,g.spread);
    if(runway&&(moving||t===walkStart)&&(g.name==='walk'||finishing))stopStep(raw,g.phase,group.position.z,style);
    if(finishing&&group.position.z>=-.00001){
      // В показе до первой позы бывает пауза. После остановки переставляем
      // ноги с последнего реального шага, отсчитывая перенос от стука каблука.
      finishing=false;landing=t;legs=0;
      copyPose(startPose,raw);
    }
    if(landing&&t-landing<.98){
      const step=(t-landing)/.98;
      place(raw.left,startPose.left,step,false);place(raw.right,startPose.right,step,true);
    }
    const p=g.twirl>.0001||g.plant>0?turned:raw;
    if(p===turned){copyPose(p,raw);spinPose(p,g,t);}
    headPose.hips=p.hips;
    g.chestYaw=p.tilt.y+p.back.y;
    b.hips.position.copy(base).add(p.hips);
    const hip=b.hips.position,rot=b.hips.quaternion;
    b.hips.rotation.set(p.tilt.x,p.tilt.y,p.tilt.z,'YXZ');
    // На остановке сцена качает всю группу по Z. Пол остаётся горизонтальным.
    const level=group.rotation.z?levelFoot.setFromAxisAngle(axisZ,-group.rotation.z):null;
    hip.y=min(hip.y,left.support(p.left,hip,rot,level),right.support(p.right,hip,rot,level));
    const back=p.back;
    b.spine.rotation.set(.28*back.x,.21*back.y,.47*back.z);
    b.spine1.rotation.set(.34*back.x,.33*back.y,.31*back.z);
    b.chest.rotation.set(.38*back.x,.46*back.y,.22*back.z);
    // Голова раньше рук: рука у волос держится за неё.
    const a=headPose.head.copy(p.head);
    expression.apply(g,headPose,dt,t);
    b.neck.rotation.set(.318*a.x,.34*a.y,.32*a.z,'YXZ');
    b.head.rotation.set(.682*a.x,.66*a.y,.68*a.z,'YXZ');
    left.pose(p.left,hip,rot,level);right.pose(p.right,hip,rot,level);
    left.follow(snapArms?null:dt);right.follow(snapArms?null:dt);snapArms=false;
    group.updateMatrixWorld(true);
    caps();
  }
  const look=mesh.userData.face;
  const h={id,group,mesh,fit,/** Высота глаз, м. */ eye:look?look.base[0]+look.base[1]*look.eye[1]:fit.height*.92,stride:CFG.stride,bones:b,play,update,capsules:caps,
    poses:POSES,idles:IDLES,rests:RESTS,snaps:SNAPS,
    get stance(){return stanceName;},
    /** Какие руки сейчас держатся за голову: '', 'L', 'R'. */ get held(){return (g.row.L.touch.w?'L':'')+(g.row.R.touch.w?'R':'');},
    /** А какие лежат на талии, бедре или за спиной. */ get leans(){return (g.row.L.belt.w?'L':'')+(g.row.R.belt.w?'R':'');},
    can(name){return POSES.includes(name);},
    hush(sec=3){until=max(until,now+sec);},
    /** Фигуры твирла идут по кругу сами: новый взмах — следующая. Без номера — махнули ещё раз на лету: сменит,
        если прежняя уже сложилась и раскрылась: палец, что только начал этот оборот, отпуская, фигуру не съедает. Номер — с какой начать, пока в этом сеансе она не кружилась; force — для стенда. */
    figure(n,force){
      if(n!=null){if(force||!turns)turns=n;}
      else if(whirling&&g.form>.85&&g.opening>.6){want=figure();turns++;}
    },
    turns:style.turns,
    calm(k=0){calm=clamp(k);},
    spin(w){spin=w;},arms(k){spread=clamp(k);},face(f,dur=.24,amount){expression.set(f,dur,now,amount);},look(v){g.focus=!!v;expression.look(v);},cover:skin.cover,slip:skin.slip,
    dispose(){
      disposed=true;done?.();done=null;group.removeFromParent();
      mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();
      mesh.customDepthMaterial?.dispose();mesh.skeleton.dispose();
    }};
  update(0,0);
  return h;
}
