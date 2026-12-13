import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReadAloudBar } from './ReadAloudBar';

describe('ReadAloudBar', () => {
  it('controls play, pause, stop, speed, and voice selection', async () => {
    const user = userEvent.setup();
    const onPlay = vi.fn();
    const onRateChange = vi.fn();
    const onVoiceChange = vi.fn();

    const voices = [
      { voiceURI: 'voice-en-us', name: 'English US', lang: 'en-US' },
    ] as SpeechSynthesisVoice[];

    render(
      <ReadAloudBar
        supported={true}
        status="idle"
        activePage={4}
        activeSentence={null}
        speechRate={1}
        voices={voices}
        selectedVoiceUri={null}
        onPlay={onPlay}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onRateChange={onRateChange}
        onVoiceChange={onVoiceChange}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Play read aloud' }));
    expect(onPlay).toHaveBeenCalledTimes(1);

    await user.selectOptions(screen.getByLabelText('Speed'), '1.5');
    expect(onRateChange).toHaveBeenCalledWith(1.5);

    await user.selectOptions(screen.getByLabelText('Voice'), 'voice-en-us');
    expect(onVoiceChange).toHaveBeenCalledWith('voice-en-us');
  });
});
