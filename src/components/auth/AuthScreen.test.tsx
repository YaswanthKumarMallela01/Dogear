import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TurnstileVerificationError } from '../../lib/amygdalaTurnstile';
import { AuthScreen } from './AuthScreen';

describe('AuthScreen', () => {
  it('validates email and 8-char password before calling onVerifyPopup or signIn', async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn().mockResolvedValue(true);
    const onSignUp = vi.fn().mockResolvedValue(true);
    const onVerifyPopup = vi.fn().mockResolvedValue('ts_signin_token');

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={onSignIn}
        onSignUp={onSignUp}
        onVerifyPopup={onVerifyPopup}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('valid email');
    expect(onVerifyPopup).not.toHaveBeenCalled();
    expect(onSignIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Password'), '1234567');
    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('at least 8 characters');
    expect(onVerifyPopup).not.toHaveBeenCalled();
    expect(onSignIn).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));
    expect(onVerifyPopup).toHaveBeenCalledTimes(1);
    expect(onSignIn).toHaveBeenCalledWith('reader@example.com', 'secret123', 'ts_signin_token');
  });

  it('requires Name on sign-up, verifies via popup in-page, and falls back on popup block', async () => {
    const user = userEvent.setup();
    const onSignUp = vi.fn().mockResolvedValue(true);
    const onVerifyPopup = vi
      .fn()
      .mockRejectedValueOnce(
        new TurnstileVerificationError('Popup blocked.', { popupBlocked: true }),
      )
      .mockResolvedValueOnce('ts_popup_token');
    const onVerifyInTab = vi.fn();

    render(
      <AuthScreen
        error={null}
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={onSignUp}
        onVerifyPopup={onVerifyPopup}
        onVerifyInTab={onVerifyInTab}
        onClearMessages={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Create account' }));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: /Verify & create account/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/enter your name/i);
    expect(onVerifyPopup).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), 'Yashwanth');
    await user.click(screen.getByRole('button', { name: /Verify & create account/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/popup blocked/i);
    expect(screen.getByRole('button', { name: /Verify in this tab/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Verify & create account/i }));
    expect(onVerifyPopup).toHaveBeenCalledTimes(2);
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

  it('restores draft fields and submits token after returning from same-tab verification', async () => {
    const user = userEvent.setup();
    const onSignUp = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        initialTurnstileToken="ts_redirect_token"
        initialAuthDraft={{
          mode: 'signup',
          name: 'Yashwanth',
          email: 'new@example.com',
          password: 'secret123',
        }}
        onSignIn={vi.fn()}
        onSignUp={onSignUp}
        onVerifyInTab={vi.fn()}
        onClearMessages={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Name')).toHaveValue('Yashwanth');
    expect(screen.getByLabelText('Email')).toHaveValue('new@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('secret123');
    expect(screen.getByText(/Human verification complete/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(onSignUp).toHaveBeenCalledWith(
      'new@example.com',
      'secret123',
      'Yashwanth',
      'ts_redirect_token',
    );
  });

  it('triggers same-tab verification on login when 403 Turnstile is required', async () => {
    const user = userEvent.setup();
    const onVerifyInTab = vi.fn();

    render(
      <AuthScreen
        error="Turnstile verification required."
        notice={null}
        loginRequiresTurnstile
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onVerifyInTab={onVerifyInTab}
        onClearMessages={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));

    expect(onVerifyInTab).toHaveBeenCalledWith({
      mode: 'signin',
      name: '',
      email: 'reader@example.com',
      password: 'secret123',
    });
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
  }, 15_000);

  it('shows a prominent focal spotlight dialog for revoked/blocked sessions and keeps a top banner after dismiss', async () => {
    const user = userEvent.setup();

    render(
      <AuthScreen
        error="This user has been blocked by Amygdala."
        errorCode="USER_BLOCKED_BY_AMYGDALA"
        notice={null}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onClearMessages={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Account blocked by Amygdala')).toBeInTheDocument();
    expect(screen.getByText('This user has been blocked by Amygdala.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Got it — sign in again/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('This user has been blocked by Amygdala.');
  });

  it('renders Email OTP verification naming project and masked email, and supports verify & resend', async () => {
    const user = userEvent.setup();
    const onVerifyOtp = vi.fn().mockResolvedValue(true);
    const onResendOtp = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        otpChallenge={{
          mode: 'login',
          token: 'otp_1',
          email: 'reader@example.com',
          maskedEmail: 'r***@example.com',
          projectName: 'Dogear',
        }}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onVerifyOtp={onVerifyOtp}
        onResendOtp={onResendOtp}
        onCancelOtp={vi.fn()}
        onClearMessages={vi.fn()}
      />,
    );

    expect(screen.getByText('Verify your email code')).toBeInTheDocument();
    expect(
      screen.getByText(/Enter the 6-digit verification code for/i),
    ).toHaveTextContent('Dogear');
    expect(screen.getByText('r***@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Resend code' }));
    expect(onResendOtp).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText('6-digit email OTP code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify code' }));
    expect(onVerifyOtp).toHaveBeenCalledWith('123456');
  });

  it('renders OAuth MFA challenge accepting 6-digit TOTP or recovery code', async () => {
    const user = userEvent.setup();
    const onVerifyOAuthMfa = vi.fn().mockResolvedValue(true);

    render(
      <AuthScreen
        error={null}
        notice={null}
        oauthMfaChallenge={{ mfaToken: 'mfa_oauth_1' }}
        onSignIn={vi.fn()}
        onSignUp={vi.fn()}
        onVerifyOAuthMfa={onVerifyOAuthMfa}
        onCancelOAuthMfa={vi.fn()}
        onClearMessages={vi.fn()}
      />,
    );

    expect(screen.getByText('Two-factor verification')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Authenticator or recovery code'), 'ABCD-EFGH');
    await user.click(screen.getByRole('button', { name: /Verify & sign in/i }));
    expect(onVerifyOAuthMfa).toHaveBeenCalledWith('ABCD-EFGH');
  });
});
