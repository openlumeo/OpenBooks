import { Section, SitePage, SpecCards } from "@/components/site";
import { pageMetadata } from "@/lib/site";

const page = {
  path: "/contact",
  title: "Contact Lumeo",
  description: "Book a call about reviewing financial documents with Open Books, report a reproducible issue or check how the engine handles sensitive files.",
};
export const metadata = pageMetadata(page);

export default function ContactPage() {
  return (
    <SitePage {...page} type="ContactPage" title="Contact Lumeo" >
      <Section id="contact" title="How can we help?" intro="Use a synthetic example. Keep client records, personal details and keys out of public issues.">
        <SpecCards columns={1} cards={[
          {
            title: "Discuss a workflow",
            description: "Tell us which formats you receive and where the verified figures need to go.",
            link: { href: "https://cal.com/sohom-lumeo/lumeo-introduction", label: "Book a call" },
          },
          {
            title: "Report a bug",
            description: "Include your Open Books version, steps to reproduce and the expected result.",
            link: { href: "https://github.com/openlumeo/OpenBooks/issues", label: "GitHub issues" },
          },
          {
            title: "Privacy and file handling",
            description: "Check which files are copied, when temporary files are removed and what gets logged.",
            link: { href: "/docs/data-handling", label: "Data handling" },
          },
        ]} />
      </Section>
    </SitePage>
  );
}
