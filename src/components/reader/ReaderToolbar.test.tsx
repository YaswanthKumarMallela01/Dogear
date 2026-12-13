import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReaderToolbar } from './ReaderToolbar';

describe('ReaderToolbar', () => {
  it('handles jump to page, theme switches, mute, and retry save', async () => {
    const user = userEvent.setup();
    const onJumpToPage = vi.fn();
    const onThemeChange = vi.fn();
    const onToggleSound = vi.fn();
    const onRetrySave = vi.fn();

    render(
      <ReaderToolbar
        title="Meditations"
        currentPage={12}
        totalPages={120}
        theme="day"
        soundEnabled={true}
        soundVolume={0.5}
        isFullscreen={false}
        hiddenInFullscreen={false}
        saveStatus="error"
        saveError="Network timeout"
        onBack={vi.fn()}
        onJumpToPage={onJumpToPage}
        onThemeChange={onThemeChange}
        onToggleSound={onToggleSound}
        onVolumeChange={vi.fn()}
        onToggleFullscreen={vi.fn()}
        onRetrySave={onRetrySave}
      />,
    );

    const input = screen.getByLabelText('Page');
    await user.clear(input);
    await user.type(input, '45');
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(onJumpToPage).toHaveBeenCalledWith(45);

    await user.click(screen.getByRole('button', { name: 'Sepia' }));
    expect(onThemeChange).toHaveBeenCalledWith('sepia');

    await user.click(screen.getByRole('button', { name: 'Mute page turn sound' }));
    expect(onToggleSound).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Retry save/i }));
    expect(onRetrySave).toHaveBeenCalledTimes(1);
  });
});
