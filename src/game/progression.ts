export interface ShipPreset {
  id: string;
  nameBn: string;
  nameEn: string;
  hullTag: string;
  hullHex: number;
  stripeHex: number;
  bottomHex: number;
  deckHex: number;
  funnelHex: number;
  maxKnots: number;
  capacity: number;
  priceTaka: number;
  priceCoins: number;
  priceDiamonds: number;
  descBn: string;
}

export interface ShipCustomColors {
  bottomHull?: number;
  mainHull?: number;
  stripe?: number;
  deck?: number;
  cabin?: number;
  funnel?: number;
  trim?: number;
}

export const CUSTOMIZER_PALETTE: number[] = [
  0x0f3b78, 0x1565c0, 0x0288d1, 0x00bcd4, 0x00897b, 0x2e7d32,
  0x43a047, 0x8bc34a, 0xfbc02d, 0xf59e0b, 0xf97316, 0xe53935,
  0xb71c1c, 0xc2185b, 0x7b1fa2, 0x512da8, 0x3949ab, 0x546e7a,
  0x37474f, 0x1e293b, 0x111827, 0x94a3b8, 0xe2e8f0, 0xf8fafc,
];

export interface CharacterPreset {
  id: string;
  nameBn: string;
  roleBn: string;
  shirtHex: number;
  pantHex: number;
  skinHex: number;
  hairHex: number;
  style: 'white_officer' | 'navy_blazer' | 'polo_master' | 'engineer_vest' | 'admiral_gold';
  hasSunglasses: boolean;
  hasCap: boolean;
  hasBeard: boolean;
  priceTaka: number;
  priceCoins: number;
  priceDiamonds: number;
}

export interface LobbyMapPreset {
  id: string;
  portId: number;
  nameBn: string;
  nameEn: string;
  routeBn: string;
  targetPortId: number;
  skyTop: string;
  skyBottom: string;
  waterColor: string;
  bridgeColor: string;
  accentColor: string;
}

export interface AchievementDef {
  id: string;
  titleBn: string;
  descBn: string;
  rewardTaka?: number;
  rewardCoins: number;
  rewardDiamonds: number;
  target: number;
  metric: 'deliveries' | 'loads' | 'distanceKm' | 'portsVisited';
}

export type MissionMetric = 'deliveries' | 'loads' | 'distanceKm' | 'portsVisited' | 'berths' | 'nightDeliveries';

export interface MissionDef {
  id: string;
  typeLabelBn: string;
  titleBn: string;
  descBn: string;
  metric: MissionMetric;
  target: number;
  rewardTaka: number;
  rewardCoins: number;
  rewardDiamonds: number;
  rewardXp: number;
}

export interface PlayerProfile {
  playerName: string;
  phoneNumber: string;
  customShipName: string;
  companyName: string;
  level: number;
  xp: number;
  xpToNext: number;
  taka: number;
  coins: number;
  diamonds: number;
  shipScaleLevel: number;
  enginePowerLevel: number;
  charSpeedLevel: number;
  hullArmorLevel: number;
  fuelCapLevel: number;
  cargoBonusLevel: number;
  selectedShipId: string;
  unlockedShips: string[];
  customShipColors: Record<string, ShipCustomColors>;
  selectedCharId: string;
  unlockedChars: string[];
  selectedMapIdx: number;
  lastDailyClaimMs: number;
  claimedAchievements: string[];
  missions: {
    activeIdx: number;
    completedIds: string[];
    contractCount: number;
    contractGoalDeliveries: number;
    berthsCount: number;
    nightDeliveries: number;
  };
  stats: {
    deliveries: number;
    loads: number;
    distanceMeters: number;
    portsVisited: number[];
  };
  socialRewards: {
    facebookClaimed: boolean;
    youtubeClaimed: boolean;
  };
  settings: {
    soundEnabled: boolean;
    dayMode: 0 | 1 | 2;
    seaLevel: number;
    engineTuneBonus: boolean;
    graphicsQuality: 'high' | 'hd' | 'ultra90';
    fpsTarget: 60 | 90;
    msaaEnabled: boolean;
    cameraSens: number;
    fppSens: number;
    msaaSens: number;
  };
}

