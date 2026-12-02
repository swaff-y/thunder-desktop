import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captureInGuest,
  iafdCaptureScript,
  iafdImageData,
  iafdMatchupsUrl,
  iafdPersonId,
  iafdUrl,
  parseCapture,
  parseIafdPerson,
  type IafdCapture
} from '../iafdPerson'

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const PERSON_URL = 'https://www.iafd.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b'

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8')
}

function capture(overrides: Partial<IafdCapture> = {}): IafdCapture {
  return {
    href: PERSON_URL,
    person: fixture('person.html'),
    matchups: fixture('matchups.html'),
    headshot: iafdImageData(JPEG),
    ...overrides
  }
}

describe('iafdPersonId', () => {
  it.each([
    PERSON_URL,
    'https://iafd.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b',
    'http://www.iafd.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b/jay-rock.htm'
  ])('accepts %s', (url) => {
    expect(iafdPersonId(url)).toBe('541e877d-798b-4274-a151-c9e5b360ee0b')
  })

  it.each([
    'https://www.iafd.com/title.rme/id=a5080898-d62e-42fc-8964-0ca1efcbd43b',
    'https://www.iafd.com/matchups.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b',
    'https://iafd.com.evil.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b',
    'https://example.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b',
    'https://www.iafd.com/person.rme/',
    'javascript:alert(1)',
    'not a url'
  ])('rejects %s', (url) => {
    expect(iafdPersonId(url)).toBeNull()
  })
})

describe('iafdMatchupsUrl', () => {
  it('points at the matchups page for the same id', () => {
    const id = iafdPersonId(PERSON_URL)!
    expect(iafdMatchupsUrl(id)).toBe(
      'https://www.iafd.com/matchups.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b'
    )
  })
})

describe('iafdUrl', () => {
  const base = 'https://www.iafd.com/person.rme/id=x'

  it('resolves a relative URL against the base', () => {
    expect(iafdUrl('/distrib.rme/distrib=1/a.htm', base)).toBe(
      'https://www.iafd.com/distrib.rme/distrib=1/a.htm'
    )
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://evil.example/x',
    'https://iafd.com.evil.com/x',
    '',
    null
  ])('rejects %s', (raw) => {
    expect(iafdUrl(raw, base)).toBeNull()
  })
})

describe('parseIafdPerson on the saved pages', () => {
  const person = parseIafdPerson(capture())

  it('reads the name and headshot', () => {
    expect(person?.name).toBe('Jay Rock')
    expect(person?.headshot).toEqual({
      src: JPEG,
      caption: 'Photo Copyright/Courtesy of nubiles.net'
    })
  })

  it('reads vitals from both columns, keeping "No data" and line breaks', () => {
    const vitals = person?.vitals ?? []
    expect(vitals).toContainEqual({ label: 'AKA', value: 'Jason\nJay\nJayrock' })
    expect(vitals).toContainEqual({ label: 'Birthday', value: 'No data' })
    expect(vitals).toContainEqual({ label: 'Gender', value: 'Man' })
    expect(vitals).toContainEqual({ label: 'Nationality', value: 'American' })
    expect(vitals).toContainEqual({ label: 'Tattoos', value: 'Full sleeve right arm' })
    expect(vitals.map((v) => v.label)).not.toContain('AVN Awards')
  })

  it('reads every performer credit with its six cells', () => {
    expect(person?.credits).toHaveLength(905)
    expect(person?.credits[0]).toEqual({
      title: {
        text: '"I Get to Cum Inside You..." Katerina Keeps Ending Up In The Punishment Corner',
        href: 'https://www.iafd.com/title.rme/id=a5080898-d62e-42fc-8964-0ca1efcbd43b'
      },
      year: '2026',
      distributor: {
        text: 'familystrokes.com',
        href: 'https://www.iafd.com/distrib.rme/distrib=7452/familystrokes%2ecom.htm'
      },
      notes: '',
      rev: { text: '', href: null },
      formats: { text: 'O', href: 'https://www.iafd.com/buymovie.rme/MovieID=1216236' }
    })
  })

  it('reads every partner from the matchups page', () => {
    expect(person?.pairings).toHaveLength(475)
    expect(person?.pairings[0]).toEqual({
      link: {
        text: 'Abby Lee Brazil',
        href: 'https://www.iafd.com/person.rme/id=9c0fbc56-0c12-4440-b297-7ef3a83b15a7'
      },
      aka: 'Camile (netvideogirls.com)'
    })
  })

  it('has no pairings without the matchups page, and no headshot without image data', () => {
    const bare = parseIafdPerson(capture({ matchups: null, headshot: null }))
    expect(bare?.pairings).toEqual([])
    expect(bare?.headshot).toBeNull()
    expect(bare?.credits).toHaveLength(905)
  }, 20_000)
})

describe('parseIafdPerson on a changed page', () => {
  it('is null when the sections are gone', () => {
    const html = '<html><body><h1>Jay Rock</h1><div class="ad">buy</div></body></html>'
    expect(parseIafdPerson(capture({ person: html, headshot: null }))).toBeNull()
  })
})

