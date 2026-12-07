"use client";

// The result bar (server edition; the standalone draws the same markup in renderResultBar). Numbers and words
// come from resultBar() in ko-story.js. The bar is the checked stays, split passed : did not pass by count;
// set aside stands apart before it, on the same scale (the flex weights are the counts). A label that does not
// fit inside its segment moves directly under it.
import { useLayoutEffect, useRef } from "react";
import { STORY_LABELS as L } from "./ko-story.js";

type Segment = { key: string; count: number; label: string; name: string; open: string | null; openLabel: string | null };
export type ResultBarModel = { checked: number; excused: number; top: string; bottom: string; aside: Segment; bar: Segment[] };

// Each label sits inside its segment unless it would be cut off there.
export function fitResultBarLabels(root: HTMLElement) {
  for (const segment of root.querySelectorAll<HTMLElement>(".resultBarSeg")) {
    segment.classList.remove("isBelow");
    const label = segment.querySelector<HTMLElement>(".resultBarLabel");
    if (label && label.scrollWidth > label.clientWidth + 0.5) segment.classList.add("isBelow");
  }
}

export function ResultBar({ bar, onOpen }: { bar: ResultBarModel; onOpen: (key: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const fit = () => fitResultBarLabels(root);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const segment = (item: Segment, kind: string) => {
    const inner = <><span className="resultBarFill" aria-hidden="true" /><span className="resultBarLabel"><span>{item.label}</span></span></>;
    const className = `resultBarSeg resultBar-${kind}`;
    const style = { flexGrow: item.count };
    return item.open
      ? <button key={item.key} type="button" className={className} style={style} aria-label={`${item.name}. ${item.openLabel}`} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpen(item.open!); }}>{inner}</button>
      : <span key={item.key} className={className} style={style} aria-label={item.name} role="img">{inner}</span>;
  };
  return <span className="resultBar" ref={ref} role="group" aria-label={L.resultBar}>
    <span className="resultBarTop"><span className="resultBarTopText">{bar.top}</span><span className="resultBarBracket resultBarBracketTop" aria-hidden="true" /></span>
    <span className="resultBarRow">
      <span className="resultBarAside" style={{ flexGrow: bar.excused }}>{segment(bar.aside, "excused")}</span>
      <span className="resultBarChecked" style={{ flexGrow: bar.checked }}>
        <span className="resultBarSegments">{bar.bar.map((item) => segment(item, item.key))}</span>
        <span className="resultBarBracket resultBarBracketBottom" aria-hidden="true" /><span className="resultBarBottom">{bar.bottom}</span>
      </span>
    </span>
  </span>;
}