export const SHIP_CATALOG: ShipPreset[] = [
  {
    id: 'bd_1',
    nameBn: 'বাংলাদেশ-১',
    nameEn: 'MV BANGLADESH-1',
    hullTag: 'বাংলাদেশ-১',
    hullHex: 0x113c7a,
    stripeHex: 0xf8fafc,
    bottomHex: 0xd42b24,
    deckHex: 0x206856,
    funnelHex: 0xd42b24,
    maxKnots: 36,
    capacity: 12,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 0,
    descBn: 'অত্যাধুনিক নীল-লাল-সাদা হেভি রিভার কার্গো শিপ',
  },
  {
    id: 'tamim_live',
    nameBn: 'Tamim is Live',
    nameEn: 'MV TAMIM IS LIVE',
    hullTag: 'Tamim is Live',
    hullHex: 0x0f3b5f,
    stripeHex: 0xffd166,
    bottomHex: 0xb82420,
    deckHex: 0x1e5c4d,
    funnelHex: 0x1b75bc,
    maxKnots: 38,
    capacity: 12,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 0,
    descBn: 'স্পেশাল গোল্ডেন ক্রাউন বিলবোর্ড ফ্ল্যাগশিপ',
  },
  {
    id: 'padma_star',
    nameBn: 'পদ্মা স্টার',
    nameEn: 'MV PADMA STAR',
    hullTag: 'পদ্মা স্টার',
    hullHex: 0x0e5e4e,
    stripeHex: 0xf4b926,
    bottomHex: 0xc22b25,
    deckHex: 0x275f4e,
    funnelHex: 0xeba016,
    maxKnots: 40,
    capacity: 12,
    priceTaka: 4500,
    priceCoins: 1200,
    priceDiamonds: 0,
    descBn: 'দ্রুতগতির এমারেল্ড-গোল্ড কার্গো ভেসেল',
  },
  {
    id: 'meghna_queen',
    nameBn: 'মেঘনা কুইন',
    nameEn: 'MV MEGHNA QUEEN',
    hullTag: 'মেঘনা কুইন',
    hullHex: 0x8f1e24,
    stripeHex: 0xf8fafc,
    bottomHex: 0x202832,
    deckHex: 0x2c4e64,
    funnelHex: 0xd93829,
    maxKnots: 42,
    capacity: 12,
    priceTaka: 9500,
    priceCoins: 2600,
    priceDiamonds: 0,
    descBn: 'হাই-টর্ক রিভার ও কোস্টাল সুপার ফ্রেইটার',
  },
  {
    id: 'bengal_titan',
    nameBn: 'বেঙ্গল টাইটান',
    nameEn: 'MV BENGAL TITAN',
    hullTag: 'বেঙ্গল টাইটান',
    hullHex: 0x162238,
    stripeHex: 0x38d9a9,
    bottomHex: 0xd63228,
    deckHex: 0x1d4f44,
    funnelHex: 0xe6b840,
    maxKnots: 46,
    capacity: 12,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 35,
    descBn: 'রয়্যাল ডায়মন্ড এডিশন আল্ট্রা-স্মুথ কার্গো শিপ',
  },
];

