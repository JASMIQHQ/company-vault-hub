const buildEnv = import.meta.env as ImportMetaEnv & { VERCEL_ENV?: string };

export const featureFlags = {
  tenderDetailsEditor: import.meta.env.DEV || buildEnv.VERCEL_ENV === "preview",
  tenderTaskWorkflow: import.meta.env.DEV,
  performanceInsights: import.meta.env.DEV,
  tenderOutcomeLearning: import.meta.env.DEV,
  affidavitWorkflow: import.meta.env.DEV,
  proposalStudio: import.meta.env.DEV || buildEnv.VERCEL_ENV === "preview",
} as const;
