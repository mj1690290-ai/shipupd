import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDefaultProfile, type PlayerProfile, xpNeededForLevel } from './game/progression';

const firebaseConfig = {
  apiKey: 'AIzaSyAl62lpgxvKtzRNo0WTEgcg_r3cmSpMvhk',
  authDomain: 'shipinggame-6c875.firebaseapp.com',
  projectId: 'shipinggame-6c875',
  storageBucket: 'shipinggame-6c875.firebasestorage.app',
  messagingSenderId: '1006778165028',
  appId: '1:1006778165028:web:1a5957e7a818580cca75b1',
  measurementId: 'G-YTQ543PM84',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export let analytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  void isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {});
}

setPersistence(auth, browserLocalPersistence).catch(() => {});

export const ADMIN_UID = 'hj544HQvryO9gzoOgpnsA3T49O93';
export const ADMIN_EMAIL = 'coctamim588@gmail.com';
export const ADMIN_EMAILS = ['coctamim588@gmail.com', 'coctamim5588@gmail.com'];

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function logFirestoreListenerError(error: unknown, operationType: OperationType, path: string | null): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`Firestore listener warning [${operationType} ${path ?? ''}]:`, message);
}

export interface PaymentConfigDoc {
  bkashNumber: string;
  nagadNumber: string;
  bkashType: string;
  nagadType: string;
  instructionsBn: string;
  configured?: boolean;
}

export const DEFAULT_PAYMENT_CONFIG: PaymentConfigDoc = {
  bkashNumber: '01931269336',
  nagadNumber: '01931269336',
  bkashType: 'Personal (Send Money)',
  nagadType: 'Personal (Send Money)',
  instructionsBn:
    'উপরের নাম্বারে Send Money করে আপনার সেন্ডার নাম্বার ও Transaction ID (TrxID) নিচে জমা দিন। অ্যাডমিন যাচাই করে কয়েন যোগ করবেন।',
  configured: true,
};

export interface CoinPurchaseRequestDoc {
  id: string;
  uid: string;
  userEmail: string;
  playerName: string;
  packageId: string;
  packageLabel: string;
  coins: number;
  amountTaka: number;
  method: 'bkash' | 'nagad';
  senderNumber: string;
  recipientNumber: string;
  trxId: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
}

