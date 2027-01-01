import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useParams } from "react-router-dom";

import { CodePanel } from "../components/CodePanel";
import { ConnectionNotice } from "../components/ConnectionNotice";
import { DataTable } from "../components/DataTable";
import { ErrorAlert } from "../components/ErrorAlert";
import { Flowchart } from "../components/Flowchart";
import { GivenList } from "../components/GivenList";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MethodForm } from "../components/MethodForm";
import { IterationSlider } from "../components/IterationSlider";
import { PlotPanel } from "../components/PlotPanel";
import { AnswerBox, ResultPanel } from "../components/ResultPanel";
import { StepsPanel } from "../components/StepsPanel";
import { TheoryPanel } from "../components/TheoryPanel";
import { ErrorState } from "../components/ui/ErrorState";
import { Icon } from "../components/ui/Icon";
import { ResizeDivider } from "../components/workspace/ResizeDivider";
import { Section, WhenNear } from "../components/workspace/Section";
import { LowerIndex, SectionIndex } from "../components/workspace/SectionIndex";
import {
  type EvidenceId,
  isEvidenceId,
  isSectionId,
  openEvidence,
  type OpenEvidence,
  sectionForKey,
  type SectionId,
} from "../components/workspace/sections";
import { WorkspaceToolbar } from "../components/workspace/WorkspaceToolbar";
import { FLOWCHARTS } from "../content/flowcharts";
import { useMethodMeta } from "../hooks/useMethodMeta";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSheetLayout } from "../hooks/useSheetLayout";
import { retryBackendConnection, useBackendConnectionStore } from "../store/connection";
import { useSidebarStore } from "../store/sidebar";
import { useSolverStore } from "../store/solver";
import { toast } from "../store/toast";
import { downloadText } from "../utils/download";
import { highlightedSteps } from "../utils/plotHighlight";
import { firstStepSaysGiven, givenItems, sameInputs } from "../utils/problem";
import { buildShareUrl, readShareState } from "../utils/shareState";
import { solutionText } from "../utils/solutionText";
import { linkSteps } from "../utils/stepLink";
import { ui } from "../utils/ui";
import { NotFoundPage } from "./NotFoundPage";

const INPUT_WIDTH_KEY = "nms.workspace.input-width";
/** Percent of the workspace on a laptop. Larger screens keep the same proportion. */
const DEFAULT_INPUT_WIDTH = 34;
const MIN_INPUT_WIDTH = 26;
const MAX_INPUT_WIDTH = 56;

function clampInputWidth(value: number): number {
  return Math.min(MAX_INPUT_WIDTH, Math.max(MIN_INPUT_WIDTH, value));
}

const NO_LINKS: ReadonlySet<number> = new Set();

/** These have nothing to show before a problem is solved, so they are not on the page until then. */
const RESULT_SECTIONS: readonly SectionId[] = ["steps", "table", "graph", "code"];
const SOLVING = <p className="text-ink-muted">Solving…</p>;

