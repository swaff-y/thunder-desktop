/**
 * TD-106: the IAFD person page as data.
 *
 * The page is mostly ads, so the browser shows a view drawn from this typed
 * result instead of the page's own markup. Everything here is pure: HTML
 * strings in, a typed result out. The strings are parsed with `DOMParser`,
 * which is inert (no script runs, no image loads), and every URL that
 * survives is a branded `IafdUrl`, so nothing off iafd.com or non-http(s)
 * can reach an `href` or `src` downstream.
 */

export type IafdPersonId = string & { readonly __brand: 'IafdPersonId' }
export type IafdUrl = string & { readonly __brand: 'IafdUrl' }

export interface IafdLink {
  text: string
  href: IafdUrl | null
}

export interface IafdVital {
  label: string
  value: string
}

export interface IafdCredit {
  title: IafdLink
  year: string
  distributor: IafdLink
  notes: string
  rev: IafdLink
  formats: IafdLink
}

export interface IafdPairing {
  name: string
  person: IafdUrl | null
  headshot: IafdUrl | null
  aka: string | null
}

export interface IafdPerson {
  name: string
  headshot: { src: IafdUrl; caption: string | null } | null
  vitals: IafdVital[]
  credits: IafdCredit[]
  pairings: IafdPairing[]
}

const IAFD_HOSTS: ReadonlySet<string> = new Set(['iafd.com', 'www.iafd.com'])
const PERSON_PATH = /^\/person\.rme\/id=([^/?#]+)/

function parseUrl(raw: string, base?: string): URL | null {
  try {
    return new URL(raw, base)
  } catch {
    return null
  }
}

/** The id of an IAFD person page, or null for any other URL. */
export function iafdPersonId(url: string): IafdPersonId | null {
  const parsed = parseUrl(url)
  if (!parsed || !IAFD_HOSTS.has(parsed.hostname)) return null
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  const id = PERSON_PATH.exec(parsed.pathname)?.[1]
  return id ? (id as IafdPersonId) : null
}

export function iafdMatchupsUrl(id: IafdPersonId): IafdUrl {
  return `https://www.iafd.com/matchups.rme/id=${encodeURIComponent(id)}` as IafdUrl
}

/** Resolves `raw` against `base`, keeping only http(s) URLs on iafd.com. */
export function iafdUrl(raw: string | null, base: string): IafdUrl | null {
  if (raw === null || raw.trim() === '') return null
  const parsed = parseUrl(raw.trim(), base)
  if (!parsed || !IAFD_HOSTS.has(parsed.hostname)) return null
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  return parsed.href as IafdUrl
}

/** Text of `el` with each `<br>` as a line break and blank lines dropped. */
function linesOf(el: Element): string[] {
  const copy = el.cloneNode(true) as Element
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n')
  return (copy.textContent ?? '')
    .replaceAll(' ', ' ')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
}

function textOf(el: Element | null | undefined): string {
  return el ? linesOf(el).join(' ') : ''
}

function linkIn(cell: Element, base: string): IafdLink {
  return {
    text: textOf(cell),
    href: iafdUrl(cell.querySelector('a')?.getAttribute('href') ?? null, base)
  }
}

function parseVitals(doc: Document): IafdVital[] {
  const vitals: IafdVital[] = []
  for (const heading of doc.querySelectorAll('p.bioheading')) {
    if (heading.closest('#awards')) continue
    const data = heading.nextElementSibling
    if (!data?.classList.contains('biodata')) continue
    vitals.push({ label: textOf(heading), value: linesOf(data).join('\n') })
  }
  return vitals
}

function parseHeadshot(doc: Document, base: string): IafdPerson['headshot'] {
  const src = iafdUrl(doc.querySelector('#headshot img[src]')?.getAttribute('src') ?? null, base)
  if (!src) return null
  const caption = textOf(doc.querySelector('p.headshotcaption'))
  return { src, caption: caption === '' ? null : caption }
}

function parseCredits(doc: Document, base: string): IafdCredit[] {
  const credits: IafdCredit[] = []
  for (const row of doc.querySelectorAll('table#personal tbody tr')) {
    const cells = row.querySelectorAll(':scope > td')
    if (cells.length !== 6) continue
    const [title, year, distributor, notes, rev, formats] = Array.from(cells)
    credits.push({
      title: linkIn(title, base),
      year: textOf(year),
      distributor: linkIn(distributor, base),
      notes: textOf(notes),
      rev: linkIn(rev, base),
      formats: linkIn(formats, base)
    })
  }
  return credits
}

function parsePairings(html: string, base: string): IafdPairing[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const pairings: IafdPairing[] = []
  for (const row of doc.querySelectorAll('.row.memlight, .row.memdark')) {
    const name = textOf(row.querySelector('h3.matchuph3'))
    if (name === '') continue
    const akaBlock = row.querySelector('.matchupaka')?.cloneNode(true) as Element | undefined
    akaBlock?.querySelector('ul')?.remove()
    const aka = textOf(akaBlock).replace(/^AKA:\s*/i, '')
    pairings.push({
      name,
      person: iafdUrl(
        row.querySelector('a[href*="/person.rme/"]')?.getAttribute('href') ?? null,
        base
      ),
      headshot: iafdUrl(row.querySelector('img.matchuphs')?.getAttribute('src') ?? null, base),
      aka: aka === '' ? null : aka
    })
  }
  return pairings
}

/**
 * Null when the page yields no headshot, vitals or credits, which is what a
 * markup change on IAFD's side looks like. Pairings alone do not count: they
 * come from a second page and say nothing about the person page itself.
 */
export function parseIafdPerson(
  personHtml: string,
  matchupsHtml: string | null,
  baseUrl: string
): IafdPerson | null {
  const doc = new DOMParser().parseFromString(personHtml, 'text/html')
  const headshot = parseHeadshot(doc, baseUrl)
  const vitals = parseVitals(doc)
  const credits = parseCredits(doc, baseUrl)
  if (headshot === null && vitals.length === 0 && credits.length === 0) return null
  return {
    name: textOf(doc.querySelector('h1')),
    headshot,
    vitals,
    credits,
    pairings: matchupsHtml === null ? [] : parsePairings(matchupsHtml, baseUrl)
  }
}

/**
 * Script for `webview.executeJavaScript`. The guest fetches both pages itself,
 * so the requests carry its cookies and user agent. `location.href` is
 * re-fetched rather than reading the live DOM because `#personal` is a
 * DataTable whose saved state can hide rows.
 */
export function iafdCaptureScript(id: IafdPersonId): string {
  const matchups = JSON.stringify(iafdMatchupsUrl(id))
  return `(async () => ({
  href: location.href,
  person: await (await fetch(location.href)).text(),
  matchups: await fetch(${matchups}).then((r) => (r.ok ? r.text() : null)).catch(() => null)
}))()`
}
