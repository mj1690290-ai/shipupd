import * as THREE from 'three';

const WV = [
  [1, 0.3, 0.36, 42],
  [0.6, 0.8, 0.26, 27],
  [-0.5, 0.9, 0.18, 18],
  [0.9, -0.4, 0.13, 12],
  [0.2, -1, 0.19, 33],
].map(([x, z, A, L]) => {
  const l = Math.hypot(x, z);
  const k = (2 * Math.PI) / L;
  return { dx: x / l, dz: z / l, A, k, w: Math.sqrt(9.8 * k) };
});

export function waveH(x: number, z: number, time: number, sea: number): number {
  let h = 0;
  for (const v of WV) h += v.A * Math.sin(v.k * (v.dx * x + v.dz * z) + v.w * time);
  return h * sea;
}

const f5 = (n: number) => n.toFixed(5);
const WGL = WV.map(
  (v) =>
    `ph=${f5(v.k)}*(${f5(v.dx)}*p.x+${f5(v.dz)}*p.y)+${f5(v.w)}*uTime;h+=${f5(v.A)}*sin(ph);g+=vec2(${f5(v.dx)},${f5(v.dz)})*${f5(v.A * v.k)}*cos(ph);`
).join('\n');

const SKY_GLSL = `precision highp float;
uniform vec3 uSun;uniform float uTime,uDusk,uNight;
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm2(vec2 p){return .62*noise(p)+.38*noise(p*2.09+vec2(17.3,9.1));}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.07;a*=.5;}return v;}
vec3 starLayer(vec3 d,float scale,float thresh,float coreR,float bright){
  vec3 grid=d*scale;
  vec3 cell=floor(grid);
  vec3 lv=fract(grid)-.5;
  vec3 h=hash33(cell);
  vec3 off=(h-.5)*.54;
  float dist=length(lv-off);
  float present=step(thresh,h.x);
  float core=smoothstep(coreR,coreR*.12,dist);
  float halo=exp(-dist*dist/(coreR*coreR*.85))*.28;
  float tw=.74+.26*sin(uTime*(1.8+h.y*3.4)+h.z*62.83);
  vec3 tint=mix(vec3(.78,.88,1.),vec3(1.,.91,.76),h.y);
  return tint*present*(core+halo)*tw*bright;
}
vec3 skyGrad(vec3 d,out float h,out float s){
  h=clamp(d.y,0.,1.);s=max(dot(d,uSun),0.);
  vec3 cDay=mix(vec3(.74,.92,1.0),vec3(.04,.38,.88),pow(h,.44));
  cDay=mix(cDay,vec3(.46,.83,1.0),exp(-h*4.2)*.56);
  cDay+=vec3(1.,.95,.82)*pow(s,4.)*(1.-h)*.18;
  vec3 cDusk=mix(vec3(1.,.48,.22),vec3(.10,.15,.44),pow(h,.50))+vec3(1.,.40,.18)*pow(s,3.)*(1.-h)*.56;
  vec3 cNight=mix(vec3(.048,.11,.23),vec3(.008,.022,.072),pow(h,.52));
  vec3 c=mix(mix(cDay,cDusk,uDusk),cNight,uNight);
  vec3 sunC=mix(mix(vec3(1.,.94,.78),vec3(1.,.48,.20),uDusk),vec3(.84,.92,1.),uNight);
  float discPow=mix(960.,1550.,uNight);
  float discGain=mix(6.2,3.4,uNight);
  c+=sunC*(pow(s,6.)*(.34+.26*uDusk-.12*uNight)+pow(s,28.)*(.44+.12*uNight)+pow(s,discPow)*discGain);
  return c;
}
vec3 sky(vec3 d){
  float h,s;
  vec3 c=skyGrad(d,h,s);
  float cloudMask=1.;
  float cov=0.;
  float cl1=0.;
  vec2 q=vec2(0.);
  if(d.y>.012){
    q=d.xz/(d.y+.13)*1.32+vec2(uTime*.012,-uTime*.006);
    cl1=fbm(q);
    float cl2=fbm(q*2.3-vec2(uTime*.009,0.));
    cov=smoothstep(.44,.80,cl1*.74+cl2*.26);
    cloudMask=1.-cov*smoothstep(.012,.14,d.y)*.86;
  }
  if(uNight>.14&&d.y>.015){
    float horizonFade=smoothstep(.015,.22,d.y);
    float mwBand=exp(-pow((d.x*.52+d.y*.78-.34)*2.4,2.));
    vec3 stars=starLayer(d,235.,.865,.115,.62+mwBand*.55)+starLayer(d,128.,.912,.105,1.05)+starLayer(d,58.,.948,.095,1.65);
    c+=stars*uNight*horizonFade*cloudMask;
  }
  if(d.y>.012){
    float sunEdge=smoothstep(.32,.74,cl1-fbm2(q+uSun.xz*.07));
    vec3 clBase=mix(mix(vec3(1.,1.,1.),vec3(1.,.78,.60),uDusk),vec3(.17,.24,.36),uNight);
    vec3 clShade=mix(mix(vec3(.70,.85,.97),vec3(.64,.38,.36),uDusk),vec3(.075,.115,.20),uNight);
    c=mix(c,mix(clShade,clBase,clamp(.60+sunEdge*.40+pow(s,4.)*.36,0.,1.)),cov*smoothstep(.012,.15,d.y)*(.93-.42*uNight));
  }
  if(d.y<.0){
    vec3 lowerTint=mix(mix(vec3(.56,.78,.92),vec3(.78,.46,.32),uDusk),vec3(.04,.09,.18),uNight);
    c=mix(c,lowerTint,smoothstep(.0,-.08,d.y));
  }
  return c;
}
vec3 skyWater(vec3 d){
  float h,s;
  vec3 c=skyGrad(d,h,s);
  if(d.y>.02){
    vec2 q=d.xz/(d.y+.14)*1.30+vec2(uTime*.012,-uTime*.006);
    float cov=smoothstep(.45,.82,fbm2(q));
    vec3 clCol=mix(mix(vec3(.92,.96,1.),vec3(.92,.64,.48),uDusk),vec3(.13,.19,.30),uNight);
    c=mix(c,clCol,cov*smoothstep(.02,.16,d.y)*(.76-.36*uNight));
  }
  return c;
}`;

