import { useEffect, useRef } from "react";

import { EVIDENCE, isEvidenceId, SECTIONS, type EvidenceId, type SectionId } from "./sections";

interface SectionIndexProps {
  isCurrent: (id: SectionId) => boolean;
  counts: Partial<Record<SectionId, number>>;
  /** False for a section that has nothing to show before the problem is solved. */
  isShown?: (id: SectionId) => boolean;
  onOpen: (id: SectionId) => void;
}

function IndexLink({
  id,
  current,
  count,
  onOpen,
}: {
  id: SectionId;
  current: boolean;
  count?: number;
  onOpen: (id: SectionId) => void;
}) {
  return (
    <a
      href={`#section-${id}`}
      aria-current={current ? "true" : undefined}
      onClick={(event) => {
        event.preventDefault();
        onOpen(id);
      }}
      className="index-link"
    >
      {SECTIONS[id].label}
      {count !== undefined && <span className="text-2xs tabular-nums">{count}</span>}
    </a>
  );
}

/** The names of the sections, as paper tabs that stick out from the sheet. */
export function SectionIndex({ isCurrent, counts, isShown = () => true, onOpen }: SectionIndexProps) {
  const navRef = useRef<HTMLElement>(null);
  const ids = (Object.keys(SECTIONS) as SectionId[]).filter(isShown);
  const current = ids.filter(isCurrent).join();

  // On a phone the index is one row that scrolls sideways.
  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [current]);

  return (
    <nav ref={navRef} aria-label="Sections of the solution" className="section-index no-print">
      {[ids.filter((id) => !isEvidenceId(id)), EVIDENCE.filter(isShown)].map((group, index) => (
        <ul key={index} className={`index-list ${index === 1 ? "index-evidence" : ""}`}>
          {group.map((id) => (
            <li key={id} className="shrink-0">
              <IndexLink id={id} current={isCurrent(id)} count={counts[id]} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ))}
    </nav>
  );
}

/** On wide screens the lower half of the evidence sheet has its own choice. */
export function LowerIndex({
  selected,
  upper,
  isShown,
  onOpen,
}: {
  selected: EvidenceId;
  upper: EvidenceId;
  isShown: (id: SectionId) => boolean;
  onOpen: (id: EvidenceId) => void;
}) {
  return (
    <nav aria-label="Lower half of the evidence sheet" className="lower-index no-print">
      <ul className="index-list">
        {EVIDENCE.filter((id) => id !== upper && isShown(id)).map((id) => (
          <li key={id} className="shrink-0">
            <IndexLink id={id} current={id === selected} onOpen={() => onOpen(id)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
