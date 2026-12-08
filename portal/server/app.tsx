// Entry for the standalone page. Built into server/public/app.js by `bun run build:app`.
import { createRoot } from "react-dom/client"
import { JobAIPortal } from "../packages/react/src/index.ts"

declare global {
  interface Window {
    JOBAI_TOKEN?: string
  }
}

createRoot(document.getElementById("root")!).render(<JobAIPortal apiBase="/api/jobai" token={window.JOBAI_TOKEN || undefined} />)
