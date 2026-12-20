/**
 * Buttons for the marketing site. Zero radius, Inter 500.
 *
 *   <ButtonLink href="/#demo">Try a sample statement</ButtonLink>              // primary (default)
 *   <ButtonLink href="/app" variant="secondary">Open workspace</ButtonLink>
 *   <ButtonLink href="/docs" variant="text">Read the docs</ButtonLink>        // underlined + arrow
 *   <Button onClick={run} variant="secondary" size="sm">Run again</Button>
 *
 * variant: "primary" (accent fill, on-accent text, 1px lift + soft accent offset
 *          shadow on hover) | "secondary" (hairline border) | "text" (underlined
 *          link with a lucide arrow that nudges on hover).
 * size:    "md" (44px, default) | "sm" (36px). Ignored by "text".
 * arrow:   show the trailing arrow icon. Default true for "text", false otherwise.
 * icon:    optional leading icon node (decorative; give it aria-hidden).
 */
import { ArrowRight } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { SmartLink, type SmartLinkProps } from "./smart-link";
import styles from "./button.module.css";

export type ButtonVariant = "primary" | "secondary" | "text";
export type ButtonSize = "md" | "sm";

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  arrow?: boolean;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
};

export type ButtonLinkProps = CommonProps & Omit<SmartLinkProps, "className" | "children">;
export type ButtonProps = CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">;

export function buttonClassName({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  return [styles.button, styles[variant], variant === "text" ? "" : styles[size], className]
    .filter(Boolean)
    .join(" ");
}

function Inner({ variant, arrow, icon, children }: Pick<CommonProps, "variant" | "arrow" | "icon" | "children">) {
  const showArrow = arrow ?? variant === "text";
  return (
    <>
      {icon ? <span className={styles.icon} aria-hidden="true">{icon}</span> : null}
      <span className={styles.label}>{children}</span>
      {showArrow ? <ArrowRight className={styles.arrow} aria-hidden="true" strokeWidth={1.75} /> : null}
    </>
  );
}

export function ButtonLink({ variant = "primary", size = "md", arrow, icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <SmartLink className={buttonClassName({ variant, size, className })} {...rest}>
      <Inner variant={variant} arrow={arrow} icon={icon}>{children}</Inner>
    </SmartLink>
  );
}

export function Button({ variant = "primary", size = "md", arrow, icon, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClassName({ variant, size, className })} {...rest}>
      <Inner variant={variant} arrow={arrow} icon={icon}>{children}</Inner>
    </button>
  );
}
