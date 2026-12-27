import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import { ZoomedSpreadReader, type ZoomedSpreadHandle } from './ZoomedSpreadReader';

vi.mock('../../lib/pdfEngine', () => ({
  renderPdfPageToSharpCanvas: vi.fn().mockResolvedValue({
    cssWidth: 500,
    cssHeight: 700,
    hasTextLayer: true,
  }),
}));

describe('ZoomedSpreadReader page-turn animation', () => {
  const fakePdf = { numPages: 10 } as unknown as PDFDocumentProxy;

  it('animates page turns and triggers flip sound on buttons and imperative handle calls', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const onFlipSound = vi.fn();
    const ref = createRef<ZoomedSpreadHandle>();

    render(
      <ZoomedSpreadReader
        ref={ref}
        pdfDoc={fakePdf}
        totalPages={10}
        currentPage={1}
        aspectRatio={0.72}
        zoom={1.5}
        onPageChange={onPageChange}
        onFlipSound={onFlipSound}
      />,
    );

    expect(screen.queryByTestId('zoomed-turn-leaf')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onFlipSound).toHaveBeenCalledTimes(1);
    expect(onPageChange).toHaveBeenCalledWith(3);
    expect(screen.getByTestId('zoomed-turn-leaf')).toHaveClass('dogear-page-leaf-next');

    act(() => {
      ref.current?.flipNext();
    });
    expect(onFlipSound).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('zoomed-turn-leaf')).toHaveClass('dogear-page-leaf-next');
  });
});
