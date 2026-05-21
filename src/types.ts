export interface ToneStep {
  frequency: number;          // Base frequency in Hz or starting frequency for sweep
  duration: number;           // Duration of this specific tone/step in seconds
  slideEndFrequency?: number; // If set, frequency will sweep/slide from 'frequency' to 'slideEndFrequency'
  isRest?: boolean;           // If true, this step is silent
  type?: OscillatorType;      // Default to 'sine' as it is pure and least likely to damage speakers or sound harsh
  volume?: number;            // Relative volume override (0.0 to 1.0)
}

export interface WhistleMelody {
  id: string;
  name: string;
  command: string;           // "Sit", "Come Here", etc.
  description: string;
  frequencyPresetLabel: string;
  steps: ToneStep[];
  icon: string;              // Lucide icon name
  bgColor: string;           // Tailwind bg color
  borderColor: string;       // Tailwind border color
  textColor: string;          // Tailwind text color
  activeBgColor: string;     // Tailwind active bg level
  emoji: string;             // Large friendly emoji for elder access
}

export type PlaybackDuration = '3s' | '5s' | 'indefinite';

export interface SoundState {
  isPlaying: boolean;
  currentMelodyId: string | null;
  activeFrequency: number;
  timeLeft: number | null; // Null for indefinite
  isTestMode: boolean;     // Audible range mode (shifts high pitches down for human ears to test)
}
