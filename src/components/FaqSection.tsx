import React, {useState} from 'react';
import {ChevronRight} from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Hoe zet ik de kluis op mijn telefoon, iPad of in Safari?',
    answer:
      'Klik op Download bundel (.zip) en pak het bestand uit in de map waar jouw Obsidian-kluis staat (bijvoorbeeld in iCloud Drive, Bestanden of Syncthing). Daarna verschijnen alle mappen en notities direct in de mobiele Obsidian-app.',
  },
  {
    question: 'Blijven mijn onderwerpen en gekoppelde map privé?',
    answer:
      'Ja. De wachtrij, instellingen en gegenereerde pagina’s worden alleen in jouw eigen browser bewaard. Andere bezoekers zien altijd een lege eigen sessie en hebben nooit toegang tot jouw bestanden of computer.',
  },
  {
    question: 'Kan ik later nieuwe onderwerpen toevoegen zonder dubbele notities?',
    answer:
      'Ja. Zodra je jouw Obsidian-map opnieuw koppelt, scant de app eerst welke .md-bestanden al aanwezig zijn. Bestaande artikelen worden dan standaard overgeslagen en nieuwe pagina’s linken automatisch naar wat je al had.',
  },
  {
    question: 'Waarom worden er geen afbeeldingen meegenomen?',
    answer:
      'Door uitsluitend schone platte Markdown-tekst op te slaan blijven hele kennisbanken meestal onder enkele honderden KB. Dat maakt Obsidian merkbaar sneller bij zoeken, synchroniseren en het openen van de graafweergave.',
  },
];

export const FaqSection: React.FC = () => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="bg-white dark:bg-[#181b23] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8"
    >
      <div className="max-w-2xl">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Veelgestelde vragen
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Antwoorden over opslag, privacy en het gebruik in Obsidian op desktop en mobiel.
        </p>
      </div>

      <div className="mt-5 divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={item.question} className="py-3.5">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full flex items-center justify-between gap-4 text-left text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors cursor-pointer"
              >
                <span>{item.question}</span>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    isOpen
                      ? 'rotate-90 text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-400'
                  }`}
                />
              </button>
              {isOpen && (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl animate-wk-fade-up">
                  {item.answer}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
