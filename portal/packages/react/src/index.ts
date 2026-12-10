"use client"

// jobai-portal-react: use the ready-made <JobAIPortal>, or build your own panel
// from the pieces below inside a <JobAIProvider>. One doc per component: docs/README.md

// Ready-made panel
export { JobAIPortal, JOBAI_TABS, DEFAULT_TAB_LABELS, type JobAIPortalProps, type JobAITab, type JobAICustomTab } from "./JobAIPortal.js"

// Plumbing: provider, hooks, stylesheet
export {
  JobAIProvider,
  JobAIStyles,
  useApplications,
  useJobAIClient,
  useNotifyChanged,
  type ApplicationsState,
  type JobAIProviderProps,
} from "./context.js"

// Applications
export { ApplicationsTable, APPLICATION_COLUMNS, BATCH_MAX, type ApplicationColumn, type ApplicationsTableProps } from "./ApplicationsTable.js"
export { ApplicationDrawer, type ApplicationDrawerProps } from "./ApplicationDrawer.js"

// Dashboard and charts
export { Dashboard, StatCards, StatusChart, SectorChart, ChannelChart, FunnelChart, ChartPanel, Doughnut, HBars, type StatsProps } from "./charts.js"

// Other sections
export { Pipeline, type PipelineProps } from "./Pipeline.js"
export { PrepareProgress, askNotificationPermission, type PrepareProgressProps } from "./PrepareProgress.js"
export { Mail, type MailProps } from "./Mail.js"
export { PreferencesForm, type PreferencesFormProps } from "./Preferences.js"
export { ProfileFiles, type ProfileFilesProps } from "./Profile.js"
export { RefreshButton, SyncButton, type ButtonProps } from "./Toolbar.js"

// API client and data types
export { JobAIClient, STATUSES } from "./api.js"
export { CSS as JOBAI_CSS, STATUS_COLORS } from "./styles.js"
export type { Application, ApplyKit, Bucket, GmailScanJob, DocRef, PipelineJob, PrepareStatus, Preferences, PreferencesResponse, ProfileFileStatus, Proposal, Stats } from "./api.js"
