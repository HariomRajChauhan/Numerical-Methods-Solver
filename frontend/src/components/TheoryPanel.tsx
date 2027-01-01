import type { LabeledLatex } from "../types/api";
import { LatexView } from "./LatexView";
import { MathText } from "./MathText";
import { ScrollBox } from "./ui/ScrollBox";

/** The idea of the method, then its formulas, set like a page of a textbook. */
export function TheoryPanel({ theory, formulas }: { theory: string; formulas: LabeledLatex[] }) {
  const paragraphs = theory.trim() ? theory.trim().split(/\n\s*\n/) : [];
  return (
    <div className="space-y-6">
      {paragraphs.length === 0 && (
        <p className="text-ink-muted">Theory notes for this method are not written yet.</p>
      )}
      <div className="reading space-y-4">
        {paragraphs.map((paragraph, index) => (
          <Paragraph key={index} text={paragraph} />
        ))}
      </div>
      {formulas.length > 0 && (
        <div>
          <h3 className="font-serif text-lg font-bold text-ink">Formulas</h3>
          <dl className="mt-2 space-y-4">
            {formulas.map((formula) => (
              <div key={formula.label}>
                <dt className="font-semibold text-ink">{formula.label}</dt>
                <dd>
                  <ScrollBox label={formula.label} className="working">
                    <LatexView latex={formula.latex} display />
                  </ScrollBox>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

/** Running text, with the indented lines of the notes set apart as equations or list items. */
function Paragraph({ text }: { text: string }) {
  const blocks: { indented: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const indented = /^\s/.test(line);
    const last = blocks.at(-1);
    if (last && last.indented === indented && !indented) last.lines.push(line);
    else blocks.push({ indented, lines: [line] });
  }
  return (
    <div className="space-y-1.5">
      {blocks.map((block, index) => (
        <p key={index} className={block.indented ? "pl-6" : ""}>
          <MathText text={block.lines.map((line) => line.trim()).join(" ")} />
        </p>
      ))}
    </div>
  );
}