/** Method page: the problem, the solution and the evidence, on one sheet or side by side. */
export function MethodSolverPage() {
  const { methodId } = useParams();
  const location = useLocation();
  const { meta, loading, error, reload } = useMethodMeta(methodId);
  usePageTitle(
    meta?.name ??
      (error ? (error.status === 404 ? "Page not found" : "Method unavailable") : undefined),
  );
  /** The section being read, which a shared link opens again. */
  const [current, setCurrent] = useState<SectionId>("answer");
  /** The student's own choice for the evidence sheet; until then it depends on the result. */
  const [chosenEvidence, setChosenEvidence] = useState<OpenEvidence | null>(null);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [folded, setFolded] = useState(false);
  const [solveVersion, setSolveVersion] = useState(0);
  const [inputWidth, setInputWidth] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_INPUT_WIDTH;
    try {
      const stored = Number(window.localStorage.getItem(INPUT_WIDTH_KEY));
      return Number.isFinite(stored) && stored > 0 ? clampInputWidth(stored) : DEFAULT_INPUT_WIDTH;
    } catch {
      return DEFAULT_INPUT_WIDTH;
    }
  });
  const [inputsCollapsed, setInputsCollapsed] = useState(false);
  const [resizing, setResizing] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startWidth: number; paneWidth: number } | null>(null);
  /** The section to open once the shared problem is solved. */
  const sharedSection = useRef<SectionId | null>(null);
  const appliedLocationRef = useRef<string | null>(null);

  const inputs = useSolverStore((state) => state.inputs);
  const solvedInputs = useSolverStore((state) => state.solvedInputs);
  const status = useSolverStore((state) => state.status);
  const response = useSolverStore((state) => state.response);
  const solveError = useSolverStore((state) => state.error);
  const backendStatus = useBackendConnectionStore((state) => state.status);
  const initialize = useSolverStore((state) => state.initialize);
  const setInput = useSolverStore((state) => state.setInput);
  const loadExample = useSolverStore((state) => state.loadExample);
  const run = useSolverStore((state) => state.run);
  const clearResult = useSolverStore((state) => state.clearResult);
  const favorite = useSidebarStore((state) => state.favorites.includes(methodId ?? ""));
  const toggleFavorite = useSidebarStore((state) => state.toggleFavorite);

  useEffect(() => {
    if (!meta) return;
    const locationKey = `${meta.id}:${location.search}`;
    if (appliedLocationRef.current === locationKey) return;
    appliedLocationRef.current = locationKey;

    const shared = readShareState(location.search);
    if (shared && shared.method === meta.id) {
      const allowed = new Set(meta.input_schema.map((field) => field.key));
      const restored = Object.fromEntries(
        Object.entries(shared.inputs).filter(([key]) => allowed.has(key)),
      );
      loadExample(restored, meta);
      sharedSection.current = isSectionId(shared.tab) ? shared.tab : null;
      void run(meta);
      return;
    }

    initialize(meta);
  }, [meta, location.search, initialize, loadExample, run]);

  useEffect(() => {
    try {
      window.localStorage.setItem(INPUT_WIDTH_KEY, String(Math.round(inputWidth)));
    } catch {
      // A blocked storage API must never stop the workspace from working.
    }
  }, [inputWidth]);

  function startResize(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startWidth: inputWidth,
      paneWidth: document.getElementById("workspace-inputs")?.offsetWidth || 1,
    };
    setResizing(true);
  }

  function moveResize(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag) return;
    // The width is a proportion, so scale it by how far the pane itself moved.
    const scale = (drag.paneWidth + event.clientX - drag.startX) / drag.paneWidth;
    setInputWidth(clampInputWidth(drag.startWidth * scale));
  }

  function endResize(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function nudgeWidth(delta: number): void {
    setInputWidth((value) => clampInputWidth(value + delta));
  }

  function resetWidth(): void {
    setInputWidth(DEFAULT_INPUT_WIDTH);
  }

  const layout = useSheetLayout(workspaceRef, meta !== undefined, setCurrent);
  const tableCount = response?.tables.length ?? 0;
  const noTable = response !== undefined && response.tables.length === 0;
  const solvedOrBusy = response !== undefined || status === "loading";
  const isShown = useCallback(
    (id: SectionId): boolean => solvedOrBusy || !RESULT_SECTIONS.includes(id),
    [solvedOrBusy],
  );
  const evidence = useMemo<OpenEvidence>(() => {
    if (chosenEvidence && isShown(chosenEvidence.upper) && isShown(chosenEvidence.lower)) {
      return chosenEvidence;
    }
    if (!solvedOrBusy) return { upper: "flowchart", lower: "theory" };
    return noTable ? { upper: "graph", lower: "theory" } : { upper: "table", lower: "graph" };
  }, [chosenEvidence, isShown, solvedOrBusy, noTable]);

  const openSection = useCallback(
    (id: SectionId, half: keyof OpenEvidence = "upper"): void => {
      if (!isShown(id)) return;
      setCurrent(id);
      if (layout !== "one-sheet" && isEvidenceId(id)) {
        setChosenEvidence(openEvidence(evidence, id, half));
        document.getElementById(`section-${id}`)?.scrollTo?.({ top: 0 });
      } else {
        document
          .getElementById(`section-${id}`)
          ?.scrollIntoView({ block: "start", behavior: "instant" });
      }
      document.getElementById(`heading-${id}`)?.focus({ preventScroll: true });
    },
    [layout, evidence, isShown],
  );

  useEffect(() => {
    function handleSectionShortcut(event: KeyboardEvent): void {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const id = sectionForKey(event.code);
      if (!id) return;
      event.preventDefault();
      openSection(id);
    }
    window.addEventListener("keydown", handleSectionShortcut);
    return () => window.removeEventListener("keydown", handleSectionShortcut);
  }, [openSection]);

  // A link such as #section-theory opens there. It waits until the layout is known.
  const openedHash = useRef("");
  useEffect(() => {
    const id = location.hash.replace("#section-", "");
    const key = `${meta?.id}${location.hash}`;
    if (!meta || !isSectionId(id) || openedHash.current === key) return;
    const timer = window.setTimeout(() => {
      openedHash.current = key;
      openSection(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [meta, location.hash, openSection]);

  // A shared link opens at its section, once the answer has given the page its length.
  useEffect(() => {
    const id = sharedSection.current;
    if (!id || !response) return;
    sharedSection.current = null;
    if (id !== "answer") openSection(id);
  }, [response, openSection]);

  const links = useMemo(
    () => (response ? linkSteps(response.steps, response.tables) : []),
    [response],
  );
  const linkedRows = useMemo(() => {
    const rows = new Map<number, Set<number>>();
    for (const link of links) {
      if (link) rows.set(link.table, (rows.get(link.table) ?? new Set()).add(link.row));
    }
    return rows;
  }, [links]);
  const marks = useMemo(
    () =>
      response
        ? highlightedSteps(response.plot, response.steps, response.tables, links)
        : new Map<number, never>(),
    [response, links],
  );
  const problem = solvedInputs ?? inputs;
  const given = useMemo(() => (meta ? givenItems(meta, problem) : []), [meta, problem]);
  const copyText = useMemo(
    () => (meta && response ? solutionText(meta, problem, response) : ""),
    [meta, problem, response],
  );

  const shareUrl = useMemo(
    () => (meta ? buildShareUrl(meta.id, inputs, current) : ""),
    [meta, inputs, current],
  );

  if (loading) {
    return (
      <div className="method-page min-h-[calc(100dvh-4rem)]">
        <div className="max-w-3xl space-y-4">
          <LoadingSkeleton lines={2} />
          <LoadingSkeleton lines={6} />
        </div>
      </div>
    );
  }

  if (error || !meta) {
    if (error && error.status !== 404) {
      return (
        <div className="mx-auto max-w-2xl py-12">
          <ErrorState
            title="This method could not load"
            error={error}
            onRetry={reload}
            retryLabel="Retry request"
          />
          <Link
            to="/"
            className="mt-5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline"
          >
            Back to all chapters
          </Link>
        </div>
      );
    }
    return <NotFoundPage message={error?.message ?? "That method does not exist."} />;
  }

  const busy = status === "loading";
  const method = meta;
  const printedOn = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  async function handleSolve(): Promise<void> {
    if (backendStatus !== "ready") {
      const starting = backendStatus === "checking" || backendStatus === "waking";
      if (!starting) void retryBackendConnection();
      if (backendStatus === "offline") {
        toast({
          tone: "info",
          title: "You are offline",
          message: "Connect to the internet to solve. Your inputs are safe.",
          duration: 5200,
        });
        return;
      }
      toast({
        tone: starting ? "info" : "error",
        title: starting ? "Starting the solver" : "The solver cannot be reached",
        message: starting
          ? "This can take a minute. Your inputs are safe."
          : "Connecting again. Your inputs are safe.",
        duration: 5200,
      });
      return;
    }

    await run(method);
    const result = useSolverStore.getState();
    const solved = result.status === "done" && result.response !== undefined;
    // Draw the answer first, so that scrolling to it uses the finished layout.
    flushSync(() => {
      setSolveVersion((value) => value + 1);
      setActiveStep(null);
      if (solved) {
        setFolded(true);
        setCurrent("answer");
      }
    });
    // The answer, or the reason for a failure, is now in view, so no message covers the page.
    if (solved) {
      const answer = document.getElementById("section-answer");
      const pane = document.getElementById("workspace-inputs");
      // In one column the answer is below the problem. Beside it, the page stays still.
      if (
        answer &&
        pane &&
        pane.getBoundingClientRect().right > answer.getBoundingClientRect().left
      ) {
        answer.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
  }

  function selectRow(table: number, row: number): void {
    const step = links.findIndex((link) => link?.table === table && link.row === row);
    if (step < 0) return;
    setActiveStep(step);
    document
      .getElementById(`step-${step + 1}`)
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  const activeLink = activeStep === null ? null : links[activeStep];
  const changed = response !== undefined && !sameInputs(inputs, solvedInputs);
  const half = (id: EvidenceId): keyof OpenEvidence | undefined =>
    evidence.upper === id ? "upper" : evidence.lower === id ? "lower" : undefined;
  const isCurrent = (id: SectionId): boolean => {
    if (layout === "one-sheet") return id === current;
    if (isEvidenceId(id)) return id === evidence.upper;
    return id === (isEvidenceId(current) ? "answer" : current);
  };
  const tolerance = Number(problem.tolerance);
  const givenShown = firstStepSaysGiven(given, response?.steps[0]) ? [] : given;

  return (
    <div className="method-page">
      <div className="print-only method-print-header">
        <p className="flex justify-between gap-4 text-sm">
          <span>
            Chapter {meta.chapter_number}, {meta.chapter_title}
          </span>
          <span>Printed {printedOn}</span>
        </p>
        <p className="font-serif text-2xl font-bold">{meta.name}</p>
        {response && (
          <div className="print-problem mt-4">
            <p className="mb-1 font-serif text-xl font-bold">Problem</p>
            <GivenList items={given} />
          </div>
        )}
      </div>

      <div className="no-print">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted"
        >
          <Link to="/" className="touch-link rounded-control py-0.5 underline-offset-4 hover:underline">
            Home
          </Link>
          <Icon name="chevronRight" size={12} />
          <Link
            to={`/chapters/${meta.chapter}`}
            className="touch-link rounded-control py-0.5 underline-offset-4 hover:underline"
          >
            {meta.chapter_title}
          </Link>
        </nav>
        <header className="mb-3 mt-1 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-ink lg:text-3xl">{meta.name}</h1>
            <p className="mt-1 max-w-[75ch] text-sm text-ink-muted">{meta.summary}</p>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite(meta.id)}
            aria-pressed={favorite}
            aria-label="Favorite"
            title={favorite ? "Remove from favorites" : "Add to favorites"}
            className={`${ui.btn} shrink-0`}
          >
            <Icon name="star" size={16} className={favorite ? "fill-current text-warning" : ""} />
            <span className="hidden sm:inline">Favorite</span>
          </button>
        </header>
      </div>

      <div ref={workspaceRef} data-solved={response !== undefined} className="workspace">
        <div className="workspace-flow">
          <WorkspaceToolbar
            formId="method-form"
            busy={busy}
            canSolve={meta.status === "available"}
            backendStatus={backendStatus}
            methodId={meta.id}
            methodName={meta.name}
            shareUrl={shareUrl}
            solutionText={copyText}
            inputs={problem}
            examples={meta.examples}
            hasResult={Boolean(response)}
            inputsCollapsed={inputsCollapsed}
            onToggleInputs={() => setInputsCollapsed((value) => !value)}
            onLoadExample={(exampleInputs) => {
              setInputsCollapsed(false);
              setFolded(false);
              loadExample(exampleInputs, meta);
            }}
          />

          <div className="workspace-panes">
            {/* Hidden rather than removed, so the toolbar's Solve still has a form. */}
            <aside
              id="workspace-inputs"
              aria-label="Problem"
              data-folded={folded && Boolean(response)}
              style={{ "--workspace-input-width": inputWidth } as CSSProperties}
              className={`${inputsCollapsed ? "hidden" : ""} problem-pane no-print scroll-slim`}
            >
              <div className="sheet p-4 @[40rem]/workspace:p-5">
                <div className="problem-summary items-center gap-3">
                  <div className="min-w-0 flex-1 overflow-x-auto">
                    <GivenList items={given.filter(inSummary)} className="text-sm" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setFolded(false)}
                    className={`${ui.btn} min-h-11 shrink-0`}
                  >
                    Edit problem
                  </button>
                </div>
                <div className="problem-form">
                  <h2 className="mb-3 text-xl font-bold text-ink">Problem</h2>
                  {meta.status === "coming_soon" ? (
                    <div className="space-y-3">
                      <p className="font-semibold text-ink">Coming soon</p>
                      <p className="reading">
                        This method is part of the syllabus and will be added later. Its theory,
                        formulas and pseudocode are already here.
                      </p>
                      <button
                        type="button"
                        onClick={() => openSection("theory")}
                        className={ui.btn}
                      >
                        Read the theory
                      </button>
                    </div>
                  ) : (
                    <MethodForm
                      meta={meta}
                      inputs={inputs}
                      status={status}
                      formId="method-form"
                      showSubmit={false}
                      onChange={setInput}
                      onSubmit={() => void handleSolve()}
                      onClear={clearResult}
                      onInvalid={() =>
                        flushSync(() => {
                          setInputsCollapsed(false);
                          setFolded(false);
                        })
                      }
                    />
                  )}
                </div>
              </div>
            </aside>

            {!inputsCollapsed && (
              <ResizeDivider
                value={inputWidth}
                min={MIN_INPUT_WIDTH}
                max={MAX_INPUT_WIDTH}
                resizing={resizing}
                onPointerDown={startResize}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onNudge={nudgeWidth}
                onReset={resetWidth}
              />
            )}

            <div className="paper">
              <SectionIndex
                isCurrent={isCurrent}
                isShown={isShown}
                counts={{
                  steps: response?.steps.length,
                  table: tableCount > 1 ? tableCount : undefined,
                }}
                onOpen={openSection}
              />

              <div className="paper-sheet sheet squared margin-line">
                <div className="solution-sheet margin-content">
                  <Section id="answer">
                    <ConnectionNotice />
                    {changed && (
                      <p role="status" className="mb-3 font-semibold text-warning">
                        Inputs changed. Solve again to update the answer.
                      </p>
                    )}
                    {busy ? (
                      <div className="space-y-3">
                        <p role="status" className="text-ink-muted">
                          Solving…
                        </p>
                        <div aria-hidden="true" className="answer-placeholder" />
                      </div>
                    ) : solveError ? (
                      <ErrorAlert error={solveError} onDismiss={clearResult} />
                    ) : response ? (
                      <ResultPanel
                        response={response}
                        inputs={problem}
                        tolerance={tolerance > 0 ? tolerance : undefined}
                      />
                    ) : (
                      <div className="space-y-3">
                        <p className="reading">
                          Enter a problem or load an example, then press Solve.
                        </p>
                        {meta.examples.length > 0 && (
                          <button
                            type="button"
                            onClick={() => loadExample(meta.examples[0].inputs, meta)}
                            className={ui.btn}
                          >
                            Load example
                          </button>
                        )}
                      </div>
                    )}
                  </Section>

                  {isShown("steps") && (
                  <Section id="steps">
                    {response ? (
                      <StepsPanel
                        key={solveVersion}
                        steps={response.steps}
                        given={givenShown}
                        formulas={meta.formulas}
                        conclusion={
                          response.status === "failed" ? undefined : (
                            <AnswerBox response={response} inputs={problem} small />
                          )
                        }
                        tables={response.tables}
                        links={links}
                        activeIndex={activeStep}
                        onSelect={setActiveStep}
                      />
                    ) : (
                      SOLVING
                    )}
                  </Section>
                  )}
                </div>

                <div className="evidence-sheet margin-content">
                  {isShown("table") && (
                  <Section id="table" half={half("table")}>
                    {!response ? (
                      SOLVING
                    ) : response.tables.length === 0 ? (
                      <p className="text-ink-muted">This method has no table.</p>
                    ) : (
                      <div className="space-y-8">
                        {response.tables.map((table, index) => (
                          <DataTable
                            key={`${solveVersion}-${table.title}`}
                            table={table}
                            response={response}
                            activeRow={activeLink?.table === index ? activeLink.row : undefined}
                            linkedRows={linkedRows.get(index) ?? NO_LINKS}
                            onSelectRow={(row) => selectRow(index, row)}
                          />
                        ))}
                      </div>
                    )}
                  </Section>
                  )}

                  <LowerIndex
                    selected={evidence.lower}
                    upper={evidence.upper}
                    isShown={isShown}
                    onOpen={(id) => openSection(id, "lower")}
                  />

                  {isShown("graph") && (
                  <Section id="graph" half={half("graph")}>
                    {response ? (
                      <WhenNear reserve={response.plot.traces.length > 0}>
                        <PlotPanel
                          key={solveVersion}
                          plot={response.plot}
                          title={meta.name}
                          highlight={activeStep === null ? null : marks.get(activeStep)}
                          slider={
                            marks.size > 0 && (
                              <IterationSlider
                                steps={response.steps}
                                choices={[...marks.keys()]}
                                active={activeStep}
                                onSelect={setActiveStep}
                              />
                            )
                          }
                        />
                      </WhenNear>
                    ) : (
                      SOLVING
                    )}
                  </Section>
                  )}

                  <Section id="flowchart" half={half("flowchart")}>
                    {FLOWCHARTS[meta.id] ? (
                      <Flowchart title={meta.name} blocks={FLOWCHARTS[meta.id]} />
                    ) : (
                      <div className="space-y-3">
                        <p>The flowchart for this method is not ready yet.</p>
                        <button
                          type="button"
                          onClick={() => openSection("pseudocode")}
                          className={ui.btn}
                        >
                          Read the pseudocode
                        </button>
                      </div>
                    )}
                  </Section>

                  <Section id="theory" half={half("theory")}>
                    <TheoryPanel theory={meta.theory} formulas={meta.formulas} />
                  </Section>

                  <Section id="pseudocode" half={half("pseudocode")}>
                    <CodePanel
                      title={`${meta.name} algorithm`}
                      language="pseudocode"
                      code={meta.pseudocode}
                      emptyMessage="Pseudocode for this method is not written yet."
                      actions={
                        <button
                          type="button"
                          onClick={() => openSection("flowchart")}
                          className={ui.btnGhost}
                        >
                          See flowchart
                        </button>
                      }
                    />
                  </Section>

                  {isShown("code") && (
                  <Section id="code" half={half("code")}>
                    {response ? (
                      <CodePanel
                        title="Python source"
                        language="python"
                        code={response.python_source}
                        foldAfter={12}
                        emptyMessage="This method has no Python source."
                        actions={
                          <button
                            type="button"
                            disabled={!response.python_source}
                            onClick={() =>
                              downloadText(
                                `nms_${meta.id}.py`,
                                response.python_source,
                                "text/x-python",
                              )
                            }
                            className={ui.btnGhost}
                          >
                            Download .py
                          </button>
                        }
                      />
                    ) : (
                      SOLVING
                    )}
                  </Section>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The folded problem on a phone shows the expression and the short values: f(x), a, b. */
function inSummary(item: { kind: string; key: string }): boolean {
  return item.kind === "math" || item.key.length <= 2;
}
