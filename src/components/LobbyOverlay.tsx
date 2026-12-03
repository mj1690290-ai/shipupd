import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Footprints,
  Gift,
  Lock,
  MapPin,
  Maximize2,
  Megaphone,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Ship,
  Shirt,
  ShoppingCart,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  CHARACTER_CATALOG,
  CHAR_SPEED_UPGRADE_COSTS,
  CUSTOMIZER_PALETTE,
  ENGINE_UPGRADE_COSTS,
  LEADERBOARD_NPCS,
  LOBBY_MAPS,
  MISSIONS,
  SHIP_CATALOG,
  SHIP_SIZE_UPGRADE_COSTS,
  applyXpAndRewards,
  canClaimDailyReward,
  claimActiveMission,
  getAchievementProgress,
  getActiveMission,
  getCharSpeedMultForLevel,
  getEngineMultForLevel,
  getMissionMetricValue,
  getShipScaleForLevel,
  type PlayerProfile,
  type ShipCustomColors,
} from '../game/progression';
import type { LobbyCameraView } from '../game/GameEngine';
import { PWAInstallButton } from './PWAInstallButton';

type CustomRegionKey = keyof ShipCustomColors;

const CUSTOMIZER_REGIONS: { key: CustomRegionKey; labelBn: string; labelEn: string }[] = [
  { key: 'bottomHull', labelBn: 'বটম হাল', labelEn: 'Bottom Hull' },
  { key: 'mainHull', labelBn: 'মেইন হাল', labelEn: 'Main Hull' },
  { key: 'stripe', labelBn: 'ওয়াটারলাইন স্ট্রাইপ', labelEn: 'Stripe' },
  { key: 'deck', labelBn: 'ডেক প্লেট', labelEn: 'Deck' },
  { key: 'cabin', labelBn: 'কেবিন ও ব্রিজ', labelEn: 'Cabin & Bridge' },
  { key: 'funnel', labelBn: 'ফানেল / চিমনি', labelEn: 'Funnel' },
  { key: 'trim', labelBn: 'ক্রেন ও ট্রিম', labelEn: 'Cranes & Trim' },
];

const OFFICIAL_FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61576314150220';
const OFFICIAL_YOUTUBE_URL = 'https://youtube.com/@tamimislive1?si=Crt4Egk3fmrJPBk_';

type LobbyModal =
  | null
  | 'map'
  | 'missions'
  | 'ship'
  | 'character'
  | 'shop'
  | 'rewards'
  | 'howto'
  | 'achievements'
  | 'settings'
  | 'leaderboard'
  | 'editName';

interface LobbyOverlayProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onStartGame: () => void;
  onSelectCameraView?: (view: LobbyCameraView) => void;
  onPreviewShip?: (shipId: string | null) => void;
}

const NOTICES = [
  'নতুন আপডেট! রঙিন শহর, ফিক্সড হেলিপ্যাড ও নতুন মিশন যোগ হয়েছে।',
  'অফিশিয়াল ফেসবুক ও ইউটিউব ফলো করে ফ্রি কয়েন ও ডায়মন্ড গিফট নিন!',
];

function CaptainAvatarSvg() {
  const uid = React.useId().replace(/:/g, '');
  const bgId = `avBg_${uid}`;
  return (
    <svg viewBox="0 0 64 64" className="w-full h-full">
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6dc8ff" />
          <stop offset="100%" stopColor="#1b5fa8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill={`url(#${bgId})`} />
      <path d="M12 62 C14 47 22 43 32 43 C42 43 50 47 52 62 Z" fill="#f7f9fc" />
      <path d="M25 43 L32 52 L39 43 Z" fill="#d99d74" />
      <path d="M27 42 L32 47 L37 42" fill="none" stroke="#182230" strokeWidth="1.8" />
      <rect x="27" y="34" width="10" height="11" rx="4" fill="#d99d74" />
      <ellipse cx="32" cy="26" rx="10.5" ry="12.5" fill="#dfa47d" />
      <path d="M21.5 23 C21.5 14 27 11 32 11 C38.5 11 43 15 42.5 23 C40 18 35 17 31 18 C27 19 24 19.5 21.5 23 Z" fill="#171414" />
      <path d="M23 30 C24 36.5 28.5 38.5 32 38.5 C35.5 38.5 40 36.5 41 30 C39.5 33.5 36.5 35.5 32 35.5 C27.5 35.5 24.5 33.5 23 30 Z" fill="#1c1918" />
      <rect x="23" y="23.5" width="7.8" height="4.6" rx="1.5" fill="#0d1117" stroke="#ebb938" strokeWidth="0.9" />
      <rect x="33.2" y="23.5" width="7.8" height="4.6" rx="1.5" fill="#0d1117" stroke="#ebb938" strokeWidth="0.9" />
      <line x1="30.8" y1="25" x2="33.2" y2="25" stroke="#ebb938" strokeWidth="1" />
    </svg>
  );
}

function GoldCoinSvg({ className = 'w-5 h-5' }: { className?: string }) {
  const uid = React.useId().replace(/:/g, '');
  const coinId = `coinG_${uid}`;
  return (
    <svg viewBox="0 0 32 32" className={className}>
      <defs>
        <radialGradient id={coinId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fff7a8" />
          <stop offset="50%" stopColor="#ffc519" />
          <stop offset="100%" stopColor="#c87000" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill={`url(#${coinId})`} stroke="#ffe57f" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="10" fill="none" stroke="#b56200" strokeWidth="1.3" opacity="0.55" />
      <path d="M16 9 L18 14 L23 14 L19 17.5 L20.5 22.5 L16 19.5 L11.5 22.5 L13 17.5 L9 14 L14 14 Z" fill="#fff5b8" opacity="0.85" />
    </svg>
  );
}

function DiamondSvg({ className = 'w-5 h-5' }: { className?: string }) {
  const uid = React.useId().replace(/:/g, '');
  const diaId = `diaG_${uid}`;
  return (
    <svg viewBox="0 0 32 32" className={className}>
      <defs>
        <linearGradient id={diaId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d8fbff" />
          <stop offset="45%" stopColor="#35c7ff" />
          <stop offset="100%" stopColor="#0967cc" />
        </linearGradient>
      </defs>
      <polygon points="8,5 24,5 30,13 16,28 2,13" fill={`url(#${diaId})`} stroke="#b3f2ff" strokeWidth="1.4" />
      <polygon points="8,5 16,13 24,5" fill="#e6fcff" opacity="0.55" />
      <polygon points="10,13 22,13 16,28" fill="#0d82e6" opacity="0.45" />
    </svg>
  );
}

function HelmWheelSvg({ className = 'w-10 h-10' }: { className?: string }) {
  const uid = React.useId().replace(/:/g, '');
  const gradId = `helmG_${uid}`;
  return (
    <svg viewBox="0 0 64 64" className={className}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff099" />
          <stop offset="55%" stopColor="#f5b81d" />
          <stop offset="100%" stopColor="#a66400" />
        </linearGradient>
      </defs>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <g key={deg} transform={`rotate(${deg} 32 32)`}>
          <rect x="30" y="2" width="4" height="24" rx="2" fill={`url(#${gradId})`} stroke="#5c3600" strokeWidth="0.7" />
          <circle cx="32" cy="4" r="2.6" fill="#ffe57a" stroke="#5c3600" strokeWidth="0.7" />
        </g>
      ))}
      <circle cx="32" cy="32" r="18" fill="none" stroke={`url(#${gradId})`} strokeWidth="5.2" />
      <circle cx="32" cy="32" r="18" fill="none" stroke="#5c3600" strokeWidth="0.9" opacity="0.6" />
      <circle cx="32" cy="32" r="6" fill={`url(#${gradId})`} stroke="#5c3600" strokeWidth="1" />
    </svg>
  );
}

function WaveSwooshSvg({ className = 'w-8 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 22" className={className} fill="none">
      <path d="M3 12 C9 4, 15 4, 21 12 C27 20, 33 20, 45 8" stroke="#4ce3ff" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M7 18 C13 11, 19 11, 25 17 C31 22, 37 20, 46 13" stroke="#18a8f8" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

function FacebookLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className}>
      <circle cx="18" cy="18" r="17" fill="#ffffff" />
      <path
        d="M23.2 19.6l.8-5.1h-4.9v-3.3c0-1.4.7-2.8 2.9-2.8h2.2V4.1S22.2 3.8 20.3 3.8c-4 0-6.6 2.4-6.6 6.8v3.9H9.3v5.1h4.4v12.3c.9.1 1.8.2 2.7.2.9 0 1.8-.1 2.7-.2V19.6h4.1z"
        fill="#1877f2"
      />
    </svg>
  );
}

function YouTubeLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className}>
      <rect x="2" y="7" width="32" height="22" rx="7" fill="#ffffff" />
      <polygon points="15,12.5 25,18 15,23.5" fill="#e62117" />
    </svg>
  );
}

