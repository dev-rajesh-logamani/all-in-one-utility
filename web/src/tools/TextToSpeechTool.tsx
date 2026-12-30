import { useEffect, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';

export function TextToSpeechTool() {
  const [text, setText] = useState('Welcome to CalmTools. Every voiceover runs offline on your device.');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState('');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0) {
        const local = list.find((v) => v.localService) ?? list[0];
        setVoiceUri((prev) => prev || local.voiceURI);
      }
    };
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load);
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSpeak = () => {
    if (!('speechSynthesis' in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const chosen = voices.find((v) => v.voiceURI === voiceUri);
    if (chosen) utter.voice = chosen;
    utter.rate = rate;
    utter.pitch = pitch;
    utter.onstart = () => {
      setSpeaking(true);
      setPaused(false);
    };
    utter.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utter.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };
    window.speechSynthesis.speak(utter);
  };

  const handlePauseToggle = () => {
    if (!('speechSynthesis' in window)) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
    } else {
      window.speechSynthesis.pause();
      setPaused(true);
    }
  };

  const handleStop = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type or paste the text you want read aloud..."
          className="w-full rounded-2xl border border-line bg-bg/60 p-3.5 text-sm text-ink outline-none focus:border-accent"
        />
        <p className="text-[11px] text-muted">{text.length} characters · Uses OS offline speech engine</p>
      </section>

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          <label className="block space-y-1">
            <span className="text-muted">Voice ({voices.length} available)</span>
            <select
              value={voiceUri}
              onChange={(e) => setVoiceUri(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
            >
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}){v.localService ? ' · Offline' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">Speed</span>
                <span className="font-mono font-semibold text-ink">{rate.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">Pitch</span>
                <span className="font-mono font-semibold text-ink">{pitch.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={pitch}
                onChange={(e) => setPitch(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
          </div>
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Speak
        </p>
        {!supported && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-500">
            SpeechSynthesis is not available in this browser.
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!supported || !text.trim()}
            onClick={handleSpeak}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted"
          >
            <Volume2 className="h-4 w-4" />
            {speaking ? 'Restart' : 'Speak'}
          </button>
          {speaking && (
            <>
              <button
                type="button"
                onClick={handlePauseToggle}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleStop}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
