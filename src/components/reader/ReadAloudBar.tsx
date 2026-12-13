import { Pause, Play, Square, Volume2, X } from 'lucide-react';

interface ReadAloudBarProps {
  supported: boolean;
  status: 'idle' | 'playing' | 'paused';
  activePage: number;
  activeSentence: string | null;
  speechRate: number;
  voices: SpeechSynthesisVoice[];
  selectedVoiceUri: string | null;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRateChange: (rate: number) => void;
  onVoiceChange: (voiceUri: string | null) => void;
  onClose: () => void;
}

const RATES = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export function ReadAloudBar({
  supported,
  status,
  activePage,
  activeSentence,
  speechRate,
  voices,
  selectedVoiceUri,
  onPlay,
  onPause,
  onResume,
  onStop,
  onRateChange,
  onVoiceChange,
  onClose,
}: ReadAloudBarProps) {
  return (
    <div
      role="region"
      aria-label="Read aloud controls"
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 shadow-sm"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        {!supported ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Read aloud is not supported in this browser (Web Speech API unavailable).
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {status === 'playing' ? (
                <button
                  type="button"
                  onClick={onPause}
                  aria-label="Pause read aloud"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={status === 'paused' ? onResume : onPlay}
                  aria-label={status === 'paused' ? 'Resume read aloud' : 'Play read aloud'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {status === 'paused' ? 'Resume' : 'Read page'}
                </button>
              )}

              <button
                type="button"
                onClick={onStop}
                disabled={status === 'idle'}
                aria-label="Stop read aloud"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)] disabled:opacity-40"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                Stop
              </button>

              <span className="ml-1 inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                Page {activePage}
              </span>
            </div>

            {activeSentence && (
              <p className="hidden max-w-md flex-1 truncate text-xs italic text-[var(--text-secondary)] lg:block">
                “{activeSentence}”
              </p>
            )}

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="speech-rate-select" className="text-[var(--text-secondary)]">
                Speed
              </label>
              <select
                id="speech-rate-select"
                value={speechRate}
                onChange={(e) => onRateChange(Number.parseFloat(e.target.value))}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs outline-none"
              >
                {RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}x
                  </option>
                ))}
              </select>

              <label htmlFor="speech-voice-select" className="text-[var(--text-secondary)]">
                Voice
              </label>
              <select
                id="speech-voice-select"
                value={selectedVoiceUri ?? ''}
                onChange={(e) => onVoiceChange(e.target.value || null)}
                className="max-w-[180px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs outline-none"
              >
                <option value="">Default voice</option>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close read aloud bar"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
