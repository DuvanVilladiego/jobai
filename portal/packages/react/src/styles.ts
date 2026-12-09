// Scoped styles (every selector under .jobai) so the components can live inside
// any admin panel without leaking or inheriting conflicting rules.
// Theme them from outside with the --jobai-* custom properties: docs/theming.md

export const STATUS_COLORS: Record<string, string> = {
  Pending: "#0ea5e9",
  Drafted: "#64748b",
  Active: "#3b82f6",
  Interview: "#f59e0b",
  Offer: "#8b5cf6",
  Hired: "#22c55e",
  "Rejected/Closed": "#ef4444",
  Discarded: "#a1a1aa",
}

export const CSS = `
.jobai{--ink:var(--jobai-ink,#0f172a);--muted:var(--jobai-muted,#64748b);--line:var(--jobai-line,#e2e8f0);
  --soft:var(--jobai-soft,#f8fafc);--bg:var(--jobai-bg,#f1f5f9);--accent:var(--jobai-accent,#2563eb);
  --surface:var(--jobai-surface,#fff);--hover:var(--jobai-hover,#eff6ff);--radius:var(--jobai-radius,10px);
  font-family:var(--jobai-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--ink);font-size:var(--jobai-font-size,14px);line-height:1.45}
.jobai-portal{background:var(--bg)}
.jobai *{box-sizing:border-box}
.jobai-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px 0}
.jobai-top h1{margin:0;font-size:20px}
.jobai-tabs{display:flex;gap:4px;padding:12px 20px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.jobai-tab{border:0;background:transparent;padding:9px 14px;border-radius:8px 8px 0 0;cursor:pointer;color:var(--muted);font:inherit;font-weight:600}
.jobai-tab[aria-selected=true]{background:var(--surface);color:var(--ink);box-shadow:0 -1px 0 var(--line) inset}
.jobai-body{padding:16px 20px 24px}
.jobai-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:16px}
.jobai-card{background:var(--surface);border-radius:var(--radius);padding:12px 14px;box-shadow:0 1px 3px rgba(0,0,0,.08);border-left:5px solid}
.jobai-num{font-size:26px;font-weight:700}.jobai-lbl{color:var(--muted);font-size:12px}
.jobai-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media (max-width:1000px){.jobai-grid{grid-template-columns:1fr}}
.jobai-panel{background:var(--surface);border-radius:var(--radius);padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.jobai-panel h3{margin:0 0 10px;font-size:14px}
.jobai-panel svg{width:100%;height:auto;font-size:12px}
.jobai-filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.jobai select,.jobai input,.jobai textarea{padding:7px 9px;border:1px solid var(--line);border-radius:8px;font:inherit;background:var(--surface);color:var(--ink)}
.jobai-btn{border:1px solid var(--line);background:var(--surface);border-radius:8px;padding:7px 12px;font:inherit;font-weight:600;cursor:pointer;color:var(--ink);text-decoration:none;display:inline-flex;align-items:center;gap:6px}
.jobai-btn:hover{background:var(--soft)}
.jobai-btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.jobai-btn.danger{color:#b91c1c}
.jobai-btn:disabled{opacity:.5;cursor:default}
.jobai-tablewrap{overflow-x:auto;background:var(--surface);border-radius:var(--radius);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.jobai table{border-collapse:collapse;width:100%;font-size:13px}
.jobai th,.jobai td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.jobai th{background:var(--soft);font-weight:600;white-space:nowrap}
.jobai tbody tr.jobai-click{cursor:pointer}.jobai tbody tr:hover{background:var(--hover)}
.jobai-pill{color:#fff;padding:2px 9px;border-radius:999px;font-size:12px;white-space:nowrap;display:inline-block}
.jobai-muted{color:var(--muted)}
.jobai-drawer{position:fixed;inset:0;background:rgba(15,23,42,.35);display:flex;justify-content:flex-end;z-index:1000}
.jobai-drawer-in{background:var(--bg);width:min(980px,100%);height:100%;overflow:auto;padding:18px 20px;box-shadow:-4px 0 18px rgba(0,0,0,.15)}
.jobai-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.jobai-pre{white-space:pre-wrap;font-size:13px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:12px;max-height:420px;overflow:auto;margin:0}
.jobai-doc{width:100%;height:640px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
.jobai-err{background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:8px 12px;border-radius:8px;margin-bottom:10px}
.jobai-bulk{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:8px 10px 0;margin-bottom:10px}
.jobai-ok{background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;padding:8px 12px;border-radius:8px;margin-bottom:10px}
`
