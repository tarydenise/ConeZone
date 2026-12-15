import { describe, it, expect } from 'vitest';
import { normalizeEmail, validateProfile, validateSignup, safeRedirectPath, validatePassword } from './validation.js';

describe('validateSignup', () => {
  it('accepts valid input', () => {
    expect(validateSignup({ name: 'Jo', email: 'jo@example.com', password: '12345678' })).toEqual({});
  });
  it('rejects a 7-character password', () => {
    expect(validateSignup({ name: 'Jo', email: 'jo@example.com', password: '1234567' }).password).toBeDefined();
  });
  it('rejects a bad email', () => {
    expect(validateSignup({ name: 'Jo', email: 'nope', password: '12345678' }).email).toBeDefined();
  });
  it('rejects a missing name', () => {
    expect(validateSignup({ name: '', email: 'jo@example.com', password: '12345678' }).name).toBeDefined();
  });
  it('rejects a name containing only spaces', () => {
    expect(validateSignup({ name: '   ', email: 'jo@example.com', password: '12345678' }).name).toBeDefined();
  });
});

describe('validateProfile', () => {
  it('accepts valid profile values', () => {
    expect(validateProfile({ name: 'Jo Doe', phone: '+1 (555) 123-4567', certifications: 'ATSSA Flagger' })).toEqual({});
  });
  it('rejects an empty or too-long name', () => {
    expect(validateProfile({ name: ' ', phone: '', certifications: '' }).name).toBeDefined();
    expect(validateProfile({ name: 'a'.repeat(101), phone: '', certifications: '' }).name).toBeDefined();
  });
  it('rejects phone numbers with letters or more than 20 characters', () => {
    expect(validateProfile({ name: 'Jo', phone: '555-ABC', certifications: '' }).phone).toBeDefined();
    expect(validateProfile({ name: 'Jo', phone: '1'.repeat(21), certifications: '' }).phone).toBeDefined();
  });
  it('rejects certifications longer than 500 characters', () => {
    expect(validateProfile({ name: 'Jo', phone: '', certifications: 'x'.repeat(501) }).certifications).toBeDefined();
  });
});

describe('validatePassword', () => {
  it('accepts an 8-character password', () => {
    expect(validatePassword('12345678')).toBeUndefined();
  });
  it('rejects passwords shorter than 8 characters', () => {
    expect(validatePassword('1234567')).toBeDefined();
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Jo@Example.com ')).toBe('jo@example.com');
  });
});

describe('safeRedirectPath', () => {
  it('allows local paths', () => expect(safeRedirectPath('/jobs/view?id=5')).toBe('/jobs/view?id=5'));
  it('blocks outside links', () => expect(safeRedirectPath('//evil.com')).toBe('/'));
});