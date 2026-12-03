import React, { useEffect, useRef, useState } from 'react';

interface SplashLoaderProps {
  engineReady: boolean;
  onFinished: () => void;
}

const LOADING_STAGES = [
  'নদী ও বন্দর প্রস্তুত হচ্ছে...',
  'জাহাজের ইঞ্জিন ও ডেক লোড হচ্ছে...',
  'আবহাওয়া ও আবহ-দৃশ্য সেট হচ্ছে...',
  'ক্যাপ্টেন লবিতে প্রবেশ করছে...',
];

export const SplashLoader: React.FC<SplashLoaderProps> = ({ engineReady, onFinished }) => {
  const [progress, setProgress] = useState(6);
  const [fadingOut, setFadingOut] = useState(false);
  const startTimeRef = useRef<number>(performance.now());
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    const minDurationMs = 2400;
    let rafId = 0;
    let finishTimer: number | null = null;
    let finished = false;

    const tick = () => {
      if (finished) return;
      const elapsed = performance.now() - startTimeRef.current;
      const timeFrac = Math.min(1, elapsed / minDurationMs);
      const ease = 1 - Math.pow(1 - timeFrac, 2.2);
      const cap = engineReady ? 100 : 88;
      const next = Math.min(cap, Math.round(6 + ease * (cap - 6)));
      setProgress((prev) => (next > prev ? next : prev));

      if (timeFrac >= 1 && engineReady) {
        finished = true;
        setProgress(100);
        setFadingOut(true);
        finishTimer = window.setTimeout(() => {
          finishTimer = null;
          onFinishedRef.current();
        }, 440);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (finishTimer !== null) {
        window.clearTimeout(finishTimer);
      }
    };
  }, [engineReady]);

  const stageIdx =
    progress < 32 ? 0 : progress < 64 ? 1 : progress < 92 ? 2 : 3;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-[radial-gradient(ellipse_at_center,#0d3566_0%,#061a36_56%,#020b18_100%)] text-white transition-all duration-500 ${
        fadingOut ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle Broadcast / Cinema Frame Corners & Horizon Glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="splash-sun-glow absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full" />
        <div className="splash-scan-beam absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-cyan-300/12 to-transparent" />
        {/* Corner Cinema Brackets */}
        <div className="absolute top-4 left-4 w-7 h-7 border-t-2 border-l-2 border-amber-300/55 rounded-tl-md" />
        <div className="absolute top-4 right-4 w-7 h-7 border-t-2 border-r-2 border-amber-300/55 rounded-tr-md" />
        <div className="absolute bottom-4 left-4 w-7 h-7 border-b-2 border-l-2 border-amber-300/55 rounded-bl-md" />
        <div className="absolute bottom-4 right-4 w-7 h-7 border-b-2 border-r-2 border-amber-300/55 rounded-br-md" />
      </div>

      {/* Top Studio Logo & Tagline */}
      <div className="relative z-10 pt-4 sm:pt-6 flex items-center gap-2.5 text-[10px] sm:text-xs font-bold tracking-[0.22em] text-cyan-200/85 uppercase">
        <img
          src="/pwa-192x192.png"
          alt="River Ship Simulator HD Logo"
          referrerPolicy="no-referrer"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl border-2 border-amber-300/80 shadow-[0_4px_16px_rgba(0,0,0,0.6)] object-cover"
        />
        <span>বাংলাদেশ নৌ-পরিবহন সিমুলেশন</span>
      </div>

      {/* Center Cinema Stage: Rotating Helm Crest + Sailing Cargo Ship on Layered Waves */}
      <div className="relative z-10 flex flex-col items-center justify-center px-4 w-full max-w-xl">
        <div className="relative w-64 h-40 sm:w-80 sm:h-48 flex items-center justify-center">
          {/* Slowly Rotating Golden Captain Helm Behind Ship */}
          <svg
            viewBox="0 0 120 120"
            className="splash-helm-spin absolute w-36 h-36 sm:w-44 sm:h-44 opacity-25 pointer-events-none"
            aria-hidden="true"
          >
            <circle cx="60" cy="60" r="36" fill="none" stroke="#ffd166" strokeWidth="4" />
            <circle cx="60" cy="60" r="14" fill="none" stroke="#5ce1ff" strokeWidth="2.5" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <g key={deg} transform={`rotate(${deg} 60 60)`}>
                <line x1="60" y1="10" x2="60" y2="46" stroke="#ffd166" strokeWidth="3.5" strokeLinecap="round" />
                <circle cx="60" cy="7" r="3" fill="#ffd166" />
              </g>
            ))}
          </svg>

          {/* Animated River Cargo Ship Silhouette */}
          <div className="splash-ship-bob relative z-10 w-56 sm:w-68 mt-3">
            {/* Rising Funnel Steam Rings */}
            <div className="absolute left-[26%] top-1 pointer-events-none">
              <span className="splash-smoke-1 block w-2.5 h-2.5 rounded-full bg-slate-200/75" />
              <span className="splash-smoke-2 block w-3 h-3 rounded-full bg-cyan-100/55" />
            </div>

            <svg viewBox="0 0 320 135" className="w-full h-auto drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]">
              <defs>
                <linearGradient id="splashHull" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#0f3670" />
                  <stop offset="100%" stopColor="#1d5cb8" />
                </linearGradient>
                <linearGradient id="splashGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fff4a8" />
                  <stop offset="100%" stopColor="#f59f00" />
                </linearGradient>
              </defs>

              {/* Bridge Superstructure & Wheelhouse */}
              <rect x="44" y="48" width="52" height="32" rx="3" fill="#f1f5f9" />
              <rect x="52" y="32" width="38" height="18" rx="2.5" fill="#ffffff" />
              <rect x="56" y="36" width="30" height="7" rx="1.5" fill="#38bdf8" />
              {/* Illuminated cabin windows */}
              <rect x="50" y="54" width="8" height="6" rx="1" fill="#ffd166" />
              <rect x="64" y="54" width="8" height="6" rx="1" fill="#ffd166" />
              <rect x="78" y="54" width="8" height="6" rx="1" fill="#ffd166" />

              {/* Funnel & Radar Mast */}
              <path d="M68 18 L80 18 L83 32 L65 32 Z" fill="#0d4a8a" />
              <rect x="67" y="21" width="14" height="3.5" fill="#ffd166" />
              <line x1="60" y1="14" x2="60" y2="32" stroke="#cbd5e1" strokeWidth="2.5" />
              <rect x="52" y="13" width="16" height="2.5" rx="1" fill="#5ce1ff" />

              {/* Foremast & Bangladesh Flag */}
              <line x1="258" y1="36" x2="258" y2="74" stroke="#e2e8f0" strokeWidth="2.2" />
              <rect x="259" y="38" width="22" height="13" rx="1" fill="#006a4e" />
              <circle cx="269" cy="44.5" r="4" fill="#f42a41" />

              {/* Colorful Stacked Cargo Containers */}
              <rect x="112" y="64" width="34" height="14" rx="1.5" fill="#e63946" stroke="#0f172a" strokeWidth="0.8" />
              <rect x="148" y="64" width="34" height="14" rx="1.5" fill="#1d70b8" stroke="#0f172a" strokeWidth="0.8" />
              <rect x="184" y="64" width="34" height="14" rx="1.5" fill="#f59e0b" stroke="#0f172a" strokeWidth="0.8" />
              <rect x="128" y="50" width="34" height="14" rx="1.5" fill="#10b981" stroke="#0f172a" strokeWidth="0.8" />
              <rect x="164" y="50" width="34" height="14" rx="1.5" fill="#06b6d4" stroke="#0f172a" strokeWidth="0.8" />

              {/* Main Cargo Ship Hull & Red Boot-Topping */}
              <path d="M26 78 L286 78 L270 105 L34 105 Z" fill="url(#splashHull)" />
              <path d="M30 94 L277 94 L270 105 L34 105 Z" fill="#d42b24" />
              <rect x="28" y="80" width="254" height="3" fill="#f8fafc" />
              <text x="218" y="90" fill="#ffd166" fontSize="8.5" fontWeight="bold">
                বাংলাদেশ-১
              </text>
            </svg>
          </div>

          {/* Animated Scrolling River Waves */}
          <div className="pointer-events-none absolute inset-x-4 bottom-3 h-9 overflow-hidden rounded-full [mask-image:linear-gradient(90deg,transparent,black_18%,black_82%,transparent)]">
            <svg viewBox="0 0 400 40" className="splash-wave-front w-[200%] h-full opacity-85" preserveAspectRatio="none">
              <path
                d="M0 20 Q 25 8 50 20 T 100 20 T 150 20 T 200 20 T 250 20 T 300 20 T 350 20 T 400 20 L 400 40 L 0 40 Z"
                fill="rgba(56, 189, 248, 0.35)"
              />
              <path
                d="M0 26 Q 25 16 50 26 T 100 26 T 150 26 T 200 26 T 250 26 T 300 26 T 350 26 T 400 26"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="2.5"
              />
            </svg>
          </div>
        </div>

        {/* Title Emblem */}
        <div className="splash-title-reveal text-center mt-2">
          <h1 className="text-2xl sm:text-4xl font-black tracking-wide lobby-title-gold">
            নদী জাহাজ সিমুলেটর
          </h1>
          <p className="text-[10px] sm:text-xs font-extrabold tracking-[0.26em] text-cyan-200/90 mt-1 uppercase">
            RIVER SHIP SIMULATOR HD
          </p>
        </div>
      </div>

      {/* Bottom Progress Dock */}
      <div className="relative z-10 pb-7 sm:pb-9 w-full max-w-sm px-6">
        <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-cyan-100/90 mb-1.5">
          <span className="truncate pr-2">{LOADING_STAGES[stageIdx]}</span>
          <span className="tabular-nums text-amber-300 font-black shrink-0">{progress}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-950/90 border border-cyan-400/45 overflow-hidden p-0.5 shadow-inner">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};
