import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Anchor,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Footprints,
  Home,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Moon,
  Navigation,
  Power,
  Radio,
  RotateCcw,
  Ship,
  Square,
  Sun,
  Sunset,
  Target,
  Video,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from 'lucide-react';
import { RiverShipGameEngine } from './game/GameEngine';
import { LobbyOverlay, type EconomyChangePayload } from './components/LobbyOverlay';
import { SplashLoader } from './components/SplashLoader';
import { PUBGLoginScreen } from './components/PUBGLoginScreen';
import { PaymentModal } from './components/PaymentModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import {
  ADMIN_EMAIL,
  applyProfileEconomyTransaction,
  auth,
  ensureAdminRegistry,
  ensureUserDocument,
  isVerifiedAdminUser,
  logoutUser,
  mapFirestoreDocToProfile,
  subscribeUserProfile,
  syncNonCurrencyProfileFields,
} from './firebase';
import {
  applyXpAndRewards,
  claimActiveMission,
  getActiveMission,
  getMissionMetricValue,
  loadPlayerProfile,
  savePlayerProfile,
  type PlayerProfile,
} from './game/progression';
import type { EarnEvent, GameHUDState } from './game/types';

const INITIAL_HUD: GameHUDState = {
  running: false,
  knots: 0,
  heading: 0,
  cardinal: 'উ',
  throttle: 0,
  rudder: 0,
  gear: 2,
  targetGear: 2,
  gearLabel: 'স্লো (G2)',
  anchored: true,
  mooringActive: true,
  autoDocking: false,
  deliveredCount: 0,
  floorLabel: 'ডেক',
  targetPortId: 2,
  targetPortName: 'বরিশাল নদী বন্দর',
  originPortId: 0,
  originPortName: 'চট্টগ্রাম বন্দর',
  routeConfirmed: false,
  targetDistStr: '1.15 কি.মি.',
  currentPortName: 'চট্টগ্রাম বন্দর',
  containerCount: 4,
  craneActive: false,
  docked: true,
  engineOn: false,
  gangwayDown: true,
  autopilotOn: false,
  apSlowing: false,
  camMode: 0,
  cctvOn: false,
  dayMode: 0,
  muted: false,
  helm: false,
  sitting: false,
  binocularOn: false,
  mapOpen: false,
  message: '',
  hint: '',
  contextActionLabel: 'ব্যবহার',
  contextActionActive: false,
  canSprint: true,
  sprintActive: false,
  sprintLocked: false,
  portsInfo: [],
  contextLost: false,
};

