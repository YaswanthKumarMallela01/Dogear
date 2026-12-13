import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as envModule from './lib/env';
import App from './App';

describe('App', () => {
  it('shows the Supabase setup guide when environment variables are not configured', () => {
    const spy = vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: '',
      supabaseAnonKey: '',
      isConfigured: false,
    });

    try {
      render(<App />);
      expect(screen.getByText('Connect your Supabase project')).toBeInTheDocument();
      expect(screen.getByText(/1\. Create your local \.env file/i)).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});
