import { Accordion, Section } from "@/components/site";
import { StructuredData } from "@/components/structured-data";
import { questions } from "@/lib/statement-questions";

export function HomeFaq() {
  return (
    <Section id="faq" title="Questions about Open Books" link={{ href: "/docs/troubleshooting", label: "Troubleshooting" }}>
      <Accordion items={[...questions]} />
      <StructuredData data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: questions.map(({ question, answer }) => ({
          "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      }} />
    </Section>
  );
}