export interface WaterSkyRig {
  water: THREE.Mesh;
  dome: THREE.Mesh;
  wmat: THREE.ShaderMaterial;
  sunU: { value: THREE.Vector3 };
  timeU: { value: number };
  duskU: { value: number };
  nightU: { value: number };
  fogColU: { value: THREE.Color };
  fogDenU: { value: number };
}

function buildOuterWaterApron(innerHalf: number, outerHalf: number): THREE.BufferGeometry {
  const seg = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let vBase = 0;

  const addStrip = (x0: number, x1: number, z0: number, z1: number) => {
    for (let iz = 0; iz <= seg; iz++) {
      const fz = iz / seg;
      const z = z0 + (z1 - z0) * fz;
      for (let ix = 0; ix <= seg; ix++) {
        const fx = ix / seg;
        const x = x0 + (x1 - x0) * fx;
        pos.push(x, 0, z);
        uv.push(fx, fz);
      }
    }
    const row = seg + 1;
    for (let iz = 0; iz < seg; iz++) {
      for (let ix = 0; ix < seg; ix++) {
        const a = vBase + iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    vBase += row * row;
  };

  // Picture-frame border cleanly surrounding [-innerHalf, +innerHalf] out to [-outerHalf, +outerHalf]
  addStrip(-outerHalf, outerHalf, -outerHalf, -innerHalf);
  addStrip(-outerHalf, outerHalf, innerHalf, outerHalf);
  addStrip(-outerHalf, -innerHalf, -innerHalf, innerHalf);
  addStrip(innerHalf, outerHalf, -innerHalf, innerHalf);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createWaterAndSky(scene: THREE.Scene, sunDir: THREE.Vector3): WaterSkyRig {
  const sunU = { value: sunDir };
  const timeU = { value: 0 };
  const duskU = { value: 0 };
  const nightU = { value: 0 };
  const fogColU = { value: new THREE.Color(0xc4dff0) };
  const fogDenU = { value: 0.00068 };

  const wmat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeU,
      uSea: { value: 1 },
      uSun: sunU,
      uDusk: duskU,
      uNight: nightU,
      uFogCol: fogColU,
      uFogDen: fogDenU,
      uCam: { value: new THREE.Vector3() },
      uShip: { value: new THREE.Vector3() },
      uYaw: { value: 0 },
      uSp: { value: 0 },
    },
    vertexShader: `precision highp float;
    uniform float uTime,uSea;varying vec3 vW;varying float vH;varying vec2 vG;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      vec2 p=w.xz;
      float h=0.,ph;
      vec2 g=vec2(0.);
      float edgeDist=max(abs(position.x),abs(position.z));
      float waveEdge=1.-smoothstep(320.,464.,edgeDist);
      if(waveEdge>0.0001){
        ${WGL}
      }
      float att=uSea*waveEdge;
      h*=att;g*=att;
      w.y+=h;
      vW=w.xyz;vH=h;vG=g;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader: `uniform vec3 uCam,uShip,uFogCol;uniform float uYaw,uSp,uSea,uFogDen;varying vec3 vW;varying float vH;varying vec2 vG;${SKY_GLSL}
    void main(){
      float dist=length(uCam-vW);
      float rippleFade=1.-smoothstep(55.,240.,dist);
      float farFade=1.-smoothstep(140.,560.,dist);
      vec3 V=normalize(uCam-vW),n=normalize(vec3(-vG.x*.84,1.,-vG.y*.84));
      vec2 wUv1=vW.xz*1.45+vec2(uTime*.48,-uTime*.28),wUv2=vW.xz*3.85+vec2(-uTime*.34,uTime*.42);
      vec2 wUv3=vW.xz*7.4+vec2(uTime*.26,uTime*.31);
      vec2 rn=(vec2(noise(wUv1),noise(wUv1+7.3))-.5)*(.05+.12*farFade)
             +(vec2(noise(wUv2),noise(wUv2+3.7))-.5)*(.10*rippleFade)
             +(vec2(noise(wUv3),noise(wUv3+11.9))-.5)*(.055*rippleFade);
      n.xz+=rn;
      n=normalize(n);
      float ndv=max(dot(n,V),0.);
      float fr=.04+.96*pow(1.-ndv,4.6);
      vec3 R=reflect(-V,n);R.y=abs(R.y);
      vec3 deepC=mix(mix(vec3(.012,.21,.44),vec3(.03,.13,.28),uDusk),vec3(.016,.048,.125),uNight);
      vec3 shallowC=mix(mix(vec3(.05,.54,.68),vec3(.10,.30,.40),uDusk),vec3(.04,.155,.26),uNight);
      float sss=pow(max(dot(V,-uSun),0.),3.)*clamp(vH+.45,0.,1.)*(1.-uNight*.72);
      vec3 waterBody=mix(deepC,shallowC,clamp(vH*.64+.55,0.,1.))+vec3(.04,.28,.34)*sss;
      vec3 col=mix(waterBody,skyWater(R),fr);
      vec3 H=normalize(uSun+V);
      float ndh=max(dot(n,H),0.);
      vec3 glintC=mix(mix(vec3(1.,.98,.90),vec3(1.,.60,.28),uDusk),vec3(.80,.90,1.),uNight);
      col+=glintC*(pow(ndh,420.)*(2.8-1.1*uNight)+pow(ndh,42.)*(.30+.22*uDusk-.10*uNight));
      float crest=smoothstep(.74,1.34,vH/max(uSea,.25))*noise(vW.xz*2.3+uTime*.36)*farFade;
      vec2 d=vW.xz-uShip.xz;float c=cos(uYaw),s=sin(uYaw);vec2 l=vec2(d.x*c-d.y*s,d.x*s+d.y*c);
      vec2 q=abs(vec2(l.x,l.y+10.5))-vec2(8.,45.5);float dd=length(max(q,0.))+min(max(q.x,q.y),0.);
      float hf=(1.-smoothstep(0.,5.0,dd))*(.45+.55*noise(vW.xz*3.0+uTime));
      float wl=l.y-34.;
      float absX=abs(l.x);
      float wkNoise=fbm2(vec2(l.x*.42,l.y*.16-uTime*1.15));
      float wkSpread=3.0+max(0.,wl)*.24;
      float wkArm=wl>0.?exp(-pow((absX-wkSpread*.58)/(1.4+wl*.055),2.))*exp(-wl*.011)*smoothstep(.25,.75,wkNoise):0.;
      float propCorridor=(1.-smoothstep(0.,7.5+max(0.,wl)*.08,absX))*(1.-smoothstep(0.,78.,max(wl+6.,0.)));
      float swirlTurb=fbm2(vec2(l.x*.85+sin(l.y*.18-uTime*2.1)*.4,l.y*.32-uTime*2.8));
      float propWake=propCorridor*smoothstep(.34,.82,swirlTurb)*(1.-smoothstep(55.,220.,dist));
      float bowSpray=(1.-smoothstep(0.,6.0,abs(l.x)))*exp(-pow((l.y+48.)*.14,2.))*smoothstep(.35,.8,noise(vW.xz*2.6+uTime*1.8));
      float spMag=clamp(abs(uSp),0.,1.);
      float foam=clamp(crest*.46+(hf*.70+wkArm*.86+propWake*.82+bowSpray*.55)*spMag,0.,1.);
      vec3 fCol=mix(mix(vec3(.96,.99,1.),vec3(.96,.83,.75),uDusk*.48),vec3(.48,.60,.74),uNight);
      col=mix(col,fCol,foam*.92);
      col=mix(col,uFogCol,1.-exp(-pow(dist*uFogDen,2.)));
      gl_FragColor=vec4(col,1.);
    }`,
  });

  const wg = new THREE.PlaneGeometry(960, 960, 224, 224);
  wg.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg, wmat);
  water.frustumCulled = false;
  scene.add(water);

  const outerWater = new THREE.Mesh(buildOuterWaterApron(480, 2900), wmat);
  outerWater.frustumCulled = false;
  water.add(outerWater);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(3400, 48, 28),
    new THREE.ShaderMaterial({
      uniforms: { uSun: sunU, uTime: timeU, uDusk: duskU, uNight: nightU },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vP;${SKY_GLSL}void main(){gl_FragColor=vec4(sky(normalize(vP)),1.);}`,
    })
  );
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);

  return { water, dome, wmat, sunU, timeU, duskU, nightU, fogColU, fogDenU };
}
