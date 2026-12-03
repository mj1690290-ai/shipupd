import type { PortDef } from './types';

export const PORTS: PortDef[] = [
  { id: 0, name: 'চট্টগ্রাম বন্দর', en: 'CHITTAGONG PORT • BERTH 04', z: 0, side: 1, color: '#ffd166' },
  { id: 1, name: 'নারায়ণগঞ্জ বন্দর', en: 'NARAYANGANJ PORT • JETTY 03', z: 1350, side: -1, color: '#ff9f66' },
  { id: 2, name: 'বরিশাল নদী বন্দর', en: 'BARISHAL RIVER PORT • BERTH 02', z: -1150, side: 1, color: '#70e0ff' },
  { id: 3, name: 'মোংলা সমুদ্র বন্দর', en: 'MONGLA SEA PORT • TERMINAL 02', z: -2400, side: -1, color: '#5ce1ff' },
  { id: 4, name: 'পায়রা গভীর বন্দর', en: 'PAYRA DEEP PORT • BERTH 01', z: -3650, side: 1, color: '#52f79c' },
  { id: 5, name: 'খুলনা কার্গো টার্মিনাল', en: 'KHULNA TERMINAL • BERTH 05', z: -4900, side: -1, color: '#e09fff' },
];

export const BRIDGE_ZS = [680, -580, -1780, -3020, -4280];

export const smstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const portMask = (z: number): number => {
  let m = 0;
  for (const pt of PORTS) {
    const pm = 1 - smstep(155, 340, Math.abs(z - pt.z));
    if (pm > m) m = pm;
  }
  return m;
};

export const activePortAt = (z: number): PortDef | null => {
  for (const pt of PORTS) {
    if (Math.abs(z - pt.z) < 154) return pt;
  }
  return null;
};

export const cen = (z: number): number =>
  (125 * Math.sin(z * 0.0022) + 48 * Math.sin(z * 0.0052 + 0.7)) * (1 - portMask(z));

export const rw = (z: number): number =>
  (64 + 10 * Math.sin(z * 0.0085)) * (1 - portMask(z)) + 64 * portMask(z);

export const eastPortMask = (z: number): number => {
  let eP = 0;
  for (const pt of PORTS) {
    if (pt.side > 0) {
      const pm = 1 - smstep(155, 340, Math.abs(z - pt.z));
      if (pm > eP) eP = pm;
    }
  }
  return eP;
};

export const westPortMask = (z: number): number => {
  let wP = 0;
  for (const pt of PORTS) {
    if (pt.side < 0) {
      const pm = 1 - smstep(155, 340, Math.abs(z - pt.z));
      if (pm > wP) wP = pm;
    }
  }
  return wP;
};

export const eastEdge = (z: number): number => {
  const eP = eastPortMask(z);
  return (cen(z) + rw(z)) * (1 - eP) + 36.6 * eP;
};

export const westEdge = (z: number): number => {
  const wP = westPortMask(z);
  return (cen(z) - rw(z)) * (1 - wP) - 36.6 * wP;
};

// Smooth landward bypass curve around every river bridge so through-traffic never drives through bridge ramps or piers
export const bridgeBypassOffset = (z: number): number => {
  let off = 0;
  for (const bz of BRIDGE_ZS) {
    const d = Math.abs(z - bz);
    if (d < 215) {
      const b = 1 - smstep(90, 215, d);
      if (b > off) off = b;
    }
  }
  return off * 24.0;
};

// Clear, wide dual-lane riverside highway centerlines (aligned smoothly to ±62m inside ports & separated outside bridge ramps)
export const roadX_E = (z: number): number => {
  const eP = eastPortMask(z);
  return eastEdge(z) + 21.5 * (1 - eP) + 25.4 * eP + bridgeBypassOffset(z);
};
export const roadX_W = (z: number): number => {
  const wP = westPortMask(z);
  return westEdge(z) - (21.5 * (1 - wP) + 25.4 * wP) - bridgeBypassOffset(z);
};

