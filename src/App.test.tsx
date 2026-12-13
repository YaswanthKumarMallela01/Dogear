import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('renders the Dogear scaffold shell', () => {
    render(<App />);
    expect(screen.getByText('Dogear')).toBeInTheDocument();
    expect(screen.getByText('A calm place for your PDF books.')).toBeInTheDocument();
  });
});
