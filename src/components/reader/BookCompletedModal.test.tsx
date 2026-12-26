import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BookCompletedModal } from './BookCompletedModal';

describe('BookCompletedModal', () => {
  it('renders celebration recap and handles Back to bookshelf and Keep reading actions', async () => {
    const user = userEvent.setup();
    const onBackToLibrary = vi.fn();
    const onKeepReading = vi.fn();

    render(
      <BookCompletedModal
        title="The Inner Game of Tennis"
        author="W. Timothy Gallwey"
        totalPages={145}
        highlightsCount={6}
        meaningsCount={3}
        onBackToLibrary={onBackToLibrary}
        onKeepReading={onKeepReading}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Book finished!' })).toBeInTheDocument();
    expect(screen.getByText('The Inner Game of Tennis')).toBeInTheDocument();
    expect(screen.getByText('145')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Back to bookshelf/i }));
    expect(onBackToLibrary).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Keep reading' }));
    expect(onKeepReading).toHaveBeenCalledTimes(1);
  });
});
