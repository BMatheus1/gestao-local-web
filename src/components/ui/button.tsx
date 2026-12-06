import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ButtonHTMLAttributes } from "react";
const variants = cva("btn", {
  variants: {
    variant: {
      default: "primary",
      secondary: "secondary",
      tertiary: "btn-tertiary",
      quick: "btn-quick",
      outline: "btn-outline",
      ghost: "ghost",
      destructive: "danger",
    },
    size: { sm: "btn-sm", md: "btn-md", lg: "btn-lg", icon: "icon-button" },
  },
  defaultVariants: { variant: "default", size: "md" },
});
export function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={twMerge(clsx(variants({ variant, size }), className))}
      {...(!asChild && { type, disabled: disabled || props["aria-busy"] === true })}
      {...props}
      title={props.title ?? (size === "icon" ? props["aria-label"] : undefined)}
    />
  );
}
