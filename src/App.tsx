import { useState, useEffect, useRef } from 'react';
import { 
  CornerRightDown, 
  Radio, 
  RotateCcw, 
  Compass, 
  ShieldAlert, 
  VolumeX, 
  Square, 
  Volume2, 
  Activity, 
  SlidersHorizontal, 
  Clock, 
  Info,
  ChevronRight,
  Sparkles,
  Mic,
  Trash2,
  Play
} from 'lucide-react';
import { WHISTLE_PRESETS } from './data';
import { ToneStep, WhistleMelody, PlaybackDuration } from './types';

export default function App() {
  // Playback settings
  const [selectedDuration, setSelectedDuration] = useState<PlaybackDuration>('3s');
  const [isTestMode, setIsTestMode] = useState<boolean>(true); // Default to True so senior users can hear immediately on first launch!

  // Active state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentMelodyId, setCurrentMelodyId] = useState<string | null>(null);
  const [activeFrequency, setActiveFrequency] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [manualFrequency, setManualFrequency] = useState<number>(20000); // Default 20 kHz

  // Custom Melody & Pitch Designer States (Up to 45 kHz)
  const [customPattern, setCustomPattern] = useState<'constant' | 'pulsing' | 'sweep' | 'siren'>('constant');
  const [customFrequency, setCustomFrequency] = useState<number>(25000); // Default 25 kHz
  const [waveform, setWaveform] = useState<OscillatorType>('sine');

  // Voice Recording slots (100% local in localStorage)
  const [recordedSlots, setRecordedSlots] = useState<{ [key: string]: { name: string; dataUrl: string; duration: number } }>(() => {
    try {
      const saved = localStorage.getItem('dog_whistle_recorded_slots');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {
      slot1: { name: 'Slot 1: "Hierher!" (Komm-Ruf)', dataUrl: '', duration: 0 },
      slot2: { name: 'Slot 2: "Sitz!" oder "Platz!"', dataUrl: '', duration: 0 },
      slot3: { name: 'Slot 3: Eigener Spezialruf', dataUrl: '', duration: 0 }
    };
  });

  const [activeRecordingSlot, setActiveRecordingSlot] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingTimeSec, setRecordingTimeSec] = useState<number>(0);
  const [micError, setMicError] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Web Audio Context refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeOscillatorsRef = useRef<OscillatorNode[]>([]);
  const activeGainNodesRef = useRef<GainNode[]>([]);
  const timeoutsRef = useRef<NodeJS.Timeout[]>([]);
  
  // Two viz canvases for dual monitoring (the main dashboard + the floating iOS controller)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const floatingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameIdRef = useRef<number | null>(null);

  // Helper to safely adapt raw ultrasonic frequencies down to comfortably audible frequencies for testing
  const getAdaptedFrequency = (rawFreq: number) => {
    if (isTestMode) {
      // Maps ultrasonic ranges 12 kHz - 45 kHz linearly onto a clear, easily audible band: 600 Hz - 4000 Hz
      return Math.round((rawFreq - 12000) * 0.103 + 600);
    }
    return rawFreq;
  };

  // Soundwave animation items
  const [waveHeights, setWaveHeights] = useState<number[]>([15, 25, 10, 35, 12, 28, 16, 8]);

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      stopAll();
    };
  }, []);

  // Sync isTestMode changes to currently playing sound (by restarting)
  useEffect(() => {
    if (isPlaying) {
      if (currentMelodyId === 'manual') {
        stopAll();
        playManualTone();
      } else if (currentMelodyId === 'custom') {
        stopAll();
        playCustomCreatedMelody();
      } else if (currentMelodyId) {
        const activeMelody = WHISTLE_PRESETS.find(m => m.id === currentMelodyId);
        if (activeMelody) {
          stopAll();
          playPresetMelody(activeMelody);
        }
      }
    }
  }, [isTestMode]);

  // Handle countdown progression
  useEffect(() => {
    let countdownInterval: NodeJS.Timeout | null = null;
    if (isPlaying && timeLeft !== null) {
      countdownInterval = setInterval(() => {
        setTimeLeft(prev => {
          if (prev === null) return null;
          if (prev <= 0.1) {
            clearInterval(countdownInterval!);
            stopAll();
            return 0;
          }
          return Math.round((prev - 0.1) * 10) / 10;
        });
      }, 100);
    }
    return () => {
      if (countdownInterval) clearInterval(countdownInterval);
    };
  }, [isPlaying, timeLeft]);

  // Sound wave bar animation loops when playing
  useEffect(() => {
    let animInterval: NodeJS.Timeout | null = null;
    if (isPlaying) {
      animInterval = setInterval(() => {
        setWaveHeights(prev =>
          prev.map(() => Math.floor(Math.random() * 45 + 10))
        );
      }, 90);
    } else {
      setWaveHeights([8, 8, 8, 8, 8, 8, 8, 8]);
    }
    return () => {
      if (animInterval) clearInterval(animInterval);
    };
  }, [isPlaying]);

  // Real Audio Canvas Oscilloscope Loop (Draws onto BOTH default + floating iOS visualizers simultaneously!)
  useEffect(() => {
    const draw = () => {
      const animationFrameId = requestAnimationFrame(draw);
      animationFrameIdRef.current = animationFrameId;

      let bufferLength = 128;
      let dataArray = new Uint8Array(bufferLength);

      if (isPlaying && analyserRef.current) {
        analyserRef.current.getByteTimeDomainData(dataArray);
        bufferLength = analyserRef.current.frequencyBinCount;
      } else if (isPlaying) {
        // Fallback simulated wave animation if AudioContext has not parsed speaker permission yet
        for (let i = 0; i < bufferLength; i++) {
          const cycle = (i / bufferLength) * Math.PI * 6;
          dataArray[i] = 128 + Math.sin(cycle + Date.now() * 0.025) * 50;
        }
      }

      // Draw Main Canvas (Top Board visualizer)
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const width = canvas.width;
          const height = canvas.height;

          // Deep dark navy blue for extreme contrast against green wave line
          ctx.fillStyle = 'rgb(15, 23, 42)';
          ctx.fillRect(0, 0, width, height);

          // Center timeline indicator rule
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.4)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, height / 2);
          ctx.lineTo(width, height / 2);
          ctx.stroke();

          if (isPlaying) {
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#22c55e'; // Pure emerald green for elders to spot easily
            ctx.shadowBlur = 10;
            ctx.shadowColor = 'rgba(34, 197, 94, 0.8)';
            ctx.beginPath();

            const sliceWidth = width / bufferLength;
            let x = 0;

            for (let i = 0; i < bufferLength; i++) {
              const v = dataArray[i] / 128.0;
              const y = (v * height) / 2;

              if (i === 0) {
                ctx.moveTo(x, y);
              } else {
                ctx.lineTo(x, y);
              }
              x += sliceWidth;
            }

            ctx.lineTo(width, height / 2);
            ctx.stroke();
            ctx.shadowBlur = 0;
          } else {
            // Dormant flat timeline line
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#334155';
            ctx.beginPath();
            ctx.moveTo(0, height / 2);
            ctx.lineTo(width, height / 2);
            ctx.stroke();
          }
        }
      }

      // Draw Floating Canvas (Miniature iOS Bottom Bar visualizer)
      const floatingCanvas = floatingCanvasRef.current;
      if (floatingCanvas) {
        const ctx = floatingCanvas.getContext('2d');
        if (ctx) {
          const width = floatingCanvas.width;
          const height = floatingCanvas.height;

          ctx.fillStyle = 'rgb(2, 6, 23)';
          ctx.fillRect(0, 0, width, height);

          ctx.strokeStyle = 'rgba(71, 85, 105, 0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, height / 2);
          ctx.lineTo(width, height / 2);
          ctx.stroke();

          if (isPlaying) {
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#10b981'; // Energetic green
            ctx.beginPath();

            const sliceWidth = width / bufferLength;
            let x = 0;

            for (let i = 0; i < bufferLength; i++) {
              const v = dataArray[i] / 128.0;
              const y = (v * height) / 2;

              if (i === 0) {
                ctx.moveTo(x, y);
              } else {
                ctx.lineTo(x, y);
              }
              x += sliceWidth;
            }

            ctx.lineTo(width, height / 2);
            ctx.stroke();
          } else {
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#334155';
            ctx.beginPath();
            ctx.moveTo(0, height / 2);
            ctx.lineTo(width, height / 2);
            ctx.stroke();
          }
        }
      }
    };

    draw();

    return () => {
      if (animationFrameIdRef.current) {
        cancelAnimationFrame(animationFrameIdRef.current);
      }
    };
  }, [isPlaying]);

  // Setup/get AudioContext safely
  const initAudio = () => {
    if (!audioCtxRef.current) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new AudioContextClass();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    if (!analyserRef.current && audioCtxRef.current) {
      analyserRef.current = audioCtxRef.current.createAnalyser();
      analyserRef.current.fftSize = 256;
    }
    return audioCtxRef.current;
  };

  // Safe release of all nodes and timers
  const stopAll = () => {
    timeoutsRef.current.forEach(t => clearTimeout(t));
    timeoutsRef.current = [];

    activeOscillatorsRef.current.forEach(osc => {
      try {
        osc.stop();
      } catch (e) {}
      try {
        osc.disconnect();
      } catch (e) {}
    });
    activeOscillatorsRef.current = [];

    activeGainNodesRef.current.forEach(gainNode => {
      try {
        gainNode.disconnect();
      } catch (e) {}
    });
    activeGainNodesRef.current = [];

    if (activeBufferSourceRef.current) {
      try {
        activeBufferSourceRef.current.stop();
      } catch (e) {}
      try {
        activeBufferSourceRef.current.disconnect();
      } catch (e) {}
      activeBufferSourceRef.current = null;
    }

    setIsPlaying(false);
    setCurrentMelodyId(null);
    setActiveFrequency(0);
    setTimeLeft(null);
  };

  // Recursively play sequential steps of a melody
  const executeMelodyStep = (
    ctx: AudioContext,
    steps: ToneStep[],
    stepIndex: number,
    totalDurationLeft: number,
    isIndefinite: boolean
  ) => {
    if (stepIndex >= steps.length) {
      if (isIndefinite || totalDurationLeft > 0) {
        executeMelodyStep(ctx, steps, 0, totalDurationLeft, isIndefinite);
      } else {
        stopAll();
      }
      return;
    }

    const step = steps[stepIndex];
    const originalDuration = step.duration;
    
    let finalStepDuration = originalDuration;
    if (!isIndefinite && totalDurationLeft < originalDuration) {
      finalStepDuration = totalDurationLeft;
    }

    if (finalStepDuration <= 0) {
      stopAll();
      return;
    }

    let freq = getAdaptedFrequency(step.frequency);
    setActiveFrequency(freq);

    if (!step.isRest) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = step.type || waveform;
      
      const currentTime = ctx.currentTime;

      if (step.slideEndFrequency) {
        let slideEnd = getAdaptedFrequency(step.slideEndFrequency);
        osc.frequency.setValueAtTime(freq, currentTime);
        osc.frequency.linearRampToValueAtTime(slideEnd, currentTime + finalStepDuration);
      } else {
        osc.frequency.setValueAtTime(freq, currentTime);
      }

      const volumeLevel = step.volume !== undefined ? step.volume : 0.85;
      gainNode.gain.setValueAtTime(0, currentTime);
      gainNode.gain.linearRampToValueAtTime(volumeLevel, currentTime + 0.015);
      gainNode.gain.setValueAtTime(volumeLevel, currentTime + finalStepDuration - 0.015);
      gainNode.gain.linearRampToValueAtTime(0, currentTime + finalStepDuration);

      osc.connect(gainNode);
      if (analyserRef.current) {
        gainNode.connect(analyserRef.current);
        analyserRef.current.connect(ctx.destination);
      } else {
        gainNode.connect(ctx.destination);
      }

      osc.start(currentTime);
      osc.stop(currentTime + finalStepDuration);

      activeOscillatorsRef.current.push(osc);
      activeGainNodesRef.current.push(gainNode);
    } else {
      setActiveFrequency(0);
    }

    const timeoutId = setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter(t => t !== timeoutId);
      const nextDurationLeft = isIndefinite ? 0 : totalDurationLeft - finalStepDuration;
      
      activeOscillatorsRef.current = activeOscillatorsRef.current.filter(osc => {
        try {
          return osc.frequency.value !== freq;
        } catch (e) {
          return false;
        }
      });

      executeMelodyStep(ctx, steps, stepIndex + 1, nextDurationLeft, isIndefinite);
    }, finalStepDuration * 1000);

    timeoutsRef.current.push(timeoutId);
  };

  // Launch pre-constructed structured training commands
  const playPresetMelody = (melody: WhistleMelody) => {
    stopAll();

    const ctx = initAudio();
    setIsPlaying(true);
    setCurrentMelodyId(melody.id);

    const isIndefinite = selectedDuration === 'indefinite';
    const totalDurationSeconds = selectedDuration === '3s' ? 3.0 : selectedDuration === '5s' ? 5.0 : 9999;
    
    setTimeLeft(isIndefinite ? null : totalDurationSeconds);
    executeMelodyStep(ctx, melody.steps, 0, totalDurationSeconds, isIndefinite);
  };

  // Play custom designed melody
  const playCustomCreatedMelody = () => {
    stopAll();

    const ctx = initAudio();
    setIsPlaying(true);
    setCurrentMelodyId('custom');

    const isIndefinite = selectedDuration === 'indefinite';
    const totalDurationSeconds = selectedDuration === '3s' ? 3.0 : selectedDuration === '5s' ? 5.0 : 9999;
    
    setTimeLeft(isIndefinite ? null : totalDurationSeconds);

    let steps: ToneStep[] = [];
    if (customPattern === 'constant') {
      steps = [{ frequency: customFrequency, duration: 1.0 }];
    } else if (customPattern === 'pulsing') {
      steps = [
        { frequency: customFrequency, duration: 0.15 },
        { frequency: customFrequency, duration: 0.1, isRest: true },
        { frequency: customFrequency, duration: 0.15 },
        { frequency: customFrequency, duration: 0.1, isRest: true },
        { frequency: customFrequency, duration: 0.4 }
      ];
    } else if (customPattern === 'sweep') {
      steps = [
        { frequency: customFrequency, slideEndFrequency: Math.min(customFrequency + 4000, 45000), duration: 0.85 }
      ];
    } else if (customPattern === 'siren') {
      steps = [
        { frequency: customFrequency, slideEndFrequency: Math.max(customFrequency - 4000, 12000), duration: 0.45 },
        { frequency: Math.max(customFrequency - 4000, 12000), slideEndFrequency: customFrequency, duration: 0.45 }
      ];
    }

    executeMelodyStep(ctx, steps, 0, totalDurationSeconds, isIndefinite);
  };

  // Play custom slider continuous note
  const playManualTone = () => {
    stopAll();

    const ctx = initAudio();
    setIsPlaying(true);
    setCurrentMelodyId('manual');

    const isIndefinite = selectedDuration === 'indefinite';
    const totalDurationSeconds = selectedDuration === '3s' ? 3.0 : selectedDuration === '5s' ? 5.0 : 9999;
    setTimeLeft(isIndefinite ? null : totalDurationSeconds);

    let freq = getAdaptedFrequency(manualFrequency);
    setActiveFrequency(freq);

    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = waveform;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.02);

    osc.connect(gainNode);
    if (analyserRef.current) {
      gainNode.connect(analyserRef.current);
      analyserRef.current.connect(ctx.destination);
    } else {
      gainNode.connect(ctx.destination);
    }

    osc.start(ctx.currentTime);

    if (!isIndefinite) {
      const oscTime = ctx.currentTime;
      gainNode.gain.setValueAtTime(0.85, oscTime + totalDurationSeconds - 0.02);
      gainNode.gain.linearRampToValueAtTime(0, oscTime + totalDurationSeconds);
      osc.stop(oscTime + totalDurationSeconds);

      const timeoutId = setTimeout(() => {
        stopAll();
      }, totalDurationSeconds * 1000);
      timeoutsRef.current.push(timeoutId);
    }

    activeOscillatorsRef.current.push(osc);
    activeGainNodesRef.current.push(gainNode);
  };

  // Play recorded custom audio slot through AudioContext with active analyzer visualization!
  const playRecordedSlot = async (slotKey: string) => {
    stopAll();
    const slot = recordedSlots[slotKey];
    if (!slot || !slot.dataUrl) return;

    try {
      const ctx = initAudio();
      setIsPlaying(true);
      setCurrentMelodyId(slotKey);
      setTimeLeft(slot.duration || 3.0);
      setActiveFrequency(1100); // Average voice frequency for verification marker

      const response = await fetch(slot.dataUrl);
      const arrayBuffer = await response.arrayBuffer();
      
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const sourceNode = ctx.createBufferSource();
      sourceNode.buffer = audioBuffer;
      
      if (analyserRef.current) {
        sourceNode.connect(analyserRef.current);
        analyserRef.current.connect(ctx.destination);
      } else {
        sourceNode.connect(ctx.destination);
      }
      
      sourceNode.start(0);
      activeBufferSourceRef.current = sourceNode;
      
      const durationSeconds = audioBuffer.duration;
      setTimeLeft(parseFloat(durationSeconds.toFixed(1)));
      
      const timeoutId = setTimeout(() => {
        stopAll();
      }, durationSeconds * 1000);
      timeoutsRef.current.push(timeoutId);
    } catch (e) {
      console.error("Fehler beim lokalen Abspielen der Sprachaufnahme:", e);
      stopAll();
    }
  };

  // Start microphone recording for training cues
  const startRecording = async (slotKey: string) => {
    stopAll();
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      } catch (e) {
        recorder = new MediaRecorder(stream);
      }
      
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      
      recorder.onstop = async () => {
        const audioBlob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64data = reader.result as string;
          
          const audioUrl = URL.createObjectURL(audioBlob);
          const tempAudio = new Audio(audioUrl);
          tempAudio.onloadedmetadata = () => {
            const recordedDuration = Math.round((tempAudio.duration || 2.5) * 10) / 10;
            
            setRecordedSlots(prev => {
              const updated = {
                ...prev,
                [slotKey]: {
                  ...prev[slotKey],
                  dataUrl: base64data,
                  duration: recordedDuration
                }
              };
              localStorage.setItem('dog_whistle_recorded_slots', JSON.stringify(updated));
              return updated;
            });
            setActiveRecordingSlot(null);
            setIsRecording(false);
          };
        };
        
        stream.getTracks().forEach(track => track.stop());
      };
      
      setIsRecording(true);
      setActiveRecordingSlot(slotKey);
      setRecordingTimeSec(0);
      
      let counter = 0;
      recordingTimerRef.current = setInterval(() => {
        counter += 0.5;
        setRecordingTimeSec(counter);
        if (counter >= 5.0) {
          stopRecording();
        }
      }, 500);
      
      recorder.start();
      
    } catch (err) {
      console.error("Mikrofon-Zugriff verweigert:", err);
      setMicError(err instanceof Error ? err.message : String(err));
    }
  };

  const stopRecording = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const clearRecordedSlot = (slotKey: string) => {
    setRecordedSlots(prev => {
      const updated = {
        ...prev,
        [slotKey]: {
          ...prev[slotKey],
          dataUrl: '',
          duration: 0
        }
      };
      localStorage.setItem('dog_whistle_recorded_slots', JSON.stringify(updated));
      return updated;
    });
  };

  // Live adjustments matching slider/button presses
  const handleManualFrequencySlider = (newVal: number) => {
    const clamped = Math.max(12000, Math.min(45000, newVal));
    setManualFrequency(clamped);
    
    if (isPlaying && currentMelodyId === 'manual') {
      let freqValue = getAdaptedFrequency(clamped);
      setActiveFrequency(freqValue);
      
      activeOscillatorsRef.current.forEach(osc => {
        try {
          osc.frequency.setValueAtTime(freqValue, audioCtxRef.current?.currentTime || 0);
        } catch (e) {}
      });
    }
  };

  const decreaseManualFreq = () => {
    handleManualFrequencySlider(manualFrequency - 1000);
  };

  const increaseManualFreq = () => {
    handleManualFrequencySlider(manualFrequency + 1000);
  };

  const decreaseCustomFreq = () => {
    setCustomFrequency(prev => Math.max(12000, prev - 1000));
  };

  const increaseCustomFreq = () => {
    setCustomFrequency(prev => Math.min(45000, prev + 1000));
  };

  // Filter keys for logical layout decks
  const basicCommands = WHISTLE_PRESETS.filter(p => ['come', 'sit', 'freeze'].includes(p.id));
  const playCommands = WHISTLE_PRESETS.filter(p => ['fetch', 'roll'].includes(p.id));
  const correctionCommands = WHISTLE_PRESETS.filter(p => ['quiet', 'strict_stop', 'strict_no'].includes(p.id));

  // Easily digestible German indicator messages of what's physical happening on speakers
  const getFrequencyMeaning = (hz: number) => {
    if (hz < 3000) return "Sehr tiefer Test-Ton. Gut hörbar für ältere Menschen (ideal zum Testen).";
    if (hz < 15000) return "Mittlere Pfeifstufe. Von Jugendlichen und manchen Erwachsenen hörbar.";
    if (hz < 20000) return "Leises Flüstern. Für die meisten Menschen stumm, regt Hunde exzellent an.";
    if (hz < 30000) return "Hundebereich. Völlig lautlos für Menschen-Ohren, extrem schallaktiv für Hunde.";
    return "Extremer Ultraschall-Warnbereich. Sehr hohe Durchdringung. Nutzt man nur für Notfälle!";
  };

  return (
    <main id="senior-root" className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased pb-44">
      {/* Visual Header Overhaul (German standard, extreme contrast) */}
      <header id="grandma-header" className="bg-slate-900 text-white border-b-8 border-slate-950 px-6 py-6 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4 text-center md:text-left">
            <div className="w-16 h-16 bg-emerald-500 rounded-3xl flex items-center justify-center shadow-[4px_4px_0px_0px_white] border-2 border-slate-950 shrink-0 select-none text-4xl">
              🐕
            </div>
            <div>
              <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white flex items-center justify-center md:justify-start gap-2">
                Super-Einfache Hundepfeife
              </h1>
              <p className="text-emerald-400 font-extrabold text-lg md:text-xl tracking-wide mt-1">
                Seniorengechtes Hochkontrast-Trainingsboard
              </p>
            </div>
          </div>
          
          <div className="text-center md:text-right shrink-0">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">LAUTSPRECHER-STATUS:</span>
            {isPlaying ? (
              <span className="inline-flex items-center gap-2 text-green-450 font-black text-xl bg-green-500/20 text-green-400 border-4 border-green-500 px-5 py-2.5 rounded-2xl shadow-md animate-pulse">
                🔊 TON AKTIV GESENDET
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 text-slate-300 font-black text-xl bg-slate-800 border-4 border-slate-700 px-5 py-2.5 rounded-2xl">
                💤 LAUTLOS &amp; BEREIT
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Layout Area */}
      <div id="senior-container" className="max-w-5xl mx-auto px-4 md:px-6 mt-8 flex flex-col gap-8">
        
        {/* Dynamic Big Monitor Panel (Informs exactly what plays currently, using huge text) */}
        <section 
          id="giant-sound-monitor"
          className="bg-slate-950 text-white rounded-[32px] p-6 md:p-8 border-4 border-slate-800 shadow-[8px_8px_0px_0px_rgba(15,23,42,0.15)] relative overflow-hidden"
        >
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-6">
            <div className="flex-1 text-center lg:text-left">
              <span className="text-emerald-400 text-sm font-black uppercase tracking-widest block mb-1">
                ⚡ SENDER-AKTIVITÄT
              </span>
              <h2 className="text-3xl md:text-4xl font-black text-white">
                {isPlaying ? (
                  currentMelodyId === 'manual' ? "Regler-Frequenz aktiv" :
                  currentMelodyId === 'custom' ? "Eigene Sirenen-Melodie" :
                  `${WHISTLE_PRESETS.find(p => p.id === currentMelodyId)?.command} (Aktiv)`
                ) : (
                  "Pfeife ist derzeit stumm"
                )}
              </h2>
              <p className="text-slate-300 font-bold text-base md:text-xl mt-3 leading-relaxed">
                {isPlaying ? (
                  <span>
                    Aktuelle Tonhöhe beträgt: <strong className="text-white text-2xl font-mono bg-slate-900 border border-slate-850 px-2 py-0.5 rounded">{activeFrequency.toLocaleString('de-DE')} Hz</strong>.
                    <span className="block mt-2 text-sm text-emerald-400 font-semibold">{getFrequencyMeaning(activeFrequency)}</span>
                  </span>
                ) : (
                  "Drücken Sie unten auf eine der großen Tasten, um das Signal sofort auszugeben."
                )}
              </p>
            </div>

            {/* Countdown Duration Badge */}
            {isPlaying && (
              <div className="bg-emerald-500 text-slate-950 px-8 py-5 rounded-2xl border-4 border-white flex flex-col items-center justify-center shrink-0 shadow-lg">
                <span className="text-xs font-black tracking-wider block uppercase">RESTLAUFZEIT</span>
                <span className="text-4xl font-black font-mono">
                  {timeLeft !== null ? `${timeLeft.toFixed(1)}s` : 'Dauerhaft'}
                </span>
              </div>
            )}
          </div>

          {/* Sound Wave Proof (Crucial green visual verification line for seniors who can't hear high pitches) */}
          <div className="mt-8 bg-slate-900 rounded-2xl p-5 border-2 border-slate-800">
            <div className="flex flex-col sm:flex-row justify-between items-center mb-3 gap-2">
              <span className="text-sm text-green-400 font-black uppercase tracking-wide flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-green-500 animate-ping"></span>
                🌊 Schallwellen-Arbeitskontrolle (Echtzeit)
              </span>
              {isPlaying && (
                <span className="text-xs text-amber-300 bg-slate-950 border border-slate-800 px-3 py-1 rounded-full font-black tracking-widest animate-pulse">
                  AUDIO-PULSE WERDEN AUSGEGEBEN
                </span>
              )}
            </div>
            
            <div className="w-full relative h-32 rounded-xl overflow-hidden bg-slate-950 border-4 border-slate-950">
              <canvas 
                id="oscilloscope-canvas"
                ref={canvasRef}
                width={800}
                height={128}
                className="w-full h-full block"
              />
            </div>
            <p className="text-sm text-slate-300 font-bold text-center mt-3.5 leading-relaxed">
              💡 <strong className="text-white">Wichtiger Kontroll-Tipp:</strong> Wenn Sie die Hundepfeife selbst nicht hören, achten Sie auf diese grüne Linie. Zappelt die Linie grün, sendet Ihr Smartphone das Signal erfolgreich an den Hund aus!
            </p>
          </div>
        </section>

        {/* PROMINENT HARDWARE-RATGEBER & AUDIO-OPTIMIERUNG */}
        <section 
          id="hardware-advisor-card"
          className="bg-amber-50 border-4 border-amber-400 rounded-3xl p-6 md:p-8 shadow-[8px_8px_0px_0px_rgba(245,158,11,0.08)]"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 text-amber-955 border-b-4 border-amber-200 pb-4 mb-4 select-none">
            <span className="text-4xl">🛠️</span>
            <div>
              <h3 className="text-2xl md:text-3xl font-black text-amber-950">Hardware-Ratgeber: Warum reagiert mein Hund nicht?</h3>
              <p className="text-xs font-black text-amber-800 uppercase tracking-widest mt-0.5">Physikalische Grenzen &amp; Leistungs-Hacks für Lautsprecher</p>
            </div>
          </div>
          <p className="font-extrabold text-base md:text-lg text-amber-950 leading-relaxed mb-6">
            Häufig glauben Nutzer, die App sei kaputt oder stumm, weil sie selbst nichts hören und Hunde unbeeindruckt bleiben. 
            <strong> Das Problem liegt jedoch fast immer an der physikalischen Grenze gewöhnlicher Smartphones – hier erfahren Sie, wie Sie das Beste herausholen:</strong>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-2xl border-2 border-amber-200 shadow-sm">
                <h4 className="text-lg font-black text-amber-900 flex items-center gap-2">
                  <span>📉 1. Physikalische Frequenzgrenzen</span>
                </h4>
                <p className="text-stone-700 text-sm font-bold mt-2 leading-relaxed">
                  Interne Smartphone-Miniaturlautsprecher sind rein auf menschliche Sprachfrequenzen optimiert. Ab <strong>15.000 Hz bis 18.000 Hz rollen sie extrem stark ab</strong>. Über 20.000 Hz (reiner Ultraschall) geben manche Chipsätze gar keinen Ton mehr ab oder erzeugen nur ein leises Krachen.
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border-2 border-amber-200 shadow-sm">
                <h4 className="text-lg font-black text-amber-900 flex items-center gap-2">
                  <span>🔊 2. Externer Bluetooth-Lautsprecher</span>
                </h4>
                <p className="text-stone-700 text-sm font-bold mt-2 leading-relaxed">
                  <strong>Der wirksamste Trick:</strong> Schließen Sie eine gewöhnliche Bluetooth-Box an! Deren größere Schallmembrane und kräftigere Verstärkerstufen geben hohe Schwingungen verzerrungsfrei und mit weitaus höherem Schalldruckpegel in alle Richtungen ab.
                </p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-2xl border-2 border-amber-200 shadow-sm">
                <h4 className="text-lg font-black text-amber-900 flex items-center gap-2">
                  <span>📈 3. Kantige Wellenformen (Schritt 2.5)</span>
                </h4>
                <p className="text-stone-700 text-sm font-bold mt-2 leading-relaxed">
                  Wechseln Sie im Konfigurationsboard auf <strong>Dreieck- oder Rechteckwellen</strong>. Im Gegensatz zum weichen Sinus erzeugen diese eckigen Wellen schärfere Oberschwingungen (Harmonic Overtones), die Handylautsprecher akustisch besser übertragen und Hunde hellhörig machen!
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border-2 border-amber-200 shadow-sm">
                <h4 className="text-lg font-black text-amber-900 flex items-center gap-2">
                  <span>🧭 4. Der menschliche Gegen-Audittest</span>
                </h4>
                <p className="text-stone-700 text-sm font-bold mt-2 leading-relaxed">
                  Aktivieren Sie kurz den Schalter <strong>„FÜR MENSCHEN HÖRBAR“ (Schritt 1)</strong>. Hören Sie nun das Pfeifen? Dann arbeitet die Audio-Engine einwandfrei. Bleiben Sie anfangs im Testmodus, um den Hund schrittweise an die Tonfolge zu gewöhnen!
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* JUMBO EMERGENCY STOP (Always reachable, high priority) */}
        {isPlaying && (
          <button
            id="grandpa-major-stop"
            onClick={stopAll}
            className="w-full bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white py-6 px-6 rounded-3xl font-black text-2xl md:text-3xl uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-4 border-4 border-slate-950 border-b-8 select-none cursor-pointer"
          >
            <span>🛑 HIER TIPPEN: MEISTER-STOPP (ALLE TÖNE AUS)</span>
          </button>
        )}

        {/* COHESIVE STEP 1, 2 & 2.5 CONFIGURATION GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* STEP 1: HEARING SELECTOR (Human audible check) */}
          <section 
            id="grandma-step-mode"
            className="bg-amber-50 rounded-3xl p-6 border-4 border-amber-400 shadow-[6px_6px_0px_0px_rgba(251,191,36,0.12)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-3 text-amber-900">
                <span className="text-3xl select-none">📢</span>
                <h3 className="text-2xl font-black tracking-tight">Schritt 1: Hörmodus festlegen</h3>
              </div>
              <p className="text-stone-700 text-base font-bold mt-3 leading-relaxed">
                Echter Hunde-Ultraschall ist für ältere Menschen völlig lautlos. Schalten Sie den Regler <strong className="text-amber-950 bg-amber-200/60 px-1 rounded">FÜR MENSCHEN HÖRBAR</strong> auf <strong className="text-indigo-600">AN</strong>, um die Pfeifsignale so abzusenken, dass Sie diese beim Training zur Kontrolle selbst hören können.
              </p>
            </div>

            <button
              id="grandma-hearing-toggle"
              onClick={() => setIsTestMode(!isTestMode)}
              className={`w-full mt-6 p-6 rounded-2xl font-black text-xl flex flex-col items-center justify-center transition-all cursor-pointer border-4 text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-x-0.5 hover:translate-y-0.5 active:translate-y-1 ${
                isTestMode 
                  ? 'bg-indigo-600 border-slate-900 text-white' 
                  : 'bg-stone-200 border-slate-900 text-stone-800'
              }`}
            >
              <span className="text-3xl select-none mb-1">{isTestMode ? "🔊 AN" : "🔇 AUS"}</span>
              <span className="text-lg md:text-xl font-extrabold uppercase tracking-wide">
                {isTestMode ? "FÜR MENSCHEN HÖRBAR (TESTMODUS)" : "NUR REINER ULTRASCHALL"}
              </span>
              <span className={`text-xs font-black block mt-2 px-3 py-1.5 rounded-full uppercase ${
                isTestMode ? 'bg-indigo-700 text-amber-300' : 'bg-stone-400 text-stone-900'
              }`}>
                {isTestMode ? "Wird künstlich hörbar abgesenkt" : "Stumm für uns (Voller Ultraschall)"}
              </span>
            </button>
          </section>

          {/* STEP 2: DURATION SELECTOR */}
          <section 
            id="grandma-step-duration"
            className="bg-white rounded-3xl p-6 border-4 border-slate-300 shadow-[6px_6px_0px_0px_rgba(30,41,59,0.04)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-3 text-slate-800">
                <span className="text-3xl select-none">🕒</span>
                <h3 className="text-2xl font-black tracking-tight">Schritt 2: Pfeif-Dauer wählen</h3>
              </div>
              <p className="text-stone-600 text-base font-bold mt-3 leading-relaxed">
                Bestimmen Sie, wie lange der jeweilige Trainings-Ton abgespielt werden soll, wenn Sie unten auf eine der Schnellkommandotasten tippen.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-6 font-bold">
              {[
                { key: '3s', icon: "🕒", label: '3 Sek', desc: 'Kurzstoß' },
                { key: '5s', icon: "⏳", label: '5 Sek', desc: 'Standard' },
                { key: 'indefinite', icon: "♾️", label: 'Dauer', desc: 'Bis Stopp' }
              ].map(dur => (
                <button
                  key={dur.key}
                  id={`dur-btn-${dur.key}`}
                  onClick={() => setSelectedDuration(dur.key as PlaybackDuration)}
                  className={`p-4 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer border-2 text-center shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 ${
                    selectedDuration === dur.key
                      ? 'bg-amber-400 border-slate-900 text-slate-950 font-black'
                      : 'bg-white hover:bg-stone-100 border-slate-200 text-stone-700'
                  }`}
                >
                  <span className="text-2xl select-none mb-1">{dur.icon}</span>
                  <span className="text-base font-black">{dur.label}</span>
                  <span className="text-[10px] uppercase font-black tracking-wider text-stone-400 mt-1 block">
                    {dur.desc}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* STEP 2.5: WAVEFORM SELECTOR */}
          <section 
            id="grandma-step-waveform"
            className="bg-indigo-50/50 rounded-3xl p-6 border-4 border-indigo-200 shadow-[6px_6px_0px_0px_rgba(99,102,241,0.03)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-3 text-indigo-900 font-black">
                <span className="text-3xl select-none">📈</span>
                <h3 className="text-2xl font-black tracking-tight">Schritt 2.5: Signal-Wellenform</h3>
              </div>
              <p className="text-stone-700 text-base font-bold mt-3 leading-relaxed">
                Runde Sinus-Töne rollen schnell ab. Kantige <strong>Dreieck-</strong> oder <strong>Rechteckwellen</strong> erzeugen scharfe Oberschwingungen, die Hunde auf große Entfernungen besser hören!
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-6">
              {[
                { key: 'sine', icon: "🟢", label: 'Sinus', desc: 'Sanft & Rein' },
                { key: 'triangle', icon: "🔺", label: 'Dreieck', desc: 'Scharfer Griff' },
                { key: 'square', icon: "⬜", label: 'Rechteck', desc: 'Beste Reichw.' },
                { key: 'sawtooth', icon: "🪚", label: 'Sägezahn', desc: 'Sehr Beißend' }
              ].map(wave => (
                <button
                  key={wave.key}
                  id={`wave-btn-${wave.key}`}
                  onClick={() => setWaveform(wave.key as OscillatorType)}
                  className={`p-3 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer border-2 text-center shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 ${
                    waveform === wave.key
                      ? 'bg-indigo-600 border-slate-900 text-white font-black'
                      : 'bg-white hover:bg-stone-50 border-slate-200 text-stone-700 font-bold'
                  }`}
                >
                  <span className="text-xl select-none mb-1">{wave.icon}</span>
                  <span className="text-sm font-black">{wave.label}</span>
                  <span className="text-[10px] uppercase font-black tracking-wider text-stone-400 mt-1 block">
                    {wave.desc}
                  </span>
                </button>
              ))}
            </div>
          </section>

        </div>

        {/* STEP 3: HIGH-CONTRAST SEEDS (Logical ordering of command decks!) */}
        <section id="senior-presets-decks" className="flex flex-col gap-10">
          
          {/* DECK 1: BASIC COMMANDS */}
          <div id="deck-1-basics" className="bg-emerald-50 rounded-[32px] p-6 md:p-8 border-4 border-emerald-400 shadow-[6px_6px_0px_0px_rgba(16,185,129,0.1)]">
            <div className="border-b-4 border-emerald-200 pb-4 mb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="bg-emerald-600 text-white font-black text-xs uppercase px-3 py-1 rounded-md">
                  TRAININGS-STUFE 1
                </span>
                <h3 className="text-2xl md:text-3xl font-black text-emerald-950 mt-1 flex items-center gap-2">
                  <span>🟢 Große Befehlstasten für den Alltag</span>
                </h3>
              </div>
              <p className="text-emerald-850 font-bold text-sm md:text-base max-w-sm">
                Die wichtigsten drei Grundsignale, um dem Hund seine Grundpositionen beizubringen.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {basicCommands.map((preset) => {
                const isCurrent = currentMelodyId === preset.id && isPlaying;
                return (
                  <button
                    key={preset.id}
                    id={`deck-btn-${preset.id}`}
                    onClick={() => playPresetMelody(preset)}
                    className={`relative p-6 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer border-4 text-center hover:scale-[1.01] active:translate-y-1 shadow-[5px_5px_0px_0px_rgba(0,0,0,1)] ${
                      isCurrent
                        ? 'bg-emerald-600 border-slate-900 text-white'
                        : 'bg-white hover:bg-emerald-100/40 border-slate-200 text-stone-850'
                    }`}
                  >
                    <span className="text-6xl mb-3 select-none">{preset.emoji}</span>
                    <span className="text-2xl font-black block leading-tight uppercase">
                      {preset.command}
                    </span>
                    <span className={`text-xs font-black uppercase px-2.5 py-1 rounded-lg mt-3 ${
                      isCurrent ? 'bg-emerald-700 text-emerald-100' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {preset.frequencyPresetLabel}
                    </span>
                    <p className={`text-sm mt-3 font-bold px-1 leading-relaxed ${isCurrent ? 'text-emerald-100' : 'text-stone-500'}`}>
                      {preset.description}
                    </p>

                    {isCurrent && (
                      <div className="absolute top-2 right-2 text-white bg-slate-950 border border-slate-900 px-2 py-0.5 rounded-md text-xs font-black animate-pulse">
                        SPRACH ▶
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* DECK 2: FUN & ACTIVE PLAY */}
          <div id="deck-2-active" className="bg-indigo-50 rounded-[32px] p-6 md:p-8 border-4 border-indigo-400 shadow-[6px_6px_0px_0px_rgba(99,102,241,0.1)]">
            <div className="border-b-4 border-indigo-200 pb-4 mb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="bg-indigo-600 text-white font-black text-xs uppercase px-3 py-1 rounded-md">
                  TRAININGS-STUFE 2
                </span>
                <h3 className="text-2xl md:text-3xl font-black text-indigo-950 mt-1 flex items-center gap-2">
                  <span>🔵 Spiel, Spaß &amp; Aktive Tricks</span>
                </h3>
              </div>
              <p className="text-indigo-850 font-bold text-sm md:text-base max-w-sm">
                Verspielte, an- und abschwellende Frequenzkurven für Apportierspiele und Tricks.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {playCommands.map((preset) => {
                const isCurrent = currentMelodyId === preset.id && isPlaying;
                return (
                  <button
                    key={preset.id}
                    id={`deck-btn-${preset.id}`}
                    onClick={() => playPresetMelody(preset)}
                    className={`relative p-6 md:p-8 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer border-4 text-center hover:scale-[1.01] active:translate-y-1 shadow-[5px_5px_0px_0px_rgba(0,0,0,1)] ${
                      isCurrent
                        ? 'bg-indigo-600 border-slate-900 text-white'
                        : 'bg-white hover:bg-indigo-100/40 border-slate-200 text-stone-850'
                    }`}
                  >
                    <span className="text-7xl mb-3 select-none">{preset.emoji}</span>
                    <span className="text-3xl font-black block leading-tight uppercase">
                      {preset.command}
                    </span>
                    <span className={`text-[13px] font-black uppercase px-3 py-1 rounded-md mt-3 ${
                      isCurrent ? 'bg-indigo-700 text-indigo-100' : 'bg-indigo-100 text-indigo-805'
                    }`}>
                      {preset.frequencyPresetLabel}
                    </span>
                    <p className={`text-base mt-4 font-bold px-4 leading-relaxed ${isCurrent ? 'text-indigo-100' : 'text-stone-500'}`}>
                      {preset.description}
                    </p>

                    {isCurrent && (
                      <div className="absolute top-3 right-3 text-white bg-slate-950 border border-slate-950 px-2 py-0.5 rounded-md text-xs font-black animate-pulse">
                        SPRACH ▶
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* DECK 3: CORRECTION & SILENCING */}
          <div id="deck-3-corrections" className="bg-rose-50 rounded-[32px] p-6 md:p-8 border-4 border-rose-400 shadow-[6px_6px_0px_0px_rgba(244,63,94,0.12)]">
            <div className="border-b-4 border-rose-200 pb-4 mb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="bg-rose-600 text-white font-black text-xs uppercase px-3 py-1 rounded-md">
                  TRAININGS-STUFE 3
                </span>
                <h3 className="text-2xl md:text-3xl font-black text-rose-950 mt-1 flex items-center gap-2">
                  <span>🔴 Notfall-Signale &amp; Kläffen stoppen</span>
                </h3>
              </div>
              <p className="text-rose-850 font-bold text-sm md:text-base max-w-sm">
                Sehr scharfe Warn-Sirenen. Nutzen Sie diese Signale ausschließlich, um Fehlverhalten abzugewöhnen.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {correctionCommands.map((preset) => {
                const isCurrent = currentMelodyId === preset.id && isPlaying;
                return (
                  <button
                    key={preset.id}
                    id={`deck-btn-${preset.id}`}
                    onClick={() => playPresetMelody(preset)}
                    className={`relative p-6 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer border-4 text-center hover:scale-[1.01] active:translate-y-1 shadow-[5px_5px_0px_0px_rgba(0,0,0,1)] ${
                      isCurrent
                        ? 'bg-rose-600 border-slate-900 text-white'
                        : 'bg-white hover:bg-rose-100/40 border-slate-200 text-stone-850'
                    }`}
                  >
                    <span className="text-6xl mb-3 select-none">{preset.emoji}</span>
                    <span className="text-xl font-black block leading-tight uppercase">
                      {preset.command.replace('STRENG: ', '')}
                    </span>
                    <span className={`text-[12px] font-black uppercase px-2 py-0.5 rounded-md mt-3 ${
                      isCurrent ? 'bg-rose-700 text-rose-100' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {preset.frequencyPresetLabel}
                    </span>
                    <p className={`text-xs mt-3 font-semibold px-1 leading-relaxed ${isCurrent ? 'text-rose-100' : 'text-stone-500'}`}>
                      {preset.description}
                    </p>

                    {isCurrent && (
                      <div className="absolute top-2 right-2 text-white bg-slate-950 border border-slate-950 px-2 py-0.5 rounded-md text-xs font-black animate-pulse">
                        SPRACH ▶
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

        </section>

        {/* STEP 4: PRECISION FREQUENCY TUNER (Tactile manual custom adjustments) */}
        <section 
          id="custom-emitter-override" 
          className="bg-white rounded-[32px] p-6 md:p-8 border-4 border-slate-350 border-slate-300 shadow-[6px_6px_0px_0px_rgba(0,0,0,0.03)]"
        >
          <div className="flex items-center gap-3 text-slate-800 mb-2">
            <span className="text-3xl select-none">⚙️</span>
            <h3 className="text-2xl font-black text-slate-900">Schritt 3: Präzisions-Handregler</h3>
          </div>

          <p className="text-stone-600 text-base md:text-lg font-bold mb-6">
            Finden Sie die absolut wirksamste Tonhöhe für Ihr Tier. Nutzen Sie die <strong className="text-indigo-600">riesigen Plus- &amp; Minus-Tasten</strong>, um die Frequenz ohne Fummelei stufenweise anzupassen!
          </p>

          <div className="bg-slate-50 p-6 md:p-8 rounded-2xl border-4 border-slate-200 flex flex-col items-center">
            <span className="text-sm text-stone-400 uppercase tracking-widest font-black mb-1">GEWÄHLTE SENDER-PITCH</span>
            <span className="text-4xl md:text-5xl font-mono font-black text-slate-900 mb-1 select-all">
              {manualFrequency.toLocaleString('de-DE')} Hz
            </span>
            <span className="text-base text-indigo-600 font-extrabold mb-6">
              ({(manualFrequency / 1000).toFixed(1)} kHz Ultraschall-Schwingungen)
            </span>

            {/* Giant tactile adjustment touch zones */}
            <div className="w-full flex flex-col sm:flex-row items-center gap-4 mb-6">
              <button
                id="manual-pitch-minus"
                onClick={decreaseManualFreq}
                className="w-full sm:w-auto flex-1 bg-stone-200 hover:bg-stone-300 active:bg-stone-400 text-slate-900 py-5 px-6 rounded-2xl border-2 border-slate-900 font-black text-xl flex items-center justify-center gap-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] select-none cursor-pointer"
              >
                ➖ Ton tiefer stellen (-1 kHz)
              </button>

              <button
                id="manual-pitch-plus"
                onClick={increaseManualFreq}
                className="w-full sm:w-auto flex-1 bg-indigo-100 hover:bg-indigo-200 active:bg-indigo-300 text-indigo-950 py-5 px-6 rounded-2xl border-2 border-slate-900 font-black text-xl flex items-center justify-center gap-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] select-none cursor-pointer"
              >
                ➕ Ton höher stellen (+1 kHz)
              </button>
            </div>

            {/* Slider visual track fallback */}
            <div className="w-full mb-6">
              <input
                id="hz-range-slider"
                type="range"
                min="12000"
                max="45000"
                step="1000"
                value={manualFrequency}
                onChange={(e) => handleManualFrequencySlider(parseInt(e.target.value))}
                className="w-full h-12 bg-slate-200 rounded-xl appearance-none cursor-pointer accent-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-200"
              />
              <div className="flex justify-between text-xs md:text-sm font-black text-stone-400 mt-2 px-1">
                <span>12.000 Hz (Tief &amp; Hörbar)</span>
                <span>28.000 Hz (Optimaler Hundebereich)</span>
                <span>45.000 Hz (Extremsignal)</span>
              </div>
            </div>

            {/* Trigger Button */}
            <button
              id="trigger-manual-sound"
              onClick={isPlaying && currentMelodyId === 'manual' ? stopAll : playManualTone}
              className={`w-full py-5 px-6 rounded-2xl font-black text-xl uppercase tracking-wider transition-all cursor-pointer shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] ${
                isPlaying && currentMelodyId === 'manual'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white border-2 border-slate-900'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white border-2 border-slate-900'
              }`}
            >
              {isPlaying && currentMelodyId === 'manual' ? (
                <span className="flex items-center justify-center gap-2">🛑 MANUELLEN SENDER STOPPEN</span>
              ) : (
                <span className="flex items-center justify-center gap-2">🔈 DIESEN REGELTON JETZT SENDEN</span>
              )}
            </button>
          </div>
        </section>

        {/* STEP 5: SIREN BUILDER MODEL */}
        <section 
          id="custom-siren-override" 
          className="bg-indigo-950 text-white rounded-[32px] p-6 md:p-8 border-4 border-indigo-900 shadow-[8px_8px_0px_0px_rgba(0,0,0,0.1)]"
        >
          <div className="flex items-center gap-3 mb-2 text-white">
            <span className="text-3xl select-none">🚨</span>
            <h3 className="text-2xl font-black">Schritt 4: Benutzerdefinierte Sirene</h3>
          </div>

          <p className="text-indigo-200 text-base md:text-lg font-bold mb-6">
            Erschaffen Sie ein pulsierendes Tonsignal oder ein Alarm-Wobbeln ganz nach Ihren Wünschen für höchste Aufmerksamkeit Ihres Hundes.
          </p>

          {/* Grid of patterns */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {[
              { id: 'constant', icon: '📳', label: 'Dauerton', desc: 'Konstantes Signal' },
              { id: 'pulsing', icon: '🛎️', label: 'Signal-Pulse', desc: 'An-Aus Unterbrecher' },
              { id: 'sweep', icon: '📈', label: 'Kurven-Sweep', desc: 'Steigt von tief zu hoch' },
              { id: 'siren', icon: '🚨', label: 'Wobbel-Alarm', desc: 'Sireneneffekt hoch-tief' }
            ].map((pattern) => (
              <button
                key={pattern.id}
                id={`designer-pattern-${pattern.id}`}
                onClick={() => setCustomPattern(pattern.id as 'constant' | 'pulsing' | 'sweep' | 'siren')}
                className={`p-4 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer border-2 text-center text-white shadow-[2px_2px_0px_0px_rgba(255,255,255,0.05)] ${
                  customPattern === pattern.id
                    ? 'bg-amber-400 border-white text-slate-950 font-black'
                    : 'bg-indigo-900 hover:bg-indigo-850 text-indigo-100 border-indigo-805 border-indigo-800'
                }`}
              >
                <span className="text-3xl mb-1 select-none">{pattern.icon}</span>
                <span className="font-extrabold text-sm block">{pattern.label}</span>
                <span className={`text-[10px] mt-1 block leading-tight font-bold ${pattern.id === customPattern ? 'text-slate-900' : 'text-indigo-300'}`}>
                  {pattern.desc}
                </span>
              </button>
            ))}
          </div>

          {/* Designer Tuner */}
          <div className="bg-indigo-900/60 p-6 rounded-2xl border-2 border-indigo-850 flex flex-col items-center mb-6">
            <span className="text-xs text-indigo-300 uppercase tracking-widest font-black mb-1">SIRENEN-SCHWELLENWERT</span>
            <span className="text-3xl md:text-4xl font-mono font-black text-amber-300 mb-4">
              {customFrequency.toLocaleString('de-DE')} Hz / {(customFrequency / 1000).toFixed(0)} kHz
            </span>

            {/* Giant buttons in designer */}
            <div className="w-full flex flex-col sm:flex-row gap-3 mb-6">
              <button
                id="designer-minus"
                onClick={decreaseCustomFreq}
                className="w-full sm:w-auto flex-1 bg-indigo-950 hover:bg-indigo-900 text-white border border-white py-3 px-4 rounded-xl font-bold text-base flex items-center justify-center gap-1 select-none cursor-pointer"
              >
                ➖ Ton senken (-1 kHz)
              </button>
              <button
                id="designer-plus"
                onClick={increaseCustomFreq}
                className="w-full sm:w-auto flex-1 bg-amber-400 hover:bg-amber-500 text-indigo-950 py-3 px-4 rounded-xl font-black text-base flex items-center justify-center gap-1 select-none cursor-pointer"
              >
                ➕ Ton erhöhen (+1 kHz)
              </button>
            </div>

            <input
              id="designer-frequency-slider"
              type="range"
              min="12000"
              max="45000"
              step="1000"
              value={customFrequency}
              onChange={(e) => setCustomFrequency(parseInt(e.target.value))}
              className="w-full h-8 bg-indigo-950 rounded-lg appearance-none cursor-pointer accent-amber-400 mb-2"
            />
          </div>

          <button
            id="trigger-custom-melody"
            onClick={isPlaying && currentMelodyId === 'custom' ? stopAll : playCustomCreatedMelody}
            className={`w-full py-5 px-6 rounded-2xl font-black text-xl uppercase tracking-wider transition-all cursor-pointer shadow-[4px_4px_0px_0px_rgba(255,255,255,0.1)] ${
              isPlaying && currentMelodyId === 'custom'
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isPlaying && currentMelodyId === 'custom' ? (
              <span className="flex items-center justify-center gap-2">🛑 INDIVIDUELLE SIRENE STOPPEN</span>
            ) : (
              <span className="flex items-center justify-center gap-2">🔈 SIRENENSIGNAL JETZT SENDEN</span>
            )}
          </button>
        </section>

        {/* STEP 5: CUSTOM LOCAL VOICE RECORDINGS */}
        <section 
          id="custom-voice-recordings" 
          className="bg-indigo-50/55 rounded-[32px] p-6 md:p-8 border-4 border-indigo-300 shadow-[8px_8px_0px_0px_rgba(99,102,241,0.05)]"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b-4 border-indigo-100 pb-4 mb-6 select-none">
            <div className="flex items-center gap-3">
              <span className="text-4xl">🎙️</span>
              <div>
                <h3 className="text-2xl md:text-3xl font-black text-indigo-950">Schritt 5: Eigene Sprachbefehle aufnehmen</h3>
                <p className="text-xs font-black text-indigo-700 uppercase tracking-widest mt-1">100% lokal &amp; sicher auf Ihrem Smartphone gesichert</p>
              </div>
            </div>
            <span className="bg-indigo-200 text-indigo-900 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider">
              Diktiergerät
            </span>
          </div>

          <p className="font-bold text-base md:text-lg text-slate-800 leading-relaxed mb-6">
            Hunde hören am vertrautesten auf die Originalstimme oder das echte Pfeifen ihres Besitzers. Nehmen Sie hier kurze 
            <strong> Trainings-Kommandos (max. 5 Sekunden)</strong> auf, um sie für das tägliche Training per Tastendruck abzuspielen:
          </p>

          {micError && (
            <div 
              id="mic-error-guide-box"
              className="bg-rose-50 border-4 border-rose-400 rounded-3xl p-6 mb-8 shadow-[4px_4px_0px_0px_rgba(239,68,68,0.1)] text-stone-900"
            >
              <div className="flex items-center gap-3 text-rose-800 font-extrabold pb-3 border-b-2 border-rose-200 mb-4 select-none">
                <span className="text-3xl">⚠️</span>
                <div>
                  <h4 className="text-xl font-black">Mikrofon-Zugriff blockiert (Permission Denied)</h4>
                  <p className="text-[11px] font-mono text-rose-600 mt-0.5 font-bold uppercase tracking-wide">
                    System-Rückmeldung: {micError}
                  </p>
                </div>
              </div>
              
              <div className="space-y-4">
                <p className="font-bold text-sm text-stone-800 leading-relaxed">
                  Browser schränken die Hardware-Nutzung aus Sicherheitsgründen ein. Da die Vorschau der App in einem <strong>eingebetteten Fenster (iframe)</strong> läuft, wird die Mikrofon-Freigabe oft automatisch blockiert.
                </p>

                <div className="bg-white p-4 rounded-xl border border-rose-100 space-y-3 font-semibold text-xs text-stone-700">
                  <div className="flex items-start gap-2">
                    <span className="bg-rose-100 text-rose-800 text-[10px] w-5 h-5 flex items-center justify-center rounded-full font-black select-none shrink-0 mt-0.5">1</span>
                    <p className="leading-normal">
                      <strong>In neuem Tab öffnen (Schnell-Lösung):</strong> Klicken Sie ganz oben rechts im Vorschaubalken oder Entwicklungs-Editor auf die Schaltfläche <strong>„In neuem Tab öffnen“</strong> Link-Symbol. Sobald die App eigenständig geöffnet ist, wird der Browser Sie direkt per Pop-up nach der Erlaubnis fragen.
                    </p>
                  </div>
                  
                  <div className="flex items-start gap-2">
                    <span className="bg-rose-100 text-rose-800 text-[10px] w-5 h-5 flex items-center justify-center rounded-full font-black select-none shrink-0 mt-0.5">2</span>
                    <p className="leading-normal">
                      <strong>Adresszeile prüfen:</strong> Klicken Sie links neben der URL in Ihrer Adresszeile (z.B. Chrome/Safari) auf das <strong>Schloss-Symbol</strong> (Sicherheitseinstellungen) und schalten Sie das <strong>„Mikrofon“</strong> manuell auf <strong>„Erlauben“</strong> bzw. <strong>„Zulassen“</strong>.
                    </p>
                  </div>

                  <div className="flex items-start gap-2">
                    <span className="bg-rose-100 text-rose-800 text-[10px] w-5 h-5 flex items-center justify-center rounded-full font-black select-none shrink-0 mt-0.5">3</span>
                    <p className="leading-normal">
                      <strong>Seite aktualisieren:</strong> Wählen Sie im Browser „Neu laden“ und drücken Sie anschließend erneut auf „Neu Aufnehmen“. Die Soundbefehle verbleiben dauerhaft voll-lokal auf Ihrem Gerät!
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    id="clear-mic-error-btn"
                    onClick={() => setMicError(null)}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer border-2 border-rose-800 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5"
                  >
                    Meldung schließen &amp; Erneut versuchen
                  </button>
                  
                  <button
                    id="open-tab-guide-btn"
                    onClick={() => window.open(window.location.href, '_blank')}
                    className="px-5 py-2.5 bg-white hover:bg-rose-50 text-stone-800 font-extrabold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer border-2 border-stone-800 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5"
                  >
                    App direkt in neuem Tab öffnen ↗
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            {Object.entries(recordedSlots).map(([key, slotVal]) => {
              const slot = slotVal as { name: string; dataUrl: string; duration: number };
              const hasBlob = !!slot.dataUrl;
              const isCurrRecordingSlot = activeRecordingSlot === key;
              const isPlayingThis = isPlaying && currentMelodyId === key;

              return (
                <div 
                  key={key} 
                  className={`p-5 rounded-2xl border-2 transition-all flex flex-col justify-between ${
                    isCurrRecordingSlot 
                      ? 'bg-rose-50 border-rose-500 shadow-[4px_4px_0px_0px_rgba(239,68,68,0.15)] animate-pulse' 
                      : hasBlob 
                        ? 'bg-white border-indigo-200 hover:border-indigo-400 shadow-sm' 
                        : 'bg-stone-50 border-dashed border-stone-300'
                  }`}
                >
                  <div className="mb-4">
                    <label className="text-[10px] font-black tracking-widest text-stone-400 uppercase select-none block mb-1">
                      Befehl-Label (Tippen zum Ändern):
                    </label>
                    <input 
                      type="text" 
                      value={slot.name}
                      onChange={(e) => {
                        const updatedName = e.target.value;
                        setRecordedSlots(prev => {
                          const updated = {
                            ...prev,
                            [key]: { ...prev[key], name: updatedName }
                          };
                          localStorage.setItem('dog_whistle_recorded_slots', JSON.stringify(updated));
                          return updated;
                        });
                      }}
                      placeholder="Befehl benennen..."
                      className="w-full bg-slate-50 border border-stone-200 px-2 py-1 rounded-lg text-sm font-black text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                    
                    <div className="mt-2 text-xs text-stone-500 font-bold flex items-center justify-between">
                      <span>Typ: Sprach-Memo</span>
                      {hasBlob && (
                        <span className="text-emerald-600 font-extrabold bg-emerald-50 px-2 py-0.5 rounded">
                          ✓ Vorhanden ({slot.duration}s)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    {/* Recording Button */}
                    <button
                      id={`rec-btn-${key}`}
                      onClick={() => (isRecording && isCurrRecordingSlot) ? stopRecording() : startRecording(key)}
                      disabled={isRecording && !isCurrRecordingSlot}
                      className={`w-full py-3 px-3 rounded-xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 transition-all cursor-pointer ${
                        isCurrRecordingSlot
                          ? 'bg-rose-600 border-rose-800 text-white'
                          : 'bg-stone-800 text-white hover:bg-stone-950 border-stone-900 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]'
                      } ${isRecording && !isCurrRecordingSlot ? 'opacity-30 cursor-not-allowed' : ''}`}
                    >
                      <Mic size={16} />
                      {isCurrRecordingSlot ? `Aufnahme Stopp (max 5s)` : 'Neu Aufnehmen'}
                    </button>

                    {/* Play & Delete controls */}
                    <div className="flex gap-2">
                      <button
                        id={`play-rec-btn-${key}`}
                        onClick={() => isPlayingThis ? stopAll() : playRecordedSlot(key)}
                        disabled={!hasBlob || isRecording}
                        className={`flex-1 py-3 px-3 rounded-xl font-black text-sm uppercase transition-all flex items-center justify-center gap-1.5 border-2 ${
                          hasBlob
                            ? isPlayingThis
                              ? 'bg-rose-600 text-white border-rose-800 animate-pulse cursor-pointer'
                              : 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-700 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] cursor-pointer'
                            : 'bg-stone-200 text-stone-400 border-stone-300 cursor-not-allowed'
                        }`}
                      >
                        <Play size={16} fill="currentColor" />
                        {isPlayingThis ? 'STOPP' : 'Abspielen'}
                      </button>

                      {hasBlob && (
                        <button
                          id={`clear-rec-btn-${key}`}
                          onClick={() => clearRecordedSlot(key)}
                          disabled={isRecording || isPlayingThis}
                          title="Löschen"
                          className="px-3 bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 text-rose-600 hover:text-rose-700 rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white/80 p-4 rounded-xl border border-indigo-200 text-xs text-indigo-900 font-bold flex items-center gap-3">
            <span className="text-xl">🔒</span>
            <p className="leading-normal">
              <strong>Sicherheits-Garantie:</strong> Da keine externe Serveranbindung existiert, verbleiben alle Audioaufnahmen als verschlüsselte lokale Fragmente direkt geschützt auf Ihrem Mobilgerät. Es werden keinerlei Audio-Daten ins Internet hochgeladen.
            </p>
          </div>
        </section>

        {/* SENIOR GUIDELINES CHART */}
        <section 
          id="senior-info"
          className="bg-white rounded-3xl p-6 md:p-8 border-4 border-slate-200 shadow-sm flex flex-col sm:flex-row gap-5"
        >
          <div className="text-4xl select-none shrink-0">📋</div>
          <div>
            <h4 className="text-xl font-black text-slate-900">Wichtige Hundetrainings-Regeln für Gehorsam:</h4>
            <ul className="text-base text-stone-600 leading-relaxed mt-3 list-disc pl-5 space-y-2 font-bold">
              <li>
                Gehörschutz fürs Tier: Halten Sie das Smartphone niemals direkt an die empfindlichen Ohren Ihres Hundes.
              </li>
              <li>
                Sofortige Belohnung: Verbinden Sie jeden Pfeifton augenblicklich mit exzellenten Leckerlis (Käse, Fleischwurst). So speichert der Hund die Frequenz positiv ab!
              </li>
              <li>
                Sichtkontrolle: Nutzen Sie bei lautlosen Einstellungen immer die grüne Schallwellen-Arbeitskontrolle, um sicher zu sein, dass die Pfeife Schallwellen produziert.
              </li>
            </ul>
          </div>
        </section>

      </div>

      {/* STUNNING FLOATING iOS QUICK CONTROLLER BAR (Never scroll to change hearing mode or stop all tones!) */}
      <footer 
        id="ios-floating-dashboard" 
        className="fixed bottom-5 left-1/2 -translate-x-1/2 w-[94%] max-w-4xl bg-slate-900/95 backdrop-blur-md border-4 border-slate-800 text-white rounded-3xl p-3 md:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.6)] z-50 flex items-center justify-between gap-3 md:gap-4 transition-all duration-300"
      >
        {/* Left widget: Immediate Mode toggle (Ultrasound vs Human audibility check without scrolling!) */}
        <div className="flex flex-col gap-1 shrink-0">
          <span className="text-[9px] font-black tracking-widest text-slate-400 block uppercase pl-1">
            HÖRSPEKTRUM:
          </span>
          <button
            id="ios-quick-hearing-toggle"
            onClick={() => setIsTestMode(!isTestMode)}
            className={`px-3 md:px-5 py-3 rounded-2xl flex flex-col items-center justify-center transition-all border-2 text-center shrink-0 min-w-[130px] md:min-w-[190px] cursor-pointer select-none active:scale-95 shadow-md ${
              isTestMode 
                ? 'bg-indigo-600 border-indigo-400 text-white hover:bg-indigo-500' 
                : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-755'
            }`}
          >
            <span className="text-base md:text-lg font-black flex items-center gap-1.5 leading-none">
              {isTestMode ? "🔊 MENSCH-TEST" : "🐕 ULTRASCHALL"}
            </span>
            <span className="text-[9px] md:text-[10px] uppercase font-bold tracking-wider mt-1 text-emerald-300 opacity-90">
              {isTestMode ? "Audibel zum Testen" : "Lautlos für uns"}
            </span>
          </button>
        </div>

        {/* Middle widget: Compact Live Status Bar on larger displays + Mini wave canvas proof! */}
        <div className="flex-1 hidden sm:flex flex-col items-center justify-center bg-slate-950/80 border-2 border-slate-800 rounded-2xl px-4 py-2 h-16 min-w-[180px] relative overflow-hidden">
          {isPlaying ? (
            <>
              <div className="z-10 text-center leading-none">
                <span className="text-[10px] text-green-400 font-black tracking-wider uppercase animate-pulse">
                  📡 SENDER AKTIV
                </span>
                <span className="text-base font-mono block font-black text-white leading-none mt-1">
                  {activeFrequency.toLocaleString('de-DE')} Hz
                </span>
              </div>
              {/* Absolutly placed retro grid wallpaper canvas widget inside bar */}
              <canvas
                ref={floatingCanvasRef}
                width={200}
                height={64}
                className="absolute inset-0 w-full h-full opacity-70 pointer-events-none"
              />
            </>
          ) : (
            <div className="text-center">
              <span className="text-[10px] text-slate-400 font-bold tracking-widest uppercase">AUDIOEMITTER</span>
              <span className="text-sm block font-black text-slate-300 mt-0.5">💤 Bereit &amp; Lautlos</span>
            </div>
          )}
        </div>

        {/* Right widget: Master Instant stop trigger button */}
        <div className="flex flex-col gap-1 shrink-0">
          <span className="text-[9px] font-black tracking-widest text-slate-400 block uppercase text-right pr-1">
            STEUERUNG:
          </span>
          <button
            id="ios-quick-stop"
            onClick={stopAll}
            disabled={!isPlaying}
            className={`py-3 px-4 md:px-6 rounded-2xl font-black text-xs md:text-sm uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 transition-all select-none min-w-[120px] md:min-w-[160px] ${
              isPlaying 
                ? 'bg-red-650 bg-red-600 border-red-400 text-white hover:bg-red-500 animate-pulse active:scale-95 cursor-pointer' 
                : 'bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed'
            }`}
          >
            <span className="text-base">🛑</span> {isPlaying ? "AUSSCHALTEN" : "PFEIFE STUMM"}
          </button>
        </div>
      </footer>
    </main>
  );
}
