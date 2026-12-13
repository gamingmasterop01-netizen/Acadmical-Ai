import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showPhoneGuide, setShowPhoneGuide] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowPhoneGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowPhoneGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Use RedInk Tutor on your phone"
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-zinc-800 bg-[#121216] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-red-600/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
      >
        {deferredPrompt ? (
          <Download className="h-3.5 w-3.5 text-red-400" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 text-red-400" />
        )}
        <span className="hidden sm:inline">{deferredPrompt ? 'Install App' : 'Phone App'}</span>
        <span className="sm:hidden">{deferredPrompt ? 'Install' : 'App'}</span>
      </button>

      {showPhoneGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowPhoneGuide(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#101014] p-6 pb-8 sm:pb-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-700 sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-white">
                  Install RedInk Tutor on Phone
                </h3>
                <p className="text-xs text-zinc-400">
                  Add RedInk Tutor to your home screen for full-screen mobile study.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPhoneGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-[#15151a] p-4 text-sm text-zinc-200">
                <div className="flex items-center gap-2 font-medium text-white">
                  <Share className="h-4 w-4 text-red-400" />
                  <span>iPhone / iPad (Safari)</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  1. Tap the <strong>Share</strong> icon in your Safari toolbar.
                  <br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  <br />
                  3. Tap <strong>Add</strong> to launch RedInk full-screen.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-[#15151a] p-4 text-sm text-zinc-200">
                <div className="font-medium text-white">Android (Chrome / Edge)</div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  1. Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.
                  <br />
                  2. Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
                  <br />
                  3. Open directly from your phone&apos;s home screen anytime.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPhoneGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-red-600 py-2.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-lg border border-red-700/60 bg-[#141418]/95 px-3.5 py-2 text-xs font-medium text-red-200 shadow-lg backdrop-blur-md">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-red-400" />
      <span>Offline mode — saved sessions and study plans stay available.</span>
    </div>
  );
};
