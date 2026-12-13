import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CapturedSelection } from '../../lib/coordinates';
import { SelectionPopover } from './SelectionPopover';

const sampleSelection: CapturedSelection = {
  pageNumber: 7,
  selectedText: 'Silence is the sleep that nourishes wisdom.',
  rects: [{ x: 0.12, y: 0.34, width: 0.5, height: 0.03 }],
  anchorX: 300,
  anchorY: 220,
};

describe('SelectionPopover', () => {
  it('copies selected text to clipboard and saves color highlights with optional note', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);

    const onSaveHighlight = vi.fn().mockResolvedValue(undefined);

    render(
      <SelectionPopover
        selection={sampleSelection}
        onSaveHighlight={onSaveHighlight}
        onDismiss={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Copy/i }));
    expect(writeText).toHaveBeenCalledWith('Silence is the sleep that nourishes wisdom.');

    await user.click(screen.getByRole('button', { name: 'Highlight Sage' }));
    expect(onSaveHighlight).toHaveBeenCalledWith('sage', undefined);
  });

  it('allows attaching an optional note before saving', async () => {
    const user = userEvent.setup();
    const onSaveHighlight = vi.fn().mockResolvedValue(undefined);

    render(
      <SelectionPopover
        selection={sampleSelection}
        onSaveHighlight={onSaveHighlight}
        onDismiss={vi.fn()}
      />,
    );

    await user.click(screen.getByTitle('Attach a note'));
    await user.type(screen.getByPlaceholderText(/Write a note/i), 'Favorite quote');
    await user.click(screen.getByRole('button', { name: 'Save highlight' }));

    expect(onSaveHighlight).toHaveBeenCalledWith('amber', 'Favorite quote');
  });
});
