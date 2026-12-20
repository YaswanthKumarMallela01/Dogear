import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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

  it('requires Name on sign-up and enforces Turnstile when configured', async () => {
    const user = userEvent.setup();
    const onSignUp = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        turnstileSiteKey="0x4AAAAAA_TEST_SITEKEY"
        onSignIn={vi.fn()}
        onSignUp={onSignUp}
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

    expect(screen.getByRole('alert')).toHaveTextContent(/security check/i);
    expect(onSignUp).not.toHaveBeenCalled();

    expect(screen.getByRole('link', { name: /Open source/i })).toHaveAttribute(
      'href',
      'https://github.com/YaswanthKumarMallela01/Dogear',
    );
    expect(screen.getByRole('link', { name: /amygdala\.auth@gmail\.com/i })).toHaveAttribute(
      'href',
      'mailto:amygdala.auth@gmail.com',
    );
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
