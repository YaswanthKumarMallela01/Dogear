import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBook } from '@openpageflip/core';
import { FlipBookReader, type FlipBookHandle } from './FlipBookReader';

const flipNextMock = vi.fn().mockResolvedValue(true);
const flipPrevMock = vi.fn().mockResolvedValue(true);
const destroyMock = vi.fn();

vi.mock('@openpageflip/core', () => ({
  createBook: vi.fn(() => ({
    page: 0,
    pageCount: 10,
    orientation: 'landscape',
    state: 'read',
    rect: { left: 0, top: 0, width: 960, height: 640, pageWidth: 480 },
    on: vi.fn(() => vi.fn()),
    off: vi.fn(),
    flipNext: flipNextMock,
    flipPrev: flipPrevMock,
    flipTo: vi.fn().mockResolvedValue(true),
    turnTo: vi.fn(),
    turnNext: vi.fn(),
    turnPrev: vi.fn(),
    setPages: vi.fn(),
    update: vi.fn(),
    redraw: vi.fn(),
    destroy: destroyMock,
  })),
}));

vi.mock('../../lib/pdfEngine', () => ({
  isPageInWindow: () => false,
  renderPdfPageToImageAndText: vi.fn(),
}));

describe('FlipBookReader across zoom levels', () => {
  const fakePdf = { numPages: 10 } as unknown as PDFDocumentProxy;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses stretch layout at 100% zoom and fixed zoomed OpenPageFlip layout above 100%', async () => {
    const user = userEvent.setup();
    const ref = createRef<FlipBookHandle>();
    const onPageChange = vi.fn();
    const onFlipSound = vi.fn();

    const { rerender } = render(
      <FlipBookReader
        ref={ref}
        pdfDoc={fakePdf}
        totalPages={10}
        currentPage={1}
        aspectRatio={0.72}
        zoom={1}
        onPageChange={onPageChange}
        onFlipSound={onFlipSound}
      />,
    );

    expect(createBook).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createBook).mock.calls[0][1]).toMatchObject({
      size: 'stretch',
      autoSize: true,
      layout: 'auto',
      hover: false,
      click: 'off',
      drag: false,
    });
    expect(screen.queryByRole('button', { name: /Select text \(drag\)/i })).not.toBeInTheDocument();

    rerender(
      <FlipBookReader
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

    expect(destroyMock).toHaveBeenCalledTimes(1);
    expect(createBook).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createBook).mock.calls[1][1]).toMatchObject({
      size: 'fixed',
      autoSize: false,
      width: 690,
      layout: 'spread',
      hover: false,
      click: 'off',
      drag: false,
    });

    await user.click(screen.getByRole('button', { name: 'Turn to next page' }));
    expect(flipNextMock).toHaveBeenCalledTimes(1);

    const panButton = screen.getByRole('button', { name: /Select text \(drag\)/i });
    await user.click(panButton);
    expect(screen.getByRole('button', { name: /Pan mode \(drag\)/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Turn to next page' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(flipNextMock).toHaveBeenCalledTimes(2);
  });
});
