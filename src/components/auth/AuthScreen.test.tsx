import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TurnstileVerificationError } from '../../lib/amygdalaTurnstile';
import { AuthScreen } from './AuthScreen';

describe('AuthScreen', () => {
  it('validates email and 8-char password before calling signIn', async () => {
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
    await user.type(screen.getByLabelText('Password'), '1234567');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('at least 8 characters');
    expect(onSignIn).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledWith('reader@example.com', 'secret123', undefined);
  });

  it('requires Name on sign-up, runs Amygdala popup verification, and handles popup-blocked fallback', async () => {
    const user = userEvent.setup();
    const onSignUp = vi.fn().mockResolvedValue(true);
    const onVerifyHuman = vi
      .fn()
      .mockRejectedValueOnce(
        new TurnstileVerificationError('Popup blocked.', { popupBlocked: true }),
      )
      .mockResolvedValueOnce('ts_popup_token');

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={onSignUp}
        onVerifyHuman={onVerifyHuman}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Create account' }));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/enter your name/i);
    expect(onSignUp).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), 'Yashwanth');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/popup blocked/i);
    expect(screen.getByRole('button', { name: /Verify in this tab/i })).toBeInTheDocument();
    expect(onSignUp).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(onVerifyHuman).toHaveBeenCalledWith('popup', 'signup');
    expect(onSignUp).toHaveBeenCalledWith(
      'new@example.com',
      'secret123',
      'Yashwanth',
      'ts_popup_token',
    );

    expect(screen.getByRole('link', { name: /Open source/i })).toHaveAttribute(
      'href',
      'https://github.com/YaswanthKumarMallela01/Dogear',
    );
    expect(screen.getByRole('link', { name: /Contact us/i })).toHaveAttribute(
      'href',
      'mailto:amygdala.auth@gmail.com',
    );
    expect(screen.queryByText('amygdala.auth@gmail.com')).not.toBeInTheDocument();
  });

  it('prompts for Amygdala verification on login when 403 Turnstile is required', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue(true);
    const onVerifyHuman = vi.fn().mockResolvedValue('ts_login_token');

    render(
      <AuthScreen
        error="Turnstile verification required."
        notice={null}
        loginRequiresTurnstile
        onSignIn={onSignIn}
        onSignUp={vi.fn()}
        onVerifyHuman={onVerifyHuman}
        onClearMessages={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: /Verify you're human & sign in/i }));

    expect(onVerifyHuman).toHaveBeenCalledWith('popup', 'signin');
    expect(onSignIn).toHaveBeenCalledWith('reader@example.com', 'secret123', 'ts_login_token');
  });

  it('triggers Google and GitHub OAuth callbacks cleanly', async () => {
    const user = userEvent.setup();
    const onOAuth = vi.fn();

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onOAuth={onOAuth}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Google' }));
    await user.click(screen.getByRole('button', { name: 'GitHub' }));
    expect(onOAuth).toHaveBeenNthCalledWith(1, 'google');
    expect(onOAuth).toHaveBeenNthCalledWith(2, 'github');
  });

  it('renders and submits the 6-digit MFA verification challenge', async () => {
    const user = userEvent.setup();
    const onVerifyMfa = vi.fn().mockResolvedValue(true);
    const onCancelMfa = vi.fn();

    render(
      <AuthScreen
        error={null}
        notice={null}
        mfaChallenge={{ mfaToken: 'mfa_tok_1', email: 'reader@example.com' }}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onVerifyMfa={onVerifyMfa}
        onCancelMfa={onCancelMfa}
        onClearMessages={vi.fn()}
      />,
    );

    expect(screen.getByText('Two-factor verification')).toBeInTheDocument();
    await user.type(screen.getByLabelText('6-digit verification code'), '654321');
    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));
    expect(onVerifyMfa).toHaveBeenCalledWith('654321');
  });

  it('handles forgot-password and reset-password flows', async () => {
    const user = userEvent.setup();
    const onRequestPasswordReset = vi.fn().mockResolvedValue(true);
    const onConfirmPasswordReset = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onRequestPasswordReset={onRequestPasswordReset}
        onConfirmPasswordReset={onConfirmPasswordReset}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset instructions' }));
    expect(onRequestPasswordReset).toHaveBeenCalledWith('reader@example.com');

    await user.click(screen.getByRole('button', { name: 'I have a reset token' }));
    await user.type(screen.getByLabelText('Reset token'), 'tok_abc');
    await user.type(screen.getByLabelText('New password'), 'newpass123');
    await user.type(screen.getByLabelText('Confirm password'), 'newpass123');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(onConfirmPasswordReset).toHaveBeenCalledWith('tok_abc', 'newpass123');
  });
});
