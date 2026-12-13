import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('shows the Supabase setup guide when environment variables are not configured', () => {
    render(<App />);
    expect(screen.getByText('Connect your Supabase project')).toBeInTheDocument();
    expect(screen.getByText(/1\. Create your local \.env file/i)).toBeInTheDocument();
  });
});
