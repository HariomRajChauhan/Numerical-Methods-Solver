import { Fragment } from "react";

/** `1.86e-6` in solver text, with the power captured. */
const POWER = /(?<=\d)e([+-]?\d+)/;

/** Text with true minus signs and typeset powers of ten: `-1.86e-6` reads −1.86 × 10⁻⁶. */
export function NumberText({ text }: { text: string }) {
  return text.split(POWER).map((part, index) =>
    index % 2 === 1 ? (
      <Fragment key={index}>
        {" × 10"}
        <sup>{minus(String(Number(part)))}</sup>
      </Fragment>
    ) : (
      minus(part)
    ),
  );
}

/** Only a sign before a digit is a minus; the hyphen of a word stays. */
function minus(text: string): string {
  return text.replace(/(?<![A-Za-z\d])-(?=\d)/g, "−");
}
