/** Splits code into keywords, comments and plain text. Nothing else gets a colour. */

export interface CodeToken {
  text: string;
  kind: "plain" | "keyword" | "comment";
}

const KEYWORDS = new Set([
  "for",
  "while",
  "repeat",
  "until",
  "if",
  "then",
  "else",
  "elif",
  "return",
  "stop",
  "break",
  "continue",
]);

/** Python has more words that steer the program. Pseudocode uses some of them as plain words. */
const PYTHON_KEYWORDS = new Set([
  ...["for", "while", "if", "else", "elif", "return", "break", "continue"],
  ...["def", "class", "import", "from", "as", "in", "not", "and", "or", "is", "try", "except"],
  ...["finally", "raise", "with", "lambda", "yield", "pass", "None", "True", "False"],
]);

const PARTS = /("""|'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|#.*|[A-Za-z_]\w*)/;

export function codeTokens(lines: string[], language: "pseudocode" | "python"): CodeToken[][] {
  const python = language === "python";
  const words = python ? PYTHON_KEYWORDS : KEYWORDS;
  /** The quotes of the open docstring, if any. */
  let open = "";

  return lines.map((line) => {
    const tokens: CodeToken[] = [];
    const add = (text: string, kind: CodeToken["kind"]): void => {
      const last = tokens.at(-1);
      if (!text) return;
      if (last?.kind === kind) last.text += text;
      else tokens.push({ text, kind });
    };
    let rest = line;
    while (rest) {
      if (open) {
        const end = rest.indexOf(open);
        const length = end < 0 ? rest.length : end + open.length;
        add(rest.slice(0, length), "plain");
        rest = rest.slice(length);
        if (end >= 0) open = "";
        continue;
      }
      const match = PARTS.exec(rest);
      if (!match) {
        add(rest, "plain");
        break;
      }
      let part = match[0];
      add(rest.slice(0, match.index), "plain");
      if (!python && part.startsWith("'")) {
        // In pseudocode f' is a derivative, not the start of a string.
        part = "'";
        add(part, "plain");
      } else if (part.startsWith("#")) add(part, "comment");
      else if (python && (part === '"""' || part === "'''")) {
        open = part;
        add(part, "plain");
      } else add(part, words.has(part) ? "keyword" : "plain");
      rest = rest.slice(match.index + part.length);
    }
    return tokens;
  });
}