function trimStr(v: unknown, max: number, fallback = ''): string {
  const s = typeof v === 'string' ? v.trim() : '';
  return (s.length > 0 ? s : fallback.trim()).slice(0, max);
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

export function isVerifiedAdminUser(user: User | null): boolean {
  if (!user) return false;
  if (user.uid === ADMIN_UID) return true;
  if (!user.email) return false;
  return ADMIN_EMAILS.includes(user.email.toLowerCase()) && user.emailVerified;
}

let pendingRegistrationName = '';
const inFlightEnsureUser = new Map<string, Promise<void>>();

export async function loginWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email: string, password: string, captainName: string): Promise<User> {
  const cleanName = trimStr(captainName, 60, 'Captain') || 'Captain';
  pendingRegistrationName = cleanName;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    await ensureUserDocument(cred.user, cleanName);
    return cred.user;
  } finally {
    pendingRegistrationName = '';
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

function buildSanitizedProfileMaps(p: PlayerProfile) {
  const unlockedShips = Array.from(new Set(p.unlockedShips.filter((s) => typeof s === 'string' && s.length > 0))).slice(0, 20);
  if (unlockedShips.length === 0) unlockedShips.push('bd_1');

  const unlockedChars = Array.from(new Set(p.unlockedChars.filter((s) => typeof s === 'string' && s.length > 0))).slice(0, 20);
  if (unlockedChars.length === 0) unlockedChars.push('captain_bd');

  const claimedAchievements = Array.from(
    new Set((p.claimedAchievements || []).filter((s) => typeof s === 'string' && s.length > 0))
  ).slice(0, 30);

  const customShipColors: Record<string, Record<string, number>> = {};
  Object.entries(p.customShipColors || {})
    .slice(0, 16)
    .forEach(([k, val]) => {
      if (val && typeof val === 'object') {
        const cleanColorObj: Record<string, number> = {};
        Object.entries(val).forEach(([ck, cv]) => {
          if (typeof cv === 'number' && Number.isFinite(cv)) cleanColorObj[ck.slice(0, 20)] = cv;
        });
        customShipColors[k.slice(0, 32)] = cleanColorObj;
      }
    });

  return {
    unlockedShips,
    unlockedChars,
    claimedAchievements,
    customShipColors,
    missions: {
      activeIdx: clampInt(p.missions?.activeIdx, 0, 50, 0),
      completedIds: (p.missions?.completedIds || []).filter((s) => typeof s === 'string').slice(0, 40),
      contractCount: clampInt(p.missions?.contractCount, 0, 10000, 0),
      contractGoalDeliveries: clampInt(p.missions?.contractGoalDeliveries, 0, 100000, 2),
      berthsCount: clampInt(p.missions?.berthsCount, 0, 100000, 0),
      nightDeliveries: clampInt(p.missions?.nightDeliveries, 0, 100000, 0),
    },
    stats: {
      deliveries: clampInt(p.stats?.deliveries, 0, 1000000, 0),
      loads: clampInt(p.stats?.loads, 0, 1000000, 0),
      distanceMeters: clampNum(p.stats?.distanceMeters, 0, 1000000000, 0),
      portsVisited: Array.from(new Set((p.stats?.portsVisited || []).filter((n) => typeof n === 'number'))).slice(0, 12),
    },
    socialRewards: {
      facebookClaimed: Boolean(p.socialRewards?.facebookClaimed),
      youtubeClaimed: Boolean(p.socialRewards?.youtubeClaimed),
    },
    settings: {
      soundEnabled: Boolean(p.settings?.soundEnabled ?? true),
      dayMode: clampInt(p.settings?.dayMode, 0, 2, 0),
      seaLevel: clampNum(p.settings?.seaLevel, 0.2, 2.5, 1),
      engineTuneBonus: Boolean(p.settings?.engineTuneBonus),
      graphicsQuality: p.settings?.graphicsQuality || 'ultra90',
      fpsTarget: p.settings?.fpsTarget === 60 ? 60 : 90,
      msaaEnabled: Boolean(p.settings?.msaaEnabled ?? true),
      cameraSens: clampNum(p.settings?.cameraSens, 0.2, 3.0, 1.0),
      fppSens: clampNum(p.settings?.fppSens, 0.2, 3.0, 1.0),
      msaaSens: clampNum(p.settings?.msaaSens, 0.2, 3.0, 1.0),
    },
  };
}

export async function ensureAdminRegistry(user: User): Promise<boolean> {
  if (!isVerifiedAdminUser(user)) {
    const adminRef = doc(db, 'admins', user.uid);
    try {
      const snap = await getDoc(adminRef);
      return snap.exists() && snap.data()?.role === 'admin';
    } catch {
      return false;
    }
  }

  const adminRef = doc(db, 'admins', user.uid);
  try {
    const snap = await getDoc(adminRef);
    if (!snap.exists()) {
      await setDoc(adminRef, {
        uid: user.uid,
        email: trimStr(user.email, 140, ADMIN_EMAIL),
        role: 'admin',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }
  return true;
}

export async function ensureUserDocument(user: User, preferredDisplayName?: string): Promise<void> {
  const existingTask = inFlightEnsureUser.get(user.uid);
  if (existingTask) {
    await existingTask;
    return;
  }

  const task = (async () => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const def = getDefaultProfile();
        const rawName =
          trimStr(preferredDisplayName, 60) ||
          trimStr(pendingRegistrationName, 60) ||
          trimStr(user.displayName, 60) ||
          trimStr(user.email?.split('@')[0], 60) ||
          def.playerName;
        const providerId = user.providerData?.some((p) => p.providerId === 'google.com') ? 'google' : 'email';
        const maps = buildSanitizedProfileMaps(def);

        await setDoc(userRef, {
          uid: user.uid,
          displayName: rawName.slice(0, 60) || 'Captain',
          email: trimStr(user.email, 140, `${user.uid}@player.local`),
          photoURL: trimStr(user.photoURL, 500, ''),
          provider: providerId,
          role: 'player',
          phoneNumber: '',
          customShipName: '',
          companyName: trimStr(def.companyName, 40, 'বেঙ্গল শিপিং লাইন'),
          level: 1,
          xp: 0,
          xpToNext: 100,
          taka: clampNum(def.taka, 0, 2500, 2500),
          coins: clampNum(def.coins, 0, 500, 500),
          diamonds: 0,
          shipScaleLevel: 1,
          enginePowerLevel: 1,
          charSpeedLevel: 1,
          hullArmorLevel: 1,
          fuelCapLevel: 1,
          cargoBonusLevel: 1,
          selectedShipId: trimStr(def.selectedShipId, 40, 'bd_1'),
          unlockedShips: maps.unlockedShips,
          customShipColors: maps.customShipColors,
          selectedCharId: trimStr(def.selectedCharId, 40, 'captain_bd'),
          unlockedChars: maps.unlockedChars,
          selectedMapIdx: clampInt(def.selectedMapIdx, 0, 20, 0),
          lastDailyClaimMs: 0,
          claimedAchievements: [],
          missions: maps.missions,
          stats: maps.stats,
          socialRewards: maps.socialRewards,
          settings: maps.settings,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
  })();

  inFlightEnsureUser.set(user.uid, task);
  try {
    await task;
  } finally {
    inFlightEnsureUser.delete(user.uid);
  }
}

export function mapFirestoreDocToProfile(data: Record<string, unknown>, baseFallback: PlayerProfile): { profile: PlayerProfile; role: string } {
  const def = getDefaultProfile();
  const safeLevel = clampInt(data.level, 1, 500, baseFallback.level || def.level);
  const merged: PlayerProfile = {
    ...baseFallback,
    playerName: trimStr(data.displayName, 60, baseFallback.playerName || def.playerName),
    phoneNumber: trimStr(data.phoneNumber, 24, baseFallback.phoneNumber || ''),
    customShipName: trimStr(data.customShipName, 32, baseFallback.customShipName || ''),
    companyName: trimStr(data.companyName, 40, baseFallback.companyName || def.companyName),
    level: safeLevel,
    xp: clampNum(data.xp, 0, 1000000, baseFallback.xp || 0),
    xpToNext: xpNeededForLevel(safeLevel),
    taka: clampNum(data.taka, 0, 100000000, baseFallback.taka || 0),
    coins: clampNum(data.coins, 0, 10000000, baseFallback.coins || 0),
    diamonds: clampNum(data.diamonds, 0, 1000000, baseFallback.diamonds || 0),
    shipScaleLevel: clampInt(data.shipScaleLevel, 1, 5, 1),
    enginePowerLevel: clampInt(data.enginePowerLevel, 1, 5, 1),
    charSpeedLevel: clampInt(data.charSpeedLevel, 1, 5, 1),
    hullArmorLevel: clampInt(data.hullArmorLevel, 1, 5, 1),
    fuelCapLevel: clampInt(data.fuelCapLevel, 1, 5, 1),
    cargoBonusLevel: clampInt(data.cargoBonusLevel, 1, 5, 1),
    selectedShipId: trimStr(data.selectedShipId, 40, def.selectedShipId),
    unlockedShips: Array.isArray(data.unlockedShips) && data.unlockedShips.length > 0 ? (data.unlockedShips as string[]) : def.unlockedShips,
    customShipColors:
      data.customShipColors && typeof data.customShipColors === 'object'
        ? (data.customShipColors as PlayerProfile['customShipColors'])
        : {},
    selectedCharId: trimStr(data.selectedCharId, 40, def.selectedCharId),
    unlockedChars: Array.isArray(data.unlockedChars) && data.unlockedChars.length > 0 ? (data.unlockedChars as string[]) : def.unlockedChars,
    selectedMapIdx: clampInt(data.selectedMapIdx, 0, 20, 0),
    lastDailyClaimMs: clampNum(data.lastDailyClaimMs, 0, Number.MAX_SAFE_INTEGER, 0),
    claimedAchievements: Array.isArray(data.claimedAchievements) ? (data.claimedAchievements as string[]) : [],
    missions: {
      ...def.missions,
      ...((data.missions && typeof data.missions === 'object' ? data.missions : {}) as Partial<PlayerProfile['missions']>),
    },
    stats: {
      ...def.stats,
      ...((data.stats && typeof data.stats === 'object' ? data.stats : {}) as Partial<PlayerProfile['stats']>),
    },
    socialRewards: {
      ...def.socialRewards,
      ...((data.socialRewards && typeof data.socialRewards === 'object'
        ? data.socialRewards
        : {}) as Partial<PlayerProfile['socialRewards']>),
    },
    settings: (() => {
      const raw = (data.settings && typeof data.settings === 'object' ? data.settings : {}) as Partial<
        PlayerProfile['settings']
      >;
      const gq =
        raw.graphicsQuality === 'high' || raw.graphicsQuality === 'hd' || raw.graphicsQuality === 'ultra90'
          ? raw.graphicsQuality
          : def.settings.graphicsQuality;
      return {
        ...def.settings,
        soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : def.settings.soundEnabled,
        dayMode: clampInt(raw.dayMode, 0, 2, def.settings.dayMode) as 0 | 1 | 2,
        seaLevel: clampNum(raw.seaLevel, 0.2, 2.5, def.settings.seaLevel),
        engineTuneBonus: typeof raw.engineTuneBonus === 'boolean' ? raw.engineTuneBonus : def.settings.engineTuneBonus,
        graphicsQuality: gq,
        fpsTarget: raw.fpsTarget === 60 ? (60 as const) : (90 as const),
        msaaEnabled: typeof raw.msaaEnabled === 'boolean' ? raw.msaaEnabled : def.settings.msaaEnabled,
        cameraSens: clampNum(raw.cameraSens, 0.2, 3.0, def.settings.cameraSens),
        fppSens: clampNum(raw.fppSens, 0.2, 3.0, def.settings.fppSens),
        msaaSens: clampNum(raw.msaaSens, 0.2, 3.0, def.settings.msaaSens),
      };
    })(),
  };
  return { profile: merged, role: typeof data.role === 'string' ? data.role : 'player' };
}

export function subscribeUserProfile(
  uid: string,
  onData: (data: Record<string, unknown> | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
    },
    (error) => logFirestoreListenerError(error, OperationType.GET, path)
  );
}

/**
 * Syncs non-currency profile/settings/progress fields without touching server-managed `coins`
 * so external Admin coin approvals are never overwritten by concurrent client saves.
 */
export async function syncNonCurrencyProfileFields(uid: string, p: PlayerProfile): Promise<void> {
  const path = `users/${uid}`;
  const maps = buildSanitizedProfileMaps(p);
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: trimStr(p.playerName, 60, 'Captain') || 'Captain',
      phoneNumber: trimStr(p.phoneNumber, 24, ''),
      customShipName: trimStr(p.customShipName, 32, ''),
      companyName: trimStr(p.companyName, 40, 'বেঙ্গল শিপিং লাইন'),
      selectedShipId: trimStr(p.selectedShipId, 40, 'bd_1'),
      customShipColors: maps.customShipColors,
      selectedCharId: trimStr(p.selectedCharId, 40, 'captain_bd'),
      selectedMapIdx: clampInt(p.selectedMapIdx, 0, 20, 0),
      missions: maps.missions,
      stats: maps.stats,
      settings: maps.settings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Atomically applies coin/taka/diamond/xp changes and optional unlocks/upgrades on the user's Firestore doc.
 * Using a transaction guarantees negative currency checks never drop below 0 and preserves Admin coin credits.
 */
export async function applyProfileEconomyTransaction(
  uid: string,
  options: {
    takaDelta?: number;
    coinsDelta?: number;
    diamondsDelta?: number;
    nextLevel?: number;
    nextXp?: number;
    nextXpToNext?: number;
    extraFields?: Partial<{
      shipScaleLevel: number;
      enginePowerLevel: number;
      charSpeedLevel: number;
      hullArmorLevel: number;
      fuelCapLevel: number;
      cargoBonusLevel: number;
      selectedShipId: string;
      unlockedShips: string[];
      selectedCharId: string;
      unlockedChars: string[];
      lastDailyClaimMs: number;
      claimedAchievements: string[];
      missions: PlayerProfile['missions'];
      stats: PlayerProfile['stats'];
      socialRewards: PlayerProfile['socialRewards'];
      settings: PlayerProfile['settings'];
    }>;
  }
): Promise<boolean> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return false;
      const cur = snap.data();
      const curCoins = Number(cur.coins || 0);
      const curTaka = Number(cur.taka || 0);
      const curDiamonds = Number(cur.diamonds || 0);

      const nextCoins = curCoins + (options.coinsDelta || 0);
      const nextTaka = curTaka + (options.takaDelta || 0);
      const nextDiamonds = curDiamonds + (options.diamondsDelta || 0);

      if (nextCoins < 0 || nextTaka < 0 || nextDiamonds < 0) {
        return false;
      }

      const patch: Record<string, unknown> = {
        coins: nextCoins,
        taka: nextTaka,
        diamonds: nextDiamonds,
        updatedAt: serverTimestamp(),
      };
      if (typeof options.nextLevel === 'number') {
        patch.level = clampInt(options.nextLevel, 1, 500, 1);
      }
      if (typeof options.nextXp === 'number') {
        patch.xp = clampNum(options.nextXp, 0, 1000000, 0);
      }
      if (typeof options.nextXpToNext === 'number') {
        patch.xpToNext = clampNum(options.nextXpToNext, 60, 1000000, 100);
      }

      const ext = options.extraFields || {};
      if (typeof ext.shipScaleLevel === 'number') patch.shipScaleLevel = clampInt(ext.shipScaleLevel, 1, 5, 1);
      if (typeof ext.enginePowerLevel === 'number') patch.enginePowerLevel = clampInt(ext.enginePowerLevel, 1, 5, 1);
      if (typeof ext.charSpeedLevel === 'number') patch.charSpeedLevel = clampInt(ext.charSpeedLevel, 1, 5, 1);
      if (typeof ext.hullArmorLevel === 'number') patch.hullArmorLevel = clampInt(ext.hullArmorLevel, 1, 5, 1);
      if (typeof ext.fuelCapLevel === 'number') patch.fuelCapLevel = clampInt(ext.fuelCapLevel, 1, 5, 1);
      if (typeof ext.cargoBonusLevel === 'number') patch.cargoBonusLevel = clampInt(ext.cargoBonusLevel, 1, 5, 1);
      if (typeof ext.selectedShipId === 'string') patch.selectedShipId = trimStr(ext.selectedShipId, 40, 'bd_1');
      if (Array.isArray(ext.unlockedShips)) patch.unlockedShips = ext.unlockedShips.slice(0, 20);
      if (typeof ext.selectedCharId === 'string') patch.selectedCharId = trimStr(ext.selectedCharId, 40, 'captain_bd');
      if (Array.isArray(ext.unlockedChars)) patch.unlockedChars = ext.unlockedChars.slice(0, 20);
      if (typeof ext.lastDailyClaimMs === 'number') patch.lastDailyClaimMs = Math.max(0, ext.lastDailyClaimMs);
      if (Array.isArray(ext.claimedAchievements)) patch.claimedAchievements = ext.claimedAchievements.slice(0, 30);
      if (ext.missions) patch.missions = ext.missions;
      if (ext.stats) patch.stats = ext.stats;
      if (ext.socialRewards) patch.socialRewards = ext.socialRewards;
      if (ext.settings) patch.settings = ext.settings;

      tx.update(userRef, patch);
      return true;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribePaymentConfig(onConfig: (cfg: PaymentConfigDoc) => void): Unsubscribe {
  const path = 'appConfig/payment';
  return onSnapshot(
    doc(db, 'appConfig', 'payment'),
    (snap) => {
      if (!snap.exists()) {
        onConfig(DEFAULT_PAYMENT_CONFIG);
        return;
      }
      const d = snap.data();
      const rawBkash = trimStr(d.bkashNumber, 24, DEFAULT_PAYMENT_CONFIG.bkashNumber);
      const rawNagad = trimStr(d.nagadNumber, 24, DEFAULT_PAYMENT_CONFIG.nagadNumber);
      const bkashNumber =
        rawBkash === '01700000000' || rawBkash === '01800000000'
          ? DEFAULT_PAYMENT_CONFIG.bkashNumber
          : rawBkash;
      const nagadNumber =
        rawNagad === '01700000000' || rawNagad === '01800000000'
          ? DEFAULT_PAYMENT_CONFIG.nagadNumber
          : rawNagad;
      onConfig({
        bkashNumber,
        nagadNumber,
        bkashType: trimStr(d.bkashType, 40, DEFAULT_PAYMENT_CONFIG.bkashType),
        nagadType: trimStr(d.nagadType, 40, DEFAULT_PAYMENT_CONFIG.nagadType),
        instructionsBn: trimStr(d.instructionsBn, 300, DEFAULT_PAYMENT_CONFIG.instructionsBn),
        configured: true,
      });
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.GET, path);
      onConfig(DEFAULT_PAYMENT_CONFIG);
    }
  );
}

export async function savePaymentConfig(cfg: PaymentConfigDoc): Promise<void> {
  const path = 'appConfig/payment';
  try {
    await setDoc(doc(db, 'appConfig', 'payment'), {
      bkashNumber: trimStr(cfg.bkashNumber, 24, DEFAULT_PAYMENT_CONFIG.bkashNumber),
      nagadNumber: trimStr(cfg.nagadNumber, 24, DEFAULT_PAYMENT_CONFIG.nagadNumber),
      bkashType: trimStr(cfg.bkashType, 40, 'Personal (Send Money)'),
      nagadType: trimStr(cfg.nagadType, 40, 'Personal (Send Money)'),
      instructionsBn: trimStr(cfg.instructionsBn, 300, DEFAULT_PAYMENT_CONFIG.instructionsBn),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCoinRequest(input: {
  user: User;
  playerName: string;
  packageId: string;
  packageLabel: string;
  coins: number;
  amountTaka: number;
  method: 'bkash' | 'nagad';
  senderNumber: string;
  recipientNumber: string;
  trxId: string;
}): Promise<string> {
  const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `coinRequests/${reqId}`;
  const cleanTrx = trimStr(input.trxId, 40).replace(/[^a-zA-Z0-9_\-]/g, '');
  const cleanSender = trimStr(input.senderNumber, 24).replace(/[^0-9+\-]/g, '');
  if (cleanSender.length < 6 || cleanTrx.length < 4) {
    throw new Error('সঠিক প্রেরক নাম্বার ও Transaction ID দিন।');
  }
  try {
    await setDoc(doc(db, 'coinRequests', reqId), {
      id: reqId,
      uid: input.user.uid,
      userEmail: trimStr(input.user.email, 140, `${input.user.uid}@player.local`),
      playerName: trimStr(input.playerName, 60, 'Captain') || 'Captain',
      packageId: trimStr(input.packageId, 40, 'pack_500'),
      packageLabel: trimStr(input.packageLabel, 80, 'Coin Pack'),
      coins: clampInt(input.coins, 100, 50000, 500),
      amountTaka: clampNum(input.amountTaka, 10, 20000, 50),
      method: input.method,
      senderNumber: cleanSender,
      recipientNumber: trimStr(input.recipientNumber, 24, DEFAULT_PAYMENT_CONFIG.bkashNumber),
      trxId: cleanTrx,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reqId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

function mapCoinRequestSnapshot(id: string, d: Record<string, unknown>): CoinPurchaseRequestDoc {
  const ts = d.createdAt as { toMillis?: () => number } | undefined;
  return {
    id: trimStr(d.id, 128, id),
    uid: trimStr(d.uid, 128, ''),
    userEmail: trimStr(d.userEmail, 140, ''),
    playerName: trimStr(d.playerName, 60, 'Captain'),
    packageId: trimStr(d.packageId, 40, ''),
    packageLabel: trimStr(d.packageLabel, 80, ''),
    coins: Number(d.coins || 0),
    amountTaka: Number(d.amountTaka || 0),
    method: d.method === 'nagad' ? 'nagad' : 'bkash',
    senderNumber: trimStr(d.senderNumber, 24, ''),
    recipientNumber: trimStr(d.recipientNumber, 24, ''),
    trxId: trimStr(d.trxId, 40, ''),
    status: d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending',
    adminNote: typeof d.adminNote === 'string' ? d.adminNote : undefined,
    reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : undefined,
    createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
  };
}

export function subscribeUserCoinRequests(
  uid: string,
  onRows: (rows: CoinPurchaseRequestDoc[]) => void
): Unsubscribe {
  const path = 'coinRequests';
  const q = query(collection(db, 'coinRequests'), where('uid', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => mapCoinRequestSnapshot(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onRows(rows);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onRows([]);
    }
  );
}

export function subscribeAllCoinRequests(onRows: (rows: CoinPurchaseRequestDoc[]) => void): Unsubscribe {
  const path = 'coinRequests';
  const q = query(collection(db, 'coinRequests'), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapCoinRequestSnapshot(d.id, d.data() as Record<string, unknown>));
      onRows(rows);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onRows([]);
    }
  );
}

export async function processCoinRequest(
  req: CoinPurchaseRequestDoc,
  decision: 'approved' | 'rejected',
  adminEmail: string,
  adminNote?: string
): Promise<void> {
  const path = `coinRequests/${req.id}`;
  try {
    const batch = writeBatch(db);
    const reqRef = doc(db, 'coinRequests', req.id);
    const userRef = doc(db, 'users', req.uid);

    if (decision === 'approved') {
      batch.update(userRef, {
        coins: increment(req.coins),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(reqRef, {
      status: decision,
      adminNote: trimStr(adminNote, 200, decision === 'approved' ? 'অ্যাডমিন অনুমোদিত' : 'তথ্য মেলেনি'),
      reviewedBy: trimStr(adminEmail, 140, ADMIN_EMAIL),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface AdminPlayerSummary {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  provider: string;
  role: string;
  customShipName: string;
  companyName: string;
  selectedShipId: string;
  level: number;
  xp: number;
  taka: number;
  coins: number;
  diamonds: number;
  deliveries: number;
  loads: number;
  distanceKm: number;
  portsCount: number;
  unlockedShipsCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export function subscribeAllUsers(onUsers: (rows: AdminPlayerSummary[]) => void): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, 'users'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const rows: AdminPlayerSummary[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const stats = (d.stats && typeof d.stats === 'object' ? d.stats : {}) as Record<string, unknown>;
        const portsVisited = Array.isArray(stats.portsVisited) ? stats.portsVisited : [];
        const unlockedShips = Array.isArray(d.unlockedShips) ? d.unlockedShips : [];
        const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
        const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
        return {
          uid: trimStr(d.uid, 128, docSnap.id),
          displayName: trimStr(d.displayName, 60, 'Captain'),
          email: trimStr(d.email, 140, ''),
          phoneNumber: trimStr(d.phoneNumber, 24, ''),
          provider: trimStr(d.provider, 20, 'google'),
          role: trimStr(d.role, 20, 'player'),
          customShipName: trimStr(d.customShipName, 32, ''),
          companyName: trimStr(d.companyName, 40, 'বেঙ্গল শিপিং লাইন'),
          selectedShipId: trimStr(d.selectedShipId, 40, 'bd_1'),
          level: Number(d.level || 1),
          xp: Number(d.xp || 0),
          taka: Number(d.taka || 0),
          coins: Number(d.coins || 0),
          diamonds: Number(d.diamonds || 0),
          deliveries: Number(stats.deliveries || 0),
          loads: Number(stats.loads || 0),
          distanceKm: Math.round((Number(stats.distanceMeters || 0) / 1000) * 10) / 10,
          portsCount: portsVisited.length,
          unlockedShipsCount: unlockedShips.length,
          createdAtMs: createdTs && typeof createdTs.toMillis === 'function' ? createdTs.toMillis() : 0,
          updatedAtMs: updatedTs && typeof updatedTs.toMillis === 'function' ? updatedTs.toMillis() : 0,
        };
      });
      rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs);
      onUsers(rows);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onUsers([]);
    }
  );
}

export async function adminAdjustUserBalance(
  uid: string,
  delta: { coinsDelta?: number; takaDelta?: number; diamondsDelta?: number }
): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return;
      const cur = snap.data();
      const nextCoins = Math.max(0, Math.min(10000000, Number(cur.coins || 0) + (delta.coinsDelta || 0)));
      const nextTaka = Math.max(0, Math.min(100000000, Number(cur.taka || 0) + (delta.takaDelta || 0)));
      const nextDiamonds = Math.max(0, Math.min(1000000, Number(cur.diamonds || 0) + (delta.diamondsDelta || 0)));
      tx.update(userRef, {
        coins: nextCoins,
        taka: nextTaka,
        diamonds: nextDiamonds,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
