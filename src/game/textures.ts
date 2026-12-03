import * as THREE from 'three';

export interface ProceduralTextures {
  asphalt: THREE.CanvasTexture;
  highwayAsphalt: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  quayWall: THREE.CanvasTexture;
  safetyCurb: THREE.CanvasTexture;
  deckSteel: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  floorTile: THREE.CanvasTexture;
  bdFlag: THREE.CanvasTexture;
  worldFlags: THREE.CanvasTexture[];
  helipad: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  foamPuff: THREE.CanvasTexture;
  buildingFacade: THREE.CanvasTexture;
  buildingFacadeGlow: THREE.CanvasTexture;
  buildingFacadeWarm: THREE.CanvasTexture;
  buildingFacadeWarmGlow: THREE.CanvasTexture;
  warehouseCladding: THREE.CanvasTexture;
  roofDetail: THREE.CanvasTexture;
  villageWall: THREE.CanvasTexture;
  villageTinRoof: THREE.CanvasTexture;
  villageWindow: THREE.CanvasTexture;
}

export function texOpt(
  t: THREE.CanvasTexture,
  rx = 1,
  ry = 1,
  srgb = true,
  maxAniso = 16
): THREE.CanvasTexture {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function makeProceduralTex(
  size: number,
  drawFn: (g: CanvasRenderingContext2D, s: number) => void,
  width = size,
  height = size
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  drawFn(g, size);
  return new THREE.CanvasTexture(c);
}

const CONT_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

export function makeContTex(hex: number, tag = 'TAMIM LINE', maxAniso = 16): THREE.CanvasTexture {
  const key = `${hex}_${tag}_${maxAniso}`;
  const existing = CONT_TEX_CACHE.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#' + hex.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 1024, 512);
  for (let x = 0; x < 1024; x += 32) {
    const gr = g.createLinearGradient(x, 0, x + 32, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.18)');
    gr.addColorStop(0.36, 'rgba(255,255,255,0.2)');
    gr.addColorStop(0.7, 'rgba(0,0,0,0.06)');
    gr.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = gr;
    g.fillRect(x, 0, 32, 512);
  }
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 0, 1024, 24);
  g.fillRect(0, 488, 1024, 24);
  g.strokeStyle = 'rgba(255,255,255,0.42)';
  g.lineWidth = 8;
  g.strokeRect(10, 10, 1004, 492);
  g.fillStyle = 'rgba(255,255,255,0.97)';
  g.font = 'bold 68px sans-serif';
  g.textAlign = 'center';
  g.fillText(tag, 512, 236);
  g.font = 'bold 34px monospace';
  g.fillStyle = 'rgba(255,255,255,0.88)';
  g.fillText('TMCL 482910  45G1', 512, 306);
  g.fillStyle = '#ffd166';
  g.fillRect(54, 52, 76, 34);

  const tx = texOpt(new THREE.CanvasTexture(c), 1, 1, true, maxAniso);
  tx.userData.cachedContTex = true;
  if (CONT_TEX_CACHE.size > 160) {
    const oldestKey = CONT_TEX_CACHE.keys().next().value;
    if (oldestKey !== undefined) CONT_TEX_CACHE.delete(oldestKey);
  }
  CONT_TEX_CACHE.set(key, tx);
  return tx;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextures {
  const asphalt = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#2d333b';
      g.fillRect(0, 0, s, s);
      // Smooth subtle longitudinal tonal bands instead of blocky pixels
      for (let x = 0; x < s; x += 4) {
        const shade = Math.sin(x * 0.08) * 3 + Math.cos(x * 0.23) * 2;
        g.fillStyle = `rgba(${48 + shade},${54 + shade},${62 + shade},0.35)`;
        g.fillRect(x, 0, 4, s);
      }
      g.fillStyle = 'rgba(15,18,24,0.22)';
      g.fillRect(180, 0, 110, s);
      g.fillRect(734, 0, 110, s);
    }),
    8,
    48,
    true,
    maxAniso
  );

  // Crisp 1024x1024 4-lane coastal highway texture with smooth gradients & anti-aliased lane lines
  const highwayAsphalt = texOpt(
    makeProceduralTex(1024, (g, s) => {
      const roadGr = g.createLinearGradient(0, 0, s, 0);
      roadGr.addColorStop(0, '#2e343d');
      roadGr.addColorStop(0.5, '#373e48');
      roadGr.addColorStop(1, '#2e343d');
      g.fillStyle = roadGr;
      g.fillRect(0, 0, s, s);

      // Subtle smooth asphalt wear in all 4 lanes
      for (const lx of [116, 348, 604, 836]) {
        const lg = g.createLinearGradient(lx, 0, lx + 72, 0);
        lg.addColorStop(0, 'rgba(16,20,26,0)');
        lg.addColorStop(0.5, 'rgba(16,20,26,0.22)');
        lg.addColorStop(1, 'rgba(16,20,26,0)');
        g.fillStyle = lg;
        g.fillRect(lx, 0, 72, s);
      }

      // Crisp solid white shoulder lines
      g.fillStyle = '#f4f8fc';
      g.fillRect(32, 0, 15, s);
      g.fillRect(s - 47, 0, 15, s);

      // Dashed white lane dividers (left & right carriageways)
      g.fillStyle = '#f0f5fa';
      for (let y = 48; y < s; y += 256) {
        g.fillRect(260, y, 13, 144);
        g.fillRect(750, y, 13, 144);
      }

      // Crisp double yellow center divider
      g.fillStyle = '#f8c12e';
      g.fillRect(495, 0, 13, s);
      g.fillRect(516, 0, 13, s);
    }),
    1,
    1,
    true,
    maxAniso
  );

  const concrete = texOpt(
    makeProceduralTex(1024, (g, s) => {
      const cg = g.createLinearGradient(0, 0, s, s);
      cg.addColorStop(0, '#9098a0');
      cg.addColorStop(0.5, '#868e96');
      cg.addColorStop(1, '#8d959d');
      g.fillStyle = cg;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(38,44,50,0.24)';
      g.lineWidth = 4;
      for (let k = 0; k <= s; k += 256) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k, s);
        g.stroke();
        g.beginPath();
        g.moveTo(0, k);
        g.lineTo(s, k);
        g.stroke();
      }
    }),
    8,
    16,
    true,
    maxAniso
  );

  // Embankment concrete quay wall blocks (crisp 1024px)
  const quayWall = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#9aa3ac';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 256) {
        g.fillStyle = y % 512 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.04)';
        g.fillRect(0, y, s, 256);
        g.strokeStyle = 'rgba(42,48,56,0.34)';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(s, y);
        g.stroke();
      }
      for (let x = 0; x < s; x += 256) {
        g.strokeStyle = 'rgba(42,48,56,0.24)';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, s);
        g.stroke();
      }
      const grad = g.createLinearGradient(0, s * 0.55, 0, s);
      grad.addColorStop(0, 'rgba(30,45,42,0)');
      grad.addColorStop(1, 'rgba(24,40,36,0.48)');
      g.fillStyle = grad;
      g.fillRect(0, s * 0.55, s, s * 0.45);
    }),
    120,
    1,
    true,
    maxAniso
  );

  // Yellow & Black striped safety curb (crisp 1024px)
  const safetyCurb = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#f5be2a';
      g.fillRect(0, 0, s, s);
      g.fillStyle = '#1e242b';
      for (let x = 0; x < s; x += 256) {
        g.fillRect(x, 0, 128, s);
      }
    }),
    1,
    160,
    true,
    maxAniso
  );

  const deckSteel = texOpt(
    makeProceduralTex(1024, (g, s) => {
      const dg = g.createLinearGradient(0, 0, s, s);
      dg.addColorStop(0, '#cfd8de');
      dg.addColorStop(0.5, '#dce4ea');
      dg.addColorStop(1, '#c8d2d9');
      g.fillStyle = dg;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(15,24,32,0.18)';
      g.lineWidth = 3;
      for (let k = 0; k < s; k += 128) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k, s);
        g.stroke();
        g.beginPath();
        g.moveTo(0, k);
        g.lineTo(s, k);
        g.stroke();
      }
    }),
    4,
    14,
    true,
    maxAniso
  );

  const wood = texOpt(
    makeProceduralTex(1024, (g, s) => {
      const wg = g.createLinearGradient(0, 0, 0, s);
      wg.addColorStop(0, '#783c1b');
      wg.addColorStop(0.5, '#6d3517');
      wg.addColorStop(1, '#783c1b');
      g.fillStyle = wg;
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 18) {
        const gr = g.createLinearGradient(0, y, 0, y + 18);
        gr.addColorStop(0, 'rgba(42,16,8,0.14)');
        gr.addColorStop(0.5, 'rgba(138,72,24,0.16)');
        gr.addColorStop(1, 'rgba(42,16,8,0.08)');
        g.fillStyle = gr;
        g.fillRect(0, y, s, 18);
      }
    }),
    2,
    2,
    true,
    maxAniso
  );

  const floorTile = texOpt(
    makeProceduralTex(1024, (g, s) => {
      const fg = g.createLinearGradient(0, 0, s, s);
      fg.addColorStop(0, '#5a6670');
      fg.addColorStop(1, '#525d66');
      g.fillStyle = fg;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(24,30,36,0.34)';
      g.lineWidth = 6;
      for (let k = 0; k <= s; k += 256) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k, s);
        g.stroke();
        g.beginPath();
        g.moveTo(0, k);
        g.lineTo(s, k);
        g.stroke();
      }
    }),
    3,
    4,
    true,
    maxAniso
  );

  const bdFlag = texOpt(
    makeProceduralTex(
      1024,
      (g) => {
        g.fillStyle = '#006a4e';
        g.fillRect(0, 0, 1024, 640);
        g.fillStyle = '#f42a41';
        g.beginPath();
        g.arc(460, 320, 184, 0, Math.PI * 2);
        g.fill();
      },
      1024,
      640
    ),
    1,
    1,
    true,
    maxAniso
  );

  // Distinct International Country Flags for AI Maritime Fleet (Singapore, Japan, South Korea, India, China, Panama, UK, USA, Germany, Norway, Turkey, UAE, Indonesia, Malaysia, Vietnam, Netherlands)
  const makeStar = (g: CanvasRenderingContext2D, cx: number, cy: number, rOuter: number, rInner: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  };

  const makeFlagTex = (draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) =>
    texOpt(
      makeProceduralTex(512, (g) => draw(g, 512, 320), 512, 320),
      1,
      1,
      true,
      maxAniso
    );

  const worldFlags: THREE.CanvasTexture[] = [
    // 1. Singapore
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ef3340';
      g.fillRect(0, 0, w, h / 2);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 2, w, h / 2);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(112, 80, 52, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ef3340';
      g.beginPath();
      g.arc(128, 80, 44, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * Math.PI * 2) / 5;
        makeStar(g, 146 + Math.cos(a) * 34, 80 + Math.sin(a) * 34, 10, 4.2, '#ffffff');
      }
    }),
    // 2. Japan
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#bc002d';
      g.beginPath();
      g.arc(w / 2, h / 2, 92, 0, Math.PI * 2);
      g.fill();
    }),
    // 3. South Korea
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      g.fillStyle = '#cd2e3a';
      g.beginPath();
      g.arc(cx, cy, 74, Math.PI, 0);
      g.fill();
      g.fillStyle = '#0047a0';
      g.beginPath();
      g.arc(cx, cy, 74, 0, Math.PI);
      g.fill();
      g.fillStyle = '#cd2e3a';
      g.beginPath();
      g.arc(cx - 37, cy, 37, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#0047a0';
      g.beginPath();
      g.arc(cx + 37, cy, 37, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#111827';
      for (const [bx, by, rot] of [
        [-128, -74, -0.58],
        [128, -74, 0.58],
        [-128, 74, 0.58],
        [128, 74, -0.58],
      ]) {
        g.save();
        g.translate(cx + bx, cy + by);
        g.rotate(rot);
        for (let b = -1; b <= 1; b++) g.fillRect(-26, b * 14 - 4, 52, 8);
        g.restore();
      }
    }),
    // 4. India
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ff9933';
      g.fillRect(0, 0, w, h / 3);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 3, w, h / 3);
      g.fillStyle = '#138808';
      g.fillRect(0, (h * 2) / 3, w, h / 3);
      g.strokeStyle = '#000080';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(w / 2, h / 2, 38, 0, Math.PI * 2);
      g.stroke();
      for (let sp = 0; sp < 12; sp++) {
        const a = (sp * Math.PI) / 6;
        g.beginPath();
        g.moveTo(w / 2, h / 2);
        g.lineTo(w / 2 + Math.cos(a) * 36, h / 2 + Math.sin(a) * 36);
        g.stroke();
      }
    }),
    // 5. China
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#de2910';
      g.fillRect(0, 0, w, h);
      makeStar(g, 92, 86, 44, 17, '#ffde00');
      for (const [sx, sy] of [
        [162, 42],
        [188, 76],
        [188, 118],
        [162, 148],
      ]) {
        makeStar(g, sx, sy, 14, 5.5, '#ffde00');
      }
    }),
    // 6. Panama
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#da121a';
      g.fillRect(w / 2, 0, w / 2, h / 2);
      g.fillStyle = '#072357';
      g.fillRect(0, h / 2, w / 2, h / 2);
      makeStar(g, w / 4, h / 4, 38, 15, '#072357');
      makeStar(g, (w * 3) / 4, (h * 3) / 4, 38, 15, '#da121a');
    }),
    // 7. United Kingdom
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#012169';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 48;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, h);
      g.moveTo(w, 0);
      g.lineTo(0, h);
      g.stroke();
      g.strokeStyle = '#c8102e';
      g.lineWidth = 22;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, h);
      g.moveTo(w, 0);
      g.lineTo(0, h);
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 2 - 40, w, 80);
      g.fillRect(w / 2 - 40, 0, 80, h);
      g.fillStyle = '#c8102e';
      g.fillRect(0, h / 2 - 24, w, 48);
      g.fillRect(w / 2 - 24, 0, 48, h);
    }),
    // 8. United States
    makeFlagTex((g, w, h) => {
      const sh = h / 13;
      for (let i = 0; i < 13; i++) {
        g.fillStyle = i % 2 === 0 ? '#b22234' : '#ffffff';
        g.fillRect(0, i * sh, w, sh + 1);
      }
      g.fillStyle = '#3c3b6e';
      g.fillRect(0, 0, w * 0.44, sh * 7);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 6; c++) {
          makeStar(g, 20 + c * 36, 18 + r * 34, 7, 3, '#ffffff');
        }
      }
    }),
    // 9. Germany
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#111111';
      g.fillRect(0, 0, w, h / 3);
      g.fillStyle = '#dd0000';
      g.fillRect(0, h / 3, w, h / 3);
      g.fillStyle = '#ffce00';
      g.fillRect(0, (h * 2) / 3, w, h / 3);
    }),
    // 10. Norway
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ba0c2f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 2 - 36, w, 72);
      g.fillRect(140, 0, 72, h);
      g.fillStyle = '#00205b';
      g.fillRect(0, h / 2 - 20, w, 40);
      g.fillRect(156, 0, 40, h);
    }),
    // 11. Turkey
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#e30a17';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(194, h / 2, 80, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e30a17';
      g.beginPath();
      g.arc(216, h / 2, 64, 0, Math.PI * 2);
      g.fill();
      makeStar(g, 314, h / 2, 34, 13, '#ffffff');
    }),
    // 12. UAE
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#00732f';
      g.fillRect(0, 0, w, h / 3);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 3, w, h / 3);
      g.fillStyle = '#111111';
      g.fillRect(0, (h * 2) / 3, w, h / 3);
      g.fillStyle = '#ff0000';
      g.fillRect(0, 0, w * 0.26, h);
    }),
    // 13. Indonesia
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ce1126';
      g.fillRect(0, 0, w, h / 2);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 2, w, h / 2);
    }),
    // 14. Malaysia
    makeFlagTex((g, w, h) => {
      const sh = h / 14;
      for (let i = 0; i < 14; i++) {
        g.fillStyle = i % 2 === 0 ? '#cc0001' : '#ffffff';
        g.fillRect(0, i * sh, w, sh + 1);
      }
      g.fillStyle = '#010066';
      g.fillRect(0, 0, w * 0.5, sh * 8);
      g.fillStyle = '#ffcc00';
      g.beginPath();
      g.arc(96, 90, 48, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#010066';
      g.beginPath();
      g.arc(110, 90, 42, 0, Math.PI * 2);
      g.fill();
      makeStar(g, 166, 90, 32, 13, '#ffcc00');
    }),
    // 15. Vietnam
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#da251d';
      g.fillRect(0, 0, w, h);
      makeStar(g, w / 2, h / 2, 74, 28, '#ffff00');
    }),
    // 16. Netherlands
    makeFlagTex((g, w, h) => {
      g.fillStyle = '#ae1c28';
      g.fillRect(0, 0, w, h / 3);
      g.fillStyle = '#ffffff';
      g.fillRect(0, h / 3, w, h / 3);
      g.fillStyle = '#21468b';
      g.fillRect(0, (h * 2) / 3, w, h / 3);
    }),
  ];

  const helipad = texOpt(
    makeProceduralTex(1024, (g) => {
      g.fillStyle = '#18594b';
      g.beginPath();
      g.arc(512, 512, 502, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 26;
      g.beginPath();
      g.arc(512, 512, 446, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = '#ffd166';
      g.lineWidth = 18;
      g.beginPath();
      g.arc(512, 512, 344, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#ffd166';
      g.font = 'bold 420px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('H', 512, 534);
    }),
    1,
    1,
    true,
    maxAniso
  );

  const smokePuff = makeProceduralTex(256, (g) => {
    const gr = g.createRadialGradient(128, 128, 6, 128, 128, 122);
    gr.addColorStop(0, 'rgba(255,255,255,0.92)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.42)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
  });

  const foamPuff = makeProceduralTex(256, (g) => {
    const gr = g.createRadialGradient(128, 128, 4, 128, 128, 124);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.42, 'rgba(225,250,255,0.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
  });

  // 1. Commercial High-Rise Curtain-Wall + Architectural Spandrel Facade (light-neutral base for vivid per-instance colors)
  const buildingFacade = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#edf1f6';
      g.fillRect(0, 0, s, s);

      // Vertical architectural pilasters & subtle stone/panel seams
      for (let x = 0; x < s; x += 128) {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(x, 0, 12, s);
        g.fillStyle = 'rgba(20,34,52,0.12)';
        g.fillRect(x + 12, 0, 5, s);
      }

      // Floor slab spandrel bands + architectural cornice lines
      for (let y = 0; y < s; y += 128) {
        g.fillStyle = 'rgba(28,44,64,0.16)';
        g.fillRect(0, y, s, 26);
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.fillRect(0, y + 26, s, 4);

        for (let x = 20; x < s; x += 128) {
          const hash = (x * 11 + y * 17) % 19;
          const litWarm = hash > 13;
          const litCool = hash === 5 || hash === 9;

          // Deep recessed window frame & drop shadow
          g.fillStyle = '#223142';
          g.fillRect(x - 4, y + 36, 94, 82);

          // Window glass gradient
          const wg = g.createLinearGradient(x, y + 40, x + 86, y + 114);
          if (litWarm) {
            wg.addColorStop(0, '#ffeaa7');
            wg.addColorStop(0.55, '#f6c96b');
            wg.addColorStop(1, '#cf9438');
          } else if (litCool) {
            wg.addColorStop(0, '#c7f4ff');
            wg.addColorStop(0.6, '#7cd1f5');
            wg.addColorStop(1, '#3b82b0');
          } else {
            wg.addColorStop(0, '#78b8e0');
            wg.addColorStop(0.45, '#3b7ca8');
            wg.addColorStop(1, '#1b4163');
          }
          g.fillStyle = wg;
          g.fillRect(x, y + 40, 86, 74);

          // Diagonal glass sky-reflection sheen
          g.fillStyle = 'rgba(255,255,255,0.22)';
          g.beginPath();
          g.moveTo(x, y + 40);
          g.lineTo(x + 42, y + 40);
          g.lineTo(x + 12, y + 114);
          g.lineTo(x, y + 114);
          g.closePath();
          g.fill();

          // Venetian blinds / interior depth in upper pane
          g.fillStyle = 'rgba(15,28,44,0.26)';
          g.fillRect(x, y + 40, 86, 14 + (hash % 3) * 8);

          // Window mullions & center transom
          g.fillStyle = '#334659';
          g.fillRect(x + 41, y + 40, 4, 74);
          g.fillRect(x, y + 76, 86, 4);

          // Crisp exterior window sill
          g.fillStyle = '#dfe6ee';
          g.fillRect(x - 6, y + 114, 98, 6);
        }
      }
    }),
    2,
    4,
    true,
    maxAniso
  );

  // Paired Night Emissive Map for Commercial High-Rises
  const buildingFacadeGlow = texOpt(
    makeProceduralTex(512, (g, s) => {
      g.fillStyle = '#000000';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 64) {
        for (let x = 10; x < s; x += 64) {
          const hash = (x * 11 + y * 17) % 19;
          if (hash > 12) {
            g.fillStyle = '#ffcf70';
            g.fillRect(x, y + 20, 43, 37);
          } else if (hash === 5 || hash === 9 || hash === 2) {
            g.fillStyle = '#8ee4ff';
            g.fillRect(x, y + 20, 43, 37);
          }
        }
      }
    }),
    2,
    4,
    true,
    maxAniso
  );

  // 2. Residential Apartment & Mixed-Use Balcony Facade (masonry + loggias + warm interiors)
  const buildingFacadeWarm = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#f6f2eb';
      g.fillRect(0, 0, s, s);

      // Subtle architectural stucco / brick course bands
      for (let y = 0; y < s; y += 32) {
        g.fillStyle = y % 64 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.18)';
        g.fillRect(0, y, s, 4);
      }

      for (let y = 0; y < s; y += 170) {
        // Horizontal architectural floor trim
        g.fillStyle = 'rgba(255,255,255,0.72)';
        g.fillRect(0, y, s, 14);
        g.fillStyle = 'rgba(36,28,24,0.14)';
        g.fillRect(0, y + 14, s, 6);

        for (let x = 22; x < s; x += 170) {
          const h = (x * 7 + y * 13) % 17;
          // Recessed balcony shadow bay
          g.fillStyle = 'rgba(24,26,34,0.22)';
          g.fillRect(x - 6, y + 26, 134, 132);

          // Twin apartment window / balcony sliding door
          g.fillStyle = '#2d3744';
          g.fillRect(x + 4, y + 32, 114, 92);

          const wg = g.createLinearGradient(x + 8, y + 36, x + 8, y + 120);
          if (h > 10) {
            wg.addColorStop(0, '#fff0b3');
            wg.addColorStop(1, '#e8a848');
          } else if (h < 5) {
            wg.addColorStop(0, '#c8f0ff');
            wg.addColorStop(1, '#5ca8d6');
          } else {
            wg.addColorStop(0, '#6e9dc2');
            wg.addColorStop(1, '#2b4f6e');
          }
          g.fillStyle = wg;
          g.fillRect(x + 8, y + 36, 106, 84);

          // Window frame & center divider
          g.fillStyle = '#eef2f5';
          g.fillRect(x + 58, y + 36, 6, 84);

          // Balcony concrete slab & glass/metal railing
          g.fillStyle = '#e8ecf0';
          g.fillRect(x - 10, y + 124, 142, 14);
          g.fillStyle = 'rgba(130,205,245,0.48)';
          g.fillRect(x - 6, y + 102, 134, 22);
          g.fillStyle = '#334155';
          g.fillRect(x - 8, y + 98, 138, 5);
          for (let rx = x; rx <= x + 120; rx += 24) {
            g.fillRect(rx, y + 102, 4, 22);
          }
        }
      }
    }),
    2,
    3,
    true,
    maxAniso
  );

  const buildingFacadeWarmGlow = texOpt(
    makeProceduralTex(512, (g, s) => {
      g.fillStyle = '#000000';
      g.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 85) {
        for (let x = 11; x < s; x += 85) {
          const h = (x * 7 + y * 13) % 17;
          if (h > 9) {
            g.fillStyle = '#ffd57e';
            g.fillRect(x + 4, y + 18, 53, 42);
          } else if (h < 4) {
            g.fillStyle = '#9be8ff';
            g.fillRect(x + 4, y + 18, 53, 42);
          }
        }
      }
    }),
    2,
    3,
    true,
    maxAniso
  );

  // 3. Corrugated Port Warehouse & Terminal Cladding (with clerestory windows & dado base)
  const warehouseCladding = texOpt(
    makeProceduralTex(1024, (g, s) => {
      g.fillStyle = '#eef2f6';
      g.fillRect(0, 0, s, s);

      // Corrugated vertical steel ribs
      for (let x = 0; x < s; x += 24) {
        const rg = g.createLinearGradient(x, 0, x + 24, 0);
        rg.addColorStop(0, 'rgba(0,0,0,0.16)');
        rg.addColorStop(0.35, 'rgba(255,255,255,0.28)');
        rg.addColorStop(0.75, 'rgba(0,0,0,0.06)');
        rg.addColorStop(1, 'rgba(0,0,0,0.18)');
        g.fillStyle = rg;
        g.fillRect(x, 0, 24, s);
      }

      // Clerestory translucent/glass ribbon windows near roofline
      g.fillStyle = '#253647';
      g.fillRect(0, 118, s, 128);
      for (let x = 24; x < s; x += 128) {
        const wg = g.createLinearGradient(x, 126, x, 238);
        wg.addColorStop(0, '#bfeaff');
        wg.addColorStop(1, '#5ca0cb');
        g.fillStyle = wg;
        g.fillRect(x, 128, 96, 108);
        g.fillStyle = '#314457';
        g.fillRect(x + 45, 128, 6, 108);
      }

      // Lower reinforced concrete dado wall + crisp safety stripe
      g.fillStyle = '#b4bec7';
      g.fillRect(0, s - 210, s, 210);
      g.fillStyle = '#f5be2a';
      g.fillRect(0, s - 224, s, 16);
      g.fillStyle = '#1e242b';
      for (let x = 0; x < s; x += 64) {
        g.fillRect(x, s - 224, 32, 16);
      }
    }),
    3,
    1,
    true,
    maxAniso
  );

  // 4. Standing-Seam Architectural Metal / Tile Roof Texture
  const roofDetail = texOpt(
    makeProceduralTex(512, (g, s) => {
      g.fillStyle = '#e8edf2';
      g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 32) {
        g.fillStyle = 'rgba(0,0,0,0.14)';
        g.fillRect(x, 0, 4, s);
        g.fillStyle = 'rgba(255,255,255,0.34)';
        g.fillRect(x + 4, 0, 3, s);
      }
      for (let y = 0; y < s; y += 128) {
        g.fillStyle = 'rgba(0,0,0,0.09)';
        g.fillRect(0, y, s, 3);
      }
    }),
    4,
    2,
    true,
    maxAniso
  );

  // 5. Realistic Bangladeshi Village Plaster & Brick-Trim Wall Texture (white/neutral base tinted by vibrant instanceColor)
  const villageWall = texOpt(
    makeProceduralTex(512, (g, s) => {
      const wg = g.createLinearGradient(0, 0, 0, s);
      wg.addColorStop(0, '#fcfcfc');
      wg.addColorStop(0.74, '#f4f4f4');
      wg.addColorStop(1, '#dedede');
      g.fillStyle = wg;
      g.fillRect(0, 0, s, s);

      // Subtle plastered horizontal masonry courses & vertical lime-wash weathering
      for (let y = 0; y < s; y += 32) {
        g.fillStyle = y % 64 === 0 ? 'rgba(0,0,0,0.032)' : 'rgba(255,255,255,0.04)';
        g.fillRect(0, y, s, 32);
      }
      // Crisp whitewash architectural upper frieze & corner pilasters
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(0, 0, s, 34);
      g.fillStyle = 'rgba(0,0,0,0.1)';
      g.fillRect(0, 34, s, 5);
      g.fillRect(0, s - 96, s, 6);
      // Lower damp-proof cement skirting band typical of Bangladeshi houses
      g.fillStyle = 'rgba(72,78,86,0.28)';
      g.fillRect(0, s - 90, s, 90);
      // Corner pilaster highlights
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(0, 0, 22, s);
      g.fillRect(s - 22, 0, 22, s);
    }),
    1,
    1,
    true,
    maxAniso
  );

  // 6. Authentic Bangladeshi Corrugated Dheu-Tin Sheet Roof Texture
  const villageTinRoof = texOpt(
    makeProceduralTex(512, (g, s) => {
      g.fillStyle = '#e6ecf2';
      g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 24) {
        const tg = g.createLinearGradient(x, 0, x + 24, 0);
        tg.addColorStop(0, 'rgba(0,0,0,0.22)');
        tg.addColorStop(0.32, 'rgba(255,255,255,0.42)');
        tg.addColorStop(0.68, 'rgba(0,0,0,0.06)');
        tg.addColorStop(1, 'rgba(0,0,0,0.24)');
        g.fillStyle = tg;
        g.fillRect(x, 0, 24, s);
      }
      // Horizontal overlapping tin sheet seams & rivet line
      for (let y = 0; y < s; y += 128) {
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(0, y, s, 5);
        g.fillStyle = 'rgba(255,255,255,0.32)';
        g.fillRect(0, y + 5, s, 3);
      }
    }),
    2,
    2,
    true,
    maxAniso
  );

  // 7. Bangladeshi Wooden-Shuttered & Grilled House Window Texture
  const villageWindow = texOpt(
    makeProceduralTex(256, (g, s) => {
      g.fillStyle = '#f5f0e4';
      g.fillRect(0, 0, s, s);
      // Warm interior window pane + curtains
      const ig = g.createLinearGradient(0, 20, 0, s - 20);
      ig.addColorStop(0, '#5a99be');
      ig.addColorStop(0.55, '#a8e2f7');
      ig.addColorStop(1, '#ffd480');
      g.fillStyle = ig;
      g.fillRect(46, 24, s - 92, s - 48);
      // Center wooden divider & iron security grill bars
      g.fillStyle = '#2e3842';
      for (let x = 66; x < s - 56; x += 28) g.fillRect(x, 24, 5, s - 48);
      for (let y = 64; y < s - 32; y += 52) g.fillRect(46, y, s - 92, 5);
      // Open wooden louver shutters on left & right sides
      g.fillStyle = '#6f3e1e';
      g.fillRect(10, 18, 36, s - 36);
      g.fillRect(s - 46, 18, 36, s - 36);
      g.fillStyle = '#4a2610';
      for (let y = 28; y < s - 26; y += 14) {
        g.fillRect(14, y, 28, 4);
        g.fillRect(s - 42, y, 28, 4);
      }
    }),
    1,
    1,
    true,
    maxAniso
  );

  return {
    asphalt,
    highwayAsphalt,
    concrete,
    quayWall,
    safetyCurb,
    deckSteel,
    wood,
    floorTile,
    bdFlag,
    worldFlags,
    helipad,
    smokePuff,
    foamPuff,
    buildingFacade,
    buildingFacadeGlow,
    buildingFacadeWarm,
    buildingFacadeWarmGlow,
    warehouseCladding,
    roofDetail,
    villageWall,
    villageTinRoof,
    villageWindow,
  };
}
