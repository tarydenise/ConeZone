import { describe, it, expect } from 'vitest';
import { navFor, homeFor, type Role } from './nav.ts';

const EXPECTED: Record<Role, { links: string[]; home: string }> = {
  field_worker: { links: ['My Jobs', 'Profile', 'Announcements'], home: '/my-jobs' },
  supervisor: { links: ['My Jobs', 'Profile', 'Announcements'], home: '/my-jobs' },
  dispatcher: { links: ['Jobs', 'Profile', 'Announcements'], home: '/jobs' },
  admin: { links: ['Jobs', 'Profile', 'Announcements', 'Users'], home: '/jobs' },
};

describe('navigation by role', () => {
  for (const [role, { links, home }] of Object.entries(EXPECTED) as [Role, { links: string[]; home: string }][]) {
    it(`${role} sees ${links.join(', ')}`, () => {
      expect(navFor(role).map((item) => item.label)).toEqual(links);
    });
    it(`${role} starts on ${home}`, () => {
      expect(homeFor(role)).toBe(home);
    });
  }
});