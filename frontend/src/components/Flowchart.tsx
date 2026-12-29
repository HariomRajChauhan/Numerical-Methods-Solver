import { type RefObject, useId, useMemo, useRef, useState } from "react";

import type { FlowBlock } from "../content/flowcharts";
import { toast } from "../store/toast";
import { downloadBlob, slugify } from "../utils/download";
import {
  countSymbols,
  FLOW_LINE,
  FLOW_SLANT,
  type FlowLayout,
  type FlowShape,
  layoutFlowchart,
} from "../utils/flowLayout";
import { printPage } from "../utils/print";
import { svgToPng } from "../utils/svgPicture";
import { ui } from "../utils/ui";
import { FullScreen } from "./ui/FullScreen";
import { Icon } from "./ui/Icon";
import { ScrollBox } from "./ui/ScrollBox";

function outline({ kind, x, y, width, height }: FlowShape): string {
  const [left, right, top, bottom] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2];
  if (kind === "decision") return `${x},${top} ${right},${y} ${x},${bottom} ${left},${y}`;
  const slant = kind === "io" ? FLOW_SLANT : 0;
  return `${left + slant},${top} ${right},${top} ${right - slant},${bottom} ${left},${bottom}`;
}

function Shape({ shape }: { shape: FlowShape }) {
  const { kind, x, y, width, height, lines } = shape;
  return (
    <g>
      {kind === "terminal" ? (
        <rect
          className="flow-shape"
          x={x - width / 2}
          y={y - height / 2}
          width={width}
          height={height}
          rx={height / 2}
        />
      ) : (
        <polygon className={`flow-shape flow-${kind}`} points={outline(shape)} />
      )}
      <text textAnchor="middle">
        {lines.map((line, index) => (
          <tspan
            key={index}
            x={x}
            // The middle of the letters, not the baseline, stands on the middle of the line.
            y={y + (index - (lines.length - 1) / 2) * FLOW_LINE + 5}
          >
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

interface DrawingProps {
  layout: FlowLayout;
  label: string;
  /** 1 is the size for reading on the sheet. */
  zoom?: number;
  svgRef?: RefObject<SVGSVGElement | null>;
}

function Drawing({ layout, label, zoom = 1, svgRef }: DrawingProps) {
  const arrow = useId();
  const { left, width, height } = layout;
  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={label}
      viewBox={`${left} -2 ${width} ${height + 2}`}
      className="flowchart"
      // In rem, so the text grows with the display size.
      style={{ width: `${(width / 16) * zoom}rem`, height: `${((height + 2) / 16) * zoom}rem` }}
    >
      <defs>
        <marker
          id={arrow}
          viewBox="0 0 8 8"
          refX="8"
          refY="4"
          markerWidth="8"
          markerHeight="8"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path className="flow-arrow" d="M0 0 L8 4 L0 8 Z" />
        </marker>
      </defs>
      {layout.lines.map((line, index) => (
        <polyline
          key={index}
          className="flow-line"
          points={line.points.map(([x, y]) => `${x},${y}`).join(" ")}
          markerEnd={line.arrow ? `url(#${arrow})` : undefined}
        />
      ))}
      {layout.shapes.map((shape, index) => (
        <Shape key={index} shape={shape} />
      ))}
      {layout.labels.map((item, index) => (
        <text key={index} className="flow-label" x={item.x} y={item.y} textAnchor="middle">
          {item.text}
        </text>
      ))}
    </svg>
  );
}

const oneLine = (text: string): string => text.replaceAll("\n", "; ").replace(/:;/g, ":");

/** The same chart as a nested list, for reading aloud. */
function TextList({ blocks }: { blocks: FlowBlock[] }) {
  if (blocks.length === 0) return <p>Go on.</p>;
  return (
    <ol className="flow-list">
      {blocks.map((block, index) => (
        <li key={index}>
          {block.kind === "decision" ? (
            <>
              Is it true that {oneLine(block.text)}
              <div>Yes:</div>
              <TextList blocks={block.yes} />
              <div>No:</div>
              <TextList blocks={block.no} />
            </>
          ) : block.kind === "loop" ? (
            <>
              Repeat while {oneLine(block.text).replace(/ \?$/, "")}:
              <TextList blocks={block.body} />
            </>
          ) : block.kind === "end" ? (
            (block.text ?? "End")
          ) : (
            oneLine(block.text)
          )}
        </li>
      ))}
    </ol>
  );
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

interface FlowchartProps {
  title: string;
  blocks: FlowBlock[];
}

/** The flowchart of a method, drawn with the standard symbols. */
export function Flowchart({ title, blocks }: FlowchartProps) {
  const layout = useMemo(() => layoutFlowchart(blocks), [blocks]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [full, setFull] = useState(false);
  const [zoom, setZoom] = useState(1);
  const label = `Flowchart of ${title}, ${countSymbols(blocks)} symbols`;

  async function savePicture(): Promise<void> {
    try {
      if (!svgRef.current) return;
      downloadBlob(`${slugify(title)}-flowchart.png`, await svgToPng(svgRef.current));
    } catch {
      toast({
        tone: "error",
        title: "The picture was not saved",
        message: "Try again, or take a screenshot of the full-screen flowchart.",
        duration: 5200,
      });
    }
  }

  const step = (direction: 1 | -1): void =>
    setZoom((value) => ZOOMS[ZOOMS.indexOf(value) + direction] ?? value);

  return (
    <div>
      <div className="no-print -mx-2.5 mb-2 flex flex-wrap items-center">
        <button type="button" onClick={() => setFull(true)} className={ui.btnGhost}>
          <Icon name="expand" size={13} />
          Full screen
        </button>
        <button type="button" onClick={() => void savePicture()} className={ui.btnGhost}>
          <Icon name="download" size={13} />
          Save as PNG
        </button>
        <button type="button" onClick={() => void printPage("flowchart")} className={ui.btnGhost}>
          <Icon name="printer" size={13} />
          Print
        </button>
      </div>

      <div className="plain border border-line">
        <ScrollBox label={label} className="p-3">
          <Drawing layout={layout} label={label} svgRef={svgRef} />
        </ScrollBox>
      </div>

      <details className="no-print mt-3">
        <summary className="w-fit cursor-pointer py-2 font-medium text-accent">Read as text</summary>
        <div className="reading mt-2">
          <TextList blocks={blocks} />
        </div>
      </details>

      {full && (
        <FullScreen
          title={title}
          label={label}
          onClose={() => setFull(false)}
          actions={
            <>
              <button
                type="button"
                disabled={zoom === ZOOMS[0]}
                onClick={() => step(-1)}
                className={ui.btn}
              >
                Zoom out
              </button>
              <output aria-live="polite" className="w-12 text-center font-mono text-sm">
                {Math.round(zoom * 100)}%
              </output>
              <button
                type="button"
                disabled={zoom === ZOOMS.at(-1)}
                onClick={() => step(1)}
                className={ui.btn}
              >
                Zoom in
              </button>
            </>
          }
        >
          <div
            role="group"
            aria-label={label}
            tabIndex={0}
            className="min-h-0 flex-1 overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
          >
            <Drawing layout={layout} label={label} zoom={zoom} />
          </div>
        </FullScreen>
      )}
    </div>
  );
}