export const CHARACTER_CATALOG: CharacterPreset[] = [
  {
    id: 'captain_bd',
    nameBn: 'ক্যাপ্টেন আরিফ',
    roleBn: 'প্রধান ক্যাপ্টেন (সাদা অফিসার ইউনিফর্ম)',
    shirtHex: 0xf7f9fc,
    pantHex: 0x15191f,
    skinHex: 0xdba078,
    hairHex: 0x171515,
    style: 'white_officer',
    hasSunglasses: true,
    hasCap: false,
    hasBeard: true,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 0,
  },
  {
    id: 'chief_tamim',
    nameBn: 'ক্যাপ্টেন তামিম',
    roleBn: 'নেভাল কমান্ডার (ক্যাপ ও ব্লেজার)',
    shirtHex: 0x143354,
    pantHex: 0x1a232e,
    skinHex: 0xd79a72,
    hairHex: 0x1b1918,
    style: 'navy_blazer',
    hasSunglasses: false,
    hasCap: true,
    hasBeard: true,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 0,
  },
  {
    id: 'port_karim',
    nameBn: 'পোর্ট মাস্টার করিম',
    roleBn: 'নদী পাইলট অফিসার',
    shirtHex: 0x1f6aa5,
    pantHex: 0x262d38,
    skinHex: 0xcf8e64,
    hairHex: 0x1e1a18,
    style: 'polo_master',
    hasSunglasses: true,
    hasCap: false,
    hasBeard: false,
    priceTaka: 2200,
    priceCoins: 650,
    priceDiamonds: 0,
  },
  {
    id: 'eng_rafi',
    nameBn: 'ইঞ্জিনিয়ার রাফি',
    roleBn: 'চিফ ডেক ও ইঞ্জিন অফিসার',
    shirtHex: 0xf2f6fa,
    pantHex: 0x1f2833,
    skinHex: 0xd6966d,
    hairHex: 0x1c1816,
    style: 'engineer_vest',
    hasSunglasses: false,
    hasCap: true,
    hasBeard: false,
    priceTaka: 3800,
    priceCoins: 1100,
    priceDiamonds: 0,
  },
  {
    id: 'grand_admiral',
    nameBn: 'গ্র্যান্ড অ্যাডমিরাল',
    roleBn: 'গোল্ড মেডেল সিনিয়র ক্যাপ্টেন',
    shirtHex: 0xfafcff,
    pantHex: 0x0e1826,
    skinHex: 0xdba078,
    hairHex: 0x242120,
    style: 'admiral_gold',
    hasSunglasses: true,
    hasCap: true,
    hasBeard: true,
    priceTaka: 0,
    priceCoins: 0,
    priceDiamonds: 20,
  },
];

