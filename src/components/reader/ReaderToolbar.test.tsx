import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReaderToolbar } from './ReaderToolbar';

describe('ReaderToolbar', () => {
  it('handles jump to page, zoom, magnifier, bookmarks, theme switches, mute, and retry save', async () => {
    const user = userEvent.setup();
    const onJumpToPage = vi.fn();
    const onZoomIn = vi.fn();
    const onToggleMagnifier = vi.fn();
    const onToggleBookmark = vi.fn();
    const onThemeChange = vi.fn();
    const onToggleSound = vi.fn();
    const onRetrySave = vi.fn();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const onOpenSidebar = vi.fn();

    render(
      <ReaderToolbar
        title="Meditations"
        currentPage={12}
        totalPages={120}
        zoom={1}
        magnifierEnabled={false}
        isPageBookmarked={false}
        theme="day"
        soundEnabled={true}
        soundVolume={0.5}
        isFullscreen={false}
        hiddenInFullscreen={false}
        canUndo={true}
        canRedo={true}
        undoLabel="Highlight"
        saveStatus="error"
        saveError="Network timeout"
        onBack={vi.fn()}
        onJumpToPage={onJumpToPage}
        onZoomIn={onZoomIn}
        onZoomOut={vi.fn()}
        onZoomReset={vi.fn()}
        onToggleMagnifier={onToggleMagnifier}
        onToggleBookmark={onToggleBookmark}
        onOpenSidebar={onOpenSidebar}
        onUndo={onUndo}
        onRedo={onRedo}
        onThemeChange={onThemeChange}
        onToggleSound={onToggleSound}
        onVolumeChange={vi.fn()}
        onToggleFullscreen={vi.fn()}
        onRetrySave={onRetrySave}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Saved meanings' }));
    expect(onOpenSidebar).toHaveBeenCalledWith('meanings');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(onRedo).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText('Page');
    await user.clear(input);
    await user.type(input, '45');
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(onJumpToPage).toHaveBeenCalledWith(45);

    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(onZoomIn).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Toggle magnifying lens' }));
    expect(onToggleMagnifier).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Bookmark this page' }));
    expect(onToggleBookmark).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Sepia' }));
    expect(onThemeChange).toHaveBeenCalledWith('sepia');

    await user.click(screen.getByRole('button', { name: 'Mute page turn sound' }));
    expect(onToggleSound).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Retry save/i }));
    expect(onRetrySave).toHaveBeenCalledTimes(1);
  });
});
