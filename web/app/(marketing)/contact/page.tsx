import Link from "next/link";
import { FirmCall } from "@/components/landing/firm-call";
import { pageMetadata } from "@/lib/site";
import { PublicPage } from "../public-page";

const page = {
  path: "/contact",
  title: "Contact Lumeo",
  description: "Book a call about reviewing financial documents with Open Books, report a reproducible issue or check how the engine handles sensitive files.",
};
export const metadata = pageMetadata(page);

export default function ContactPage() {
  return (
    <PublicPage {...page} type="ContactPage">
      <section>
        <h2>Discuss a workflow</h2>
        <p>Tell us which formats you receive, what you need to verify and where the results should go. A synthetic example is enough to start.</p>
        <FirmCall className="contact-booking" />
      </section>
      <section>
        <h2>Report a bug</h2>
        <p>Include your Open Books version, the steps to reproduce the problem and the expected result. GitHub issues are public. Leave out real statements, personal details, credentials and API keys.</p>
        <a href="https://github.com/openlumeo/OpenBooks/issues">Open the GitHub issue tracker</a>
      </section>
      <section>
        <h2>Privacy and file handling</h2>
        <p>Check which files are copied, when temporary files are removed and what the engine logs.</p>
        <Link href="/docs/data-handling">Read the data handling guide</Link>
      </section>
    </PublicPage>
  );
}
