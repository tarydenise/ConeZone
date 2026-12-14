import type { Role } from './nav';

/** What the crew rules need to know about one person on a job. */
export interface CrewSortable {
  name: string;
  isJobSupervisor: boolean;
}

/** The job supervisor first, then everyone else by name (FR-16). Returns a new array. */
export function sortCrew<T extends CrewSortable>(crew: readonly T[]): T[] {
  return [...crew].sort(
    (a, b) => Number(b.isJobSupervisor) - Number(a.isJobSupervisor) || a.name.localeCompare(b.name),
  );
}

/** Only people whose account role is Supervisor can be the job supervisor (FR-6). */
export function canBeJobSupervisor(role: Role | undefined): boolean {
  return role === 'supervisor';
}