export const LOBBY_MAPS: LobbyMapPreset[] = [
  {
    id: 'dhaka_river',
    portId: 0,
    nameBn: 'ঢাকা নদী বন্দর',
    nameEn: 'DHAKA RIVER PORT',
    routeBn: 'সদরঘাট ও বুড়িগঙ্গা করিডোর → বরিশাল',
    targetPortId: 2,
    skyTop: '#1c7ed6',
    skyBottom: '#a5d8ff',
    waterColor: '#0c7bb3',
    bridgeColor: '#e03131',
    accentColor: '#ffd43b',
  },
  {
    id: 'ctg_port',
    portId: 0,
    nameBn: 'চট্টগ্রাম বন্দর',
    nameEn: 'CHITTAGONG PORT',
    routeBn: 'কর্ণফুলী প্রধান টার্মিনাল → বরিশাল',
    targetPortId: 2,
    skyTop: '#1864ab',
    skyBottom: '#74c0fc',
    waterColor: '#0b6899',
    bridgeColor: '#d9480f',
    accentColor: '#ffd166',
  },
  {
    id: 'barishal_port',
    portId: 2,
    nameBn: 'বরিশাল নদী বন্দর',
    nameEn: 'BARISHAL RIVER PORT',
    routeBn: 'কীর্তনখোলা চ্যানেল → মোংলা বন্দর',
    targetPortId: 3,
    skyTop: '#1971c2',
    skyBottom: '#99e9f2',
    waterColor: '#0d82a8',
    bridgeColor: '#e8590c',
    accentColor: '#70e0ff',
  },
  {
    id: 'mongla_port',
    portId: 3,
    nameBn: 'মোংলা সমুদ্র বন্দর',
    nameEn: 'MONGLA SEA PORT',
    routeBn: 'পশুর নদী মেগা টার্মিনাল → পায়রা',
    targetPortId: 4,
    skyTop: '#155e75',
    skyBottom: '#67e8f9',
    waterColor: '#0a5c78',
    bridgeColor: '#f59f00',
    accentColor: '#5ce1ff',
  },
  {
    id: 'payra_port',
    portId: 4,
    nameBn: 'পায়রা গভীর বন্দর',
    nameEn: 'PAYRA DEEP PORT',
    routeBn: 'রাবনাবাদ গভীর চ্যানেল → খুলনা',
    targetPortId: 5,
    skyTop: '#0c4a6e',
    skyBottom: '#7dd3fc',
    waterColor: '#075985',
    bridgeColor: '#10b981',
    accentColor: '#52f79c',
  },
  {
    id: 'narayanganj_port',
    portId: 1,
    nameBn: 'নারায়ণগঞ্জ বন্দর',
    nameEn: 'NARAYANGANJ PORT',
    routeBn: 'শীতলক্ষ্যা ইন্ডাস্ট্রিয়াল জেটি → চট্টগ্রাম',
    targetPortId: 0,
    skyTop: '#1d4ed8',
    skyBottom: '#93c5fd',
    waterColor: '#0e7490',
    bridgeColor: '#f97316',
    accentColor: '#ff9f66',
  },
  {
    id: 'khulna_port',
    portId: 5,
    nameBn: 'খুলনা কার্গো টার্মিনাল',
    nameEn: 'KHULNA TERMINAL',
    routeBn: 'রূপসা কার্গো গেট → চট্টগ্রাম',
    targetPortId: 0,
    skyTop: '#0369a1',
    skyBottom: '#bae6fd',
    waterColor: '#0369a1',
    bridgeColor: '#ec4899',
    accentColor: '#e09fff',
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_load',
    titleBn: 'প্রথম কার্গো লোডার',
    descBn: '১টি কন্টেইনার জাহাজে লোড করুন',
    rewardCoins: 300,
    rewardDiamonds: 3,
    target: 1,
    metric: 'loads',
  },
  {
    id: 'first_delivery',
    titleBn: 'প্রথম বন্দর ডেলিভারি',
    descBn: 'অন্য বন্দরে ১টি কন্টেইনার সরবরাহ করুন',
    rewardCoins: 600,
    rewardDiamonds: 6,
    target: 1,
    metric: 'deliveries',
  },
  {
    id: 'voyager_5km',
    titleBn: 'নদীর দক্ষ নাবিক',
    descBn: 'মোট ৫ কি.মি. নদীপথে জাহাজ চালান',
    rewardCoins: 800,
    rewardDiamonds: 8,
    target: 5,
    metric: 'distanceKm',
  },
  {
    id: 'cargo_master',
    titleBn: 'কার্গো মাস্টার',
    descBn: 'মোট ৫টি কন্টেইনার ডেলিভারি সম্পন্ন করুন',
    rewardCoins: 1500,
    rewardDiamonds: 15,
    target: 5,
    metric: 'deliveries',
  },
  {
    id: 'port_explorer',
    titleBn: 'বন্দর অভিযাত্রী',
    descBn: 'কমপক্ষে ৩টি ভিন্ন বন্দর ভ্রমণ করুন',
    rewardCoins: 1200,
    rewardDiamonds: 12,
    target: 3,
    metric: 'portsVisited',
  },
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'm1_first_delivery',
    typeLabelBn: 'কার্গো এক্সপ্রেস',
    titleBn: 'প্রথম কার্গো ডেলিভারি',
    descBn: 'অন্য যেকোনো বন্দরে গিয়ে ১টি কন্টেইনার আনলোড করুন',
    metric: 'deliveries',
    target: 1,
    rewardTaka: 1800,
    rewardCoins: 250,
    rewardDiamonds: 2,
    rewardXp: 90,
  },
  {
    id: 'm2_crane_load',
    typeLabelBn: 'ক্রেন অপারেটর',
    titleBn: 'পোর্ট ক্রেন লোডিং',
    descBn: 'বন্দরে নোঙর করে ক্রেন দিয়ে ১টি নতুন কন্টেইনার লোড করুন',
    metric: 'loads',
    target: 1,
    rewardTaka: 1400,
    rewardCoins: 200,
    rewardDiamonds: 1,
    rewardXp: 75,
  },
  {
    id: 'm3_sail_2km',
    typeLabelBn: 'নদী অভিযান',
    titleBn: '২ কি.মি. নৌপথ জয়',
    descBn: 'নদীপথে মোট ২ কিলোমিটার জাহাজ চালিয়ে অতিক্রম করুন',
    metric: 'distanceKm',
    target: 2,
    rewardTaka: 2000,
    rewardCoins: 300,
    rewardDiamonds: 2,
    rewardXp: 110,
  },
  {
    id: 'm4_berths',
    typeLabelBn: 'সেফ মুরিং মাস্টার',
    titleBn: 'সঠিক বার্থিং ও দড়ি বাঁধা',
    descBn: 'কমপক্ষে ২টি বন্দরে নিরাপদে নোঙর ও মুরিং সম্পন্ন করুন',
    metric: 'berths',
    target: 2,
    rewardTaka: 2200,
    rewardCoins: 350,
    rewardDiamonds: 3,
    rewardXp: 120,
  },
  {
    id: 'm5_explorer_3',
    typeLabelBn: 'রুট অন্বেষণ',
    titleBn: '৩ বন্দর কানেক্টিভিটি',
    descBn: 'ম্যাপে রুট মার্ক করে ৩টি ভিন্ন বন্দর ভ্রমণ করুন',
    metric: 'portsVisited',
    target: 3,
    rewardTaka: 3000,
    rewardCoins: 450,
    rewardDiamonds: 4,
    rewardXp: 150,
  },
  {
    id: 'm6_delivery_4',
    typeLabelBn: 'মেগা কার্গো চেইন',
    titleBn: '৪টি সুপার ডেলিভারি',
    descBn: 'একটার পর একটা বন্দরে মোট ৪টি কন্টেইনার ডেলিভারি দিন',
    metric: 'deliveries',
    target: 4,
    rewardTaka: 4200,
    rewardCoins: 600,
    rewardDiamonds: 5,
    rewardXp: 200,
  },
  {
    id: 'm7_night_ops',
    typeLabelBn: 'নাইট ক্যাপ্টেন',
    titleBn: 'রাত বা গোধূলি অপারেশন',
    descBn: 'রাত বা গোধূলি মোডে সার্চলাইট জ্বালিয়ে ১টি ডেলিভারি সম্পন্ন করুন',
    metric: 'nightDeliveries',
    target: 1,
    rewardTaka: 3600,
    rewardCoins: 550,
    rewardDiamonds: 5,
    rewardXp: 180,
  },
  {
    id: 'm8_voyage_8km',
    typeLabelBn: 'দীর্ঘ সমুদ্রযাত্রা',
    titleBn: '৮ কি.মি. মহা-অভিযান',
    descBn: 'বাংলাদেশের সব নদী-টার্মিনাল জুড়ে ৮ কি.মি. পাড়ি দিন',
    metric: 'distanceKm',
    target: 8,
    rewardTaka: 5000,
    rewardCoins: 750,
    rewardDiamonds: 7,
    rewardXp: 240,
  },
  {
    id: 'm9_loads_5',
    typeLabelBn: 'টার্মিনাল টাইকুন',
    titleBn: '৫টি কার্গো লোড চ্যালেঞ্জ',
    descBn: 'বিভিন্ন বন্দর থেকে মোট ৫টি কন্টেইনার লোড করুন',
    metric: 'loads',
    target: 5,
    rewardTaka: 4500,
    rewardCoins: 650,
    rewardDiamonds: 6,
    rewardXp: 210,
  },
  {
    id: 'm10_all_ports',
    typeLabelBn: 'গ্র্যান্ড অ্যাডমিরাল',
    titleBn: 'সব ৬টি বন্দর বিজয়',
    descBn: 'চট্টগ্রাম থেকে খুলনা — দেশের সব ৬টি বন্দরে পা রাখুন',
    metric: 'portsVisited',
    target: 6,
    rewardTaka: 8000,
    rewardCoins: 1200,
    rewardDiamonds: 12,
    rewardXp: 350,
  },
];

