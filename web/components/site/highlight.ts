/**
 * Tiny syntax highlighter for marketing code samples (no dependency).
 *
 *   highlight(`const r = await verify("statement.pdf");`, "ts")
 *   // → [{ type: "kw", text: "const" }, { type: null, text: " r = " }, ...]
 *
 * Languages: ts | py | bash | json | text. It is a regex scanner, not a
 * parser: good enough for short, well-formed samples. Token types map to
 * classes in code-tabs.module.css (tok-com, tok-str, tok-kw, tok-lit, tok-num,
 * tok-fn, tok-prop, tok-var, tok-flag).
 */

export type CodeLanguage = "ts" | "py" | "bash" | "json" | "text";
export type TokenType = "com" | "str" | "kw" | "lit" | "num" | "fn" | "prop" | "var" | "flag";
export type Token = { type: TokenType | null; text: string };

type Rule = [TokenType | null, RegExp];

const sticky = (source: string, flags = "") => new RegExp(source, `y${flags}`);

const TS_KEYWORDS =
  "import|from|export|default|const|let|var|await|async|function|return|new|if|else|for|of|in|while|type|interface|extends|implements|class|try|catch|finally|throw|as|satisfies|typeof|keyof|switch|case|break|continue";
const PY_KEYWORDS =
  "import|from|as|def|return|if|elif|else|for|in|while|with|not|and|or|is|class|try|except|finally|raise|await|async|lambda|pass|yield|global|nonlocal|assert|del|break|continue";

const RULES: Record<Exclude<CodeLanguage, "text">, Rule[]> = {
  ts: [
    ["com", sticky(String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`)],
    ["str", sticky(String.raw`\`(?:\\[\s\S]|[^\`\\])*\`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`)],
    ["lit", sticky(String.raw`\b(?:true|false|null|undefined|this)\b`)],
    ["kw", sticky(String.raw`\b(?:${TS_KEYWORDS})\b`)],
    ["num", sticky(String.raw`\b\d[\d_]*(?:\.\d+)?\b`)],
    ["fn", sticky(String.raw`[A-Za-z_$][\w$]*(?=\s*\()`)],
    [null, sticky(String.raw`[A-Za-z_$][\w$]*`)],
  ],
  py: [
    ["com", sticky(String.raw`#[^\n]*`)],
    ["str", sticky(String.raw`[rRbBfFuU]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')`)],
    ["lit", sticky(String.raw`\b(?:True|False|None|self)\b`)],
    ["kw", sticky(String.raw`\b(?:${PY_KEYWORDS})\b`)],
    ["num", sticky(String.raw`\b\d[\d_]*(?:\.\d+)?\b`)],
    ["fn", sticky(String.raw`[A-Za-z_][\w]*(?=\s*\()`)],
    [null, sticky(String.raw`[A-Za-z_][\w]*`)],
  ],
  bash: [
    ["com", sticky(String.raw`(?<=^|\s)#[^\n]*`, "m")],
    ["str", sticky(String.raw`"(?:\\.|[^"\\])*"|'[^']*'`)],
    ["var", sticky(String.raw`\$\{[^}]*\}|\$[A-Za-z_][\w]*`)],
    ["fn", sticky(String.raw`(?<=^[ \t]*(?:\$ )?|(?:&&|\|\||\||;)[ \t]*)[A-Za-z_./@][\w./@:-]*`, "m")],
    ["flag", sticky(String.raw`(?<=\s)--?[A-Za-z][\w-]*`)],
    ["num", sticky(String.raw`\b\d+(?:\.\d+)?\b`)],
    [null, sticky(String.raw`[\w./@:-]+`)],
  ],
  json: [
    ["prop", sticky(String.raw`"(?:\\.|[^"\\])*"(?=\s*:)`)],
    ["str", sticky(String.raw`"(?:\\.|[^"\\])*"`)],
    ["lit", sticky(String.raw`\b(?:true|false|null)\b`)],
    ["num", sticky(String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`)],
  ],
};

export function highlight(code: string, language: CodeLanguage): Token[] {
  if (language === "text") return [{ type: null, text: code }];
  const rules = RULES[language];
  const tokens: Token[] = [];
  let plain = "";
  let pos = 0;

  const flush = () => {
    if (plain) {
      tokens.push({ type: null, text: plain });
      plain = "";
    }
  };

  while (pos < code.length) {
    let matched = false;
    for (const [type, re] of rules) {
      re.lastIndex = pos;
      const m = re.exec(code);
      if (m && m[0].length > 0) {
        if (type === null) {
          plain += m[0];
        } else {
          flush();
          tokens.push({ type, text: m[0] });
        }
        pos += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      plain += code[pos];
      pos += 1;
    }
  }
  flush();
  return tokens;
}
