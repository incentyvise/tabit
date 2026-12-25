import * as React from "react"

import { cn } from "@/lib/utils"

/** Text is never below 16px: iOS zooms into smaller fields. */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "h-[50px] w-full min-w-0 rounded-2xl border border-field-border bg-field px-4 text-base transition-colors placeholder:text-muted-foreground focus-visible:border-link focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
