import { ButtonLink, FinalCta, Section, SitePage } from "@/components/site";
import { pageMetadata } from "@/lib/site";

const page = {
  path: "/about",
  title: "About Open Books",
  description: "Lumeo builds Open Books to help people trace numbers back to financial statements, check the arithmetic and investigate discrepancies before export.",
};
export const metadata = pageMetadata(page);

export default function AboutPage() {
  return (
    <SitePage
      {...page}
      type="AboutPage"
      title="About Open Books"
      intro={<ButtonLink href="/#playground">Try a sample statement</ButtonLink>}
    >
      <Section id="source" title="Why the source matters" link={{ href: "/docs/quickstart", label: "Trace a transaction" }}>
        <p>A parser can read <code>₹120.00</code> correctly and put it in the wrong column. Open Books links amounts and dates that decide release to the original row and raw text. A reviewer can see whether that amount was a debit or a credit.</p>
      </Section>
      <Section id="verification" title="What verification covers, and what it does not" link={{ href: "/docs/how-verification-works", label: "How verification works" }}>
        <p>Every statement transaction must agree with a check that uses a figure on the statement itself. If the figures fail to reconcile, Open Books gives a reason for refusal. Agreement alone cannot prove that the original statement is genuine. Two errors can cancel out.</p>
      </Section>
      <Section id="files" title="Where files go" link={{ href: "/docs/data-handling", label: "Data handling" }}>
        <p>Hosted uploads are processed in a temporary copy and deleted after each run. Workspace history stays in your browser. Review the data handling guide for proxy logs and hosting storage. For local processing, run the command line on your own machine.</p>
      </Section>
      <Section id="license" title="What is open source" link={{ href: "https://github.com/openlumeo/OpenBooks/blob/feat/ca-statement-review/LICENSE.md", label: "Read the licence" }}>
        <p>The engine, npm package and model weights are open source under Apache-2.0. The website, hosted service and server code are proprietary to Lumeo.</p>
      </Section>
      <FinalCta lead="Review a statement." rest="Follow the checks back to the source." primary={{ href: "/app", label: "Open workspace" }} />
    </SitePage>
  );
}
