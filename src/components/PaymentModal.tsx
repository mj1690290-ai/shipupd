import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Check, CheckCircle2, Clock, Coins, Copy, Send, X, XCircle } from 'lucide-react';
import { COIN_PACKAGES, type CoinPackageDef } from '../game/progression';
import {
  createCoinRequest,
  DEFAULT_PAYMENT_CONFIG,
  subscribePaymentConfig,
  subscribeUserCoinRequests,
  type CoinPurchaseRequestDoc,
  type PaymentConfigDoc,
} from '../firebase';

interface PaymentModalProps {
  user: User;
  playerName: string;
  currentCoins: number;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const BkashLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-label="bKash">
    <rect width="64" height="64" rx="14" fill="#E2136E" />
    <path d="M16 20 L34 29 L27 42 Z" fill="#FFFFFF" />
    <path d="M34 29 L48 22 L42 36 Z" fill="#FFD1E6" />
    <path d="M27 42 L42 36 L34 49 Z" fill="#FFFFFF" opacity="0.9" />
    <path d="M30 15 L37 26 L26 24 Z" fill="#FFB3D6" />
  </svg>
);

const NagadLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-label="Nagad">
    <defs>
      <linearGradient id="nagadGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#F7941D" />
        <stop offset="100%" stopColor="#ED1C24" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="14" fill="url(#nagadGrad)" />
    <circle cx="32" cy="31" r="18" fill="none" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.92" />
    <path d="M22 39 L28 22 L36 33 L42 22 L38 40 L30 29 Z" fill="#FFFFFF" />
  </svg>
);

