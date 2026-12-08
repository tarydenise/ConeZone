export const STATUS_LABELS = {
  open: 'Open',
  staffed: 'Staffed',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const;

// Derived union type of all valid statuses ('open' | 'staffed' | ...)
export type JobStatus = keyof typeof STATUS_LABELS;

// Target statuses that can be set manually ('in_progress' | 'completed' | 'cancelled')
export type ManualNextStatus = Exclude<JobStatus, 'open' | 'staffed'>;

/** Completed and cancelled jobs are final: no edits, no status changes. */
export function isFinal(status: JobStatus): boolean {
  return status === 'completed' || status === 'cancelled';
}

// Status changes a person can make by hand (F6). Open and Staffed are set automatically in F7.
export const STATUS_CHANGES: Record<ManualNextStatus, readonly JobStatus[]> = {
  in_progress: ['open', 'staffed'],
  completed: ['in_progress'],
  cancelled: ['open', 'staffed', 'in_progress'],
};

/** Which statuses a job can be changed to from its current status. */
export function allowedStatusChanges(status: JobStatus): ManualNextStatus[] {
  return (Object.keys(STATUS_CHANGES) as ManualNextStatus[]).filter((to) =>
    STATUS_CHANGES[to].includes(status)
  );
}