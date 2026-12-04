import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Mail,
  Phone,
  Save,
  Search,
  ShieldAlert,
  Ship,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminAdjustUserBalance,
  DEFAULT_PAYMENT_CONFIG,
  processCoinRequest,
  savePaymentConfig,
  subscribeAllCoinRequests,
  subscribeAllUsers,
  subscribePaymentConfig,
  type AdminPlayerSummary,
  type CoinPurchaseRequestDoc,
  type PaymentConfigDoc,
} from '../firebase';
import { SHIP_CATALOG } from '../game/progression';

interface AdminPanelModalProps {
  adminEmail: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

function formatDateTimeBn(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('bn-BD', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({ adminEmail, onClose, onToast }) => {
  const [activeTab, setActiveTab] = useState<'payments' | 'users'>('payments');
  const [requests, setRequests] = useState<CoinPurchaseRequestDoc[]>([]);
  const [users, setUsers] = useState<AdminPlayerSummary[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [configForm, setConfigForm] = useState<PaymentConfigDoc>(DEFAULT_PAYMENT_CONFIG);
  const [savingCfg, setSavingCfg] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsubReqs = subscribeAllCoinRequests(setRequests);
    const unsubCfg = subscribePaymentConfig(setConfigForm);
    const unsubUsers = subscribeAllUsers(setUsers);
    return () => {
      unsubReqs();
      unsubCfg();
      unsubUsers();
    };
  }, []);

  const filteredRequests = requests.filter((r) => (filter === 'all' ? true : r.status === filter));
  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const qLower = userSearch.trim().toLowerCase();
  const filteredUsers = !qLower
    ? users
    : users.filter(
        (u) =>
          u.displayName.toLowerCase().includes(qLower) ||
          u.email.toLowerCase().includes(qLower) ||
          u.phoneNumber.toLowerCase().includes(qLower) ||
          u.uid.toLowerCase().includes(qLower) ||
          u.customShipName.toLowerCase().includes(qLower)
      );

  const totalDeliveries = users.reduce((sum, u) => sum + u.deliveries, 0);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (configForm.bkashNumber.trim().length < 6 || configForm.nagadNumber.trim().length < 6) {
      onToast?.('বিকাশ এবং নগদ নাম্বার কমপক্ষে ৬ সংখ্যার দিন।');
      return;
    }
    setSavingCfg(true);
    try {
      await savePaymentConfig(configForm);
      onToast?.('বিকাশ ও নগদ নাম্বার সংরক্ষণ হয়েছে!');
    } catch {
      onToast?.('নাম্বার সেভ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleDecision = async (req: CoinPurchaseRequestDoc, decision: 'approved' | 'rejected') => {
    setBusyReqId(req.id);
    try {
      await processCoinRequest(req, decision, adminEmail, notesById[req.id]);
      onToast?.(
        decision === 'approved'
          ? `${req.playerName}-এর অ্যাকাউন্টে +${req.coins.toLocaleString()} কয়েন জমা হয়েছে!`
          : `রিকোয়েস্টটি রিজেক্ট করা হয়েছে।`
      );
    } catch {
      onToast?.('অপারেশন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusyReqId(null);
    }
  };

  const handleQuickGiftCoins = async (player: AdminPlayerSummary, coinsDelta: number) => {
    setBusyUid(player.uid);
    try {
      await adminAdjustUserBalance(player.uid, { coinsDelta });
      onToast?.(`${player.displayName}-কে +${coinsDelta} কয়েন পাঠানো হয়েছে!`);
    } catch {
      onToast?.('কয়েন পাঠানো যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-2.5 sm:p-5">
      <div className="w-full max-w-4xl max-h-[93vh] flex flex-col rounded-2xl border-2 border-rose-400/60 bg-[#081222] text-white shadow-[0_24px_80px_rgba(0,0,0,0.96)] overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-700 bg-gradient-to-r from-[#230e1c] via-[#131d33] to-[#0e2038] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-black text-amber-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              অ্যাডমিন কন্ট্রোল প্যানেল
            </h2>
            <p className="text-[11px] text-slate-300 font-semibold">
              অ্যাডমিন: <span className="text-cyan-300">{adminEmail}</span> • মোট ইউজার: {users.length} জন • অপেক্ষমাণ পেমেন্ট: {pendingCount}টি
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Section Switcher */}
        <div className="grid grid-cols-2 gap-2 px-3.5 sm:px-5 pt-3 bg-[#091527] border-b border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 border cursor-pointer transition ${
              activeTab === 'payments'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow'
                : 'bg-[#0e1c33] text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <Coins className="w-4 h-4" />
            পেমেন্ট যাচাই ও নাম্বার ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 border cursor-pointer transition ${
              activeTab === 'users'
                ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow'
                : 'bg-[#0e1c33] text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <Users className="w-4 h-4" />
            সকল ইউজার ও ডিটেইলস ({users.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {activeTab === 'payments' ? (
            <>
              {/* Merchant Payment Numbers Editor */}
              <form
                onSubmit={handleSaveConfig}
                className="rounded-xl border border-amber-400/40 bg-[#0e1c33] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-amber-300 uppercase tracking-wider">
                    বিকাশ ও নগদ রিসিভিং নাম্বার সেটিংস
                  </h3>
                  <button
                    type="submit"
                    disabled={savingCfg}
                    className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingCfg ? 'সেভ হচ্ছে...' : 'নাম্বার সেভ করুন'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-pink-300 mb-1">বিকাশ (bKash) নাম্বার</label>
                    <input
                      type="text"
                      maxLength={24}
                      value={configForm.bkashNumber}
                      onChange={(e) => setConfigForm((prev) => ({ ...prev, bkashNumber: e.target.value }))}
                      placeholder="01931269336"
                      className="w-full px-3 py-2 rounded-lg bg-[#081222] border border-slate-600 focus:border-pink-400 outline-none text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-orange-300 mb-1">নগদ (Nagad) নাম্বার</label>
                    <input
                      type="text"
                      maxLength={24}
                      value={configForm.nagadNumber}
                      onChange={(e) => setConfigForm((prev) => ({ ...prev, nagadNumber: e.target.value }))}
                      placeholder="01931269336"
                      className="w-full px-3 py-2 rounded-lg bg-[#081222] border border-slate-600 focus:border-orange-400 outline-none text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-cyan-200 mb-1">ইউজার নির্দেশনা (বাংলায়)</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={configForm.instructionsBn}
                    onChange={(e) => setConfigForm((prev) => ({ ...prev, instructionsBn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#081222] border border-slate-600 focus:border-cyan-400 outline-none text-xs"
                  />
                </div>
              </form>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['pending', `অপেক্ষমাণ (${pendingCount})`],
                    ['approved', 'অনুমোদিত'],
                    ['rejected', 'বাতিল'],
                    ['all', `সবগুলো (${requests.length})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black border cursor-pointer ${
                      filter === k
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-[#0e1c33] text-slate-300 border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Requests List */}
              {filteredRequests.length === 0 ? (
                <div className="rounded-xl border border-slate-700 bg-[#0d1b31] p-8 text-center text-xs text-slate-400">
                  এই ক্যাটাগরিতে কোনো পেমেন্ট রিকোয়েস্ট নেই।
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-slate-700/90 bg-[#0e1b30] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                              req.method === 'bkash' ? 'bg-[#E2136E] text-white' : 'bg-[#F7941D] text-slate-950'
                            }`}
                          >
                            {req.method === 'bkash' ? 'bKash' : 'Nagad'}
                          </span>
                          <span className="text-sm font-black text-white">{req.playerName}</span>
                          <span className="text-[11px] text-cyan-300 truncate">{req.userEmail}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="font-black text-amber-300 flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" /> +{req.coins.toLocaleString()} কয়েন
                          </span>
                          <span className="font-black text-emerald-300">৳ {req.amountTaka} টাকা</span>
                          <span className="text-slate-300">
                            প্রেরক: <span className="font-mono text-white">{req.senderNumber}</span>
                          </span>
                          <span className="text-slate-300">
                            TrxID: <span className="font-mono font-black text-amber-300">{req.trxId}</span>
                          </span>
                        </div>

                        {req.status === 'pending' ? (
                          <input
                            type="text"
                            maxLength={200}
                            value={notesById[req.id] || ''}
                            onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                            placeholder="ঐচ্ছিক অ্যাডমিন নোট লিখুন..."
                            className="mt-1 w-full sm:w-80 px-2.5 py-1.5 rounded-lg bg-[#071121] border border-slate-700 text-xs text-white"
                          />
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            {req.adminNote ? `নোট: ${req.adminNote}` : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {req.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyReqId === req.id}
                              onClick={() => handleDecision(req, 'approved')}
                              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-4 h-4" />
                              অ্যাপ্রুভ
                            </button>
                            <button
                              type="button"
                              disabled={busyReqId === req.id}
                              onClick={() => handleDecision(req, 'rejected')}
                              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                              রিজেক্ট
                            </button>
                          </>
                        ) : (
                          <span
                            className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 ${
                              req.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                            }`}
                          >
                            {req.status === 'approved' ? (
                              <>
                                <CheckCircle2 className="w-4 h-4" /> অনুমোদিত
                              </>
                            ) : (
                              <>
                                <XCircle className="w-4 h-4" /> বাতিল
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {/* Live Summary Stats */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-cyan-400/35 bg-[#0e1c33] p-3">
                  <div className="text-[10px] font-bold text-cyan-200">মোট অ্যাকাউন্ট</div>
                  <div className="text-lg font-black text-white tabular-nums">{users.length} জন</div>
                </div>
                <div className="rounded-xl border border-amber-400/35 bg-[#0e1c33] p-3">
                  <div className="text-[10px] font-bold text-amber-200">মোট কয়েন সঞ্চয়</div>
                  <div className="text-lg font-black text-amber-300 tabular-nums">
                    {users.reduce((s, u) => s + u.coins, 0).toLocaleString()} 🪙
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-400/35 bg-[#0e1c33] p-3">
                  <div className="text-[10px] font-bold text-emerald-200">মোট কার্গো ডেলিভারি</div>
                  <div className="text-lg font-black text-emerald-300 tabular-nums">{totalDeliveries}টি</div>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="নাম, জিমেইল, ফোন নাম্বার, জাহাজ বা UID দিয়ে খুঁজুন..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0e1b30] border border-slate-600 focus:border-cyan-400 outline-none text-xs text-white"
                />
              </div>

              {/* Full User Details List */}
              {filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-slate-700 bg-[#0d1b31] p-8 text-center text-xs text-slate-400">
                  কোনো ইউজার পাওয়া যায়নি।
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredUsers.map((u) => {
                    const shipPreset = SHIP_CATALOG.find((s) => s.id === u.selectedShipId);
                    const shipDisplay = u.customShipName || shipPreset?.nameBn || u.selectedShipId;
                    return (
                      <div
                        key={u.uid}
                        className="rounded-xl border border-slate-700/90 bg-[#0e1b30] p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black text-white">{u.displayName}</span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-black">
                                Lv.{u.level}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold uppercase">
                                {u.provider}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                              <span className="flex items-center gap-1 text-cyan-200">
                                <Mail className="w-3 h-3 shrink-0" />
                                {u.email || '—'}
                              </span>
                              <span className="flex items-center gap-1 text-slate-300">
                                <Phone className="w-3 h-3 shrink-0" />
                                {u.phoneNumber || 'ফোন দেওয়া হয়নি'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono truncate">UID: {u.uid}</div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() => handleQuickGiftCoins(u, 100)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              +১০০ 🪙
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() => handleQuickGiftCoins(u, 500)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              +৫০০ 🪙
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1.5 border-t border-slate-700/60 text-[11px]">
                          <div>
                            <span className="text-slate-400">ব্যালেন্স:</span>{' '}
                            <span className="font-black text-amber-300">🪙{u.coins.toLocaleString()}</span> ·{' '}
                            <span className="font-black text-emerald-300">৳{u.taka.toLocaleString()}</span> ·{' '}
                            <span className="font-black text-cyan-300">💎{u.diamonds}</span>
                          </div>
                          <div className="flex items-center gap-1 truncate">
                            <Ship className="w-3 h-3 text-cyan-300 shrink-0" />
                            <span className="text-white font-bold truncate">{shipDisplay}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">অবদান:</span>{' '}
                            <span className="text-white font-bold">
                              {u.deliveries} ডেলিভারি · {u.distanceKm} কি.মি.
                            </span>
                          </div>
                          <div className="text-right text-slate-400">
                            সক্রিয়: {formatDateTimeBn(u.updatedAtMs || u.createdAtMs)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
