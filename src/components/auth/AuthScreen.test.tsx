import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthScreen } from './AuthScreen';

describe('AuthScreen', () => {
  it('validates email and password before calling signIn', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue(true);
    const onSignUp = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={onSignIn}
        onSignUp={onSignUp}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('valid email');
    expect(onSignIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Password'), '123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('at least 6 characters');
    expect(onSignIn).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledWith('reader@example.com', 'secret123');
  });

  it('switches to sign-up mode and submits new account details', async () => {
    const user = userEvent.setup();
    const onSignUp = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={onSignUp}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Create account' }));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(onSignUp).toHaveBeenCalledWith('new@example.com', 'secret123');
  });
});
