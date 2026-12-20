import Link from "next/link";
import { AccountHeader, PaperHorizon } from "@/components/paper/account-header";

export default function NotFound() {
  return (
    <>
      <AccountHeader />
      <PaperHorizon />
      <main className="paper-missing">
        <h1>Page not found</h1>
        <p>The link may have changed or the page may have moved.</p>
        <Link href="/">Back to Open Books →</Link>
      </main>
    </>
  );
}
