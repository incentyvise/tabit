"use client";

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { buttonBase, buttonSize, buttonVariant } from "design/button"

import { cn } from "@/lib/utils"

const buttonVariants = cva(buttonBase, {
  variants: { variant: buttonVariant, size: buttonSize },
  defaultVariants: { variant: "default", size: "default" },
})

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        type={asChild ? type : (type ?? "button")}
        {...props}
      />
    )
  },
)
Button.displayName = "Button"

export { Button, buttonVariants }
