import type { Config, Data, Layout } from "plotly.js";
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { buildPlotLayout, PRINT_THEME, resolvePlotTheme, themePlotTraces } from "../design/plotTheme";
import { useResolvedTheme } from "../hooks/useResolvedTheme";
import { toast } from "../store/toast";
import type { PlotPayload } from "../types/api";
import { slugify } from "../utils/download";
import { applyHighlight, type PlotHighlight } from "../utils/plotHighlight";
import { ui } from "../utils/ui";
import { FullScreen } from "./ui/FullScreen";
import { Icon } from "./ui/Icon";
import { usePrinting } from "../utils/print";

// Plotly is heavy (~1 MB gzip); keep it out of the initial bundle.
const Plot = lazy(() => import("react-plotly.js"));

interface PlotPanelProps {
  plot: PlotPayload;
  /** The method, for the description and the file name of the picture. */
  title?: string;
  /** The marks of the chosen iteration. */
  highlight?: PlotHighlight | null;
  /** The iteration slider, which the full-screen view shows as well. */
  slider?: ReactNode;
}

const PLOT_CONFIG: Partial<Config> = {
  displaylogo: false,
  showTips: false,
  doubleClick: "reset",
  modeBarButtonsToRemove: ["lasso2d", "select2d", "toImage"],
};

function plotTitle(plot: PlotPayload): string {
  const title: unknown = plot.layout?.title;
  if (typeof title === "string") return title;
  const text = (title as { text?: unknown } | undefined)?.text;
  return typeof text === "string" ? text : "";
}

/** Whether the main pointer is a finger, which must scroll the page and not the graph. */
function useTouch(): boolean {
  const [touch] = useState(
    () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches,
  );
  return touch;
}

interface PlotCanvasProps {
  plot: PlotPayload;
  highlight?: PlotHighlight | null;
  /** Whether scrolling and pinching zoom the graph. */
  zoom: boolean;
  /** Whether the graph reacts to the pointer at all. */
  interactive: boolean;
  label: string;
}

/** The size of a printed graph in rem, which fills the width of A4 between its margins. */
const PRINT_SIZE = { width: 44, height: 26 };

/** The drawing itself, always exactly as large as the box around it. */
function PlotCanvas({ plot, highlight, zoom, interactive, label }: PlotCanvasProps) {
  const theme = useResolvedTheme();
  const printing = usePrinting();
  const boxRef = useRef<HTMLDivElement>(null);
  const [screenSize, setSize] = useState({ width: 0, height: 0, scale: 1 });
  const size = useMemo(() => {
    if (!printing) return screenSize;
    const rem = screenSize.scale * 16;
    return {
      width: PRINT_SIZE.width * rem,
      height: PRINT_SIZE.height * rem,
      scale: screenSize.scale,
    };
  }, [printing, screenSize]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = (): void => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const next = { width: box.clientWidth, height: box.clientHeight, scale: rem / 16 };
      setSize((old) =>
        old.width === next.width && old.height === next.height && old.scale === next.scale
          ? old
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Both builders read the colour tokens of the active theme from the page, so
  // they depend on the theme itself: light and paper differ but are both "not dark".
  const figure = useMemo(() => {
    const dark = theme === "dark" && !printing;
    const colours = printing ? PRINT_THEME : undefined;
    const traces = themePlotTraces(plot.traces, dark, size.scale, colours);
    const layout = buildPlotLayout(plot, dark, size.height, size.scale, colours);
    layout.width = size.width;
    layout.autosize = false;
    // The title stands above the graph as text. Zoom survives a change of iteration.
    layout.title = undefined;
    layout.uirevision = "keep";
    layout.dragmode = interactive ? "pan" : false;
    return highlight
      ? applyHighlight(traces, layout, highlight, (colours ?? resolvePlotTheme(dark)).accent, size.scale)
      : { traces, layout };
  }, [plot, theme, size, highlight, interactive, printing]);

  const config = useMemo(() => ({ ...PLOT_CONFIG, scrollZoom: zoom }), [zoom]);
  const loading = <p className="p-4 text-ink-muted">Loading the graph…</p>;

  return (
    <div
      ref={boxRef}
      role="group"
      aria-label={label}
      className={`plot-box ${interactive ? "" : "pointer-events-none"}`}
    >
      {size.width > 0 && size.height > 0 ? (
        <Suspense fallback={loading}>
          <Plot
            data={figure.traces as unknown as Data[]}
            layout={figure.layout as Partial<Layout>}
            config={config}
          />
        </Suspense>
      ) : (
        loading
      )}
    </div>
  );
}

/** The graph of a result, with the chosen iteration marked, a full-screen view and PNG export. */
export function PlotPanel({ plot, title = "Graph", highlight, slider }: PlotPanelProps) {
  const touch = useTouch();
  const [interacting, setInteracting] = useState(false);
  const [full, setFull] = useState(false);
  const name = plotTitle(plot);

  if (plot.traces.length === 0) {
    return <p className="text-ink-muted">This result has no graph.</p>;
  }

  async function savePicture(): Promise<void> {
    try {
      const { default: Plotly } = await import("plotly.js/dist/plotly");
      // A picture for a report is always dark on white, whatever the theme is.
      const layout = buildPlotLayout(plot, false, 700, 1, PRINT_THEME);
      await Plotly.downloadImage(
        {
          data: themePlotTraces(plot.traces, false, 1, PRINT_THEME) as unknown as Data[],
          layout: {
            ...layout,
            paper_bgcolor: "#ffffff",
            plot_bgcolor: "#ffffff",
          } as Partial<Layout>,
        },
        { format: "png", filename: slugify(title) || "graph", width: 1100, height: 700, scale: 2 },
      );
    } catch {
      toast({
        tone: "error",
        title: "The picture was not saved",
        message: "Try again, or take a screenshot of the full-screen graph.",
        duration: 5200,
      });
    }
  }

  const label = `${title}${name ? `: ${name}` : ""}`;
  const interactive = !touch || interacting;

  return (
    <div>
      <header className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="font-serif text-lg font-bold text-ink">{name || title}</h3>
        <div className="no-print -mr-2.5 flex flex-wrap items-center">
          {touch && (
            <button
              type="button"
              aria-pressed={interacting}
              onClick={() => setInteracting((value) => !value)}
              className={ui.btnGhost}
            >
              {interacting ? "Done" : "Interact with graph"}
            </button>
          )}
          <button type="button" onClick={() => setFull(true)} className={ui.btnGhost}>
            <Icon name="expand" size={13} />
            Full screen
          </button>
          <button type="button" onClick={() => void savePicture()} className={ui.btnGhost}>
            <Icon name="download" size={13} />
            Save as PNG
          </button>
        </div>
      </header>

      <div className="plain plot-frame border border-line">
        <PlotCanvas
          plot={plot}
          highlight={highlight}
          zoom={touch && interacting}
          interactive={interactive}
          label={label}
        />
      </div>
      {slider}

      {full && (
        <FullScreen title={name || title} label={label} onClose={() => setFull(false)}>
          <div className="min-h-0 flex-1">
            <PlotCanvas plot={plot} highlight={highlight} zoom interactive label={label} />
          </div>
          {slider}
        </FullScreen>
      )}
    </div>
  );
}
