import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from './ThemeToggle';

describe('ThemeToggle', () => {
  it('switches between day and dark (night) mode', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(<ThemeToggle theme="day" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(onChange).toHaveBeenCalledWith('night');

    rerender(<ThemeToggle theme="night" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(onChange).toHaveBeenCalledWith('day');
  });
});
