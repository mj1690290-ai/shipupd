import React, { useState } from 'react';
import { Anchor, Lock, Mail, ShieldCheck, UserPlus, LogIn, User as UserIcon } from 'lucide-react';
import { loginWithEmail, loginWithGoogle, registerWithEmail } from '../firebase';

interface PUBGLoginScreenProps {
  onSuccess?: () => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'গুগল লগইন পপ-আপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।';
  }
  if (code === 'auth/popup-blocked') {
    return 'ব্রাউজার পপ-আপ ব্লক করেছে। পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'ইমেইল/পাসওয়ার্ড লগইন সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে গুগল (Gmail) দিয়ে প্রবেশ করুন।';
  }
  if (code === 'auth/email-already-in-use') {
    return 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে। সাইন ইন করুন।';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'এই ইমেইল দিয়ে অন্য মাধ্যমে অ্যাকাউন্ট রয়েছে। গুগল অথবা সঠিক মাধ্যম দিয়ে প্রবেশ করুন।';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।';
  }
  if (code === 'auth/weak-password') {
    return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
  }
  if (code === 'auth/invalid-email') {
    return 'সঠিক ইমেইল ঠিকানা লিখুন।';
  }
  if (code === 'auth/too-many-requests') {
    return 'অতিরিক্ত চেষ্টার কারণে সাময়িকভাবে ব্লক করা হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।';
  }
  if (code === 'auth/network-request-failed') {
    return 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
  }
  return 'লগইন করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

