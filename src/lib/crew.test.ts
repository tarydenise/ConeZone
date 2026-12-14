import { describe, it, expect } from 'vitest';
import { sortCrew, canBeJobSupervisor } from './crew.js';

describe('sortCrew', () => {
  it('puts the job supervisor first, then sorts by name', () => {
    const crew = [
      { name: 'Wes', isJobSupervisor: false },
      { name: 'Sam', isJobSupervisor: true },
      { name: 'Ann', isJobSupervisor: false },
    ];
    expect(sortCrew(crew).map((c) => c.name)).toEqual(['Sam', 'Ann', 'Wes']);
  });

  it('sorts by name when there is no job supervisor', () => {
    const crew = [
      { name: 'Wes', isJobSupervisor: false },
      { name: 'Ann', isJobSupervisor: false },
    ];
    expect(sortCrew(crew).map((c) => c.name)).toEqual(['Ann', 'Wes']);
  });

  it('does not change the list it was given', () => {
    const crew = [
      { name: 'Wes', isJobSupervisor: false },
      { name: 'Ann', isJobSupervisor: true },
    ];
    sortCrew(crew);
    expect(crew[0]?.name).toBe('Wes');
  });
});

describe('canBeJobSupervisor', () => {
  it('allows only the Supervisor role (FR-6)', () => {
    expect(canBeJobSupervisor('supervisor')).toBe(true);
    expect(canBeJobSupervisor('field_worker')).toBe(false);
    expect(canBeJobSupervisor('dispatcher')).toBe(false);
    expect(canBeJobSupervisor(undefined)).toBe(false);
  });
});