function PortPreviewIllustration({ map }: { map: (typeof LOBBY_MAPS)[number] }) {
  return (
    <svg viewBox="0 0 360 158" className="w-full h-full block" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`sky_${map.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={map.skyTop} />
          <stop offset="100%" stopColor={map.skyBottom} />
        </linearGradient>
        <linearGradient id={`wat_${map.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35b7e8" />
          <stop offset="100%" stopColor={map.waterColor} />
        </linearGradient>
      </defs>
      <rect width="360" height="72" fill={`url(#sky_${map.id})`} />
      <g fill="#ffffff" opacity="0.88">
        <ellipse cx="62" cy="24" rx="26" ry="9" />
        <ellipse cx="78" cy="20" rx="18" ry="10" />
        <ellipse cx="265" cy="22" rx="30" ry="10" />
        <ellipse cx="284" cy="18" rx="18" ry="9" />
      </g>
      <g>
        <rect x="8" y="34" width="16" height="38" fill="#3b82f6" />
        <rect x="28" y="26" width="15" height="46" fill="#f97316" />
        <rect x="47" y="40" width="20" height="32" fill="#10b981" />
        <rect x="292" y="30" width="18" height="42" fill="#e11d48" />
        <rect x="314" y="24" width="16" height="48" fill="#eab308" />
        <rect x="334" y="38" width="18" height="34" fill="#0ea5e9" />
      </g>
      <g fill="#2e8b3c">
        <circle cx="24" cy="64" r="14" />
        <circle cx="48" cy="66" r="12" />
        <circle cx="72" cy="68" r="10" />
        <circle cx="290" cy="67" r="11" />
        <circle cx="315" cy="65" r="14" />
        <circle cx="342" cy="63" r="15" />
      </g>
      <polygon points="95,70 265,70 355,158 5,158" fill={`url(#wat_${map.id})`} />
      <polygon points="0,70 95,70 25,158 0,158" fill="#505b66" />
      <polygon points="265,70 360,70 360,158 335,158" fill="#4f5a65" />
      <polygon points="88,70 96,70 28,158 18,158" fill="#f5bd27" />
      <polygon points="264,70 272,70 342,158 332,158" fill="#f5bd27" />
      <path d="M 96 68 Q 180 18 264 68" fill="none" stroke={map.bridgeColor} strokeWidth="5.5" />
      <rect x="84" y="66" width="192" height="4.5" fill="#e2e8f0" />
      {[120, 140, 160, 180, 200, 220, 240].map((bx) => (
        <line key={bx} x1={bx} y1="66" x2={bx} y2="42" stroke="#ffffff" strokeWidth="1.2" opacity="0.7" />
      ))}
      <g>
        <path d="M126 116 L142 116 L138 124 L130 124 Z" fill="#133c7a" />
        <rect x="131" y="109" width="6" height="7" fill="#ffffff" />
        <path d="M124 125 Q134 134 144 125" fill="none" stroke="#d8f7ff" strokeWidth="1.8" opacity="0.8" />
        <path d="M198 95 L212 95 L209 101 L201 101 Z" fill="#d93829" />
        <rect x="202" y="90" width="5" height="5" fill="#ffffff" />
        <path d="M158 134 L182 134 L177 145 L163 145 Z" fill="#103d7e" />
        <rect x="164" y="123" width="12" height="11" fill="#f8fafc" />
        <rect x="166" y="126" width="8" height="4" fill="#38bdf8" />
        <path d="M154 147 Q170 156 186 147" fill="none" stroke="#ffffff" strokeWidth="2.4" opacity="0.85" />
      </g>
    </svg>
  );
}

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  profile,
  onUpdateProfile,
  onStartGame,
  onSelectCameraView,
  onPreviewShip,
}) => {
  const [modal, setModal] = useState<LobbyModal>(null);
  const [noticeIdx, setNoticeIdx] = useState(0);
  const [draftName, setDraftName] = useState(profile.playerName);
  const [draftPhone, setDraftPhone] = useState(profile.phoneNumber || '');
  const [draftShipName, setDraftShipName] = useState(profile.customShipName || '');
  const [draftCompany, setDraftCompany] = useState(profile.companyName || 'বেঙ্গল শিপিং লাইন');
  const [feedback, setFeedback] = useState('');
  const [inspectShipId, setInspectShipId] = useState<string>(profile.selectedShipId);
  const [activeRegion, setActiveRegion] = useState<CustomRegionKey>('bottomHull');
  const [customCamView, setCustomCamView] = useState<'back' | 'middle' | 'front'>('front');

  const dailyReady = canClaimDailyReward(profile);
  const currentMap = LOBBY_MAPS[profile.selectedMapIdx] || LOBBY_MAPS[0];
  const selectedShip = SHIP_CATALOG.find((s) => s.id === profile.selectedShipId) || SHIP_CATALOG[0];
  const activeShipDisplayName = profile.customShipName?.trim() || selectedShip.nameBn;
  const xpPct = Math.min(100, Math.round((profile.xp / Math.max(1, profile.xpToNext)) * 100));
  const fbClaimed = profile.socialRewards?.facebookClaimed ?? false;
  const ytClaimed = profile.socialRewards?.youtubeClaimed ?? false;
  const activeMission = getActiveMission(profile);
  const missionProg = getMissionMetricValue(activeMission.metric, profile);
  const missionReady = missionProg >= activeMission.target;

  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showTempMsg = (m: string) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedback(m);
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedback('');
    }, 2500);
  };

  const cycleMap = (delta: number) => {
    const nextIdx = (profile.selectedMapIdx + delta + LOBBY_MAPS.length) % LOBBY_MAPS.length;
    onUpdateProfile({ ...profile, selectedMapIdx: nextIdx });
  };

  const handleClaimFacebook = () => {
    if (fbClaimed) {
      showTempMsg('অফিশিয়াল ফেসবুক পেইজ ভিজিট করা হচ্ছে!');
      return;
    }
    const rewarded = applyXpAndRewards(profile, 500, 300, 5, 50);
    onUpdateProfile({
      ...rewarded,
      socialRewards: { ...profile.socialRewards, facebookClaimed: true },
    });
    showTempMsg('ফেসবুক গিফট: +৳৫০০, +৩০০ কয়েন ও +৫ ডায়মন্ড!');
  };

  const handleClaimYoutube = () => {
    if (ytClaimed) {
      showTempMsg('অফিশিয়াল ইউটিউব চ্যানেল ভিজিট করা হচ্ছে!');
      return;
    }
    const rewarded = applyXpAndRewards(profile, 800, 500, 10, 80);
    onUpdateProfile({
      ...rewarded,
      socialRewards: { ...profile.socialRewards, youtubeClaimed: true },
    });
    showTempMsg('ইউটিউব গিফট: +৳৮০০, +৫০০ কয়েন ও +১০ ডায়মন্ড!');
  };

  const selectOrBuyShip = (shipId: string) => {
    const ship = SHIP_CATALOG.find((s) => s.id === shipId);
    if (!ship) return;
    if (profile.unlockedShips.includes(shipId)) {
      onUpdateProfile({ ...profile, selectedShipId: shipId });
      showTempMsg(`${ship.nameBn} নির্বাচিত!`);
      return;
    }
    if (ship.priceDiamonds > 0) {
      if (profile.diamonds < ship.priceDiamonds) {
        showTempMsg(`আরও ${ship.priceDiamonds - profile.diamonds}টি ডায়মন্ড প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        diamonds: profile.diamonds - ship.priceDiamonds,
        unlockedShips: [...profile.unlockedShips, shipId],
        selectedShipId: shipId,
      });
      showTempMsg(`${ship.nameBn} আনলক সম্পন্ন!`);
    } else if (ship.priceTaka > 0) {
      if (profile.taka < ship.priceTaka) {
        showTempMsg(`আরও ৳${(ship.priceTaka - profile.taka).toLocaleString()} টাকা প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        taka: profile.taka - ship.priceTaka,
        unlockedShips: [...profile.unlockedShips, shipId],
        selectedShipId: shipId,
      });
      showTempMsg(`${ship.nameBn} বাংলা টাকায় আনলক সম্পন্ন!`);
    } else {
      if (profile.coins < ship.priceCoins) {
        showTempMsg(`আরও ${ship.priceCoins - profile.coins} কয়েন প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        coins: profile.coins - ship.priceCoins,
        unlockedShips: [...profile.unlockedShips, shipId],
        selectedShipId: shipId,
      });
      showTempMsg(`${ship.nameBn} আনলক সম্পন্ন!`);
    }
  };

  const selectOrBuyChar = (charId: string) => {
    const ch = CHARACTER_CATALOG.find((c) => c.id === charId);
    if (!ch) return;
    if (profile.unlockedChars.includes(charId)) {
      onUpdateProfile({ ...profile, selectedCharId: charId });
      showTempMsg(`${ch.nameBn} নির্বাচিত!`);
      return;
    }
    if (ch.priceDiamonds > 0) {
      if (profile.diamonds < ch.priceDiamonds) {
        showTempMsg(`আরও ${ch.priceDiamonds - profile.diamonds}টি ডায়মন্ড প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        diamonds: profile.diamonds - ch.priceDiamonds,
        unlockedChars: [...profile.unlockedChars, charId],
        selectedCharId: charId,
      });
      showTempMsg(`${ch.nameBn} আনলক সম্পন্ন!`);
    } else if (ch.priceTaka > 0) {
      if (profile.taka < ch.priceTaka) {
        showTempMsg(`আরও ৳${(ch.priceTaka - profile.taka).toLocaleString()} টাকা প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        taka: profile.taka - ch.priceTaka,
        unlockedChars: [...profile.unlockedChars, charId],
        selectedCharId: charId,
      });
      showTempMsg(`${ch.nameBn} বাংলা টাকায় আনলক সম্পন্ন!`);
    } else {
      if (profile.coins < ch.priceCoins) {
        showTempMsg(`আরও ${ch.priceCoins - profile.coins} কয়েন প্রয়োজন!`);
        return;
      }
      onUpdateProfile({
        ...profile,
        coins: profile.coins - ch.priceCoins,
        unlockedChars: [...profile.unlockedChars, charId],
        selectedCharId: charId,
      });
      showTempMsg(`${ch.nameBn} আনলক সম্পন্ন!`);
    }
  };

  const handleClaimDaily = () => {
    if (!dailyReady) {
      showTempMsg('আজকের গিফট ইতিমধ্যে নেওয়া হয়েছে!');
      return;
    }
    const rewarded = applyXpAndRewards(profile, 1000, 500, 10, 100);
    onUpdateProfile({ ...rewarded, lastDailyClaimMs: Date.now() });
    showTempMsg('+৳১,০০০, +৫০০ কয়েন, +১০ ডায়মন্ড ও +১০০ XP পাওয়া গেছে!');
  };

  const handleClaimAchievement = (achId: string) => {
    const ach = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!ach || profile.claimedAchievements.includes(achId)) return;
    if (getAchievementProgress(ach, profile) < ach.target) return;
    const rewardTaka = ach.rewardTaka ?? ach.rewardCoins * 2;
    const rewarded = applyXpAndRewards(profile, rewardTaka, ach.rewardCoins, ach.rewardDiamonds, 60);
    onUpdateProfile({
      ...rewarded,
      claimedAchievements: [...profile.claimedAchievements, achId],
    });
    showTempMsg(`${ach.titleBn} পুরস্কার (+৳${rewardTaka}) গৃহীত!`);
  };

  const handleClaimMission = () => {
    const res = claimActiveMission(profile);
    if (!res) return;
    onUpdateProfile(res.next);
    showTempMsg(`মিশন সম্পন্ন: +৳${res.mission.rewardTaka} ও +${res.mission.rewardCoins} কয়েন!`);
  };

  const leaderboardEntries = [
    ...LEADERBOARD_NPCS.map((n) => ({ ...n, isMe: false })),
    {
      name: profile.playerName,
      deliveries: profile.stats.deliveries,
      level: profile.level,
      ship: activeShipDisplayName,
      isMe: true,
    },
  ].sort((a, b) => b.deliveries - a.deliveries || b.level - a.level);

  const leftMenus: {
    id: Exclude<LobbyModal, null | 'achievements' | 'settings' | 'leaderboard' | 'editName'>;
    bn: string;
    en: string;
    badgeBg: string;
    icon: React.ReactNode;
    gold?: boolean;
    dot?: boolean;
  }[] = [
    {
      id: 'map',
      bn: 'ম্যাপ',
      en: 'Map',
      badgeBg: 'bg-amber-950/25',
      icon: <HelmWheelSvg className="w-5 h-5 sm:w-6 sm:h-6" />,
      gold: true,
    },
    {
      id: 'missions',
      bn: 'মিশন',
      en: 'Missions',
      badgeBg: 'bg-purple-400/20',
      icon: <Target className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-purple-200" />,
      dot: missionReady,
    },
    {
      id: 'ship',
      bn: 'কাস্টমাইজ',
      en: 'Customize',
      badgeBg: 'bg-sky-400/20',
      icon: <Ship className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-cyan-200" />,
    },
    {
      id: 'character',
      bn: 'ক্যারেক্টার',
      en: 'Crew',
      badgeBg: 'bg-emerald-400/20',
      icon: <Shirt className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-emerald-200" />,
    },
    {
      id: 'shop',
      bn: 'দোকান',
      en: 'Shop',
      badgeBg: 'bg-amber-400/20',
      icon: <ShoppingCart className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-amber-200" />,
    },
    {
      id: 'rewards',
      bn: 'পুরস্কার',
      en: 'Gifts',
      badgeBg: 'bg-rose-400/20',
      icon: <Gift className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-rose-200" />,
    },
    {
      id: 'howto',
      bn: 'নির্দেশিকা',
      en: 'Guide',
      badgeBg: 'bg-indigo-400/20',
      icon: <Compass className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-indigo-200" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-1.5 sm:p-2.5 lg:p-3 overflow-hidden">
      {/* Subtle Top Scrim for Crisp Readability over Sunny Harbor */}
      <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-slate-950/42 to-transparent pointer-events-none" />

      {/* TOP BAR: Compact 3-Column Non-Overlapping Grid */}
      <header className="relative z-10 shrink-0 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 sm:gap-2 w-full">
        {/* Zone 1: Compact Profile + Coins + Diamonds */}
        <div className="flex flex-nowrap items-center gap-1 pointer-events-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setDraftName(profile.playerName);
              setDraftPhone(profile.phoneNumber || '');
              setDraftShipName(profile.customShipName || '');
              setDraftCompany(profile.companyName || 'বেঙ্গল শিপিং লাইন');
              setModal('editName');
            }}
            title="প্রোফাইল, ফোন ও জাহাজের নাম পরিবর্তন করুন"
            className="lobby-blue-panel rounded-lg pl-1 pr-1.5 py-0.5 flex items-center gap-1 cursor-pointer hover:brightness-110 transition text-left"
          >
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full border border-cyan-300 shadow-[0_0_6px_rgba(76,201,255,0.55)] overflow-hidden shrink-0">
              <CaptainAvatarSvg />
            </div>
            <div className="min-w-[62px] sm:min-w-[82px]">
              <div className="text-[9.5px] sm:text-[11px] font-extrabold text-white leading-tight truncate max-w-[72px] sm:max-w-[98px]">
                {profile.playerName}
              </div>
              <div className="text-[7.5px] sm:text-[8.5px] font-bold text-amber-300 leading-tight truncate max-w-[72px] sm:max-w-[98px]">
                {activeShipDisplayName}
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="px-1 py-[1px] rounded bg-emerald-400 text-slate-950 text-[7.5px] sm:text-[8px] font-black leading-none shrink-0">
                  Lv.{profile.level}
                </span>
                <div className="flex-1 h-1 rounded-full bg-slate-950/85 border border-cyan-400/50 overflow-hidden min-w-[28px] sm:min-w-[38px]">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>
          </button>

          {/* Bangla Taka */}
          <div
            className="lobby-blue-panel rounded-full pl-1.5 pr-1 py-0.5 flex items-center gap-0.5 shrink-0"
            title="বাংলা টাকা (কার্গো পরিবহন আয়)"
          >
            <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-emerald-500 text-slate-950 text-[9px] sm:text-[10px] font-black flex items-center justify-center shrink-0">
              ৳
            </span>
            <span className="text-[9.5px] sm:text-[11px] font-black text-emerald-300 tabular-nums px-0.5">
              {profile.taka.toLocaleString()}
            </span>
          </div>

          {/* Coins */}
          <div className="lobby-blue-panel rounded-full pl-1 pr-0.5 py-0.5 flex items-center gap-0.5 shrink-0">
            <GoldCoinSvg className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="text-[9.5px] sm:text-[11px] font-black text-white tabular-nums px-0.5">
              {profile.coins.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => setModal('shop')}
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 border border-emerald-200 flex items-center justify-center text-white shadow cursor-pointer active:scale-95"
              title="কয়েন ঢোকান / আপগ্রেড দোকান"
            >
              <Plus className="w-2 h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" />
            </button>
          </div>

          {/* Diamonds */}
          <div className="lobby-blue-panel rounded-full pl-1 pr-0.5 py-0.5 flex items-center gap-0.5 shrink-0">
            <DiamondSvg className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="text-[9.5px] sm:text-[11px] font-black text-white tabular-nums px-0.5">
              {profile.diamonds.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => setModal('shop')}
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 border border-emerald-200 flex items-center justify-center text-white shadow cursor-pointer active:scale-95"
              title="ডায়মন্ড ও কয়েন দোকান"
            >
              <Plus className="w-2 h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Zone 2: Sleek Compact Center Maritime Crest */}
        <div className="hidden sm:flex justify-center min-w-0 px-1">
          <div className="relative flex items-center justify-center max-w-full">
            <div className="lobby-logo-arch relative z-10 px-2.5 md:px-4 lg:px-5 py-0.5 flex items-center gap-2 max-w-full overflow-hidden">
              <img
                src="/pwa-192x192.png"
                alt="River Ship Simulator HD"
                referrerPolicy="no-referrer"
                className="w-7 h-7 md:w-8 md:h-8 rounded-lg border border-amber-300/80 shadow-md object-cover shrink-0"
              />
              <div className="flex flex-col items-start min-w-0">
                <div className="text-[11px] md:text-sm lg:text-base font-black tracking-wide lobby-title-gold leading-tight whitespace-nowrap truncate max-w-full">
                  নদী জাহাজ সিমুলেটর
                </div>
                <div className="text-[6.5px] md:text-[7.5px] font-extrabold tracking-[0.16em] text-white/90 uppercase whitespace-nowrap">
                  RIVER SHIP SIMULATOR
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Zone 3: PWA Install + 4 Compact Action Tiles */}
        <div className="flex items-center gap-1 pointer-events-auto shrink-0">
          <PWAInstallButton />
          {[
            { id: 'achievements' as const, label: 'অর্জন', icon: <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" /> },
            { id: 'settings' as const, label: 'সেটিংস', icon: <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" /> },
            { id: 'leaderboard' as const, label: 'র‍্যাংক', icon: <BarChart2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-200" /> },
            {
              id: 'rewards' as const,
              label: 'গিফট',
              icon: <Gift className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />,
              badge: dailyReady || !fbClaimed || !ytClaimed,
            },
          ].map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => setModal(tile.id)}
              className="relative lobby-blue-btn w-8 h-8 sm:w-9 sm:h-9 md:w-10 md:h-9 rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-transform"
            >
              {tile.badge && (
                <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 border border-white text-[8px] font-black text-white flex items-center justify-center shadow">
                  !
                </span>
              )}
              {tile.icon}
              <span className="text-[7px] sm:text-[8px] font-bold text-white leading-none whitespace-nowrap">
                {tile.label}
              </span>
            </button>
          ))}
        </div>
      </header>

      {/* Mobile Compact Maritime Logo Crest (visible on < sm portrait/small screens) */}
      <div className="sm:hidden relative z-10 flex justify-center mt-0.5 pointer-events-none shrink-0">
        <div className="lobby-logo-arch px-2.5 py-0.5 flex items-center gap-1.5 shadow-lg">
          <img
            src="/pwa-192x192.png"
            alt="River Ship Simulator HD"
            referrerPolicy="no-referrer"
            className="w-5 h-5 rounded-md border border-amber-300/80 shadow object-cover shrink-0"
          />
          <span className="text-[10px] font-black tracking-wide lobby-title-gold leading-tight whitespace-nowrap">
            নদী জাহাজ সিমুলেটর
          </span>
        </div>
      </div>

      {/* MIDDLE AREA: Slim Left Menu | Wide Open 3D Harbor & Captain | Compact Right Social + Map */}
      <main className="relative z-10 flex-1 min-h-0 flex items-center justify-between gap-2 py-0.5 overflow-hidden">
        {/* Left Navigation Stack — Compact & unobtrusive */}
        <nav className="pointer-events-auto flex flex-col justify-center gap-1 w-[98px] sm:w-[114px] md:w-[126px] max-h-full overflow-y-auto shrink-0">
          {leftMenus.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'ship') {
                  setInspectShipId(profile.selectedShipId);
                  setCustomCamView('front');
                  onPreviewShip?.(profile.selectedShipId);
                  onSelectCameraView?.('front');
                }
                setModal(item.id);
              }}
              className={`relative ${
                item.gold ? 'lobby-gold-btn text-slate-950' : 'lobby-blue-btn text-white'
              } h-[22px] sm:h-[26px] md:h-[28px] px-1.5 rounded-lg flex items-center justify-between cursor-pointer active:scale-[0.98] transition-transform shrink-0`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <div className={`w-4 h-4 sm:w-5 sm:h-5 rounded-md ${item.badgeBg} flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5`}>
                  {item.icon}
                </div>
                <div className="text-left leading-none truncate">
                  <div className="text-[10px] sm:text-[11px] font-black truncate">{item.bn}</div>
                </div>
              </div>
              {item.dot ? (
                <span className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-emerald-200/70 shadow shrink-0" />
              ) : (
                <ChevronRight className={`w-3 h-3 shrink-0 ${item.gold ? 'text-slate-900' : 'text-cyan-100'}`} />
              )}
            </button>
          ))}
        </nav>

        {/* Right Side: Compact Social Community Cards + Sleek Map Preview */}
        <div className="pointer-events-auto flex flex-col items-end justify-center gap-1 sm:gap-1.5 shrink-0 max-h-full">
          {/* Compact Social Channels */}
          <div className="flex items-center gap-1">
            <a
              href={OFFICIAL_FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleClaimFacebook}
              className="lobby-glory-fb rounded-lg px-1.5 py-0.5 sm:px-2 sm:py-1 flex items-center gap-1 text-white cursor-pointer transition-transform active:scale-95"
              title="অফিশিয়াল ফেসবুক পেইজ ফলো করে গিফট নিন"
            >
              <FacebookLogoSvg className="w-4 h-4 shrink-0 drop-shadow" />
              <div className="leading-none text-left">
                <div className="text-[8.5px] sm:text-[9.5px] font-black whitespace-nowrap">ফেসবুক</div>
                <div className="text-[7px] sm:text-[8px] font-extrabold text-amber-200 mt-0.5 whitespace-nowrap">
                  {fbClaimed ? 'গৃহীত ✓' : '+৩০০🪙'}
                </div>
              </div>
            </a>

            <a
              href={OFFICIAL_YOUTUBE_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleClaimYoutube}
              className="lobby-glory-yt rounded-lg px-1.5 py-0.5 sm:px-2 sm:py-1 flex items-center gap-1 text-white cursor-pointer transition-transform active:scale-95"
              title="অফিশিয়াল ইউটিউব চ্যানেল সাবস্ক্রাইব করে গিফট নিন"
            >
              <YouTubeLogoSvg className="w-4 h-4 shrink-0 drop-shadow" />
              <div className="leading-none text-left">
                <div className="text-[8.5px] sm:text-[9.5px] font-black whitespace-nowrap">ইউটিউব</div>
                <div className="text-[7px] sm:text-[8px] font-extrabold text-amber-200 mt-0.5 whitespace-nowrap">
                  {ytClaimed ? 'গৃহীত ✓' : '+৫০০🪙'}
                </div>
              </div>
            </a>
          </div>

          {/* Compact Floating Map Preview Card */}
          <div className="relative pt-2">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10 lobby-blue-btn px-2 py-0.5 rounded-full flex items-center gap-1 whitespace-nowrap shadow">
              <MapPin className="w-2.5 h-2.5 text-amber-300 fill-amber-300/30" />
              <span className="text-[8.5px] sm:text-[9.5px] font-black text-white">ম্যাপ</span>
            </div>

            <div className="lobby-blue-panel rounded-xl p-1 pt-1.5 w-[138px] sm:w-[162px] md:w-[180px] shadow-[0_8px_20px_rgba(0,14,42,0.68)]">
              <div
                onClick={() => setModal('map')}
                className="relative w-full h-[48px] sm:h-[60px] md:h-[70px] rounded-lg overflow-hidden border border-cyan-300/75 cursor-pointer"
              >
                <PortPreviewIllustration map={currentMap} />
                <div className="absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-slate-950/65 to-transparent pointer-events-none" />
              </div>

              <div className="flex items-center justify-between gap-1 pt-1 px-0.5">
                <button
                  type="button"
                  onClick={() => cycleMap(-1)}
                  className="w-5 h-5 rounded-full lobby-blue-btn flex items-center justify-center text-white cursor-pointer active:scale-90 transition-transform shrink-0"
                  title="পূর্বের ম্যাপ"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <div className="text-center min-w-0">
                  <div className="text-[9.5px] sm:text-[10.5px] font-black text-white truncate">{currentMap.nameBn}</div>
                </div>
                <button
                  type="button"
                  onClick={() => cycleMap(1)}
                  className="w-5 h-5 rounded-full lobby-blue-btn flex items-center justify-center text-white cursor-pointer active:scale-90 transition-transform shrink-0"
                  title="পরবর্তী ম্যাপ"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* BOTTOM BAR: Compact Notice | Slim Ribbon | Gold Start Game CTA */}
      <footer className="relative z-10 shrink-0 flex items-end justify-between gap-2 w-full">
        {/* Bottom-Left: Compact Notice Card */}
        <div className="pointer-events-auto flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={() => setNoticeIdx((i) => (i + 1) % NOTICES.length)}
            className="text-left rounded-lg bg-slate-950/80 border border-cyan-400/40 px-2 py-1 max-w-[156px] sm:max-w-[196px] shadow-md cursor-pointer hover:border-cyan-300/75 transition"
          >
            <div className="flex items-center gap-1 text-amber-300 font-extrabold text-[9px]">
              <Megaphone className="w-2.5 h-2.5 shrink-0" />
              <span>নোটিশ:</span>
            </div>
            <div className="text-[8.5px] sm:text-[9.5px] text-slate-100 leading-tight mt-0.5 line-clamp-2">
              {NOTICES[noticeIdx]}
            </div>
          </button>
          <div className="flex items-center gap-1 pl-10">
            {NOTICES.map((_, idx) => (
              <span
                key={idx}
                className={`h-1 rounded-full transition-all ${
                  idx === noticeIdx ? 'w-3 bg-amber-400' : 'w-1.5 bg-white/75'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Bottom-Center: Compact Curved Maritime Ribbon */}
        <div className="hidden lg:flex items-center justify-center pointer-events-none -mb-2">
          <div className="lobby-ribbon-arch px-4 py-1 flex items-center gap-1.5">
            <WaveSwooshSvg className="w-5 h-3" />
            <span className="text-[10.5px] font-extrabold text-white tracking-wide whitespace-nowrap">
              নদীর পথে, নতুন অভিজ্ঞতা...
            </span>
            <WaveSwooshSvg className="w-5 h-3" />
          </div>
        </div>

        {/* Bottom-Right: Compact Gold Start Game CTA */}
        <div className="relative pointer-events-auto pt-2.5 shrink-0">
          <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 pointer-events-none">
            <HelmWheelSvg className="w-7 h-7 sm:w-9 sm:h-9 drop-shadow-[0_3px_8px_rgba(0,0,0,0.65)]" />
          </div>
          <button
            type="button"
            onClick={onStartGame}
            className="relative lobby-gold-btn rounded-xl px-3.5 sm:px-5 py-1 sm:py-1.5 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
          >
            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-slate-950 text-slate-950" />
            <div className="text-left leading-none">
              <div className="text-xs sm:text-sm font-black text-slate-950 whitespace-nowrap">শুরু করুন</div>
              <div className="text-[8px] sm:text-[9px] font-extrabold text-slate-900/90 mt-0.5 whitespace-nowrap">
                Start Game
              </div>
            </div>
          </button>
        </div>
      </footer>

      {/* Lobby Feedback Toast (Strictly in Lobby only, above modals) */}
      {feedback && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[60] px-4 py-1.5 rounded-full bg-emerald-400 text-slate-950 text-xs font-black shadow-xl whitespace-nowrap pointer-events-none">
          {feedback}
        </div>
      )}

      {/* FULL 3D INTERACTIVE SHIP CUSTOMIZER & UPGRADE STUDIO (UNOBSTRUCTED CENTER) */}
      {modal === 'ship' && (() => {
        const inspectIdx = Math.max(0, SHIP_CATALOG.findIndex((s) => s.id === inspectShipId));
        const ship = SHIP_CATALOG[inspectIdx] || SHIP_CATALOG[0];
        const unlocked = profile.unlockedShips.includes(ship.id);
        const equipped = profile.selectedShipId === ship.id;
        const shipColors: ShipCustomColors = profile.customShipColors?.[ship.id] || {};

        const getDefaultRegionHex = (r: CustomRegionKey): number => {
          if (r === 'bottomHull') return ship.bottomHex;
          if (r === 'mainHull') return ship.hullHex;
          if (r === 'stripe') return ship.stripeHex;
          if (r === 'deck') return ship.deckHex;
          if (r === 'cabin') return 0xf5f7f8;
          if (r === 'funnel') return ship.funnelHex;
          return 0xf4b926;
        };
        const currentRegionColor = shipColors[activeRegion] ?? getDefaultRegionHex(activeRegion);

        const cycleInspectShip = (delta: number) => {
          const next = SHIP_CATALOG[(inspectIdx + delta + SHIP_CATALOG.length) % SHIP_CATALOG.length];
          setInspectShipId(next.id);
          onPreviewShip?.(next.id);
          if (profile.unlockedShips.includes(next.id)) {
            onUpdateProfile({ ...profile, selectedShipId: next.id });
          }
        };

        const setRegionColor = (hex: number) => {
          const nextMap = {
            ...profile.customShipColors,
            [ship.id]: {
              ...(profile.customShipColors?.[ship.id] || {}),
              [activeRegion]: hex,
            },
          };
          onUpdateProfile({ ...profile, customShipColors: nextMap });
        };

        const resetShipColors = () => {
          const nextMap = { ...profile.customShipColors };
          delete nextMap[ship.id];
          onUpdateProfile({ ...profile, customShipColors: nextMap });
          showTempMsg('জাহাজের মূল রঙ পুনরুদ্ধার করা হয়েছে!');
        };

        const closeCustomizer = () => {
          onPreviewShip?.(null);
          onSelectCameraView?.('overview');
          setModal(null);
        };

        const sizeLv = profile.shipScaleLevel;
        const sizeMax = sizeLv >= 5;
        const sizeCost = sizeMax ? 0 : SHIP_SIZE_UPGRADE_COSTS[sizeLv - 1];
        const engLv = profile.enginePowerLevel;
        const engMax = engLv >= 5;
        const engCost = engMax ? 0 : ENGINE_UPGRADE_COSTS[engLv - 1];
        const charLv = profile.charSpeedLevel;
        const charMax = charLv >= 5;
        const charCost = charMax ? 0 : CHAR_SPEED_UPGRADE_COSTS[charLv - 1];

        const topKnots = Math.round(
          ship.maxKnots * getEngineMultForLevel(engLv) * (profile.settings.engineTuneBonus ? 1.12 : 1)
        );

        return (
          <div className="fixed inset-0 z-50 pointer-events-none flex flex-col justify-between p-2 sm:p-3">
            {/* Top Customizer Studio Ribbon */}
            <div className="pointer-events-auto flex items-center justify-between gap-2 lobby-blue-panel rounded-xl px-3 py-1.5 shadow-xl">
              <div className="flex items-center gap-2 min-w-0">
                <Ship className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-white leading-tight truncate">
                    কাস্টমাইজ করুন · CUSTOMIZE YOUR SHIP
                  </div>
                  <div className="text-[9.5px] text-cyan-200/85 truncate">
                    মডেল, রঙ (A–Z), ক্যামেরা ভিউ এবং আপগ্রেড
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/75 border border-emerald-400/40 text-[10px] font-black text-emerald-300 tabular-nums">
                  ৳{profile.taka.toLocaleString()}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/75 border border-amber-400/40 text-[10px] font-black text-amber-300 tabular-nums">
                  🪙{profile.coins.toLocaleString()}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/75 border border-cyan-400/40 text-[10px] font-black text-cyan-200 tabular-nums">
                  💎{profile.diamonds.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={resetShipColors}
                  className="px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-cyan-400/35 text-[10px] font-bold text-cyan-100 flex items-center gap-1 cursor-pointer"
                  title="রঙ রিসেট করুন"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden md:inline">রিসেট</span>
                </button>
                <button
                  type="button"
                  onClick={closeCustomizer}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer transition shadow"
                  title="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Side Panels Left & Right — Center Remains Completely Open Over 3D Harbor */}
            <div className="flex-1 min-h-0 flex items-stretch justify-between gap-2 py-2 overflow-hidden">
              {/* LEFT CUSTOMIZE PANEL (Model < >, View Back/Middle/Front, 7 Regions, 24 Swatches) */}
              <aside className="pointer-events-auto w-[220px] sm:w-[258px] max-h-full lobby-blue-panel rounded-2xl p-2.5 flex flex-col gap-2 overflow-y-auto shadow-2xl">
                <div className="text-[10px] font-black tracking-wider text-amber-300 uppercase border-b border-cyan-400/25 pb-1">
                  CUSTOMIZE · কাস্টমাইজ
                </div>

                {/* Model Selector < > */}
                <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-1.5">
                  <div className="text-[9px] font-bold text-cyan-200/80 mb-1">জাহাজ মডেল (Select Model)</div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => cycleInspectShip(-1)}
                      className="w-6 h-6 rounded-lg lobby-blue-btn text-white flex items-center justify-center cursor-pointer active:scale-90 shrink-0"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="min-w-0 text-center px-1">
                      <div className="text-[11px] font-black text-white truncate">{ship.nameBn}</div>
                      <div className="text-[8.5px] font-bold text-cyan-300/80 truncate">{ship.nameEn}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleInspectShip(1)}
                      className="w-6 h-6 rounded-lg lobby-blue-btn text-white flex items-center justify-center cursor-pointer active:scale-90 shrink-0"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Camera View Switcher: Back / Middle / Front */}
                <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-1.5">
                  <div className="text-[9px] font-bold text-cyan-200/80 mb-1">ভিউ পরিবর্তন (Change View)</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'back', lbl: 'পিছন' },
                        { id: 'middle', lbl: 'মাঝখান' },
                        { id: 'front', lbl: 'সামনে' },
                      ] as const
                    ).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setCustomCamView(v.id);
                          onSelectCameraView?.(v.id);
                        }}
                        className={`py-1 rounded-lg text-[10px] font-black cursor-pointer transition ${
                          customCamView === v.id
                            ? 'lobby-gold-btn text-slate-950 shadow'
                            : 'bg-slate-800/85 text-cyan-100 hover:bg-slate-700'
                        }`}
                      >
                        {v.lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 7 A-to-Z Paintable Ship Regions */}
                <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-1.5">
                  <div className="text-[9px] font-bold text-cyan-200/80 mb-1">অংশ বাছাই (Select Region)</div>
                  <div className="flex flex-col gap-1">
                    {CUSTOMIZER_REGIONS.map((reg) => {
                      const active = activeRegion === reg.key;
                      const hex = shipColors[reg.key] ?? getDefaultRegionHex(reg.key);
                      return (
                        <button
                          key={reg.key}
                          type="button"
                          onClick={() => setActiveRegion(reg.key)}
                          className={`px-2 py-1 rounded-lg border text-left flex items-center justify-between gap-1.5 cursor-pointer transition ${
                            active
                              ? 'bg-cyan-500/25 border-cyan-300 text-white shadow'
                              : 'bg-slate-900/70 border-white/10 text-slate-200 hover:border-cyan-400/40'
                          }`}
                        >
                          <div className="min-w-0 leading-tight">
                            <span className="text-[10.5px] font-black block truncate">{reg.labelBn}</span>
                            <span className="text-[8px] text-cyan-200/70 block truncate">{reg.labelEn}</span>
                          </div>
                          <span
                            className="w-4 h-4 rounded border border-white/50 shrink-0 shadow-inner"
                            style={{ backgroundColor: `#${hex.toString(16).padStart(6, '0')}` }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 24-Color Swatch Grid */}
                <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-1.5">
                  <div className="text-[9px] font-bold text-cyan-200/80 mb-1.5">রঙ প্রয়োগ (Apply Color)</div>
                  <div className="grid grid-cols-6 gap-1">
                    {CUSTOMIZER_PALETTE.map((hex) => {
                      const selectedSwatch = currentRegionColor === hex;
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setRegionColor(hex)}
                          className={`h-6 rounded-md border flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${
                            selectedSwatch ? 'border-white ring-2 ring-amber-300 scale-105' : 'border-white/30 hover:scale-105'
                          }`}
                          style={{ backgroundColor: `#${hex.toString(16).padStart(6, '0')}` }}
                          title={`#${hex.toString(16).padStart(6, '0')}`}
                        >
                          {selectedSwatch && <Check className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>

              {/* RIGHT DETAILS & UPGRADES PANEL */}
              <aside className="pointer-events-auto w-[220px] sm:w-[264px] max-h-full lobby-blue-panel rounded-2xl p-2.5 flex flex-col justify-between gap-2 overflow-y-auto shadow-2xl">
                <div className="space-y-2">
                  <div className="text-[10px] font-black tracking-wider text-amber-300 uppercase border-b border-cyan-400/25 pb-1">
                    DETAILS & UPGRADES · তথ্য ও আপগ্রেড
                  </div>

                  {/* Specs Table */}
                  <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-2 space-y-1 text-[10.5px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-cyan-200/80">নাম:</span>
                      <span className="font-black text-white truncate">{ship.nameBn}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-cyan-200/80">মডেল:</span>
                      <span className="font-bold text-cyan-200 truncate">{ship.nameEn}</span>
                    </div>
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span className="text-cyan-200/80">সর্বোচ্চ গতি:</span>
                      <span className="font-black text-amber-300">{topKnots} নট</span>
                    </div>
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span className="text-cyan-200/80">কার্গো স্লট:</span>
                      <span className="font-black text-emerald-300">{ship.capacity} কন্টেইনার</span>
                    </div>
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span className="text-cyan-200/80">সাইজ / শক্তি:</span>
                      <span className="font-black text-white">
                        {Math.round(getShipScaleForLevel(sizeLv) * 100)}% / {Math.round(getEngineMultForLevel(engLv) * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Inline A-to-Z Upgrades */}
                  <div className="rounded-xl bg-slate-950/65 border border-cyan-400/30 p-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9.5px] font-black text-cyan-300">এ টু জেড আপগ্রেড</span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateProfile({ ...profile, coins: profile.coins + 500 });
                          showTempMsg('+৫০০ 🪙 বোনাস যুক্ত হয়েছে!');
                        }}
                        className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[9px] font-black cursor-pointer"
                      >
                        +৫০০ 🪙
                      </button>
                    </div>

                    {/* Ship Size Lv */}
                    <div className="flex items-center justify-between gap-1.5 bg-slate-900/80 rounded-lg px-2 py-1 border border-white/10">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-white truncate">জাহাজ সাইজ (Lv.{sizeLv}/5)</div>
                        <div className="text-[8.5px] text-cyan-200/75">{Math.round(getShipScaleForLevel(sizeLv) * 100)}% আকার</div>
                      </div>
                      <button
                        type="button"
                        disabled={sizeMax}
                        onClick={() => {
                          if (sizeMax) return;
                          if (profile.coins < sizeCost) {
                            showTempMsg(`আরও ${sizeCost - profile.coins} 🪙 প্রয়োজন!`);
                            return;
                          }
                          onUpdateProfile({ ...profile, coins: profile.coins - sizeCost, shipScaleLevel: sizeLv + 1 });
                          showTempMsg(`জাহাজ সাইজ Lv.${sizeLv + 1}!`);
                        }}
                        className="px-2 py-1 rounded-md lobby-gold-btn text-slate-950 text-[9.5px] font-black disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {sizeMax ? 'ম্যাক্স' : `🪙${sizeCost}`}
                      </button>
                    </div>

                    {/* Engine Power Lv */}
                    <div className="flex items-center justify-between gap-1.5 bg-slate-900/80 rounded-lg px-2 py-1 border border-white/10">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-white truncate">ইঞ্জিন স্পিড (Lv.{engLv}/5)</div>
                        <div className="text-[8.5px] text-cyan-200/75">{Math.round(getEngineMultForLevel(engLv) * 100)}% গতি</div>
                      </div>
                      <button
                        type="button"
                        disabled={engMax}
                        onClick={() => {
                          if (engMax) return;
                          if (profile.coins < engCost) {
                            showTempMsg(`আরও ${engCost - profile.coins} 🪙 প্রয়োজন!`);
                            return;
                          }
                          onUpdateProfile({ ...profile, coins: profile.coins - engCost, enginePowerLevel: engLv + 1 });
                          showTempMsg(`ইঞ্জিন স্পিড Lv.${engLv + 1}!`);
                        }}
                        className="px-2 py-1 rounded-md lobby-gold-btn text-slate-950 text-[9.5px] font-black disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {engMax ? 'ম্যাক্স' : `🪙${engCost}`}
                      </button>
                    </div>

                    {/* Char Speed Lv */}
                    <div className="flex items-center justify-between gap-1.5 bg-slate-900/80 rounded-lg px-2 py-1 border border-white/10">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-white truncate">ক্যারেক্টার স্পিড (Lv.{charLv}/5)</div>
                        <div className="text-[8.5px] text-cyan-200/75">{Math.round(getCharSpeedMultForLevel(charLv) * 100)}% হাঁটা</div>
                      </div>
                      <button
                        type="button"
                        disabled={charMax}
                        onClick={() => {
                          if (charMax) return;
                          if (profile.coins < charCost) {
                            showTempMsg(`আরও ${charCost - profile.coins} 🪙 প্রয়োজন!`);
                            return;
                          }
                          onUpdateProfile({ ...profile, coins: profile.coins - charCost, charSpeedLevel: charLv + 1 });
                          showTempMsg(`ক্যারেক্টার স্পিড Lv.${charLv + 1}!`);
                        }}
                        className="px-2 py-1 rounded-md lobby-gold-btn text-slate-950 text-[9.5px] font-black disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {charMax ? 'ম্যাক্স' : `🪙${charCost}`}
                      </button>
                    </div>

                    {/* Turbo Boost */}
                    <div className="flex items-center justify-between gap-1.5 bg-slate-900/80 rounded-lg px-2 py-1 border border-white/10">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-white truncate">টার্বো বুস্ট (+১২%)</div>
                        <div className="text-[8.5px] text-cyan-200/75">ইঞ্জিন টিউন</div>
                      </div>
                      <button
                        type="button"
                        disabled={profile.settings.engineTuneBonus}
                        onClick={() => {
                          if (profile.settings.engineTuneBonus) return;
                          if (profile.taka < 2000) {
                            showTempMsg('৳২,০০০ টাকা প্রয়োজন!');
                            return;
                          }
                          onUpdateProfile({
                            ...profile,
                            taka: profile.taka - 2000,
                            settings: { ...profile.settings, engineTuneBonus: true },
                          });
                          showTempMsg('টার্বো বুস্ট চালু!');
                        }}
                        className="px-2 py-1 rounded-md lobby-gold-btn text-slate-950 text-[9.5px] font-black disabled:opacity-55 cursor-pointer shrink-0"
                      >
                        {profile.settings.engineTuneBonus ? 'চালু ✓' : '৳২,০০০'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bottom Buy / Equip / Done CTA */}
                <div className="space-y-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => selectOrBuyShip(ship.id)}
                    className={`w-full py-2 rounded-xl text-xs font-black cursor-pointer transition shadow-lg ${
                      equipped
                        ? 'bg-emerald-500 text-slate-950'
                        : unlocked
                        ? 'lobby-blue-btn text-white'
                        : 'lobby-gold-btn text-slate-950'
                    }`}
                  >
                    {equipped
                      ? 'নির্বাচিত আছে ✓'
                      : unlocked
                      ? 'জাহাজ সিলেক্ট করুন'
                      : ship.priceDiamonds > 0
                      ? `কিনুন (💎 ${ship.priceDiamonds})`
                      : ship.priceTaka > 0
                      ? `কিনুন (৳ ${ship.priceTaka.toLocaleString()})`
                      : `কিনুন (🪙 ${ship.priceCoins})`}
                  </button>
                  <button
                    type="button"
                    onClick={closeCustomizer}
                    className="w-full py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/40 text-cyan-100 text-[11px] font-bold cursor-pointer"
                  >
                    সম্পন্ন · লবিতে ফিরুন
                  </button>
                </div>
              </aside>
            </div>
          </div>
        );
      })()}

      {/* SUB-MODALS (All other modals except Full-Screen 3D Ship Customizer) */}
      {modal && modal !== 'ship' && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4 pointer-events-auto">
          <div className="lobby-blue-panel rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-cyan-300/30 bg-slate-950/40">
              <h2 className="text-base sm:text-lg font-black text-amber-300">
                {modal === 'map' && 'ম্যাপ নির্বাচন'}
                {modal === 'missions' && 'ক্যাপ্টেন মিশন ও কন্ট্রাক্ট'}
                {modal === 'character' && 'ক্যারেক্টার নির্বাচন (বাংলা টাকায়)'}
                {modal === 'shop' && 'কয়েন ডিপোজিট ও আপগ্রেড'}
                {modal === 'rewards' && 'পুরস্কার ও অফিশিয়াল গিফট'}
                {modal === 'howto' && 'খেলার নির্দেশিকা'}
                {modal === 'achievements' && 'অর্জনসমূহ'}
                {modal === 'settings' && 'সেটিংস'}
                {modal === 'leaderboard' && 'লিডারবোর্ড'}
                {modal === 'editName' && 'প্রোফাইল ও জাহাজ সেটআপ'}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3">
              {/* Choose Map */}
              {modal === 'map' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {LOBBY_MAPS.map((m, idx) => {
                    const active = idx === profile.selectedMapIdx;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onUpdateProfile({ ...profile, selectedMapIdx: idx });
                          setModal(null);
                        }}
                        className={`rounded-xl overflow-hidden border-2 text-left cursor-pointer transition ${
                          active
                            ? 'border-amber-400 bg-amber-400/15 shadow-lg'
                            : 'border-cyan-400/30 bg-slate-900/60 hover:border-cyan-300'
                        }`}
                      >
                        <div className="h-24 w-full overflow-hidden">
                          <PortPreviewIllustration map={m} />
                        </div>
                        <div className="p-2.5 flex items-center justify-between">
                          <div>
                            <div className="text-sm font-black text-white">{m.nameBn}</div>
                            <div className="text-[11px] text-cyan-200/80">{m.routeBn}</div>
                          </div>
                          {active && <Check className="w-5 h-5 text-amber-400 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Missions */}
              {modal === 'missions' && (
                <div className="space-y-3">
                  {/* Active Mission Card */}
                  <div className="rounded-xl p-3.5 border-2 border-purple-400/75 bg-purple-950/35 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-purple-500/30 border border-purple-300/50 text-purple-200 text-[10px] font-black">
                        {activeMission.typeLabelBn}
                      </span>
                      <span className="text-xs font-extrabold text-amber-300 tabular-nums">
                        +৳{activeMission.rewardTaka.toLocaleString()} · +{activeMission.rewardCoins} 🪙 · +{activeMission.rewardDiamonds} 💎
                      </span>
                    </div>
                    <div className="text-sm sm:text-base font-black text-white">{activeMission.titleBn}</div>
                    <div className="text-xs text-cyan-100/85">{activeMission.descBn}</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-950 border border-cyan-400/40 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-400 to-emerald-400 transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.round((missionProg / Math.max(1, activeMission.target)) * 100))}%` }}
                        />
                      </div>
                      <span className="text-xs font-black text-cyan-200 tabular-nums">
                        {Math.min(missionProg, activeMission.target)}/{activeMission.target}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!missionReady}
                      onClick={handleClaimMission}
                      className={`w-full py-2 rounded-xl text-xs font-black transition ${
                        missionReady
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow-lg'
                          : 'bg-slate-800/80 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {missionReady ? '✓ মিশন সম্পন্ন! পুরস্কার সংগ্রহ করুন' : 'চলমান মিশন — সমুদ্রে লক্ষ্য পূর্ণ করুন'}
                    </button>
                  </div>

                  {/* Full Mission Progression Roadmap */}
                  <div className="text-xs font-black text-cyan-300 px-1">মিশনের ধাপসমূহ (একের পর এক নতুন চ্যালেঞ্জ):</div>
                  <div className="space-y-2">
                    {MISSIONS.map((m, idx) => {
                      const done = profile.missions.completedIds.includes(m.id);
                      const isCurrent = !done && idx === profile.missions.activeIdx;
                      const val = getMissionMetricValue(m.metric, profile);
                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl p-2.5 border flex items-center justify-between gap-3 ${
                            isCurrent
                              ? 'border-amber-400/75 bg-amber-400/10'
                              : done
                              ? 'border-emerald-400/40 bg-emerald-950/25 opacity-80'
                              : 'border-cyan-400/20 bg-slate-900/55'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-black text-purple-300">{m.typeLabelBn}</span>
                              <span className="text-xs font-black text-white truncate">{m.titleBn}</span>
                            </div>
                            <div className="text-[11px] text-cyan-100/75 truncate">{m.descBn}</div>
                            <div className="text-[10px] font-bold text-emerald-300 mt-0.5 tabular-nums">
                              পুরস্কার: ৳{m.rewardTaka.toLocaleString()} + {m.rewardCoins} 🪙 · অগ্রগতি: {Math.min(val, m.target)}/{m.target}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 whitespace-nowrap ${
                              done
                                ? 'bg-emerald-500 text-slate-950'
                                : isCurrent
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {done ? 'সম্পন্ন ✓' : isCurrent ? 'চলমান' : `#${idx + 1}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Select Character */}
              {modal === 'character' && (
                <div className="space-y-2.5">
                  {CHARACTER_CATALOG.map((ch) => {
                    const unlocked = profile.unlockedChars.includes(ch.id);
                    const equipped = profile.selectedCharId === ch.id;
                    return (
                      <div
                        key={ch.id}
                        className={`rounded-xl p-3 border flex items-center justify-between gap-3 ${
                          equipped ? 'border-amber-400 bg-amber-400/15' : 'border-cyan-400/30 bg-slate-900/65'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-11 h-11 rounded-full border-2 border-cyan-300 flex items-center justify-center shrink-0"
                            style={{ backgroundColor: `#${ch.shirtHex.toString(16).padStart(6, '0')}` }}
                          >
                            <Shirt className="w-5 h-5 text-slate-800" />
                          </div>
                          <div>
                            <div className="text-sm font-black text-white">{ch.nameBn}</div>
                            <div className="text-xs text-cyan-200/85">{ch.roleBn}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectOrBuyChar(ch.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 cursor-pointer whitespace-nowrap ${
                            equipped
                              ? 'bg-emerald-500 text-slate-950'
                              : unlocked
                              ? 'lobby-blue-btn text-white'
                              : 'lobby-gold-btn text-slate-950'
                          }`}
                        >
                          {equipped
                            ? 'নির্বাচিত'
                            : unlocked
                            ? 'সিলেক্ট'
                            : ch.priceDiamonds > 0
                            ? `💎 ${ch.priceDiamonds}`
                            : ch.priceTaka > 0
                            ? `৳ ${ch.priceTaka.toLocaleString()}`
                            : `🪙 ${ch.priceCoins}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Shop: Open Coin Top-ups & Coin/Taka Vessel Upgrades */}
              {modal === 'shop' && (
                <div className="space-y-3">
                  {/* Section 1: Coin Top-up / Deposit */}
                  <div className="text-xs font-black text-amber-300 px-1">কয়েন ডিপোজিট (যে কেউ কয়েন ঢুকাতে পারবেন):</div>
                  <div className="rounded-xl p-3 border-2 border-emerald-400/65 bg-emerald-950/30 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-black text-white">ফ্রি কয়েন বোনাস (+৫০০ 🪙)</div>
                      <div className="text-xs text-emerald-200/85">তাৎক্ষণিক অ্যাকাউন্টে কয়েন ঢোকান ও আপগ্রেড করুন।</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateProfile({ ...profile, coins: profile.coins + 500 });
                        showTempMsg('+৫০০ 🪙 কয়েন অ্যাকাউন্টে যুক্ত হয়েছে!');
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer shrink-0 whitespace-nowrap shadow"
                    >
                      +৫০০ 🪙 ঢোকান
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-white">+৬০০ কয়েন প্যাক</div>
                        <div className="text-[11px] text-cyan-200/80">বাংলা টাকায় কয়েন কিনুন</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (profile.taka < 1000) {
                            showTempMsg('৳১,০০০ টাকা প্রয়োজন!');
                            return;
                          }
                          onUpdateProfile({ ...profile, taka: profile.taka - 1000, coins: profile.coins + 600 });
                          showTempMsg('+৬০০ 🪙 যুক্ত হয়েছে!');
                        }}
                        className="px-3 py-1.5 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        ৳ ১,০০০
                      </button>
                    </div>

                    <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black text-white">+২,৫০০ মেগা কয়েন</div>
                        <div className="text-[11px] text-cyan-200/80">বড় আপগ্রেড প্যাক</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (profile.taka < 3500) {
                            showTempMsg('৳৩,৫০০ টাকা প্রয়োজন!');
                            return;
                          }
                          onUpdateProfile({ ...profile, taka: profile.taka - 3500, coins: profile.coins + 2500 });
                          showTempMsg('+২,৫০০ 🪙 যুক্ত হয়েছে!');
                        }}
                        className="px-3 py-1.5 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        ৳ ৩,৫০০
                      </button>
                    </div>
                  </div>

                  {/* Section 2: Ship Size, Speed & Character Speed Upgrades */}
                  <div className="text-xs font-black text-cyan-300 px-1 pt-1">জাহাজ ও ক্যারেক্টার আপগ্রেড (কয়েন / টাকায়):</div>

                  {/* Ship Size Upgrade */}
                  {(() => {
                    const lv = profile.shipScaleLevel;
                    const maxed = lv >= 5;
                    const cost = maxed ? 0 : SHIP_SIZE_UPGRADE_COSTS[lv - 1];
                    const curPct = Math.round(getShipScaleForLevel(lv) * 100);
                    return (
                      <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                            <Maximize2 className="w-4 h-4 text-cyan-300" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-black text-white">
                              জাহাজ বড় করুন (Lv.{lv}/5)
                            </div>
                            <div className="text-[11px] text-cyan-200/80">
                              আকার: {curPct}% · কার্গো আয়: +{(lv - 1) * 15}% বোনাস
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={maxed}
                          onClick={() => {
                            if (maxed) return;
                            if (profile.coins < cost) {
                              showTempMsg(`আরও ${cost - profile.coins} কয়েন প্রয়োজন!`);
                              return;
                            }
                            onUpdateProfile({
                              ...profile,
                              coins: profile.coins - cost,
                              shipScaleLevel: lv + 1,
                            });
                            showTempMsg(`জাহাজ সাইজ Lv.${lv + 1}-এ উন্নীত!`);
                          }}
                          className="px-3.5 py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black disabled:opacity-55 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {maxed ? 'সর্বোচ্চ ✓' : `🪙 ${cost}`}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Ship Engine Power & Speed Upgrade */}
                  {(() => {
                    const lv = profile.enginePowerLevel;
                    const maxed = lv >= 5;
                    const cost = maxed ? 0 : ENGINE_UPGRADE_COSTS[lv - 1];
                    const curPct = Math.round(getEngineMultForLevel(lv) * 100);
                    return (
                      <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                            <Zap className="w-4 h-4 text-amber-300" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-black text-white">
                              জাহাজের স্পিড ও পাওয়ার (Lv.{lv}/5)
                            </div>
                            <div className="text-[11px] text-cyan-200/80">
                              বর্তমান গতি ও ইঞ্জিন ক্ষমতা: {curPct}%
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={maxed}
                          onClick={() => {
                            if (maxed) return;
                            if (profile.coins < cost) {
                              showTempMsg(`আরও ${cost - profile.coins} কয়েন প্রয়োজন!`);
                              return;
                            }
                            onUpdateProfile({
                              ...profile,
                              coins: profile.coins - cost,
                              enginePowerLevel: lv + 1,
                            });
                            showTempMsg(`জাহাজের স্পিড Lv.${lv + 1}-এ উন্নীত!`);
                          }}
                          className="px-3.5 py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black disabled:opacity-55 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {maxed ? 'সর্বোচ্চ ✓' : `🪙 ${cost}`}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Character Walk/Sprint Speed Upgrade */}
                  {(() => {
                    const lv = profile.charSpeedLevel;
                    const maxed = lv >= 5;
                    const cost = maxed ? 0 : CHAR_SPEED_UPGRADE_COSTS[lv - 1];
                    const curPct = Math.round(getCharSpeedMultForLevel(lv) * 100);
                    return (
                      <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                            <Footprints className="w-4 h-4 text-emerald-300" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-black text-white">
                              ক্যারেক্টার স্পিড (Lv.{lv}/5)
                            </div>
                            <div className="text-[11px] text-cyan-200/80">
                              হাঁটা ও দৌড়ের গতি: {curPct}%
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={maxed}
                          onClick={() => {
                            if (maxed) return;
                            if (profile.coins < cost) {
                              showTempMsg(`আরও ${cost - profile.coins} কয়েন প্রয়োজন!`);
                              return;
                            }
                            onUpdateProfile({
                              ...profile,
                              coins: profile.coins - cost,
                              charSpeedLevel: lv + 1,
                            });
                            showTempMsg(`ক্যারেক্টার স্পিড Lv.${lv + 1}-এ উন্নীত!`);
                          }}
                          className="px-3.5 py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black disabled:opacity-55 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {maxed ? 'সর্বোচ্চ ✓' : `🪙 ${cost}`}
                        </button>
                      </div>
                    );
                  })()}

                  <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs sm:text-sm font-black text-white">টার্বো ইঞ্জিন বুস্ট (+১২% টপ স্পিড)</div>
                      <div className="text-[11px] text-cyan-200/80">বাংলা টাকা দিয়ে সব জাহাজের সর্বোচ্চ গতি বাড়ান।</div>
                    </div>
                    <button
                      type="button"
                      disabled={profile.settings.engineTuneBonus}
                      onClick={() => {
                        if (profile.settings.engineTuneBonus) return;
                        if (profile.taka < 2000) {
                          showTempMsg('৳২,০০০ টাকা প্রয়োজন!');
                          return;
                        }
                        onUpdateProfile({
                          ...profile,
                          taka: profile.taka - 2000,
                          settings: { ...profile.settings, engineTuneBonus: true },
                        });
                        showTempMsg('টার্বো ইঞ্জিন সক্রিয় হয়েছে!');
                      }}
                      className="px-3.5 py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black disabled:opacity-60 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {profile.settings.engineTuneBonus ? 'চালু ✓' : '৳ ২,০০০'}
                    </button>
                  </div>

                  <div className="rounded-xl p-3 border border-cyan-400/35 bg-slate-900/70 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs sm:text-sm font-black text-white">১,০০০ কয়েন এক্সচেঞ্জ</div>
                      <div className="text-[11px] text-cyan-200/80">ডায়মন্ড দিয়ে কয়েন এক্সচেঞ্জ করুন।</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (profile.diamonds < 5) {
                          showTempMsg('৫টি ডায়মন্ড প্রয়োজন!');
                          return;
                        }
                        onUpdateProfile({
                          ...profile,
                          diamonds: profile.diamonds - 5,
                          coins: profile.coins + 1000,
                        });
                        showTempMsg('+১,০০০ কয়েন যুক্ত হয়েছে!');
                      }}
                      className="px-4 py-2 rounded-xl lobby-blue-btn text-white text-xs font-black cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      💎 ৫টি
                    </button>
                  </div>
                </div>
              )}

              {/* Rewards & Official Social Follow Gifts */}
              {modal === 'rewards' && (
                <div className="space-y-3">
                  {/* Daily Reward */}
                  <div className="rounded-xl p-3.5 border-2 border-amber-400/75 bg-amber-400/15 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm sm:text-base font-black text-amber-300">দৈনিক গিফট বোনাস</div>
                      <div className="text-xs text-white/90 mt-0.5">+৳১,০০০ · +৫০০ কয়েন · +১০ ডায়মন্ড · +১০০ XP</div>
                    </div>
                    <button
                      type="button"
                      disabled={!dailyReady}
                      onClick={handleClaimDaily}
                      className="px-4 py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {dailyReady ? 'গিফট নিন' : 'গৃহীত ✓'}
                    </button>
                  </div>

                  {/* Official Social Channels Gift Box */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      href={OFFICIAL_FACEBOOK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleClaimFacebook}
                      className="lobby-glory-fb rounded-xl p-3 flex items-center justify-between gap-2 text-white"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FacebookLogoSvg className="w-8 h-8 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-black">অফিশিয়াল ফেসবুক</div>
                          <div className="text-[11px] text-amber-200 font-bold">+৳৫০০ +৩০০🪙</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black shrink-0 whitespace-nowrap">
                        {fbClaimed ? 'গৃহীত ✓' : 'ফলো গিফট'}
                      </span>
                    </a>

                    <a
                      href={OFFICIAL_YOUTUBE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleClaimYoutube}
                      className="lobby-glory-yt rounded-xl p-3 flex items-center justify-between gap-2 text-white"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <YouTubeLogoSvg className="w-8 h-8 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-black">অফিশিয়াল ইউটিউব</div>
                          <div className="text-[11px] text-amber-200 font-bold">+৳৮০০ +৫০০🪙</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black shrink-0 whitespace-nowrap">
                        {ytClaimed ? 'গৃহীত ✓' : 'সাব গিফট'}
                      </span>
                    </a>
                  </div>

                  <div className="rounded-xl p-3 border border-cyan-400/30 bg-slate-900/65 text-xs text-cyan-100 space-y-1">
                    <div className="font-black text-white">আয়ের নিয়ম (বাংলা টাকা ৳):</div>
                    <div>• লোড: +৳৩৫০ · আনলোড: +৳৮০০ · বন্দর ডেলিভারি: +৳২,৫০০ + ২ 💎 · বার্থিং: +৳১,২০০</div>
                  </div>
                </div>
              )}

              {/* Achievements */}
              {modal === 'achievements' && (
                <div className="space-y-2.5">
                  {ACHIEVEMENTS.map((ach) => {
                    const prog = getAchievementProgress(ach, profile);
                    const done = prog >= ach.target;
                    const claimed = profile.claimedAchievements.includes(ach.id);
                    return (
                      <div
                        key={ach.id}
                        className="rounded-xl p-3 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-sm font-black text-white">{ach.titleBn}</div>
                          <div className="text-xs text-cyan-200/80">{ach.descBn}</div>
                          <div className="text-[11px] font-bold text-amber-300 mt-1 tabular-nums">
                            {Math.min(prog, ach.target)}/{ach.target} · 🪙 {ach.rewardCoins} + 💎 {ach.rewardDiamonds}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!done || claimed}
                          onClick={() => handleClaimAchievement(ach.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 whitespace-nowrap ${
                            claimed
                              ? 'bg-emerald-600/50 text-emerald-100'
                              : done
                              ? 'lobby-gold-btn text-slate-950 cursor-pointer'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {claimed ? 'গৃহীত' : done ? 'গিফট নিন' : <Lock className="w-4 h-4" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Leaderboard */}
              {modal === 'leaderboard' && (
                <div className="space-y-2">
                  {leaderboardEntries.map((row, idx) => (
                    <div
                      key={`${row.name}_${idx}`}
                      className={`rounded-xl px-4 py-2.5 border flex items-center justify-between ${
                        row.isMe ? 'border-amber-400 bg-amber-400/20' : 'border-cyan-400/25 bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-7 h-7 rounded-full bg-cyan-500/25 border border-cyan-300/50 flex items-center justify-center text-xs font-black text-amber-300">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="text-sm font-black text-white">
                            {row.name} {row.isMe && <span className="text-amber-300">(আপনি)</span>}
                          </div>
                          <div className="text-[11px] text-cyan-200/80">
                            {row.ship} · Lv.{row.level}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-emerald-300 tabular-nums">{row.deliveries}</div>
                        <div className="text-[10px] text-slate-300">ডেলিভারি</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Settings Modal — Complete & Functional */}
              {modal === 'settings' && (
                <div className="space-y-3 text-sm">
                  <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">গ্রাফিক্স মান</div>
                      <div className="text-[11px] text-cyan-200/75">হাই, এইচডি বা আল্ট্রা এক্সট্রিম (৯০ FPS)</div>
                    </div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'high', label: 'হাই' },
                          { id: 'hd', label: 'এইচডি' },
                          { id: 'ultra90', label: 'আল্ট্রা এক্সট্রিম' },
                        ] as const
                      ).map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            onUpdateProfile({
                              ...profile,
                              settings: {
                                ...profile.settings,
                                graphicsQuality: q.id,
                                fpsTarget: q.id === 'ultra90' ? 90 : profile.settings.fpsTarget,
                              },
                            });
                            showTempMsg(`গ্রাফিক্স: ${q.label}`);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition whitespace-nowrap ${
                            profile.settings.graphicsQuality === q.id
                              ? 'lobby-gold-btn text-slate-950'
                              : 'bg-slate-800 text-white hover:bg-slate-700'
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-xs sm:text-sm">FPS সীমা</span>
                      <div className="flex gap-1.5">
                        {([60, 90] as const).map((fps) => (
                          <button
                            key={fps}
                            type="button"
                            onClick={() =>
                              onUpdateProfile({
                                ...profile,
                                settings: { ...profile.settings, fpsTarget: fps },
                              })
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer whitespace-nowrap ${
                              profile.settings.fpsTarget === fps ? 'lobby-gold-btn text-slate-950' : 'bg-slate-800 text-white'
                            }`}
                          >
                            {fps} FPS
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-xs sm:text-sm">MSAA শার্পনেস</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProfile({
                            ...profile,
                            settings: { ...profile.settings, msaaEnabled: !profile.settings.msaaEnabled },
                          })
                        }
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-black cursor-pointer whitespace-nowrap ${
                          profile.settings.msaaEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {profile.settings.msaaEnabled ? 'চালু ✓' : 'বন্ধ'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-300">সেন্সিটিভিটি</span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateProfile({
                            ...profile,
                            settings: {
                              ...profile.settings,
                              cameraSens: 1.0,
                              fppSens: 1.0,
                              msaaSens: 1.0,
                            },
                          });
                          showTempMsg('সেন্সিটিভিটি রিসেট হয়েছে!');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-cyan-200 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>রিসেট</span>
                      </button>
                    </div>
                    {[
                      { key: 'cameraSens' as const, label: 'ক্যামেরা', val: profile.settings.cameraSens },
                      { key: 'fppSens' as const, label: 'FPP ভিউ', val: profile.settings.fppSens },
                      { key: 'msaaSens' as const, label: 'MSA স্মুথনেস', val: profile.settings.msaaSens },
                    ].map((s) => (
                      <div key={s.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white">{s.label}</span>
                          <span className="font-black text-cyan-300 tabular-nums">{Math.round(s.val * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.5}
                          step={0.05}
                          value={s.val}
                          onChange={(e) =>
                            onUpdateProfile({
                              ...profile,
                              settings: {
                                ...profile.settings,
                                [s.key]: parseFloat(e.target.value),
                              },
                            })
                          }
                          className="lobby-range w-full"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-xs sm:text-sm">সাউন্ড</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProfile({
                            ...profile,
                            settings: { ...profile.settings, soundEnabled: !profile.settings.soundEnabled },
                          })
                        }
                        className="px-3.5 py-1.5 rounded-lg lobby-blue-btn text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        {profile.settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                        {profile.settings.soundEnabled ? 'চালু' : 'বন্ধ'}
                      </button>
                    </div>

                    <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-xs sm:text-sm">সময়</span>
                      <div className="flex gap-1">
                        {(['দিন', 'গোধূলি', 'রাত'] as const).map((lbl, idx) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              onUpdateProfile({
                                ...profile,
                                settings: { ...profile.settings, dayMode: idx as 0 | 1 | 2 },
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                              profile.settings.dayMode === idx ? 'lobby-gold-btn text-slate-950' : 'bg-slate-800 text-white'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl p-3.5 border border-cyan-400/30 bg-slate-900/65 flex items-center justify-between gap-2">
                    <span className="font-bold text-white text-xs sm:text-sm">নদীর ঢেউ</span>
                    <div className="flex gap-1.5">
                      {[
                        { label: 'শান্ত', val: 0.5 },
                        { label: 'স্বাভাবিক', val: 1.0 },
                        { label: 'উত্তাল', val: 1.8 },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            onUpdateProfile({
                              ...profile,
                              settings: { ...profile.settings, seaLevel: opt.val },
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                            Math.abs(profile.settings.seaLevel - opt.val) < 0.1
                              ? 'lobby-gold-btn text-slate-950'
                              : 'bg-slate-800 text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* How to Play */}
              {modal === 'howto' && (
                <div className="rounded-xl p-4 border border-cyan-400/30 bg-slate-900/70 space-y-2 text-xs sm:text-sm text-cyan-50">
                  <div>• <b className="text-amber-300">W A S D / জয়স্টিক:</b> জাহাজের ভেতরে ও ডেকে হাঁটাচলা।</div>
                  <div>• <b className="text-amber-300">E কী:</b> ৩য় তলা হেলমে বসা, গিয়ার সুইচ ও কন্টেইনার খোলা।</div>
                  <div>• <b className="text-amber-300">[ / ] টেলিগ্রাফ:</b> G0–G5 গিয়ার অর্ডার দিলে ইঞ্জিনিয়ার গিয়ার ঘোরাবে।</div>
                  <div>• <b className="text-amber-300">I / G / K:</b> ইঞ্জিন (I), সিঁড়ি (G), নোঙর (K)।</div>
                  <div>• <b className="text-amber-300">U / R:</b> বন্দরে কন্টেইনার আনলোড (U) ও লোড (R) করে আয় করুন।</div>
                  <div>• <b className="text-amber-300">B / O / V / C:</b> ৩ডি ম্যাপ (B), অটোপাইলট (O), সিসিটিভি (V), ক্যামেরা (C)।</div>
                </div>
              )}

              {/* Edit Profile, Phone, Ship Name & Company Name */}
              {modal === 'editName' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-cyan-200 mb-1">ক্যাপ্টেন নাম</label>
                      <input
                        type="text"
                        maxLength={20}
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-cyan-400/60 text-white text-sm font-bold outline-none focus:border-amber-400"
                        placeholder="ক্যাপ্টেন নাম লিখুন"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-cyan-200 mb-1">ফোন নম্বর</label>
                      <input
                        type="tel"
                        maxLength={18}
                        value={draftPhone}
                        onChange={(e) => setDraftPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-cyan-400/60 text-white text-sm font-bold outline-none focus:border-amber-400"
                        placeholder="01XXXXXXXXX"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-amber-300 mb-1">নিজস্ব জাহাজের নাম</label>
                      <input
                        type="text"
                        maxLength={22}
                        value={draftShipName}
                        onChange={(e) => setDraftShipName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-amber-400/60 text-white text-sm font-bold outline-none focus:border-amber-300"
                        placeholder={`ডিফল্ট: ${selectedShip.hullTag}`}
                      />
                      <p className="text-[11px] text-cyan-200/75 mt-1">
                        খালি রাখলে নির্বাচিত জাহাজের নাম দেখাবে, লিখলে সরাসরি জাহাজের গায়ে ও বিলবোর্ডে যুক্ত হবে।
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-amber-300 mb-1">কোম্পানির নাম</label>
                      <input
                        type="text"
                        maxLength={24}
                        value={draftCompany}
                        onChange={(e) => setDraftCompany(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-amber-400/60 text-white text-sm font-bold outline-none focus:border-amber-300"
                        placeholder="যেমন: বেঙ্গল শিপিং লাইন"
                      />
                      <p className="text-[11px] text-cyan-200/75 mt-1">
                        জাহাজের কার্গো কন্টেইনার ও প্রোফাইলে কোম্পানির নাম প্রদর্শিত হবে।
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl p-2.5 border border-cyan-400/30 bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-cyan-100">
                      প্রিভিউ: <b className="text-amber-300">{draftShipName.trim() || selectedShip.hullTag}</b>
                    </span>
                    <span className="text-emerald-300 font-bold">{draftCompany.trim() || 'বেঙ্গল শিপিং লাইন'}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const cleanName = draftName.trim() || 'Player_7865';
                      const cleanPhone = draftPhone.trim();
                      const cleanShip = draftShipName.trim();
                      const cleanCompany = draftCompany.trim() || 'বেঙ্গল শিপিং লাইন';
                      onUpdateProfile({
                        ...profile,
                        playerName: cleanName,
                        phoneNumber: cleanPhone,
                        customShipName: cleanShip,
                        companyName: cleanCompany,
                      });
                      showTempMsg('প্রোফাইল, ফোন ও জাহাজের তথ্য সেভ হয়েছে!');
                      setModal(null);
                    }}
                    className="w-full py-2.5 rounded-xl lobby-gold-btn text-slate-950 font-black cursor-pointer"
                  >
                    সেভ করুন
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
