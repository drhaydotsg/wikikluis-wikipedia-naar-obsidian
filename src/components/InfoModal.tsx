import React, {useEffect} from 'react';
import {X} from 'lucide-react';

interface InfoModalProps {
  open: boolean;
  topic: 'privacy' | 'about' | null;
  onClose: () => void;
}

export const InfoModal: React.FC<InfoModalProps> = ({open, topic, onClose}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !topic) return null;

  const isPrivacy = topic === 'privacy';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl animate-wk-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h3
            id="info-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {isPrivacy ? 'Privacy & Gegevensopslag' : 'Over WikiKluis'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {isPrivacy ? (
            <>
              <p>
                WikiKluis slaat geen persoonlijke gegevens, wachtrijen of
                Obsidian-notities op een centrale server op.
              </p>
              <p>
                Je thema-voorkeur, wachtrij en gegenereerde pagina’s worden alleen
                lokaal in jouw eigen browser bewaard zodat je werk niet verloren gaat
                bij het verversen.
              </p>
              <p>
                Als je ervoor kiest om een lokale Obsidian-map te koppelen, krijgt
                de browser uitsluitend tijdelijke toegang tot die ene gekozen map op
                jouw eigen computer.
              </p>
            </>
          ) : (
            <>
              <p>
                WikiKluis zet onderwerpen van de Nederlandstalige Wikipedia om in
                een geordende, lichtgewicht Markdown-structuur voor Obsidian —
                zonder afbeeldingen en zonder handmatig kopieerwerk.
              </p>
              <p>
                Alle artikelteksten komen rechtstreeks van{' '}
                <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                  nl.wikipedia.org
                </span>{' '}
                (CC BY-SA 4.0) en elk aangemaakt Markdown-bestand bevat een directe
                bronvermelding naar het originele Wikipedia-artikel.
              </p>
            </>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors cursor-pointer"
          >
            Begrepen
          </button>
        </div>
      </div>
    </div>
  );
};
