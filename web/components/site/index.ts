/**
 * Marketing site primitives (Interfaze structure, Lumeo brand).
 *
 *   import { Section, TwoTone, ButtonLink, SpecCards, CodeTabs } from "@/components/site";
 *
 * Everything renders inside the `.site` wrapper from app/(marketing)/layout.tsx,
 * which supplies the light-first tokens in app/styles/site.css. Helper classes
 * for plain markup: site-col, site-wide, site-display, site-h2, site-lede,
 * site-muted, site-mono, site-link.
 */
export { Accordion, type AccordionItem, type AccordionProps } from "./accordion";
export {
  Button,
  ButtonLink,
  buttonClassName,
  type ButtonLinkProps,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
} from "./button";
export { CodeTabs, LANGUAGE_LABELS, type CodeTab, type CodeTabsProps, type CodeVariant } from "./code-tabs";
export { DataTable, type DataTableColumn, type DataTableProps, type DataTableRow } from "./data-table";
export { FinalCta, type FinalCtaProps } from "./final-cta";
export { highlight, type CodeLanguage, type Token, type TokenType } from "./highlight";
export { KVList, type KVListProps, type KVRow } from "./kv-list";
export { Marquee, type MarqueeItem, type MarqueeProps } from "./marquee";
export { Scene, type SceneProps } from "./scene";
export { Section, SectionHeader, type SectionHeaderProps, type SectionProps } from "./section";
export { SiteFooter } from "@/components/landing/site-footer";
export { SiteNav, SITE_NAV_LINKS, SITE_WORKSPACE_LINK } from "./site-nav";
export { SitePage, type SitePageProps, type SitePageType } from "./site-page";
export { SiteThemeToggle } from "./site-theme-toggle";
export { SmartLink, isExternalHref, isNativeHref, type SiteLinkSpec, type SmartLinkProps } from "./smart-link";
export { SpecCards, type SpecCard, type SpecCardsProps } from "./spec-cards";
export { TwoTone, type TwoToneProps } from "./two-tone";
