import { FinalCta } from "@/components/site";

export function HomeClose() {
  return <FinalCta lead="Try it on one client’s statement." rest="See what ties out and what does not."
    note="Sample statements run without an account."
    primary={{ href: "/app", label: "Open workspace" }}
    secondary={{ href: "https://cal.com/sohom-lumeo/lumeo-introduction", label: "Book a call" }} />;
}
