import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'login';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { lang } = useAuth();
  const { isInstallable, isInstalled, isIOS, isMobile, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const canShowGuide = isIOS || (isMobile && !isInstallable);
  if (!isInstallable && !canShowGuide) {
    return null;
  }

  const label = isInstallable
    ? lang === 'bn'
      ? 'অ্যাপ ইনস্টল'
      : 'Install App'
    : lang === 'bn'
    ? 'মোবাইলে ইনস্টল'
    : 'Install on Phone';

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-amber-300/15 hover:bg-amber-300/25 border border-amber-300/35 text-xs font-semibold text-[#FDE68A] transition-colors cursor-pointer'
      : variant === 'login'
      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF0E6] hover:bg-orange-100 border border-[#F26722]/40 text-xs font-bold text-[#9A3406] transition-colors cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#F26722]/40 bg-[#FFF0E6] hover:bg-orange-100 text-xs font-bold text-[#9A3406] transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass} title={label}>
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      {showGuide && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-orange-200 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#5C1F05]">
                    {isIOS
                      ? lang === 'bn'
                        ? 'আইফোন / আইপ্যাডে ইনস্টল করুন'
                        : 'Install on iPhone / iPad'
                      : lang === 'bn'
                      ? 'মোবাইলে অ্যাপ ইনস্টল করুন'
                      : 'Install App on Phone'}
                  </h3>
                  <p className="text-[11.5px] text-slate-500">
                    {lang === 'bn' ? 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টার' : 'LB Hospital & Diagnostic Center'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 text-[#C9480B] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    ১
                  </span>
                  <span>
                    {lang === 'bn' ? (
                      <>
                        Safari ব্রাউজারের নিচে{' '}
                        <strong className="inline-flex items-center gap-0.5 text-slate-900">
                          <Share className="w-3.5 h-3.5 inline" /> Share
                        </strong>{' '}
                        বাটনে ট্যাপ করুন।
                      </>
                    ) : (
                      <>
                        Tap the{' '}
                        <strong className="inline-flex items-center gap-0.5 text-slate-900">
                          <Share className="w-3.5 h-3.5 inline" /> Share
                        </strong>{' '}
                        button in Safari.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 text-[#C9480B] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    ২
                  </span>
                  <span>
                    {lang === 'bn' ? (
                      <>
                        নিচে স্ক্রল করে <strong>Add to Home Screen</strong> (হোম স্ক্রিনে যোগ করুন) সিলেক্ট করে <strong>Add</strong> চাপুন।
                      </>
                    ) : (
                      <>
                        Scroll down, tap <strong>Add to Home Screen</strong>, and confirm <strong>Add</strong>.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 text-[#C9480B] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    ১
                  </span>
                  <span>
                    {lang === 'bn' ? (
                      <>
                        Chrome ব্রাউজারের উপরের ডানদিকে{' '}
                        <strong className="inline-flex items-center gap-0.5 text-slate-900">
                          <MoreVertical className="w-3.5 h-3.5 inline" /> মেনু
                        </strong>{' '}
                        বাটনে ট্যাপ করুন।
                      </>
                    ) : (
                      <>
                        Tap the{' '}
                        <strong className="inline-flex items-center gap-0.5 text-slate-900">
                          <MoreVertical className="w-3.5 h-3.5 inline" /> menu
                        </strong>{' '}
                        button in the top-right corner of Chrome.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-orange-100 text-[#C9480B] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    ২
                  </span>
                  <span>
                    {lang === 'bn' ? (
                      <>
                        <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> সিলেক্ট করে নিশ্চিত করুন।
                      </>
                    ) : (
                      <>
                        Select <strong>Install app</strong> or <strong>Add to Home screen</strong> and confirm.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'বুঝেছি' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