export interface CoinPackageDef {
  id: string;
  labelBn: string;
  coins: number;
  bonusCoins: number;
  priceTaka: number;
  tagBn?: string;
}

export const COIN_PACKAGES: CoinPackageDef[] = [
  { id: 'pack_500', labelBn: 'স্টার্টার প্যাক', coins: 500, bonusCoins: 0, priceTaka: 50 },
  { id: 'pack_1100', labelBn: 'সিলভার ক্যাপ্টেন প্যাক', coins: 1100, bonusCoins: 100, priceTaka: 100, tagBn: '+১০০ বোনাস' },
  { id: 'pack_3000', labelBn: 'গোল্ডেন নেভিগেটর প্যাক', coins: 3000, bonusCoins: 500, priceTaka: 250, tagBn: 'জনপ্রিয়' },
  { id: 'pack_6500', labelBn: 'অ্যাডমিরাল ফ্লিট প্যাক', coins: 6500, bonusCoins: 1500, priceTaka: 500, tagBn: 'সেরা ভ্যালু' },
  { id: 'pack_14000', labelBn: 'মেগা সম্রাট প্যাক', coins: 14000, bonusCoins: 4000, priceTaka: 1000, tagBn: 'VIP বোনাস' },
];

export const SHIP_SIZE_UPGRADE_COSTS = [400, 750, 1200, 1800];
export const ENGINE_UPGRADE_COSTS = [350, 650, 1050, 1600];
export const CHAR_SPEED_UPGRADE_COSTS = [300, 550, 900, 1400];
export const HULL_ARMOR_UPGRADE_COSTS = [380, 700, 1150, 1750];
export const FUEL_CAP_UPGRADE_COSTS = [320, 600, 980, 1500];
export const CARGO_BONUS_UPGRADE_COSTS = [450, 850, 1350, 2100];

