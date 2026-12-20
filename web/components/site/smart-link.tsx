/**
 * SmartLink: one anchor for every href on the marketing site.
 *
 *   <SmartLink href="/docs">Docs</SmartLink>            // next/link (client nav)
 *   <SmartLink href="/llms.txt">Docs for AI agents</SmartLink>  // plain <a> (file route)
 *   <SmartLink href="https://github.com/...">GitHub</SmartLink> // plain <a>
 *
 * Internal page routes use next/link; external URLs, mailto/tel and file-like
 * routes (/llms.txt, /openapi.json, /sitemap.xml) and pure #hash links render a
 * plain <a> so the browser handles them natively.
 */
import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

/** A labelled link, used by Section, SpecCards, FinalCta and friends. */
export type SiteLinkSpec = {
  href: string;
  label: string;
};

export type SmartLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children: ReactNode;
};

const FILE_ROUTE = /\.(txt|json|xml|md|pdf|csv|zip)(?:[?#].*)?$/i;

export function isExternalHref(href: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(href) || /^(?:mailto|tel):/i.test(href);
}

export function isNativeHref(href: string): boolean {
  return isExternalHref(href) || FILE_ROUTE.test(href) || href.startsWith("#");
}

export function SmartLink({ href, children, ...rest }: SmartLinkProps) {
  if (isNativeHref(href)) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} {...rest}>
      {children}
    </Link>
  );
}
