import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Avatar } from '../components/common/Avatar';

describe('Avatar Component', () => {
  it('renders initials when no image src is provided', () => {
    render(<Avatar name="John Doe" size="md" />);
    expect(screen.getByText('JD')).toBeDefined();
  });

  it('renders single initial when name has one word', () => {
    render(<Avatar name="Admin" size="sm" />);
    expect(screen.getByText('AD')).toBeDefined();
  });

  it('renders question mark fallback when name is empty', () => {
    render(<Avatar name="" size="sm" />);
    expect(screen.getByText('?')).toBeDefined();
  });

  it('renders image when valid src is provided', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    render(<Avatar src={dataUrl} name="Dr. Smith" size="lg" />);
    const img = screen.getByRole('img');
    expect(img).toBeDefined();
    expect(img.getAttribute('src')).toBe(dataUrl);
    expect(img.getAttribute('alt')).toBe('Dr. Smith');
  });

  it('falls back to initials when image fails to load', () => {
    render(<Avatar src="invalid-url.png" name="Sarah Connor" size="xl" />);
    const img = screen.getByRole('img');
    fireEvent.error(img);
    expect(screen.getByText('SC')).toBeDefined();
  });
});
