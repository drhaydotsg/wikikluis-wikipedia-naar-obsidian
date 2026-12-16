import React, {useState} from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Info,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {isDesktopApp} from '../utils/vaultExport';

interface PWAInstallButtonProps {
  externalOpen?: boolean;
  onExternalClose?: () => void;
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  externalOpen = false,
  onExternalClose,
  onInstalled,
}) => {
  const {isStandalone, canNativeInstall, isIOS, isInIframe, promptInstall} =
    usePWAInstall();
  const [internalOpen, setInternalOpen] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const desktopMode = isDesktopApp();

  const isOpen = internalOpen || externalOpen;
  const closeDialog = () => {
    setInternalOpen(false);
    onExternalClose?.();
  };

  async function handleNativeInstall() {
    setIsPrompting(true);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        onInstalled?.();
        closeDialog();
      }
    } finally {
      setIsPrompting(false);
    }
  }

  if (desktopMode || (isStandalone && !externalOpen)) {
    return null;
  }

  return (
    <>
      {!isStandalone && (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          title="Installeer WikiKluis als desktop- of mobiele app (met offline-disclaimer)"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span className="hidden sm:inline">Installeer app</span>
        </button>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={closeDialog}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-wk-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="pwa-install-title"
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    WikiKluis installeren als app
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Zelfstandig venster op desktop, tablet of smartphone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                aria-label="Sluiten"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {/* Explicit Mandatory Offline Disclaimer */}
              <div
                role="note"
                className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100 space-y-2"
              >
                <div className="flex items-center gap-2 font-semibold text-xs sm:text-[13px]">
                  <WifiOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Disclaimer: wat werkt wel en niet offline?</span>
                </div>
                <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                  De geïnstalleerde app opent snel en bewaart de interface offline, maar
                  heeft een <strong>beperkte offline-modus</strong>:
                </p>
                <ul className="space-y-1.5 text-xs text-amber-900/90 dark:text-amber-200/90">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Wel offline:</strong> eerder gegenereerde kluizen lezen,
                      doorzoeken, oefenen met <em>Studiemodus</em>-flashcards, de
                      Kennisgraaf bekijken, je lokale Obsidian-dashboard analyseren en
                      bestanden als <span className="font-mono">.zip</span> of{' '}
                      <span className="font-mono">.md</span> exporteren.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Internet vereist:</strong> nieuwe Wikipedia NL-artikelen
                      genereren, <em>Vandaag op Wikipedia NL</em> ophalen en
                      AI-onderwerpsuggesties opvragen vereisen altijd een actieve
                      internetverbinding.
                    </span>
                  </li>
                </ul>
              </div>

              {isStandalone ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    WikiKluis draait al als geïnstalleerde app op dit apparaat.
                  </span>
                </div>
              ) : canNativeInstall ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Je browser ondersteunt directe app-installatie. Klik hieronder om
                    WikiKluis aan je bureaublad of startscherm toe te voegen.
                  </p>
                  <button
                    type="button"
                    disabled={isPrompting}
                    onClick={handleNativeInstall}
                    className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {isPrompting
                        ? 'Installatievenster openen...'
                        : 'Installeer WikiKluis App'}
                    </span>
                  </button>
                </div>
              ) : isIOS ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Installeren op iPhone of iPad (Safari):
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                    <li className="flex items-center gap-1.5 flex-wrap">
                      <span>Tik onderaan op het</span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 font-medium">
                        <Share className="w-3 h-3" /> Deel-icoon
                      </span>
                      <span>in Safari.</span>
                    </li>
                    <li>
                      Kies <strong>Zet op beginscherm</strong> en tik op{' '}
                      <strong>Voeg toe</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Installeren via je browser (Chrome / Edge / Android):
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    {isInIframe
                      ? 'Open WikiKluis eerst in een eigen tabblad. Klik daarna rechts in de adresbalk op het installatie-icoon of kies in het browsermenu voor "WikiKluis installeren".'
                      : 'Klik rechts in de adresbalk op het installatie-icoon (monitor met pijl) of open het browsermenu (⋮) en kies "WikiKluis installeren" / "Toevoegen aan startscherm".'}
                  </p>
                  {isInIframe && (
                    <a
                      href={
                        typeof window !== 'undefined' ? window.location.href : '#'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline"
                    >
                      <span>Open in eigen tabblad</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <details className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs">
                <summary className="font-semibold text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                  Een los Windows .exe-installatiebestand maken (Electron)
                </summary>
                <div className="mt-2.5 space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
                  <p>
                    Het project bevat een kant-en-klare Electron-buildconfiguratie en
                    GitHub Actions workflow om een echt{' '}
                    <span className="font-mono">WikiKluis-Setup.exe</span> en{' '}
                    <span className="font-mono">WikiKluis-Portable.exe</span> te
                    compileren.
                  </p>
                  <p>
                    Zet de code op GitHub en start onder{' '}
                    <strong>Actions → Bouw Windows .exe (WikiKluis)</strong> de build,
                    of draai op Windows{' '}
                    <span className="font-mono">cd electron && npm install && npm run build:win</span>.
                  </p>
                </div>
              </details>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#14171f] flex justify-end">
              <button
                type="button"
                onClick={closeDialog}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                Sluiten
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