export const PaymentModal: React.FC<PaymentModalProps> = ({
  user,
  playerName,
  currentCoins,
  onClose,
  onToast,
}) => {
  const [selectedPkg, setSelectedPkg] = useState<CoinPackageDef | null>(null);
  const [method, setMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigDoc>(DEFAULT_PAYMENT_CONFIG);
  const [requests, setRequests] = useState<CoinPurchaseRequestDoc[]>([]);
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);

  useEffect(() => {
    const unsubCfg = subscribePaymentConfig(setPaymentConfig);
    const unsubReqs = subscribeUserCoinRequests(user.uid, setRequests);
    return () => {
      unsubCfg();
      unsubReqs();
    };
  }, [user.uid]);

  const activeNumber = method === 'bkash' ? paymentConfig.bkashNumber : paymentConfig.nagadNumber;
  const activeType = method === 'bkash' ? paymentConfig.bkashType : paymentConfig.nagadType;

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(activeNumber);
      setCopied(true);
      onToast?.(`${method === 'bkash' ? 'বিকাশ' : 'নগদ'} নাম্বার কপি হয়েছে: ${activeNumber}`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    setFormError('');

    const cleanSender = senderNumber.trim().replace(/[^0-9+\-]/g, '');
    const cleanTrx = trxId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    if (cleanSender.length < 6 || cleanSender.length > 24) {
      setFormError('সঠিক প্রেরক মোবাইল নাম্বার দিন (যেমন: 017XXXXXXXX)।');
      return;
    }
    if (cleanTrx.length < 4 || cleanTrx.length > 40) {
      setFormError('সঠিক Transaction ID (TrxID) দিন (কমপক্ষে ৪ অক্ষর)।');
      return;
    }

    setSubmitting(true);
    try {
      await createCoinRequest({
        user,
        playerName,
        packageId: selectedPkg.id,
        packageLabel: `${selectedPkg.labelBn} (${selectedPkg.coins.toLocaleString()} কয়েন)`,
        coins: selectedPkg.coins,
        amountTaka: selectedPkg.priceTaka,
        method,
        senderNumber: cleanSender,
        recipientNumber: activeNumber,
        trxId: cleanTrx,
      });
      setSenderNumber('');
      setTrxId('');
      setSubmitSuccess(true);
      onToast?.('পেমেন্ট রিকোয়েস্ট জমা হয়েছে! অ্যাডমিন অ্যাপ্রুভ করলেই কয়েন যোগ হবে।');
    } catch {
      setFormError('রিকোয়েস্ট পাঠাতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2.5 sm:p-5">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border-2 border-amber-400/55 bg-[#091526] text-white shadow-[0_24px_75px_rgba(0,0,0,0.95)] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-700/80 bg-[#0e2038] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {selectedPkg && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPkg(null);
                  setSubmitSuccess(false);
                  setFormError('');
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-amber-300" />
              </button>
            )}
            <div>
              <h2 className="text-sm sm:text-base font-black text-amber-300 flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-300" />
                {selectedPkg ? `পেমেন্ট: ${selectedPkg.labelBn}` : 'কয়েন টপ-আপ স্টোর (বিকাশ / নগদ)'}
              </h2>
              <p className="text-[11px] text-cyan-200/80 font-semibold">
                বর্তমান ব্যালেন্স: <span className="text-amber-300 font-black">{currentCoins.toLocaleString()}</span> কয়েন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/80 border border-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {!selectedPkg ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {COIN_PACKAGES.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => {
                      setSelectedPkg(pkg);
                      setSubmitSuccess(false);
                      setFormError('');
                    }}
                    className="group text-left rounded-xl border border-amber-400/35 hover:border-amber-300 bg-gradient-to-br from-[#10223d] to-[#0b172a] p-3.5 transition shadow-md hover:shadow-amber-500/10 cursor-pointer relative overflow-hidden"
                  >
                    {pkg.tagBn && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                        {pkg.tagBn}
                      </span>
                    )}
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-300/50 flex items-center justify-center shrink-0">
                        <Coins className="w-6 h-6 text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-cyan-200 truncate">{pkg.labelBn}</div>
                        <div className="text-lg font-black text-white tabular-nums">
                          {pkg.coins.toLocaleString()} <span className="text-xs text-amber-300">কয়েন</span>
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black">
                          ৳ {pkg.priceTaka} টাকা
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Recent Top-up Requests */}
              <div className="rounded-xl border border-slate-700/80 bg-[#0d1b31] p-3.5">
                <h3 className="text-xs font-black text-cyan-200 uppercase tracking-wider mb-2.5">
                  আপনার সাম্প্রতিক পেমেন্ট রিকোয়েস্ট ({requests.length})
                </h3>
                {requests.length === 0 ? (
                  <p className="text-xs text-slate-400">এখনো কোনো কয়েন কেনার রিকোয়েস্ট পাঠানো হয়নি।</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {requests.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg border border-slate-700/70 bg-[#091426] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-black text-white truncate">
                            {r.coins.toLocaleString()} কয়েন • ৳{r.amountTaka} ({r.method === 'bkash' ? 'বিকাশ' : 'নগদ'})
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            TrxID: <span className="text-amber-300 font-mono">{r.trxId}</span> • প্রেরক: {r.senderNumber}
                          </div>
                          {r.adminNote && (
                            <div className="text-[10px] text-cyan-300 mt-0.5">নোট: {r.adminNote}</div>
                          )}
                        </div>
                        <span
                          className={`shrink-0 px-2 py-1 rounded-md text-[10px] font-black flex items-center gap-1 ${
                            r.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : r.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                          }`}
                        >
                          {r.status === 'approved' ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> অনুমোদিত
                            </>
                          ) : r.status === 'rejected' ? (
                            <>
                              <XCircle className="w-3 h-3" /> বাতিল
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3" /> অপেক্ষমাণ
                            </>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Selected Package Summary */}
              <div className="rounded-xl border border-amber-400/45 bg-gradient-to-r from-[#13294b] to-[#0d1d36] p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-xs text-cyan-200 font-bold">নির্বাচিত প্যাকেজ</div>
                  <div className="text-lg font-black text-amber-300">
                    {selectedPkg.coins.toLocaleString()} কয়েন
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-300 font-semibold">মোট পরিশোধযোগ্য</div>
                  <div className="text-xl font-black text-emerald-300">৳ {selectedPkg.priceTaka}</div>
                </div>
              </div>

              {/* Payment Method Cards: bKash & Nagad */}
              <div>
                <div className="text-xs font-black text-cyan-200 mb-2">পেমেন্ট মাধ্যম নির্বাচন করুন</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMethod('bkash')}
                    className={`rounded-xl p-3 border-2 flex items-center gap-3 transition cursor-pointer ${
                      method === 'bkash'
                        ? 'border-[#E2136E] bg-[#2a0b1d] shadow-[0_0_20px_rgba(226,19,110,0.3)]'
                        : 'border-slate-700 bg-[#0d1b31] hover:border-slate-500'
                    }`}
                  >
                    <BkashLogo className="w-11 h-11 shrink-0" />
                    <div className="text-left min-w-0">
                      <div className="text-sm font-black text-white">bKash (বিকাশ)</div>
                      <div className="text-[11px] text-pink-200 font-mono font-bold truncate">
                        {paymentConfig.bkashNumber}
                      </div>
                      <div className="text-[10px] text-pink-300/85 font-semibold">Personal • Send Money</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('nagad')}
                    className={`rounded-xl p-3 border-2 flex items-center gap-3 transition cursor-pointer ${
                      method === 'nagad'
                        ? 'border-[#F7941D] bg-[#2b1409] shadow-[0_0_20px_rgba(247,148,29,0.28)]'
                        : 'border-slate-700 bg-[#0d1b31] hover:border-slate-500'
                    }`}
                  >
                    <NagadLogo className="w-11 h-11 shrink-0" />
                    <div className="text-left min-w-0">
                      <div className="text-sm font-black text-white">Nagad (নগদ)</div>
                      <div className="text-[11px] text-orange-200 font-mono font-bold truncate">
                        {paymentConfig.nagadNumber}
                      </div>
                      <div className="text-[10px] text-orange-300/85 font-semibold">Personal • Send Money</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Number Copy & Send Money Box */}
              <div
                className={`rounded-xl border-2 p-4 space-y-3 ${
                  method === 'bkash'
                    ? 'border-[#E2136E]/75 bg-gradient-to-br from-[#230b1a] to-[#160914]'
                    : 'border-[#F7941D]/75 bg-gradient-to-br from-[#261409] to-[#180d07]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    {method === 'bkash' ? (
                      <BkashLogo className="w-10 h-10 shrink-0 rounded-xl" />
                    ) : (
                      <NagadLogo className="w-10 h-10 shrink-0 rounded-xl" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                        অফিসিয়াল {method === 'bkash' ? 'বিকাশ' : 'নগদ'} নাম্বার ({activeType})
                      </div>
                      <div className="text-2xl font-black tracking-wider text-white font-mono mt-0.5 select-all">
                        {activeNumber}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyNumber}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0 shadow-md"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'কপি হয়েছে' : 'নাম্বার কপি'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-cyan-200">
                    ১. নাম্বার কপি করুন
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-amber-200">
                    ২. ৳{selectedPkg.priceTaka} Send Money করুন
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-emerald-300">
                    ৩. নিচে TrxID জমা দিন
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{paymentConfig.instructionsBn}</p>
              </div>

              {submitSuccess ? (
                <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 p-4 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <h3 className="text-sm font-black text-emerald-300">পেমেন্ট তথ্য সফলভাবে জমা হয়েছে!</h3>
                  <p className="text-xs text-slate-200">
                    অ্যাডমিন প্যানেল থেকে আপনার TrxID যাচাই করে অ্যাপ্রুভ করার সাথে সাথেই কয়েন অ্যাকাউন্টে যোগ হবে।
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPkg(null);
                      setSubmitSuccess(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    স্ট্যাটাস দেখুন
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-700 bg-[#0c1a30] p-4">
                  {formError && (
                    <div className="rounded-lg border border-rose-400/60 bg-rose-950/75 px-3 py-2 text-xs text-rose-100 font-semibold">
                      {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-cyan-200 mb-1">
                        আপনার {method === 'bkash' ? 'বিকাশ' : 'নগদ'} নাম্বার
                      </label>
                      <input
                        type="tel"
                        maxLength={24}
                        value={senderNumber}
                        onChange={(e) => setSenderNumber(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="w-full px-3 py-2.5 rounded-xl bg-[#071121] border border-slate-600 focus:border-amber-400 outline-none text-sm font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-cyan-200 mb-1">
                        Transaction ID (TrxID)
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={trxId}
                        onChange={(e) => setTrxId(e.target.value)}
                        placeholder="যেমন: 9K7X2M1Q8P"
                        className="w-full px-3 py-2.5 rounded-xl bg-[#071121] border border-slate-600 focus:border-amber-400 outline-none text-sm font-mono uppercase text-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-black text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    {submitting ? 'জমা হচ্ছে...' : `পেমেন্ট নিশ্চিত করুন (৳${selectedPkg.priceTaka})`}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
