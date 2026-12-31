import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { buttonBase, buttonVariant } from "design/button";
import { cn } from "@/lib/utils";

/** The shared button, in sizes that suit a dense desktop console. */
const buttonVariants = cva(cn(buttonBase, "[&_svg]:size-4"), {
  variants: {
    variant: {
      ...buttonVariant,
      ghost: "text-soft hover:bg-foreground/8 hover:text-foreground",
    },
    size: {
      default: "h-10 px-4 text-sm",
      sm: "h-8 px-3 text-[13px]",
      icon: "size-9",
      "icon-sm": "size-8",
      lg: "h-11 px-5 text-[15px]",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        type={asChild ? type : (type ?? "button")}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