describe('iafdImageData', () => {
  it('accepts a base64 jpeg data URL', () => {
    expect(iafdImageData(JPEG)).toBe(JPEG)
  })

  it.each([
    'https://www.iafd.com/graphics/headshots/a.jpg',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'javascript:alert(1)',
    'data:image/jpeg;base64,',
    42,
    null
  ])('rejects %s', (raw) => {
    expect(iafdImageData(raw)).toBeNull()
  })
})

describe('parseCapture', () => {
  const valid = { href: PERSON_URL, person: '<p></p>', matchups: null, headshot: null }

  it('accepts a well-formed capture', () => {
    expect(parseCapture(valid)).toEqual(valid)
  })

  it('turns an invalid headshot string into null instead of rejecting', () => {
    expect(parseCapture({ ...valid, headshot: 'https://www.iafd.com/a.jpg' })?.headshot).toBeNull()
    expect(parseCapture({ ...valid, headshot: JPEG })?.headshot).toBe(JPEG)
  })

  it.each([
    ['the headshot is not a string', { ...valid, headshot: 7 }],
    ['the matchups are not a string', { ...valid, matchups: 7 }],
    ['the page is missing', { href: PERSON_URL }],
    ['the result is not an object', 'nope'],
    ['the result is null', null]
  ])('rejects a capture when %s', (_label, value) => {
    expect(parseCapture(value)).toBeNull()
  })
})

describe('captureInGuest', () => {
  const MATCHUPS = 'https://www.iafd.com/matchups.rme/id=x'
  const IMAGE = 'https://www.iafd.com/graphics/headshots/a.jpg'

  type Reply = { ok: boolean; text?: string; blob?: Blob } | Error

  function stubGuest(replies: Record<string, Reply>, headshotSrc: string | null = IMAGE): void {
    vi.stubGlobal('location', { href: PERSON_URL })
    vi.stubGlobal('document', {
      querySelector: () => (headshotSrc === null ? null : { src: headshotSrc })
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const reply = replies[url]
        if (reply === undefined || reply instanceof Error) {
          return Promise.reject(reply ?? new Error(`unexpected ${url}`))
        }
        return Promise.resolve({
          ok: reply.ok,
          text: () => Promise.resolve(reply.text ?? ''),
          blob: () => Promise.resolve(reply.blob ?? new Blob([]))
        })
      })
    )
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the page, the matchups and the headshot as a data URL', async () => {
    stubGuest({
      [PERSON_URL]: { ok: true, text: '<h1>A</h1>' },
      [MATCHUPS]: { ok: true, text: '<p>m</p>' },
      [IMAGE]: { ok: true, blob: new Blob(['abc'], { type: 'image/jpeg' }) }
    })

    expect(await captureInGuest(MATCHUPS)).toEqual({
      href: PERSON_URL,
      person: '<h1>A</h1>',
      matchups: '<p>m</p>',
      headshot: 'data:image/jpeg;base64,YWJj'
    })
  })

  it('gives each request a timeout signal', async () => {
    stubGuest({
      [PERSON_URL]: { ok: true },
      [MATCHUPS]: { ok: true },
      [IMAGE]: { ok: true }
    })
    await captureInGuest(MATCHUPS)

    const calls = vi.mocked(fetch).mock.calls
    expect(calls).toHaveLength(3)
    for (const [, init] of calls) expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('has a null headshot when the image fetch fails, and when the page has none', async () => {
    stubGuest({ [PERSON_URL]: { ok: true }, [MATCHUPS]: { ok: true }, [IMAGE]: { ok: false } })
    expect(await captureInGuest(MATCHUPS)).toMatchObject({ headshot: null })

    stubGuest({ [PERSON_URL]: { ok: true }, [MATCHUPS]: { ok: true }, [IMAGE]: new Error('x') })
    expect(await captureInGuest(MATCHUPS)).toMatchObject({ headshot: null })

    stubGuest({ [PERSON_URL]: { ok: true }, [MATCHUPS]: { ok: true } }, null)
    expect(await captureInGuest(MATCHUPS)).toMatchObject({ headshot: null })
  })

  it('has null matchups when that page is not ok or fails', async () => {
    stubGuest({ [PERSON_URL]: { ok: true }, [MATCHUPS]: { ok: false }, [IMAGE]: { ok: false } })
    expect(await captureInGuest(MATCHUPS)).toMatchObject({ matchups: null })

    stubGuest({ [PERSON_URL]: { ok: true }, [MATCHUPS]: new Error('x'), [IMAGE]: { ok: false } })
    expect(await captureInGuest(MATCHUPS)).toMatchObject({ matchups: null })
  })

  it('rejects when the person page fetch fails', async () => {
    stubGuest({ [PERSON_URL]: new Error('timeout'), [MATCHUPS]: { ok: true } }, null)
    await expect(captureInGuest(MATCHUPS)).rejects.toThrow('timeout')
  })
})

describe('iafdCaptureScript', () => {
  it('is a self-contained call of the guest function with the matchups URL', () => {
    const script = iafdCaptureScript(iafdPersonId(PERSON_URL)!)

    expect(script.startsWith('(')).toBe(true)
    expect(
      script.endsWith(
        ')("https://www.iafd.com/matchups.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b")'
      )
    ).toBe(true)
    expect(script).not.toContain('__awaiter')
  })
})
