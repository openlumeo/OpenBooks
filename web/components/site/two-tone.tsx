/**
 * Two-tone headline: line one in --text, line two in --text-muted, same size.
 *
 *   <TwoTone as="h1" lead="Statements released only when they add up." rest="Every row tied, or the file is refused." />
 *   <TwoTone as="h2" lead="Try it on a sample." rest="No sign-up." size="section" />
 *
 * as:   "h1" | "h2" | "h3" | "p" (default "h2")
 * size: "display" (H1 hero size) | "section" (H2 size). Defaults to "display"
 *       for h1 and "section" for everything else.
 * rest is optional; without it this is a plain one-tone heading in the same type.
 * The two lines are separate blocks, so assistive tech reads them as one sentence
 * pair ("lead rest") with a space in between.
 */
import type { ReactNode } from "react";

export type TwoToneProps = {
  as?: "h1" | "h2" | "h3" | "p";
  lead: ReactNode;
  rest?: ReactNode;
  size?: "display" | "section";
  id?: string;
  className?: string;
};

export function TwoTone({ as: Tag = "h2", lead, rest, size, id, className }: TwoToneProps) {
  const resolved = size ?? (Tag === "h1" ? "display" : "section");
  const cls = [resolved === "display" ? "site-display" : "site-h2", className].filter(Boolean).join(" ");
  return (
    <Tag id={id} className={cls}>
      <span style={{ display: "block" }}>{lead}</span>
      {rest ? (
        <>
          {" "}
          <span className="site-two-tone-rest">{rest}</span>
        </>
      ) : null}
    </Tag>
  );
}