function ShipWheelSvg({ angleDeg }: { angleDeg: number }) {
  const uid = React.useId().replace(/:/g, '');
  const brassId = `brassGrad_${uid}`;
  const woodId = `woodGrad_${uid}`;
  return (
    <svg
      viewBox="0 0 120 120"
      className="w-full h-full drop-shadow-[0_6px_16px_rgba(0,0,0,0.65)] will-change-transform"
      style={{ transform: `rotate(${angleDeg * 3.8}deg)` }}
    >
      <defs>
        <radialGradient id={brassId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffe599" />
          <stop offset="55%" stopColor="#d49b35" />
          <stop offset="100%" stopColor="#7a5110" />
        </radialGradient>
        <linearGradient id={woodId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#9c5624" />
          <stop offset="50%" stopColor="#6b3410" />
          <stop offset="100%" stopColor="#3d1b06" />
        </linearGradient>
      </defs>
      {/* 8 Outer Handles */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <g key={deg} transform={`rotate(${deg} 60 60)`}>
          <rect x="57.2" y="4" width="5.6" height="17" rx="2.6" fill={`url(#${brassId})`} stroke="#3d2506" strokeWidth="1" />
          <circle cx="60" cy="4.8" r="3.4" fill={`url(#${brassId})`} stroke="#3d2506" strokeWidth="0.9" />
          <line x1="60" y1="22" x2="60" y2="50" stroke={`url(#${woodId})`} strokeWidth="5.2" strokeLinecap="round" />
        </g>
      ))}
      {/* Main Mahogany & Brass Rim */}
      <circle cx="60" cy="60" r="39" fill="none" stroke={`url(#${woodId})`} strokeWidth="9.5" />
      <circle cx="60" cy="60" r="43.5" fill="none" stroke={`url(#${brassId})`} strokeWidth="2.2" />
      <circle cx="60" cy="60" r="34.5" fill="none" stroke={`url(#${brassId})`} strokeWidth="2" />
      {/* Center Hub */}
      <circle cx="60" cy="60" r="13.5" fill={`url(#${brassId})`} stroke="#3d2506" strokeWidth="1.6" />
      <circle cx="60" cy="60" r="6" fill="#54330a" stroke="#ffe599" strokeWidth="1.2" />
    </svg>
  );
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RiverShipGameEngine | null>(null);
  const cctvRef = useRef<HTMLDivElement | null>(null);
  const throttleRailRef = useRef<HTMLDivElement | null>(null);
  const wheelBoxRef = useRef<HTMLDivElement | null>(null);
  const joyBoxRef = useRef<HTMLDivElement | null>(null);

  const [hud, setHud] = useState<GameHUDState>(INITIAL_HUD);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadPlayerProfile());
  const [engineReady, setEngineReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [appToast, setAppToast] = useState('');
  const [isCoarse, setIsCoarse] = useState(false);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [previewShipId, setPreviewShipId] = useState<string | null>(null);
  const [routePickMode, setRoutePickMode] = useState<'origin' | 'target'>('target');
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const throttlePointerId = useRef<number | null>(null);
  const wheelDragPrevAngle = useRef<number | null>(null);
  const wheelPointerId = useRef<number | null>(null);
  const authUserRef = useRef<User | null>(null);
  const profileRef = useRef<PlayerProfile>(profile);
  const remoteLoadedRef = useRef(false);
  const skipNextSyncRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const showAppToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setAppToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setAppToast('');
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      authUserRef.current = user;
      if (!user) {
        remoteLoadedRef.current = false;
        skipNextSyncRef.current = false;
        setAuthUser(null);
        setIsAdmin(false);
        setPaymentOpen(false);
        setAdminOpen(false);
        setAuthReady(true);
        return;
      }
      setAuthUser(user);
      setAuthReady(true);
      try {
        await ensureUserDocument(user);
        const adm = await ensureAdminRegistry(user);
        setIsAdmin(adm);
      } catch {
        setIsAdmin(isVerifiedAdminUser(user));
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authUser) return;
    const unsub = subscribeUserProfile(authUser.uid, (data) => {
      if (!data) return;
      if (data.role === 'admin' || isVerifiedAdminUser(authUser)) {
        setIsAdmin(true);
      }
      skipNextSyncRef.current = true;
      remoteLoadedRef.current = true;
      setProfile((prev) => mapFirestoreDocToProfile(data, prev).profile);
    });
    return () => unsub();
  }, [authUser]);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const syncCoarse = () => setIsCoarse(mq.matches);
    syncCoarse();
    mq.addEventListener?.('change', syncCoarse);

    const host = canvasHostRef.current;
    if (!host) return;

    let engine: RiverShipGameEngine | null = null;
    try {
      engine = new RiverShipGameEngine(
        host,
        (nextHud) => {
          setHud(nextHud);
        },
        (ev: EarnEvent) => {
          const prev = profileRef.current;
          const rewarded = applyXpAndRewards(prev, ev.taka, ev.coins, ev.diamonds, ev.xp);
          const portsVisited =
            ev.portId !== undefined && !prev.stats.portsVisited.includes(ev.portId)
              ? [...prev.stats.portsVisited, ev.portId]
              : prev.stats.portsVisited;
          const nextMissions = {
            ...prev.missions,
            berthsCount: prev.missions.berthsCount + (ev.type === 'berth' ? 1 : 0),
            nightDeliveries:
              prev.missions.nightDeliveries + (ev.type === 'delivery' && ev.isNight ? 1 : 0),
          };
          const nextStats = {
            deliveries: prev.stats.deliveries + (ev.type === 'delivery' ? 1 : 0),
            loads: prev.stats.loads + (ev.type === 'load' ? 1 : 0),
            distanceMeters: prev.stats.distanceMeters + (ev.distanceMeters || 0),
            portsVisited,
          };
          const nextProfile: PlayerProfile = {
            ...rewarded,
            missions: nextMissions,
            stats: nextStats,
          };
          profileRef.current = nextProfile;
          skipNextSyncRef.current = true;
          setProfile(nextProfile);

          const uid = authUserRef.current?.uid;
          if (uid) {
            void applyProfileEconomyTransaction(uid, {
              takaDelta: ev.taka,
              coinsDelta: ev.coins,
              diamondsDelta: ev.diamonds,
              nextLevel: rewarded.level,
              nextXp: rewarded.xp,
              nextXpToNext: rewarded.xpToNext,
              extraFields: {
                missions: nextMissions,
                stats: nextStats,
              },
            }).catch(() => {});
          }
        }
      );
      engineRef.current = engine;
    } catch {
      setHud((prev) => ({ ...prev, contextLost: true }));
    }
    setEngineReady(true);

    return () => {
      mq.removeEventListener?.('change', syncCoarse);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    savePlayerProfile(profile);
    if (!authUser || !remoteLoadedRef.current) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void syncNonCurrencyProfileFields(authUser.uid, profile).catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [profile, authUser]);

  const handleLobbyEconomyUpdate = useCallback(
    (next: PlayerProfile, delta: EconomyChangePayload) => {
      skipNextSyncRef.current = true;
      setProfile(next);
      const uid = authUserRef.current?.uid;
      if (uid) {
        void applyProfileEconomyTransaction(uid, {
          takaDelta: delta.takaDelta,
          coinsDelta: delta.coinsDelta,
          diamondsDelta: delta.diamondsDelta,
          nextLevel: delta.nextLevel,
          nextXp: delta.nextXp,
          nextXpToNext: delta.nextXpToNext,
          extraFields: {
            shipScaleLevel: next.shipScaleLevel,
            enginePowerLevel: next.enginePowerLevel,
            charSpeedLevel: next.charSpeedLevel,
            hullArmorLevel: next.hullArmorLevel,
            fuelCapLevel: next.fuelCapLevel,
            cargoBonusLevel: next.cargoBonusLevel,
            selectedShipId: next.selectedShipId,
            unlockedShips: next.unlockedShips,
            selectedCharId: next.selectedCharId,
            unlockedChars: next.unlockedChars,
            lastDailyClaimMs: next.lastDailyClaimMs,
            claimedAchievements: next.claimedAchievements,
            missions: next.missions,
            stats: next.stats,
            socialRewards: next.socialRewards,
            settings: next.settings,
          },
        }).catch(() => {});
      }
    },
    []
  );

  useEffect(() => {
    const activeShipId = !hud.running && previewShipId ? previewShipId : profile.selectedShipId;
    engineRef.current?.applyLobbySelection(
      activeShipId,
      profile.selectedCharId,
      profile.selectedMapIdx,
      profile.customShipName,
      profile.companyName,
      profile.customShipColors?.[activeShipId]
    );
  }, [
    hud.running,
    previewShipId,
    profile.selectedShipId,
    profile.selectedCharId,
    profile.selectedMapIdx,
    profile.customShipName,
    profile.companyName,
    profile.customShipColors,
  ]);

  useEffect(() => {
    engineRef.current?.applyUpgrades(
      profile.shipScaleLevel,
      profile.enginePowerLevel,
      profile.charSpeedLevel,
      profile.hullArmorLevel,
      profile.fuelCapLevel,
      profile.cargoBonusLevel
    );
  }, [
    profile.shipScaleLevel,
    profile.enginePowerLevel,
    profile.charSpeedLevel,
    profile.hullArmorLevel,
    profile.fuelCapLevel,
    profile.cargoBonusLevel,
  ]);

  useEffect(() => {
    engineRef.current?.applySettings(
      profile.settings.soundEnabled,
      profile.settings.dayMode,
      profile.settings.seaLevel,
      profile.settings.engineTuneBonus,
      profile.settings.graphicsQuality,
      profile.settings.fpsTarget,
      profile.settings.msaaEnabled,
      profile.settings.cameraSens,
      profile.settings.fppSens,
      profile.settings.msaaSens
    );
  }, [profile.settings]);

  const syncCctvRect = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (hud.running && hud.cctvOn && !hud.mapOpen && cctvRef.current) {
      engine.setCCTVRect(cctvRef.current.getBoundingClientRect());
    } else {
      engine.setCCTVRect(null);
    }
  }, [hud.running, hud.cctvOn, hud.mapOpen]);

  useLayoutEffect(() => {
    syncCctvRect();
    window.addEventListener('resize', syncCctvRect);
    let ro: ResizeObserver | null = null;
    if (cctvRef.current && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncCctvRect);
      ro.observe(cctvRef.current);
    }
    return () => {
      window.removeEventListener('resize', syncCctvRect);
      ro?.disconnect();
    };
  }, [syncCctvRect]);

  const handleThrottlePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rail = throttleRailRef.current;
    const engine = engineRef.current;
    if (!rail || !engine) return;
    const r = rail.getBoundingClientRect();
    const frac = 1 - Math.max(0, Math.min(1, (e.clientY - r.top - 14) / Math.max(1, r.height - 28)));
    let val = -0.75 + frac * 1.75;
    if (Math.abs(val) < 0.08) val = 0;
    engine.setThrottle(Math.max(-0.75, Math.min(1, val)));
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerId.current !== e.pointerId || !wheelBoxRef.current || !engineRef.current) return;
    const r = wheelBoxRef.current.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const angle = Math.atan2(e.clientY - cy, e.clientX - cx);
    if (wheelDragPrevAngle.current !== null) {
      let delta = angle - wheelDragPrevAngle.current;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      engineRef.current.setRudderDelta(delta * 0.78);
    }
    wheelDragPrevAngle.current = angle;
  };

  const handleJoyPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = joyBoxRef.current;
    const engine = engineRef.current;
    if (!box || !engine) return;
    const r = box.getBoundingClientRect();
    const maxR = Math.max(18, r.width * 0.38);
    const rawDx = e.clientX - (r.left + r.width / 2);
    const rawDy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(rawDx, rawDy);
    if (d < 1e-4) {
      setJoyKnob({ x: 0, y: 0 });
      engine.setJoystick(0, 0, false);
      return;
    }
    const ux = rawDx / d;
    const uy = rawDy / d;
    const clampedD = Math.min(d, maxR);
    setJoyKnob({ x: ux * clampedD, y: uy * clampedD });

    const norm = Math.min(1, d / maxR);
    if (norm < 0.08) {
      engine.setJoystick(0, 0, false);
      return;
    }
    const mag = Math.min(1, (norm - 0.08) / 0.67);
    engine.setJoystick(ux * mag, uy * mag, norm >= 0.72);
  };

  const resetJoy = () => {
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setJoystick(0, 0, false);
  };

  const throttleFrac = Math.max(0, Math.min(1, (hud.throttle + 0.75) / 1.75));
  const rudderDeg = Math.round(hud.rudder * 35);
  const showHelmPad = hud.running && !hud.mapOpen && hud.helm;
  const showWalkTouch = hud.running && !hud.mapOpen && isCoarse && !hud.helm;
  const activeMission = getActiveMission(profile);
  const missionProg = getMissionMetricValue(activeMission.metric, profile);
  const missionReady = missionProg >= activeMission.target;

  return (
    <>
      {/* Dedicated WebGL Host */}
      <div ref={canvasHostRef} className="game-canvas-host" />

      {/* Desktop Crosshair */}
      {hud.running && !hud.mapOpen && !isCoarse && hud.camMode !== 2 && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="w-2.5 h-2.5 rounded-full border-2 border-cyan-300/80 shadow-[0_0_6px_rgba(92,225,255,0.8)]" />
        </div>
      )}

      {/* Ultra-Compact Top-Left Telemetry Indicator + Mini Quick-View Strip */}
      {hud.running && !hud.mapOpen && (
        <div className="fixed top-2.5 left-2.5 z-30 flex flex-col gap-1.5 items-start pointer-events-none">
          <div className="w-[196px] max-w-[42vw] rounded-xl hud-surface px-2.5 py-1.5 pointer-events-auto">
            <div className="flex items-center justify-between gap-1.5 tabular-nums">
              <div className="flex items-baseline gap-1">
                <span className="text-base leading-none font-black text-cyan-300">
                  {hud.knots.toFixed(0)}
                </span>
                <span className="text-[10px] font-semibold text-cyan-100/80">নট</span>
                <span className="text-[10px] font-semibold text-slate-300 ml-0.5">
                  {hud.heading}°{hud.cardinal}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold text-amber-300 whitespace-nowrap">
                  📦{hud.deliveredCount}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold leading-none whitespace-nowrap ${
                    hud.apSlowing && hud.autopilotOn
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : hud.autoDocking
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                      : hud.anchored
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  }`}
                >
                  {hud.apSlowing && hud.autopilotOn
                    ? 'স্লো'
                    : hud.autoDocking
                    ? 'বার্থ'
                    : hud.anchored
                    ? 'অ্যাঙ্কর'
                    : 'সচল'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleMap(true)}
              className="mt-1 w-full flex items-center justify-between gap-1 text-left rounded px-1 py-0.5 -mx-1 hover:bg-cyan-400/10 transition-colors cursor-pointer"
              title="৩ডি ম্যাপ থেকে গন্তব্য বদলান"
            >
              <span className="flex items-center gap-1 text-[10px] text-amber-300 font-semibold truncate">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{hud.targetPortName}</span>
              </span>
              <span className="text-[10px] font-bold text-cyan-300 tabular-nums whitespace-nowrap">
                {hud.targetDistStr}
              </span>
            </button>

            <div className="mt-1 flex items-center justify-between text-[10px] font-bold text-slate-200 border-t border-cyan-400/20 pt-1">
              <span className="text-emerald-300 tabular-nums">৳{profile.taka.toLocaleString()}</span>
              <span className="text-amber-300 tabular-nums">🪙{profile.coins.toLocaleString()}</span>
              <span className="px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 tabular-nums text-[9px] leading-none">
                G{hud.gear}
              </span>
              {hud.mooringActive && (
                <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[9px] leading-none">
                  দড়ি
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!missionReady) return;
                const res = claimActiveMission(profile);
                if (res) {
                  handleLobbyEconomyUpdate(res.next, {
                    takaDelta: res.mission.rewardTaka,
                    coinsDelta: res.mission.rewardCoins,
                    diamondsDelta: res.mission.rewardDiamonds,
                    nextLevel: res.next.level,
                    nextXp: res.next.xp,
                    nextXpToNext: res.next.xpToNext,
                  });
                }
              }}
              className={`mt-1 w-full flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                missionReady
                  ? 'bg-emerald-500 text-slate-950 cursor-pointer ring-2 ring-emerald-200/75'
                  : 'bg-slate-900/70 text-purple-200/90 cursor-default'
              }`}
              title={activeMission.descBn}
            >
              <span className="flex items-center gap-1 truncate">
                <Target className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">
                  {missionReady ? '✓ মিশন পুরস্কার নিন!' : activeMission.titleBn}
                </span>
              </span>
              <span className="tabular-nums shrink-0">
                {Math.min(missionProg, activeMission.target)}/{activeMission.target}
              </span>
            </button>

            <div className="mt-1 h-1 w-full rounded-full bg-slate-900/90 overflow-hidden">
              <div
                className="h-full transition-all duration-150 rounded-full"
                style={{
                  width: `${Math.min(100, Math.abs(hud.throttle) * 100)}%`,
                  background:
                    hud.throttle < 0
                      ? 'linear-gradient(90deg, #ef4444, #f97316)'
                      : 'linear-gradient(90deg, #06b6d4, #22c55e)',
                }}
              />
            </div>
          </div>

          {/* Mini Left Quick View Strip */}
          <div className="hud-surface rounded-xl p-1 flex items-center gap-1 pointer-events-auto">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMap()}
              className="tb-btn-sm"
              title="৩ডি আর্থ ম্যাপ (B)"
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyC')}
              className={`tb-btn-sm ${hud.camMode > 0 ? 'on' : ''}`}
              title="ক্যামেরা পরিবর্তন (C)"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleBinoculars()}
              className={`tb-btn-sm ${hud.binocularOn ? 'gold' : ''}`}
              title="দূরবীন জুম — অন্য জাহাজ দেখুন (F)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyP')}
              className="tb-btn-sm"
              title="টেলিপোর্ট (P)"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyV')}
              className={`tb-btn-sm ${hud.cctvOn ? 'on' : ''}`}
              title="৪-চ্যানেল সিসিটিভি (V)"
            >
              <Video className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyL')}
              className={`tb-btn-sm ${hud.dayMode > 0 ? 'gold' : ''}`}
              title="দিন / গোধূলি / রাত (L)"
            >
              {hud.dayMode === 0 ? (
                <Sun className="w-3.5 h-3.5" />
              ) : hud.dayMode === 1 ? (
                <Sunset className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerVhfCall()}
              className={`tb-btn-sm ${hud.vhfMessage ? 'gold' : ''}`}
              title="VHF রেডিও কল (T)"
            >
              <Radio className="w-3.5 h-3.5" />
            </button>
          </div>

          {hud.vhfMessage && (
            <div className="max-w-[240px] rounded-xl border border-amber-400/60 bg-slate-950/90 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200 shadow-lg pointer-events-none">
              {hud.vhfMessage}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Clean Vessel Operations Toolbar */}
      {hud.running && !hud.mapOpen && (
        <div className="fixed top-3 right-3 z-30 flex flex-col items-end gap-2">
          <div className="hud-surface rounded-2xl p-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyI')}
              className={`tb-btn ${hud.engineOn ? 'on' : 'warn'}`}
              title="ইঞ্জিন চালু/বন্ধ (I)"
            >
              <Power className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyG')}
              className={`tb-btn ${hud.gangwayDown ? 'on' : ''}`}
              title="বোর্ডিং সিঁড়ি (G)"
            >
              <Footprints className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyK')}
              className={`tb-btn ${hud.autoDocking ? 'gold' : hud.anchored ? 'on' : ''}`}
              title="অ্যাঙ্কর ও বার্থিং (K)"
            >
              <Anchor className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyO')}
              className={`tb-btn ${hud.autopilotOn ? 'on' : ''}`}
              title="অটোপাইলট (O)"
            >
              <Navigation className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setHornHeld(true)}
              onPointerUp={() => engineRef.current?.setHornHeld(false)}
              onPointerLeave={() => engineRef.current?.setHornHeld(false)}
              onPointerCancel={() => engineRef.current?.setHornHeld(false)}
              className="tb-btn"
              title="জাহাজের হর্ন (H)"
            >
              <Volume2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerKey('KeyM')}
              className={`tb-btn ${hud.muted ? 'warn' : ''}`}
              title="সাউন্ড (M)"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.requestFullscreen(false)}
              className="tb-btn"
              title="ফুলস্ক্রিন"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.returnToLobby()}
              className="tb-btn"
              title="লবিতে ফিরে যান"
            >
              <Home className="w-4 h-4" />
            </button>
          </div>

          {/* Port Cargo Crane Operations Bar */}
          {hud.docked && !hud.cctvOn && (
            <div className="hud-surface rounded-2xl px-2.5 py-1.5 flex items-center gap-2">
              <span className="text-xs font-bold text-amber-300 tabular-nums whitespace-nowrap px-1">
                🏗️ {hud.containerCount}/12
              </span>
              <button
                type="button"
                disabled={hud.craneActive}
                onClick={() => engineRef.current?.startCraneOp('unload')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                ⬇ নামান (U)
              </button>
              <button
                type="button"
                disabled={hud.craneActive}
                onClick={() => engineRef.current?.startCraneOp('load')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                ⬆ তুলুন/লক (R)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live 4-Channel HD CCTV Monitor Frame */}
      {hud.running && hud.cctvOn && !hud.mapOpen && (
        <div
          ref={cctvRef}
          className="fixed top-[62px] right-3 z-25 w-[min(360px,42vw)] aspect-video rounded-xl border-2 border-cyan-400/70 shadow-[0_12px_32px_rgba(0,0,0,0.65)] pointer-events-none overflow-hidden"
        >
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
            <div className="border-r border-b border-cyan-300/35 p-1.5 flex items-start">
              <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-emerald-300">
                ● ইঞ্জিন রুম FHD
              </span>
            </div>
            <div className="border-b border-cyan-300/35 p-1.5 flex items-start">
              <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-emerald-300">
                ● ২য় তলা কেবিন FHD
              </span>
            </div>
            <div className="border-r border-cyan-300/35 p-1.5 flex items-start">
              <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-emerald-300">
                ● ৩য় তলা ব্রিজ FHD
              </span>
            </div>
            <div className="p-1.5 flex items-start">
              <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-emerald-300">
                ● কার্গো ডেক FHD
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Corner-only Desktop Context Trigger (Front Windshield Kept 100% Clear of Notifications) */}
      {hud.running && !hud.mapOpen && !isCoarse && hud.contextActionActive && !hud.helm && (
        <div className="fixed bottom-4 left-4 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={() => engineRef.current?.triggerKey('KeyE')}
            className="px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg cursor-pointer transition-transform active:scale-95"
          >
            {hud.contextActionLabel} (E)
          </button>
        </div>
      )}

      {/* Helm Controls: Left-Hand Throttle Lever + Power Presets & Right-Hand Smooth Ship Wheel */}
      {showHelmPad && (
        <>
          <div className="fixed left-4 bottom-8 z-35 flex items-end gap-2">
            <div className="flex flex-col items-center gap-1.5">
              <span className="px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold shadow">
                থ্রটল
              </span>
              <div
                ref={throttleRailRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  throttlePointerId.current = e.pointerId;
                  handleThrottlePointer(e);
                }}
                onPointerMove={(e) => {
                  if (throttlePointerId.current === e.pointerId) handleThrottlePointer(e);
                }}
                onPointerUp={(e) => {
                  if (throttlePointerId.current === e.pointerId) throttlePointerId.current = null;
                }}
                onPointerCancel={() => {
                  throttlePointerId.current = null;
                }}
                className="throttle-rail cursor-ns-resize"
              >
                <div className="throttle-slot" />
                <div className="throttle-stop-line" />
                <div className="absolute right-2 top-3 text-[9px] font-bold text-emerald-300 pointer-events-none">
                  FULL
                </div>
                <div className="absolute right-2 top-[34%] text-[9px] font-bold text-cyan-200 pointer-events-none">
                  HALF
                </div>
                <div className="absolute right-2 top-[53%] text-[9px] font-bold text-amber-200 pointer-events-none">
                  SLOW
                </div>
                <div className="absolute right-2 bottom-2.5 text-[9px] font-bold text-rose-400 pointer-events-none">
                  REV
                </div>
                <div
                  className="throttle-knob"
                  style={{ bottom: `calc(${(throttleFrac * 100).toFixed(1)}% * 0.82 + 12px)` }}
                />
              </div>
            </div>

            {/* Instant Power Notch Tap Buttons + Bridge Telegraph Gear Order */}
            <div className="flex flex-col gap-1.5 pb-1">
              {[
                { label: 'FULL', val: 1, cls: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/40' },
                { label: '50%', val: 0.5, cls: 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/40' },
                { label: 'STOP', val: 0, cls: 'bg-slate-800/90 border-amber-400/50 text-amber-200 hover:bg-slate-700' },
                { label: 'REV', val: -0.75, cls: 'bg-rose-500/25 border-rose-400/50 text-rose-200 hover:bg-rose-500/40' },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => engineRef.current?.setThrottle(p.val)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-extrabold cursor-pointer active:scale-95 transition-transform whitespace-nowrap ${p.cls}`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Compact Bridge Telegraph Gear Order (G0..G5) */}
            <div className="hud-surface rounded-xl px-2 py-1.5 flex flex-col items-center gap-1 pb-1.5">
              <span className="text-[9px] font-extrabold text-amber-300 leading-none">গিয়ার</span>
              <button
                type="button"
                onClick={() => engineRef.current?.orderTelegraphGear(1)}
                disabled={hud.targetGear >= 5}
                className="w-8 h-7 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/45 disabled:opacity-40 border border-emerald-400/50 text-emerald-200 text-xs font-black cursor-pointer active:scale-90"
                title="গিয়ার বাড়ান ( ] )"
              >
                +
              </button>
              <div className="text-center leading-tight tabular-nums">
                <div className="text-xs font-black text-white">G{hud.gear}</div>
                {hud.targetGear !== hud.gear && (
                  <div className="text-[8.5px] font-bold text-amber-300">→G{hud.targetGear}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.orderTelegraphGear(-1)}
                disabled={hud.targetGear <= 0}
                className="w-8 h-7 rounded-lg bg-rose-500/25 hover:bg-rose-500/45 disabled:opacity-40 border border-rose-400/50 text-rose-200 text-xs font-black cursor-pointer active:scale-90"
                title="গিয়ার কমান ( [ )"
              >
                −
              </button>
            </div>
          </div>

          <div className="fixed right-4 bottom-7 z-35 flex items-end gap-3">
            {/* Stop & Exit Helm Quick Buttons */}
            <div className="flex flex-col items-center gap-2 pb-2">
              <button
                type="button"
                onClick={() => engineRef.current?.setThrottle(0)}
                className="w-12 h-12 rounded-full hud-surface text-rose-300 hover:text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-transform"
                title="থ্রটল শূন্য করুন (Space)"
              >
                <Square className="w-4 h-4 fill-current" />
                <span className="text-[9px] font-bold">স্টপ</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerKey('KeyE')}
                className="w-14 h-14 rounded-full bg-cyan-600/90 hover:bg-cyan-500 border-2 border-cyan-300 text-white flex flex-col items-center justify-center shadow-lg cursor-pointer active:scale-95 transition-transform"
                title="হেলম ছাড়ুন (E)"
              >
                <Ship className="w-4 h-4" />
                <span className="text-[10px] font-bold">ছাড়ুন</span>
              </button>
            </div>

            {/* Interactive Mahogany & Brass Helm Wheel + Instant Left/Center/Right Steer Taps */}
            <div className="flex flex-col items-center gap-1.5">
              <div
                ref={wheelBoxRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  wheelPointerId.current = e.pointerId;
                  const r = e.currentTarget.getBoundingClientRect();
                  wheelDragPrevAngle.current = Math.atan2(
                    e.clientY - (r.top + r.height / 2),
                    e.clientX - (r.left + r.width / 2)
                  );
                }}
                onPointerMove={handleWheelPointerMove}
                onPointerUp={(e) => {
                  if (wheelPointerId.current === e.pointerId) {
                    wheelPointerId.current = null;
                    wheelDragPrevAngle.current = null;
                  }
                }}
                onPointerCancel={() => {
                  wheelPointerId.current = null;
                  wheelDragPrevAngle.current = null;
                }}
                className="w-36 h-36 touch-none cursor-grab active:cursor-grabbing"
              >
                <ShipWheelSvg angleDeg={rudderDeg} />
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.setRudderDelta(-0.28)}
                  className="w-8 h-8 rounded-lg hud-surface text-cyan-200 hover:border-cyan-300 flex items-center justify-center cursor-pointer active:scale-90"
                  title="বামে ঘোরান"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.centerRudder()}
                  className="px-2.5 h-8 rounded-lg hud-surface text-[11px] font-bold text-amber-300 tabular-nums flex items-center gap-1 cursor-pointer hover:border-amber-300 active:scale-95"
                  title="হুইল সোজা করুন"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{rudderDeg}°</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.setRudderDelta(0.28)}
                  className="w-8 h-8 rounded-lg hud-surface text-cyan-200 hover:border-cyan-300 flex items-center justify-center cursor-pointer active:scale-90"
                  title="ডানে ঘোরান"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Touch Walking Controls (Phone/Tablet when not at Helm) */}
      {showWalkTouch && (
        <>
          <div
            ref={joyBoxRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              joyPointerId.current = e.pointerId;
              handleJoyPointer(e);
            }}
            onPointerMove={(e) => {
              if (joyPointerId.current === e.pointerId) handleJoyPointer(e);
            }}
            onPointerUp={(e) => {
              if (joyPointerId.current === e.pointerId) resetJoy();
            }}
            onPointerCancel={resetJoy}
            aria-label="হাঁটার জয়স্টিক"
            className="fixed left-3.5 bottom-6 z-35 w-24 h-24 sm:w-[104px] sm:h-[104px] rounded-full bg-slate-950/80 border-2 border-cyan-400/55 shadow-[0_8px_24px_rgba(0,0,0,0.6),inset_0_0_14px_rgba(56,189,248,0.16)] flex items-center justify-center touch-none select-none"
          >
            {/* Inner guide ring + Sprint outer ring cue */}
            <div className="absolute inset-2 rounded-full border border-cyan-300/20 pointer-events-none" />
            <div className="absolute w-1.5 h-1.5 rounded-full bg-cyan-300/40 pointer-events-none" />

            {/* Crisp directional chevrons */}
            <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] leading-none font-black text-cyan-200/85 pointer-events-none">
              ▲
            </span>
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[9px] leading-none font-black text-cyan-200/85 pointer-events-none">
              ▼
            </span>
            <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] leading-none font-black text-cyan-200/85 pointer-events-none">
              ◄
            </span>
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] leading-none font-black text-cyan-200/85 pointer-events-none">
              ►
            </span>

            {/* Compact high-contrast thumb puck */}
            <div
              className={`w-9 h-9 rounded-full border-2 border-white shadow-[0_4px_12px_rgba(0,0,0,0.65)] pointer-events-none flex items-center justify-center ${
                hud.sprintActive
                  ? 'bg-gradient-to-b from-amber-300 to-amber-500'
                  : 'bg-gradient-to-b from-cyan-300 to-sky-600'
              }`}
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            >
              <div className="w-2.5 h-2.5 rounded-full bg-white/90" />
            </div>
          </div>

          <div className="fixed right-4 bottom-8 z-35 flex items-center gap-2.5 touch-none select-none">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                engineRef.current?.toggleSprint();
              }}
              aria-pressed={hud.sprintLocked}
              className={`relative w-13 h-13 rounded-full hud-surface text-xs font-bold flex flex-col items-center justify-center touch-none select-none cursor-pointer active:scale-95 transition-transform ${
                hud.sprintLocked
                  ? 'border-2 border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.5)]'
                  : hud.sprintActive
                  ? 'border-amber-400 text-amber-300'
                  : 'text-slate-200'
              }`}
            >
              <Footprints className="w-4 h-4" />
              <span className="text-[10px] leading-tight">দৌড়</span>
              {hud.sprintLocked && (
                <span className="text-[7.5px] font-black leading-none text-emerald-300">ON</span>
              )}
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                engineRef.current?.setJumpHeld(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                engineRef.current?.setJumpHeld(false);
              }}
              onPointerCancel={() => engineRef.current?.setJumpHeld(false)}
              className="w-13 h-13 rounded-full hud-surface text-slate-100 text-xs font-bold flex items-center justify-center touch-none select-none cursor-pointer active:scale-95 transition-transform"
            >
              লাফ
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                engineRef.current?.triggerKey('KeyE');
              }}
              className={`w-16 h-16 rounded-full text-xs font-bold flex flex-col items-center justify-center border-2 shadow-xl touch-none select-none cursor-pointer active:scale-95 transition-transform ${
                hud.contextActionActive
                  ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                  : 'hud-surface text-cyan-200'
              }`}
            >
              <Crosshair className="w-4 h-4 mb-0.5" />
              <span>{hud.contextActionLabel}</span>
            </button>
          </div>
        </>
      )}

      {/* 3D Earth Satellite Navigation Map Overlay */}
      {hud.running && hud.mapOpen && (
        <div className="fixed inset-0 z-40 pointer-events-none">
          {/* Top Bar with Active Origin -> Destination Route Pill */}
          <div className="fixed top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
            <div className="hud-surface rounded-2xl px-4 py-2 flex items-center gap-2.5">
              <MapIcon className="w-5 h-5 text-cyan-300 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  ৩ডি স্যাটেলাইট নদী ম্যাপ ও রুট মার্কিং
                </h2>
                <p className="text-[11px] text-cyan-200/90">
                  শুরু: <b className="text-amber-300">{hud.originPortName}</b> → গন্তব্য:{' '}
                  <b className="text-emerald-300">{hud.targetPortName}</b> ({hud.targetDistStr})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMap(false)}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/50 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>বন্ধ করুন (B)</span>
            </button>
          </div>

          {/* Right Port Picker List with Origin/Destination Mode Toggle */}
          <div className="fixed top-20 right-3 bottom-20 w-64 max-w-[46vw] hud-surface rounded-2xl p-2.5 overflow-y-auto pointer-events-auto flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-1 pb-1.5 border-b border-cyan-400/20 shrink-0">
              <button
                type="button"
                onClick={() => setRoutePickMode('origin')}
                className={`py-1 rounded-lg text-[10px] font-black cursor-pointer transition ${
                  routePickMode === 'origin'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-900/70 text-amber-200 hover:bg-slate-800'
                }`}
              >
                শুরু (Origin)
              </button>
              <button
                type="button"
                onClick={() => setRoutePickMode('target')}
                className={`py-1 rounded-lg text-[10px] font-black cursor-pointer transition ${
                  routePickMode === 'target'
                    ? 'bg-emerald-400 text-slate-950 shadow'
                    : 'bg-slate-900/70 text-emerald-200 hover:bg-slate-800'
                }`}
              >
                গন্তব্য (✓)
              </button>
            </div>
            {hud.portsInfo.map((pt) => {
              const isOrigin = pt.id === hud.originPortId;
              return (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() =>
                    routePickMode === 'origin'
                      ? engineRef.current?.selectOriginPort(pt.id)
                      : engineRef.current?.selectTargetPort(pt.id)
                  }
                  className={`w-full text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                    pt.selected
                      ? 'bg-emerald-500/20 border-emerald-400 text-white shadow'
                      : isOrigin
                      ? 'bg-amber-500/15 border-amber-400/70 text-white'
                      : 'bg-slate-900/60 border-white/10 hover:border-cyan-400/40 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs flex items-center gap-1.5 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: pt.color }}
                      />
                      <span className="truncate">{pt.name}</span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {isOrigin && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-200 text-[9px] font-black">
                          শুরু
                        </span>
                      )}
                      {pt.selected && (
                        <span className="w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
                    <span>{pt.sideLabel}</span>
                    <span className="font-bold text-amber-300 tabular-nums">{pt.distText}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom-Left Map Navigation Controls */}
          <div className="fixed left-3 bottom-4 flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => engineRef.current?.mapZoomIn()}
              className="px-3 py-2 rounded-xl hud-surface text-xs sm:text-sm font-bold text-white hover:border-cyan-300 cursor-pointer"
            >
              + জুম
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.mapZoomOut()}
              className="px-3 py-2 rounded-xl hud-surface text-xs sm:text-sm font-bold text-white hover:border-cyan-300 cursor-pointer"
            >
              − জুম
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.mapToggleTilt()}
              className="px-3 py-2 rounded-xl hud-surface text-xs font-bold text-cyan-200 hover:border-cyan-300 cursor-pointer"
            >
              2D / 3D
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.mapCenterOnShip()}
              className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold shadow-lg cursor-pointer whitespace-nowrap"
            >
              🚢 আমার জাহাজ
            </button>
          </div>

          {/* Bottom-Right Save Route CTA (Keeps Ship Docked Until Autopilot or Manual Start) */}
          <div className="fixed right-3 bottom-4 pointer-events-auto">
            <button
              type="button"
              onClick={() => engineRef.current?.saveRoute()}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-2 border-emerald-200 text-slate-950 text-xs sm:text-sm font-black flex items-center gap-2 shadow-[0_6px_22px_rgba(16,185,129,0.55)] cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
              title="রুট সেভ করে নিজে চালান বা অটোপাইলট (O) চালু করুন"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>রুট সেভ করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* PUBG-Style Persistent Login Gate (Shown over live 3D Harbor when signed out) */}
      {splashDone && authReady && !authUser && (
        <PUBGLoginScreen
          onSuccess={() => {
            showAppToast('স্বাগতম ক্যাপ্টেন! আপনার ক্লাউড অ্যাকাউন্ট লোড হচ্ছে...');
          }}
        />
      )}

      {/* First-Screen Interactive Maritime Lobby (Revealed smoothly after Intro Loading Screen & Auth) */}
      {!hud.running && splashDone && authReady && authUser && (
        <LobbyOverlay
          profile={profile}
          userEmail={authUser.email || ''}
          authProviderLabel={
            authUser.providerData?.some((p) => p.providerId === 'google.com') ? 'Google' : 'Email'
          }
          isAdmin={isAdmin}
          onUpdateProfile={setProfile}
          onEconomyUpdate={handleLobbyEconomyUpdate}
          onOpenPayment={() => setPaymentOpen(true)}
          onOpenAdmin={() => setAdminOpen(true)}
          onLogout={() => {
            void logoutUser()
              .then(() => {
                showAppToast('সফলভাবে লগআউট সম্পন্ন হয়েছে।');
              })
              .catch(() => {
                showAppToast('লগআউট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
              });
          }}
          onSelectCameraView={(view) => engineRef.current?.setLobbyCameraPreset(view)}
          onPreviewShip={(shipId) => setPreviewShipId(shipId)}
          onStartGame={() => {
            setPreviewShipId(null);
            engineRef.current?.setLobbyCameraPreset('overview');
            engineRef.current?.startGame();
          }}
        />
      )}

      {/* bKash & Nagad Coin Purchase Store Overlay */}
      {paymentOpen && authUser && (
        <PaymentModal
          user={authUser}
          playerName={profile.playerName}
          currentCoins={profile.coins}
          onClose={() => setPaymentOpen(false)}
          onToast={showAppToast}
        />
      )}

      {/* Exclusive Admin Panel Overlay */}
      {adminOpen && authUser && isAdmin && (
        <AdminPanelModal
          adminEmail={authUser.email || ADMIN_EMAIL}
          onClose={() => setAdminOpen(false)}
          onToast={showAppToast}
        />
      )}

      {/* Global Toast Banner */}
      {appToast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[75] px-4 py-2 rounded-full bg-emerald-400 text-slate-950 text-xs font-black shadow-2xl border border-emerald-200 pointer-events-none whitespace-nowrap max-w-[92vw] truncate">
          {appToast}
        </div>
      )}

      {/* Animated Intro & Loading Screen on App Launch */}
      {!splashDone && (
        <SplashLoader
          engineReady={engineReady}
          onFinished={() => setSplashDone(true)}
        />
      )}

      {/* Portrait Mobile Orientation Notice */}
      {hud.running && !portraitDismissed && (
        <div className="portrait-warning-visible hidden fixed inset-0 z-55 bg-slate-950/92 flex-col items-center justify-center p-6 text-center">
          <div className="text-4xl mb-3">📱↻</div>
          <h3 className="text-lg font-extrabold text-white">সেরা অভিজ্ঞতার জন্য ফোনটি ঘোরান</h3>
          <p className="text-xs text-slate-300 mt-1.5 max-w-xs">
            ল্যান্ডস্কেপ মোডে হেলম, থ্রটল এবং নদী বন্দর আরও স্পষ্টভাবে দেখা যায়।
          </p>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="mt-4 px-5 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs cursor-pointer"
          >
            এভাবেই খেলুন
          </button>
        </div>
      )}

      {/* WebGL Context Lost Notice */}
      {hud.contextLost && (
        <div className="fixed inset-0 z-60 bg-slate-950/90 flex items-center justify-center p-6 text-center">
          <div className="hud-surface rounded-2xl p-6 max-w-sm">
            <h3 className="text-base font-bold text-amber-300">গ্রাফিক্স কনটেক্সট পুনরুদ্ধার হচ্ছে...</h3>
            <p className="text-xs text-slate-300 mt-2">
              অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন বা পৃষ্ঠাটি রিলোড করুন।
            </p>
          </div>
        </div>
      )}
    </>
  );
}
