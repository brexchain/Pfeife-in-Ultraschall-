import { WhistleMelody } from './types';

export const WHISTLE_PRESETS: WhistleMelody[] = [
  {
    id: 'come',
    name: 'Hierher kommen',
    command: 'Komm her!',
    description: 'Eine Reihe von verlockenden Hochtonimpulsen für den sofortigen Rückruf des Hundes.',
    frequencyPresetLabel: '16,5 kHz ⇄ 18,5 kHz Impulse',
    steps: [
      { frequency: 16500, duration: 0.2 },
      { frequency: 16500, duration: 0.1, isRest: true },
      { frequency: 16500, duration: 0.2 },
      { frequency: 16500, duration: 0.1, isRest: true },
      { frequency: 18500, duration: 0.5 }
    ],
    icon: 'Radio',
    emoji: '🐕',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-emerald-600',
    activeBgColor: 'active:bg-emerald-50 hover:bg-slate-50'
  },
  {
    id: 'sit',
    name: 'Sitz machen',
    command: 'Sitz!',
    description: 'Ein kurzer, scharfer Aufmerksamkeitserreger gefolgt von einem längeren, beruhigenden Ton.',
    frequencyPresetLabel: '17 kHz ➔ 15 kHz Tonstoß',
    steps: [
      { frequency: 17000, duration: 0.25 },
      { frequency: 17000, duration: 0.1, isRest: true },
      { frequency: 15000, duration: 0.65 }
    ],
    icon: 'CornerRightDown',
    emoji: '🪑',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-emerald-600',
    activeBgColor: 'active:bg-emerald-50 hover:bg-slate-50'
  },
  {
    id: 'freeze',
    name: 'Bleiben',
    command: 'Bleib / Stopp!',
    description: 'Ein langanhaltender, stabiler Hochfrequenzton, um Bewegungen sofort einzufrieren.',
    frequencyPresetLabel: '20 kHz Dauerton',
    steps: [
      { frequency: 20000, duration: 1.2 }
    ],
    icon: 'ShieldAlert',
    emoji: '🛑',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-emerald-600',
    activeBgColor: 'active:bg-emerald-50 hover:bg-slate-50'
  },
  {
    id: 'fetch',
    name: 'Hol den Ball',
    command: 'Apportieren / Bring!',
    description: 'Ein schnell ansteigender, motivierender Frequenzlauf, der eine Wurfbewegung simuliert.',
    frequencyPresetLabel: '14 kHz ➔ 21 kHz Aufwärtssweep',
    steps: [
      { frequency: 14000, slideEndFrequency: 21000, duration: 0.7 },
      { frequency: 14000, duration: 0.15, isRest: true },
      { frequency: 14000, slideEndFrequency: 21000, duration: 0.7 }
    ],
    icon: 'RotateCcw',
    emoji: '🎾',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-indigo-600',
    activeBgColor: 'active:bg-indigo-50 hover:bg-slate-50'
  },
  {
    id: 'roll',
    name: 'Rolle',
    command: 'Rolle machen!',
    description: 'Sich abwechselnde, wellenförmige Frequenzen, um eine Drehbewegung akustisch zu untermalen.',
    frequencyPresetLabel: '18 kHz ~ 19,5 kHz Tremolo',
    steps: [
      { frequency: 18000, slideEndFrequency: 19500, duration: 0.2 },
      { frequency: 19500, slideEndFrequency: 17000, duration: 0.2 },
      { frequency: 17000, slideEndFrequency: 19500, duration: 0.2 },
      { frequency: 19500, slideEndFrequency: 18000, duration: 0.2 }
    ],
    icon: 'Compass',
    emoji: '🌀',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-indigo-600',
    activeBgColor: 'active:bg-indigo-50 hover:bg-slate-50'
  },
  {
    id: 'quiet',
    name: 'Ruhig sein',
    command: 'Ruhig / Aus!',
    description: 'Ein doppelter Gegen-Sweep, um die Aufmerksamkeit zu fesseln und andauerndes Bellen zu unterbrechen.',
    frequencyPresetLabel: '22 kHz ➔ 18 kHz Weitwelle',
    steps: [
      { frequency: 22000, slideEndFrequency: 18000, duration: 0.5 },
      { frequency: 18000, slideEndFrequency: 22000, duration: 0.5 }
    ],
    icon: 'VolumeX',
    emoji: '🤫',
    bgColor: 'bg-white',
    borderColor: 'border-slate-200',
    textColor: 'text-purple-600',
    activeBgColor: 'active:bg-purple-50 hover:bg-slate-50'
  },
  {
    id: 'strict_stop',
    name: 'Sicherheits-Stopp',
    command: 'STRENG: STOPP!',
    description: 'Sehr schnelle 33,5-kHz-Signalstöße. Hohe Eingriffswirkung bei ernstem Fehlverhalten.',
    frequencyPresetLabel: '33,5 kHz Schneller Alarm',
    steps: [
      { frequency: 33500, duration: 0.15 },
      { frequency: 33550, duration: 0.05, isRest: true },
      { frequency: 33500, duration: 0.15 },
      { frequency: 33555, duration: 0.05, isRest: true },
      { frequency: 33500, duration: 0.4 }
    ],
    icon: 'ShieldAlert',
    emoji: '🚨',
    bgColor: 'bg-rose-50/70',
    borderColor: 'border-rose-300',
    textColor: 'text-rose-700',
    activeBgColor: 'active:bg-rose-100 hover:bg-rose-50'
  },
  {
    id: 'strict_no',
    name: 'Nein',
    command: 'STRENG: NEIN / PFUI!',
    description: 'Harter Frequenzabfall von 36 kHz nach unten. Stört Knabbern, Anspringen oder Graben nachhaltig.',
    frequencyPresetLabel: '36 kHz ➔ 32 kHz Steilabfall',
    steps: [
      { frequency: 36000, slideEndFrequency: 32000, duration: 0.8 }
    ],
    icon: 'VolumeX',
    emoji: '⚡',
    bgColor: 'bg-amber-50/50',
    borderColor: 'border-amber-300',
    textColor: 'text-amber-800',
    activeBgColor: 'active:bg-amber-100 hover:bg-amber-50'
  }
];
