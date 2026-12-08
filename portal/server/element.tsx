// <jobai-portal>: the portal as a Web Component, so any host page loads it at
// runtime with one <script> tag, whatever framework the host uses. Built into
// server/public/jobai-portal.js by `bun run build:element` and served by the
// local server. React is bundled inside: the host's own React (or none) is never
// touched, and the portal renders into a Shadow DOM so neither side's CSS leaks.
//
//   <script type="module" src="http://127.0.0.1:4317/jobai-portal.js"></script>
//   <jobai-portal api-base="http://127.0.0.1:4317/api/jobai" token="..." show-header="false"></jobai-portal>
//
// Attributes: api-base (required), token, title, show-header ("false" hides it),
// tabs (comma list: dashboard,applications,pipeline,mail,preferences,profile).
// The element dispatches "jobai:ready" once mounted.

import { createRoot, type Root } from "react-dom/client"
import { JobAIPortal, type JobAITab } from "../packages/react/src/index.ts"

const TABS: JobAITab[] = ["dashboard", "applications", "pipeline", "mail", "preferences", "profile"]
const ATTRS = ["api-base", "token", "title", "show-header", "tabs"] as const

class JobAIPortalElement extends HTMLElement {
  static observedAttributes = [...ATTRS]
  private root: Root | null = null

  connectedCallback() {
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" })
    this.root ??= createRoot(shadow)
    this.render()
    this.dispatchEvent(new CustomEvent("jobai:ready", { bubbles: true, composed: true }))
  }

  disconnectedCallback() {
    this.root?.unmount()
    this.root = null
  }

  attributeChangedCallback() {
    if (this.root) this.render()
  }

  private render() {
    const apiBase = this.getAttribute("api-base")
    if (!apiBase) {
      this.root!.render(<p style={{ font: "14px system-ui", color: "#b91c1c" }}>jobai-portal: missing the api-base attribute.</p>)
      return
    }
    const tabs = (this.getAttribute("tabs") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter((t): t is JobAITab => (TABS as string[]).includes(t))
    this.root!.render(
      <JobAIPortal
        apiBase={apiBase}
        token={this.getAttribute("token") || undefined}
        title={this.getAttribute("title") || undefined}
        showHeader={this.getAttribute("show-header") !== "false"}
        tabs={tabs.length ? tabs : undefined}
      />,
    )
  }
}

if (!customElements.get("jobai-portal")) customElements.define("jobai-portal", JobAIPortalElement)
