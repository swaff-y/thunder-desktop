import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  iafdCaptureScript,
  iafdImageData,
  iafdMatchupsUrl,
  iafdPersonId,
  iafdUrl,
  parseIafdPerson
} from '../iafdPerson'

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const PERSON_URL = 'https://www.iafd.com/person.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b'

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8')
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
  const person = parseIafdPerson(
    fixture('person.html'),
    fixture('matchups.html'),
    PERSON_URL,
    iafdImageData(JPEG)
  )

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
      name: 'Abby Lee Brazil',
      person: 'https://www.iafd.com/person.rme/id=9c0fbc56-0c12-4440-b297-7ef3a83b15a7',
      aka: 'Camile (netvideogirls.com)'
    })
  })

  it('has no pairings when the matchups page was not fetched', () => {
    expect(parseIafdPerson(fixture('person.html'), null, PERSON_URL, null)?.pairings).toEqual([])
  })

  it('has no headshot, and no caption, without image data', () => {
    const bare = parseIafdPerson(fixture('person.html'), null, PERSON_URL, null)
    expect(bare?.headshot).toBeNull()
    expect(bare?.credits).toHaveLength(905)
  })
})

describe('parseIafdPerson on a changed page', () => {
  it('is null when the sections are gone', () => {
    const html = '<html><body><h1>Jay Rock</h1><div class="ad">buy</div></body></html>'
    expect(parseIafdPerson(html, fixture('matchups.html'), PERSON_URL, null)).toBeNull()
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

describe('iafdCaptureScript', () => {
  it('fetches the page and the matchups page for the id', () => {
    const script = iafdCaptureScript(iafdPersonId(PERSON_URL)!)
    expect(script).toContain('fetch(location.href)')
    expect(script).toContain('Promise.all')
    expect(script).toContain("document.querySelector('#headshot img')")
    expect(script).toContain(
      '"https://www.iafd.com/matchups.rme/id=541e877d-798b-4274-a151-c9e5b360ee0b"'
    )
  })
})
