import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="অ্যাপ হিসেবে ফোনে/পিসিতে ইনস্টল করুন"
        className="lobby-gold-btn h-8 sm:h-9 px-2 rounded-lg flex items-center gap-1 text-slate-950 font-black cursor-pointer active:scale-95 transition-transform shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="text-[8.5px] sm:text-[9.5px] whitespace-nowrap">ইনস্টল</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="আইফোন/আইপ্যাডে অ্যাপ ইনস্টল"
          className="lobby-blue-btn h-8 sm:h-9 px-2 rounded-lg flex items-center gap-1 text-white font-black cursor-pointer active:scale-95 transition-transform shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0 text-amber-300" />
          <span className="text-[8.5px] sm:text-[9.5px] whitespace-nowrap">অ্যাপ</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 pointer-events-auto">
            <div className="lobby-blue-panel w-full max-w-sm rounded-2xl p-5 shadow-2xl text-white">
              <div className="flex items-center gap-3 mb-3">
                <img
                  src="/pwa-192x192.png"
                  alt="River Ship Simulator HD"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl border border-amber-300/70"
                />
                <div>
                  <h3 className="text-sm font-black text-amber-300">অ্যাপ ইনস্টল করুন</h3>
                  <p className="text-[11px] text-cyan-200/80">River Ship Simulator HD</p>
                </div>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                ১. Safari-র নিচে <strong>Share</strong> বাটনে ট্যাপ করুন।<br />
                ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full py-2 rounded-xl lobby-gold-btn text-slate-950 text-xs font-black cursor-pointer"
              >
                ঠিক আছে
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
