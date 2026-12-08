// Minimal RFC 4180 CSV reader/writer with record offsets.
// Offsets let a write replace exactly one record's text and leave every other
// byte of the tracker untouched (the tracker rules forbid restructuring it).

export interface CsvRecord {
  fields: string[]
  start: number // offset of the record's first character
  end: number // offset just past the record (before its line break)
}

export function parseCsv(text: string): CsvRecord[] {
  const out: CsvRecord[] = []
  let i = 0
  const n = text.length
  if (text.charCodeAt(0) === 0xfeff) i = 1
  while (i < n) {
    const start = i
    const fields: string[] = []
    let field = ""
    let inQuotes = false
    let done = false
    while (i < n && !done) {
      const c = text[i]
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"'
            i += 2
          } else {
            inQuotes = false
            i++
          }
        } else {
          field += c
          i++
        }
      } else if (c === '"') {
        inQuotes = true
        i++
      } else if (c === ",") {
        fields.push(field)
        field = ""
        i++
      } else if (c === "\r" || c === "\n") {
        done = true
      } else {
        field += c
        i++
      }
    }
    fields.push(field)
    const end = i
    if (text[i] === "\r") i++
    if (text[i] === "\n") i++
    if (!(fields.length === 1 && fields[0] === "" && end === start)) out.push({ fields, start, end })
  }
  return out
}

export function csvField(v: string): string {
  return /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function csvLine(fields: string[]): string {
  return fields.map(csvField).join(",")
}
