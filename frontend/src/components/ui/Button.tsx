import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

export type ButtonVariant = "default" | "primary" | "secondary" | "ghost" | "active";
export type ButtonSize = "sm" | "md";

function buttonClasses(
  variant: ButtonVariant,
  size: ButtonSize,
  className?: string
): string {
  const classes = ["btn"];
  if (variant !== "default") {
    classes.push(`btn--${variant}`);
  }
  if (size === "sm") {
    classes.push("btn--sm");
  }
  if (className) {
    classes.push(className);
  }
  return classes.join(" ");
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function Button({
  variant = "default",
  size = "md",
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface LinkButtonProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function LinkButton({
  variant = "default",
  size = "md",
  className,
  children,
  ...rest
}: LinkButtonProps) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}
