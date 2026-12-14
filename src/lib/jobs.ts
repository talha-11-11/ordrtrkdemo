/**
 * Everyone who works for the business is staff. The JOB decides what their app login can do:
 * Rider → route + cash + own attendance; Manager → office work + own attendance;
 * every other job → own attendance only.
 */
export const JOBS = [
  { job: "Rider", role: "rider", access: "Route, deliveries, cash + own attendance" },
  { job: "Manager", role: "manager", access: "Office work (customers, bills, payments, attendance) + own attendance" },
  { job: "Helper", role: "staff", access: "Own attendance only" },
  { job: "Plant operator", role: "staff", access: "Own attendance only" },
  { job: "Driver", role: "staff", access: "Own attendance only" },
  { job: "Other", role: "staff", access: "Own attendance only" },
] as const;
export const roleForJob = (job: string) => JOBS.find((j) => j.job.toLowerCase() === job.trim().toLowerCase())?.role ?? "staff";
export const accessForJob = (job: string) => JOBS.find((j) => j.job.toLowerCase() === job.trim().toLowerCase())?.access ?? "Own attendance only";