export const onHighwayCorridor = (x: number, z: number): boolean =>
  z > -5100 && z < 1600 && (Math.abs(x - roadX_E(z)) < 11.2 || Math.abs(x - roadX_W(z)) < 11.2);

export function terr(x: number, z: number): number {
  for (const pt of PORTS) {
    if (
      Math.abs(z - pt.z) < 154 &&
      ((pt.side > 0 && x > 36.4 && x < 168) || (pt.side < 0 && x < -36.4 && x > -168))
    ) {
      return 3.5;
    }
  }
  const wl = westEdge(z);
  const er = eastEdge(z);
  if (x > wl && x < er) {
    return -4.5 + Math.pow(Math.max(0, 1 - Math.min(Math.abs(x - wl), Math.abs(x - er)) / 16), 2) * 1.2;
  }
  const e = x <= wl ? wl - x : x - er;
  const sandFlat = Math.max(0, 16 - e * 0.35);
  const dunes = (Math.sin(x * 0.045 + z * 0.02) + Math.cos(z * 0.038 - x * 0.02)) * 0.32 * Math.min(1, e / 12);
  let h: number;
  if (e < 36) {
    const gentle = Math.sin(z * 0.008 + 1.2) > 0.1 || x < 0 ? 0.065 : 0.14;
    h = -0.2 + Math.min(e * 0.32, 2.1) + Math.max(0, e - 5) * gentle + dunes * 0.6;
  } else {
    const hills =
      (Math.sin(x * 0.021 + 1) * Math.sin(z * 0.013) + Math.sin(z * 0.031 + x * 0.017) * 0.5 + 1.25) *
      Math.min(e - 30, 115) *
      0.075;
    h = 2.8 + Math.min((e - 36) * 0.22, 3.2) + hills + dunes * (1 - sandFlat * 0.02);
  }
  if (z > -5150 && z < 1650) {
    const rE = roadX_E(z);
    const rW = roadX_W(z);
    const dm2 = Math.min(Math.abs(x - rE), Math.abs(x - rW));
    if (dm2 < 17) {
      const bl = 1 - smstep(10.5, 17, dm2);
      h = h * (1 - bl) + 3.28 * bl;
    }
    // Also level bridge ramp & riverside promenade apron cleanly at bridge approaches
    for (const bz of BRIDGE_ZS) {
      const ad = Math.abs(z - bz);
      if (ad < 222) {
        const rampBand = x > er ? Math.max(0, x - (rE + 9.5)) + Math.max(0, er + 1.5 - x) : Math.max(0, rW - 9.5 - x) + Math.max(0, x - (wl - 1.5));
        if (rampBand < 10) {
          const zFade = 1 - smstep(182, 222, ad);
          const xFade = 1 - smstep(0, 10, rampBand);
          const blB = zFade * xFade;
          if (h > 3.28) {
            h = h * (1 - blB) + 3.28 * blB;
          }
        }
        break;
      }
    }
  }
  return h;
}

const RAMP: [number, number, number, number][] = [
  [-4.5, 0.24, 0.21, 0.15],
  [-0.4, 0.62, 0.54, 0.36],
  [0.6, 0.86, 0.76, 0.5],
  [2.3, 0.82, 0.73, 0.48],
  [3.2, 0.34, 0.56, 0.23],
  [10, 0.22, 0.46, 0.16],
  [22, 0.39, 0.41, 0.37],
];

export function ramp(h: number): [number, number, number] {
  let i = 0;
  while (i < RAMP.length - 2 && h > RAMP[i + 1][0]) i++;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  const t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

export const inPortOrRoadZone = (x: number, z: number): boolean => {
  for (const pt of PORTS) {
    if (
      Math.abs(z - pt.z) < 164 &&
      ((pt.side > 0 && x > 30 && x < 172) || (pt.side < 0 && x < -30 && x > -172))
    ) {
      return true;
    }
  }
  for (const bz of BRIDGE_ZS) {
    if (Math.abs(z - bz) < 215 && x > westEdge(z) - 60 && x < eastEdge(z) + 60) return true;
  }
  return onHighwayCorridor(x, z);
};