export function getShipScaleForLevel(lv: number): number {
  return [1.0, 1.05, 1.1, 1.14, 1.18][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getEngineMultForLevel(lv: number): number {
  return [1.0, 1.08, 1.16, 1.24, 1.34][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getCharSpeedMultForLevel(lv: number): number {
  return [1.0, 1.12, 1.25, 1.38, 1.55][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getHullArmorMultForLevel(lv: number): number {
  return [1.0, 1.1, 1.22, 1.35, 1.5][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getFuelCapMultForLevel(lv: number): number {
  return [1.0, 1.15, 1.3, 1.5, 1.75][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getCargoBonusMultForLevel(lv: number): number {
  return [1.0, 1.1, 1.22, 1.36, 1.55][Math.max(0, Math.min(4, (lv || 1) - 1))];
}

export function getMissionMetricValue(metric: MissionMetric, profile: PlayerProfile): number {
  if (metric === 'deliveries') return profile.stats.deliveries;
  if (metric === 'loads') return profile.stats.loads;
  if (metric === 'distanceKm') return Math.floor(profile.stats.distanceMeters / 1000);
  if (metric === 'portsVisited') return profile.stats.portsVisited.length;
  if (metric === 'berths') return profile.missions.berthsCount;
  if (metric === 'nightDeliveries') return profile.missions.nightDeliveries;
  return 0;
}

export function getActiveMission(profile: PlayerProfile): MissionDef & { isContract: boolean } {
  const idx = profile.missions.activeIdx;
  if (idx < MISSIONS.length) {
    return { ...MISSIONS[idx], isContract: false };
  }
  const cNum = profile.missions.contractCount + 1;
  const target = profile.missions.contractGoalDeliveries || profile.stats.deliveries + 2;
  return {
    id: `contract_${cNum}`,
    typeLabelBn: `কন্ট্রাক্ট #${cNum}`,
    titleBn: `এন্ডলেস কার্গো কন্ট্রাক্ট #${cNum}`,
    descBn: `মোট ${target}টি কন্টেইনার ডেলিভারি পূর্ণ করুন (নন-স্টপ বোনাস!)`,
    metric: 'deliveries',
    target,
    rewardTaka: 3200 + cNum * 400,
    rewardCoins: 450 + cNum * 50,
    rewardDiamonds: 4,
    rewardXp: 160,
    isContract: true,
  };
}

export function claimActiveMission(profile: PlayerProfile): { next: PlayerProfile; mission: MissionDef } | null {
  const active = getActiveMission(profile);
  const val = getMissionMetricValue(active.metric, profile);
  if (val < active.target) return null;
  const rewarded = applyXpAndRewards(profile, active.rewardTaka, active.rewardCoins, active.rewardDiamonds, active.rewardXp);
  const nextContractGoal = profile.stats.deliveries + 2;
  const next: PlayerProfile = {
    ...rewarded,
    missions: {
      ...profile.missions,
      activeIdx: active.isContract ? MISSIONS.length : profile.missions.activeIdx + 1,
      completedIds: active.isContract ? profile.missions.completedIds : [...profile.missions.completedIds, active.id],
      contractCount: active.isContract ? profile.missions.contractCount + 1 : profile.missions.contractCount,
      contractGoalDeliveries: active.isContract ? nextContractGoal : profile.stats.deliveries + 2,
    },
  };
  return { next, mission: active };
}

export const LEADERBOARD_NPCS = [
  { name: 'ক্যাপ্টেন রাকিব', deliveries: 42, level: 9, ship: 'বেঙ্গল টাইটান' },
  { name: 'ক্যাপ্টেন মাহিদ', deliveries: 31, level: 7, ship: 'মেঘনা কুইন' },
  { name: 'ক্যাপ্টেন সাফিন', deliveries: 24, level: 6, ship: 'পদ্মা স্টার' },
  { name: 'ক্যাপ্টেন নাহিদ', deliveries: 15, level: 4, ship: 'Tamim is Live' },
  { name: 'ক্যাপ্টেন জিসান', deliveries: 7, level: 2, ship: 'বাংলাদেশ-১' },
];

const STORAGE_KEY = 'bd_river_ship_sim_profile_v1';

export function xpNeededForLevel(level: number): number {
  return 100 + (level - 1) * 60;
}

export function getDefaultProfile(): PlayerProfile {
  return {
    playerName: 'Player_7865',
    phoneNumber: '',
    customShipName: '',
    companyName: 'বেঙ্গল শিপিং লাইন',
    level: 1,
    xp: 0,
    xpToNext: 100,
    taka: 2500,
    coins: 500,
    diamonds: 0,
    shipScaleLevel: 1,
    enginePowerLevel: 1,
    charSpeedLevel: 1,
    hullArmorLevel: 1,
    fuelCapLevel: 1,
    cargoBonusLevel: 1,
    selectedShipId: 'bd_1',
    unlockedShips: ['bd_1', 'tamim_live'],
    customShipColors: {},
    selectedCharId: 'captain_bd',
    unlockedChars: ['captain_bd', 'chief_tamim'],
    selectedMapIdx: 0,
    lastDailyClaimMs: 0,
    claimedAchievements: [],
    missions: {
      activeIdx: 0,
      completedIds: [],
      contractCount: 0,
      contractGoalDeliveries: 2,
      berthsCount: 0,
      nightDeliveries: 0,
    },
    stats: {
      deliveries: 0,
      loads: 0,
      distanceMeters: 0,
      portsVisited: [],
    },
    socialRewards: {
      facebookClaimed: false,
      youtubeClaimed: false,
    },
    settings: {
      soundEnabled: true,
      dayMode: 0,
      seaLevel: 1,
      engineTuneBonus: false,
      graphicsQuality: 'ultra90',
      fpsTarget: 90,
      msaaEnabled: true,
      cameraSens: 1.0,
      fppSens: 1.0,
      msaaSens: 1.0,
    },
  };
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const def = getDefaultProfile();
    const fin = (v: unknown, fallback: number, min = 0) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, v) : fallback;

    const unlockedShips = Array.from(
      new Set([
        ...def.unlockedShips,
        ...(Array.isArray(parsed.unlockedShips) ? parsed.unlockedShips.filter((id) => typeof id === 'string') : []),
      ])
    );
    const unlockedChars = Array.from(
      new Set([
        ...def.unlockedChars,
        ...(Array.isArray(parsed.unlockedChars) ? parsed.unlockedChars.filter((id) => typeof id === 'string') : []),
      ])
    );

    const safeLevel = Math.floor(fin(parsed.level, def.level, 1));
    const safeShipId =
      typeof parsed.selectedShipId === 'string' &&
      SHIP_CATALOG.some((s) => s.id === parsed.selectedShipId) &&
      unlockedShips.includes(parsed.selectedShipId)
        ? parsed.selectedShipId
        : def.selectedShipId;
    const safeCharId =
      typeof parsed.selectedCharId === 'string' &&
      CHARACTER_CATALOG.some((c) => c.id === parsed.selectedCharId) &&
      unlockedChars.includes(parsed.selectedCharId)
        ? parsed.selectedCharId
        : def.selectedCharId;
    const rawMapIdx = Math.floor(fin(parsed.selectedMapIdx, def.selectedMapIdx, 0));
    const safeMapIdx = Math.max(0, Math.min(LOBBY_MAPS.length - 1, rawMapIdx));

    const rawMissions = parsed.missions && typeof parsed.missions === 'object' ? parsed.missions : {};
    const rawStats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {};

    return {
      ...def,
      ...parsed,
      playerName: typeof parsed.playerName === 'string' && parsed.playerName.trim() ? parsed.playerName : def.playerName,
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : def.phoneNumber,
      customShipName: typeof parsed.customShipName === 'string' ? parsed.customShipName : def.customShipName,
      companyName: typeof parsed.companyName === 'string' && parsed.companyName.trim() ? parsed.companyName : def.companyName,
      level: safeLevel,
      xp: fin(parsed.xp, def.xp, 0),
      xpToNext: xpNeededForLevel(safeLevel),
      taka: fin(parsed.taka, def.taka, 0),
      coins: fin(parsed.coins, def.coins, 0),
      diamonds: fin(parsed.diamonds, def.diamonds, 0),
      selectedShipId: safeShipId,
      selectedCharId: safeCharId,
      selectedMapIdx: safeMapIdx,
      lastDailyClaimMs: fin(parsed.lastDailyClaimMs, 0, 0),
      shipScaleLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.shipScaleLevel, 1, 1)))),
      enginePowerLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.enginePowerLevel, 1, 1)))),
      charSpeedLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.charSpeedLevel, 1, 1)))),
      hullArmorLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.hullArmorLevel, 1, 1)))),
      fuelCapLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.fuelCapLevel, 1, 1)))),
      cargoBonusLevel: Math.max(1, Math.min(5, Math.floor(fin(parsed.cargoBonusLevel, 1, 1)))),
      missions: {
        ...def.missions,
        ...rawMissions,
        activeIdx: Math.floor(fin((rawMissions as PlayerProfile['missions']).activeIdx, 0, 0)),
        completedIds: Array.isArray((rawMissions as PlayerProfile['missions']).completedIds)
          ? (rawMissions as PlayerProfile['missions']).completedIds
          : [],
      },
      stats: {
        ...def.stats,
        ...rawStats,
        deliveries: Math.floor(fin((rawStats as PlayerProfile['stats']).deliveries, 0, 0)),
        loads: Math.floor(fin((rawStats as PlayerProfile['stats']).loads, 0, 0)),
        distanceMeters: fin((rawStats as PlayerProfile['stats']).distanceMeters, 0, 0),
        portsVisited: Array.isArray((rawStats as PlayerProfile['stats']).portsVisited)
          ? (rawStats as PlayerProfile['stats']).portsVisited
          : [],
      },
      socialRewards: { ...def.socialRewards, ...(parsed.socialRewards || {}) },
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        graphicsQuality:
          parsed.settings?.graphicsQuality === 'hd' || parsed.settings?.graphicsQuality === 'ultra90'
            ? parsed.settings.graphicsQuality
            : 'ultra90',
        msaaEnabled: parsed.settings?.msaaEnabled !== undefined ? parsed.settings.msaaEnabled : true,
      },
      unlockedShips,
      customShipColors:
        parsed.customShipColors && typeof parsed.customShipColors === 'object' ? parsed.customShipColors : {},
      unlockedChars,
      claimedAchievements: Array.isArray(parsed.claimedAchievements) ? parsed.claimedAchievements : [],
    };
  } catch {
    return getDefaultProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyXpAndRewards(
  profile: PlayerProfile,
  takaDelta: number,
  coinsDelta: number,
  diamondsDelta: number,
  xpDelta: number
): PlayerProfile {
  let xp = profile.xp + xpDelta;
  let level = profile.level;
  let xpToNext = xpNeededForLevel(level);
  while (xp >= xpToNext) {
    xp -= xpToNext;
    level += 1;
    xpToNext = xpNeededForLevel(level);
  }
  return {
    ...profile,
    level,
    xp,
    xpToNext,
    taka: Math.max(0, profile.taka + takaDelta),
    coins: Math.max(0, profile.coins + coinsDelta),
    diamonds: Math.max(0, profile.diamonds + diamondsDelta),
  };
}

export function canClaimDailyReward(profile: PlayerProfile, now = Date.now()): boolean {
  return now - profile.lastDailyClaimMs >= 24 * 60 * 60 * 1000;
}

export function getAchievementProgress(ach: AchievementDef, profile: PlayerProfile): number {
  if (ach.metric === 'deliveries') return profile.stats.deliveries;
  if (ach.metric === 'loads') return profile.stats.loads;
  if (ach.metric === 'distanceKm') return Math.floor(profile.stats.distanceMeters / 1000);
  if (ach.metric === 'portsVisited') return profile.stats.portsVisited.length;
  return 0;
}
