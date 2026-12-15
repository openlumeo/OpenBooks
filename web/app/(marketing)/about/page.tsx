import Link from "next/link";
import { pageMetadata } from "@/lib/site";
import { PublicPage } from "../public-page";

const page = {
  path: "/about",
  title: "About Open Books",
  description: "Lumeo builds Open Books to help people trace numbers back to financial statements, check the arithmetic and investigate discrepancies before export.",
};
export const metadata = pageMetadata(page);

export default function AboutPage() {
  return (
    <PublicPage {...page} type="AboutPage">
      <section>
        <h2>Why the source matters</h2>
        <p>A parser can read 120 correctly and place it in the wrong column. Open Books keeps references to the original rows so that reviewers can check where a number belongs.</p>
        <Link href="/#playground">Try a sample statement</Link>
      </section>
      <section>
        <h2>What verification covers</h2>
        <p>On supported layouts, the engine checks whether the extracted rows agree with the totals. A refusal gives a reason to investigate. Agreement alone cannot prove that the original statement is genuine.</p>
        <Link href="/docs/how-verification-works">Read how verification works</Link>
      </section>
      <section>
        <h2>Where files go</h2>
        <p>Local tools and hosted services handle files differently. Review how the engine stages uploads and how the local MCP server reads files before working with private records.</p>
        <Link href="/docs/data-handling">Review data handling</Link>
      </section>
    </PublicPage>
  );
}
