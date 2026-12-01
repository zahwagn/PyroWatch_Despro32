import { useEffect, useRef, useState } from 'react';
import { BellRing, Volume2, VolumeX } from 'lucide-react';

// Extreme is currently the highest FRI level provided by the API.
export function isExtremeRisk(level) {
  return String(level ?? '').trim().toLowerCase() === 'extreme';
}

export default function RiskAlarm({ riskLevel, nodeId, dataError, onFlashChange }) {
  const contextRef = useRef(null);
  const voicesRef = useRef(new Set());
  const [enabled, setEnabled] = useState(false);
  const [silenced, setSilenced] = useState(false);
  const [audioError, setAudioError] = useState('');
  const extreme = isExtremeRisk(riskLevel);
  const flashRef = useRef(onFlashChange);
  flashRef.current = onFlashChange;

  function stopSound() {
    for (const voice of voicesRef.current) {
      try { voice.stop(); } catch { /* Already finished. */ }
      voice.disconnect();
    }
    voicesRef.current.clear();
  }

  function beep() {
    const context = contextRef.current;
    if (!context || context.state !== 'running') return;
    for (let i = 0; i < 4; i += 1) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + i * 0.5;
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(i % 2 === 0 ? 650 : 850, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.06, start + 0.015);
      gain.gain.setValueAtTime(0.06, start + 0.42);
      gain.gain.linearRampToValueAtTime(0, start + 0.48);
      oscillator.connect(gain);
      gain.connect(context.destination);
      voicesRef.current.add(oscillator);
      oscillator.onended = () => {
        voicesRef.current.delete(oscillator);
        oscillator.disconnect();
        gain.disconnect();
      };
      oscillator.start(start);
      oscillator.stop(start + 0.49);
    }
  }
  async function activate(test = false) {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error('unsupported');
      if (!contextRef.current || contextRef.current.state === 'closed') {
        contextRef.current = new AudioContext();
      }
      await contextRef.current.resume();
      if (contextRef.current.state !== 'running') throw new Error('blocked');
      setAudioError('');
      setEnabled(true);
      if (test && !(enabled && extreme && !silenced)) { stopSound(); beep(); }
    } catch {
      setEnabled(false);
      setAudioError('Audio could not start. Try again and check your browser sound permissions.');
    }
  }

  // Acknowledge only this episode; re-arm when the level drops or node changes.
  useEffect(() => { setSilenced(false); }, [extreme, nodeId]);

  useEffect(() => {
    flashRef.current?.(false);
    if (!enabled || !extreme || silenced) return undefined;
    const context = contextRef.current;
    if (!context) return undefined;
    let cycleStart = context.currentTime;
    let frame;
    let previousFlash = false;
    beep();
    function update() {
      let elapsed = context.currentTime - cycleStart;
      const running = context.state === 'running';
      if (running && elapsed >= 4) {
        cycleStart = context.currentTime;
        elapsed = 0;
        beep();
      }
      // Same audio clock: red on the lower tone, neutral on the higher tone/pause.
      const flash = running && elapsed < 2 && Math.floor(elapsed / 0.5) % 2 === 0;
      if (flash !== previousFlash) {
        previousFlash = flash;
        flashRef.current?.(flash);
      }
      frame = window.requestAnimationFrame(update);
    }
    update();
    return () => {
      window.cancelAnimationFrame(frame);
      stopSound();
      flashRef.current?.(false);
    };
  }, [enabled, extreme, silenced, nodeId]);
  useEffect(() => () => {
    stopSound();
    if (contextRef.current) void contextRef.current.close().catch(() => {});
    contextRef.current = null;
  }, []);

  const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-600';
  const primaryClass = `${buttonClass} bg-forest-600 text-white hover:bg-forest-700`;
  const secondaryClass = `${buttonClass} bg-forest-50 text-forest-700 hover:bg-forest-100`;

  return (
    <section className="dashboard-card mb-4 flex flex-col gap-4 p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6" aria-label="Fire risk alarm">
      <div className="flex min-w-0 items-start gap-3">
        <span className={'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ' + (extreme ? 'bg-red-100 text-red-700' : 'bg-forest-100 text-forest-700')}>
          {extreme ? <BellRing size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold leading-6 text-gray-900" role="status" aria-live="polite">
            {extreme ? `Extreme fire risk${nodeId ? ` — ${nodeId}` : ''}` : 'Fire risk alarm'}
          </h2>
          <p className="mt-1 max-w-prose text-sm leading-6 text-gray-500">
            {extreme
              ? silenced ? 'Muted for this event.' : enabled ? 'Alarm repeats every 4 seconds. Check site conditions.' : 'Enable sound to hear the alarm.'
              : enabled ? 'Sound is on. Alerts trigger at Extreme risk for the displayed node.' : 'Enable sound to receive Extreme risk alerts.'}
          </p>
          {dataError && <p className="mt-1 text-sm leading-6 text-amber-800">Connection interrupted. Showing the last received risk level.</p>}
          {audioError && <p className="mt-1 text-sm leading-6 text-red-700" role="alert">{audioError}</p>}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!enabled ? (
          <button type="button" className={primaryClass} onClick={() => activate()}>
            <Volume2 size={16} aria-hidden="true" />Enable sound
          </button>
        ) : (
          <>
            <button type="button" className={secondaryClass} onClick={() => activate(true)}>Test alarm</button>
            {extreme && (
              <button type="button" className={primaryClass} onClick={() => { stopSound(); setSilenced(value => !value); }}>
                {silenced ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
                {silenced ? 'Unmute' : 'Mute'}
              </button>
            )}
            <button type="button" className={secondaryClass} onClick={() => { stopSound(); setEnabled(false); }}>
              <VolumeX size={16} aria-hidden="true" />Disable sound
            </button>
          </>
        )}
      </div>
    </section>
  );
}