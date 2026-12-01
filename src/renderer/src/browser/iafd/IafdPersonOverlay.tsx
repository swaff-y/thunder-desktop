import type { MouseEvent } from 'react'
import type { IafdLink, IafdPerson, IafdUrl } from './iafdPerson'
import type { IafdViewState } from './useIafdPersonView'

/**
 * TD-106: the filtered IAFD person page, drawn from `IafdPerson` rather than
 * from the page's markup. Every string goes in as a React text child and every
 * URL is an `IafdUrl`, so nothing from iafd.com can run here. Links navigate
 * the embedded webview underneath, which keeps a clicked title or partner
 * inside the browser (and filtered, when it is a person page).
 */

type OverlayView = Exclude<IafdViewState, null>

interface IafdPersonOverlayProps {
  view: OverlayView
  loadURL: (url: string) => boolean
}

interface IafdAnchorProps {
  href: IafdUrl | null
  loadURL: (url: string) => boolean
  children: React.ReactNode
}

function IafdAnchor({ href, loadURL, children }: IafdAnchorProps): React.JSX.Element {
  if (href === null) return <>{children}</>
  const target = href

  function handleClick(event: MouseEvent<HTMLAnchorElement>): void {
    event.preventDefault()
    loadURL(target)
  }

  return (
    <a href={href} onClick={handleClick}>
      {children}
    </a>
  )
}

function LinkCell({
  link,
  loadURL
}: {
  link: IafdLink
  loadURL: (url: string) => boolean
}): React.JSX.Element {
  return (
    <IafdAnchor href={link.href} loadURL={loadURL}>
      {link.text}
    </IafdAnchor>
  )
}

function PersonDetails({
  person,
  loadURL
}: {
  person: IafdPerson
  loadURL: (url: string) => boolean
}): React.JSX.Element {
  return (
    <>
      {person.headshot && (
        <figure className="iafd-headshot">
          <img src={person.headshot.src} alt={`Photo of ${person.name}`} />
          {person.headshot.caption && <figcaption>{person.headshot.caption}</figcaption>}
        </figure>
      )}

      {person.vitals.length > 0 && (
        <section aria-label="Vital stats">
          <h2>Vital stats</h2>
          <dl className="iafd-vitals">
            {person.vitals.map((vital, index) => (
              <div key={`${vital.label}-${index}`}>
                <dt>{vital.label}</dt>
                <dd>{vital.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {person.credits.length > 0 && (
        <section aria-label="Performer credits">
          <h2>Performer credits ({person.credits.length})</h2>
          <div className="iafd-table-scroll">
            <table>
              <caption className="iafd-sr-only">Performer credits</caption>
              <thead>
                <tr>
                  <th scope="col">Movie Title</th>
                  <th scope="col">Year</th>
                  <th scope="col">Distributor</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Rev</th>
                  <th scope="col">Formats</th>
                </tr>
              </thead>
              <tbody>
                {person.credits.map((credit, index) => (
                  <tr key={`${credit.title.href ?? credit.title.text}-${index}`}>
                    <th scope="row">
                      <LinkCell link={credit.title} loadURL={loadURL} />
                    </th>
                    <td>{credit.year}</td>
                    <td>
                      <LinkCell link={credit.distributor} loadURL={loadURL} />
                    </td>
                    <td>{credit.notes}</td>
                    <td>
                      <LinkCell link={credit.rev} loadURL={loadURL} />
                    </td>
                    <td>
                      <LinkCell link={credit.formats} loadURL={loadURL} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {person.pairings.length > 0 && (
        <section aria-label="Scene pairings">
          <h2>Scene pairings ({person.pairings.length})</h2>
          <ul className="iafd-pairings">
            {person.pairings.map((pairing, index) => (
              <li key={`${pairing.person ?? pairing.name}-${index}`}>
                {pairing.headshot && <img src={pairing.headshot} alt="" />}
                <div>
                  <IafdAnchor href={pairing.person} loadURL={loadURL}>
                    {pairing.name}
                  </IafdAnchor>
                  {pairing.aka && <p>AKA: {pairing.aka}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export default function IafdPersonOverlay({
  view,
  loadURL
}: IafdPersonOverlayProps): React.JSX.Element {
  return (
    <>
      {view.kind === 'loading' && (
        <div className="iafd-overlay iafd-loading" role="status">
          Loading filtered view…
        </div>
      )}

      {view.kind === 'ready' && view.showOriginal && (
        <button type="button" className="iafd-floating-toggle" onClick={view.toggle}>
          Show filtered view
        </button>
      )}

      {view.kind === 'ready' && !view.showOriginal && (
        <article className="iafd-overlay" aria-label={view.person.name}>
          <header className="iafd-header">
            <h1>{view.person.name}</h1>
            <button type="button" className="iafd-toggle" onClick={view.toggle}>
              Show original page
            </button>
          </header>
          <PersonDetails person={view.person} loadURL={loadURL} />
        </article>
      )}

      <style>{`
        .iafd-overlay {
          position: absolute;
          inset: 0;
          z-index: 2;
          overflow: auto;
          padding: var(--space-lg);
          background: var(--color-bg);
          color: var(--color-text);
        }
        .iafd-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--color-text-muted);
        }
        .iafd-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-md);
        }
        .iafd-overlay h1 {
          margin: 0;
          font-size: var(--text-h1);
        }
        .iafd-overlay h2 {
          margin: var(--space-xl) 0 var(--space-sm);
          font-size: var(--text-h2);
        }
        .iafd-overlay a {
          color: var(--color-accent);
        }
        .iafd-toggle,
        .iafd-floating-toggle {
          padding: 8px 16px;
          background: var(--color-accent);
          color: var(--color-text-on-accent);
          border: none;
          border-radius: var(--radius-sm);
          font-weight: var(--weight-bold);
          cursor: pointer;
        }
        .iafd-floating-toggle {
          position: absolute;
          top: var(--space-md);
          right: var(--space-md);
          z-index: 2;
          box-shadow: var(--shadow-floating);
        }
        .iafd-headshot {
          margin: var(--space-md) 0 0;
          max-width: 16rem;
        }
        .iafd-headshot img {
          display: block;
          max-width: 100%;
          border-radius: var(--radius-md);
        }
        .iafd-headshot figcaption {
          margin-top: var(--space-xs);
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
        .iafd-vitals {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
          gap: var(--space-sm) var(--space-lg);
          margin: 0;
        }
        .iafd-vitals dt {
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
        .iafd-vitals dd {
          margin: 0;
          white-space: pre-line;
        }
        .iafd-table-scroll {
          overflow-x: auto;
        }
        .iafd-overlay table {
          width: 100%;
          border-collapse: collapse;
          font-size: var(--text-body-sm);
        }
        .iafd-overlay th,
        .iafd-overlay td {
          padding: var(--space-xs) var(--space-sm);
          border-bottom: 1px solid var(--color-border);
          text-align: left;
          vertical-align: top;
        }
        .iafd-overlay tbody th {
          font-weight: var(--weight-regular);
        }
        .iafd-pairings {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
          gap: var(--space-md);
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .iafd-pairings li {
          display: flex;
          gap: var(--space-sm);
          align-items: flex-start;
        }
        .iafd-pairings img {
          width: 3rem;
          border-radius: var(--radius-sm);
        }
        .iafd-pairings p {
          margin: 0;
          font-size: var(--text-caption);
          color: var(--color-text-muted);
        }
        .iafd-sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
      `}</style>
    </>
  )
}