export const PUBGLoginScreen: React.FC<PUBGLoginScreenProps> = ({ onSuccess }) => {
  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('register');
  const [captainName, setCaptainName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await loginWithGoogle();
      onSuccess?.();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password.trim()) {
      setErrorMsg('ইমেইল এবং পাসওয়ার্ড লিখুন।');
      return;
    }
    if (emailMode === 'register' && captainName.trim().length < 2) {
      setErrorMsg('আপনার ক্যাপ্টেন নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
      return;
    }
    setBusy(true);
    try {
      if (emailMode === 'register') {
        await registerWithEmail(email, password, captainName.trim());
      } else {
        await loginWithEmail(email, password);
      }
      onSuccess?.();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border-2 border-amber-400/55 bg-[#0a1628] shadow-[0_24px_70px_rgba(0,0,0,0.92)] overflow-hidden text-white">
        {/* Top PUBG-Style Tactical Maritime Header */}
        <div className="relative bg-gradient-to-r from-[#0e2444] via-[#13325e] to-[#0e2444] border-b border-amber-400/40 px-5 py-4 flex items-center gap-3.5">
          <div className="relative shrink-0">
            <img
              src="/icon.png"
              alt="River Ship Simulator HD"
              className="w-14 h-14 rounded-2xl border-2 border-amber-300 shadow-[0_6px_18px_rgba(0,0,0,0.65)] object-cover"
            />
            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[8px] font-black tracking-wider">
              HD
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
              <Anchor className="w-3.5 h-3.5" />
              CAPTAIN COMMAND LOGIN
            </div>
            <h1 className="text-xl font-black tracking-wide text-white leading-tight truncate">
              নদী জাহাজ সিমুলেটর
            </h1>
            <p className="text-[11px] text-cyan-200/85 font-semibold">
              একবার লগইন করলেই অ্যাকাউন্ট সবসময় সেভ থাকবে
            </p>
          </div>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-3 pb-0">
          <button
            type="button"
            onClick={() => {
              setAuthTab('google');
              setErrorMsg('');
            }}
            className={`py-2.5 rounded-xl text-xs font-black tracking-wide border transition cursor-pointer flex items-center justify-center gap-2 ${
              authTab === 'google'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg'
                : 'bg-[#10203a] text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            গুগল / জিমেইল
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('email');
              setErrorMsg('');
            }}
            className={`py-2.5 rounded-xl text-xs font-black tracking-wide border transition cursor-pointer flex items-center justify-center gap-2 ${
              authTab === 'email'
                ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-lg'
                : 'bg-[#10203a] text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            <Mail className="w-4 h-4" />
            ইমেইল অ্যাকাউন্ট
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-400/60 bg-rose-950/75 px-3 py-2.5 text-xs text-rose-100 leading-relaxed font-semibold">
              {errorMsg}
            </div>
          )}

          {authTab === 'google' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-cyan-400/25 bg-[#0f1f38] p-3.5 text-xs text-slate-200 leading-relaxed">
                <p className="font-bold text-amber-300 mb-1">দ্রুত এবং নিরাপদ ক্যাপ্টেন অ্যাকাউন্ট</p>
                আপনার জিমেইল দিয়ে ১-ক্লিকে প্রবেশ করুন। আপনার জাহাজ, কয়েন, ডেলিভারি রেকর্ড এবং bKash/Nagad টপ-আপ ক্লাউডে সুরক্ষিত থাকবে।
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-black text-sm shadow-[0_6px_22px_rgba(255,255,255,0.18)] flex items-center justify-center gap-3 transition active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.25 2.69 1.25 6.62l3.68 2.86C5.8 6.86 8.65 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.55-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.82-2.4 3.68l3.73 2.9c2.18-2.01 3.69-4.97 3.69-8.82z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.93 14.48A7.01 7.01 0 0 1 4.55 12c0-.86.15-1.7.38-2.48L1.25 6.62A11.97 11.97 0 0 0 0 12c0 1.94.46 3.77 1.25 5.38l3.68-2.9z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.73-2.9c-1.07.72-2.45 1.15-4.21 1.15-3.35 0-6.2-1.86-7.07-4.48l-3.68 2.9C3.25 21.31 7.31 24 12 24z"
                  />
                </svg>
                {busy ? 'গুগল সংযুক্ত হচ্ছে...' : 'গুগল (Gmail) দিয়ে লগইন করুন'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div className="flex rounded-lg bg-[#0d1a2e] p-1 border border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEmailMode('register')}
                  className={`flex-1 py-1.5 rounded-md text-xs font-black transition cursor-pointer ${
                    emailMode === 'register' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  নতুন অ্যাকাউন্ট
                </button>
                <button
                  type="button"
                  onClick={() => setEmailMode('login')}
                  className={`flex-1 py-1.5 rounded-md text-xs font-black transition cursor-pointer ${
                    emailMode === 'login' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  আগের অ্যাকাউন্ট
                </button>
              </div>

              {emailMode === 'register' && (
                <div>
                  <label className="block text-[11px] font-bold text-cyan-200 mb-1">ক্যাপ্টেনের নাম</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      maxLength={60}
                      value={captainName}
                      onChange={(e) => setCaptainName(e.target.value)}
                      placeholder="যেমন: ক্যাপ্টেন তামিম"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0e1b30] border border-slate-600 focus:border-cyan-400 outline-none text-sm text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-cyan-200 mb-1">ইমেইল / জিমেইল</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    maxLength={140}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0e1b30] border border-slate-600 focus:border-cyan-400 outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-cyan-200 mb-1">পাসওয়ার্ড</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0e1b30] border border-slate-600 focus:border-cyan-400 outline-none text-sm text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-black text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {emailMode === 'register' ? <UserPlus className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
                {busy
                  ? 'অপেক্ষা করুন...'
                  : emailMode === 'register'
                  ? 'অ্যাকাউন্ট তৈরি করে প্রবেশ করুন'
                  : 'ইমেইল দিয়ে প্রবেশ করুন'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-700/70 flex items-center justify-between text-[10px] text-slate-400 font-semibold">
            <span>সুরক্ষিত ক্যাপ্টেন অ্যাকাউন্ট</span>
            <span>লগআউট না করা পর্যন্ত সংযুক্ত থাকবে</span>
          </div>
        </div>
      </div>
    </div>
  );
};
