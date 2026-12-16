import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Status text uses the *-foreground tokens (AA on the soft tints); the brand
// status hex stays on the border and the icon only (brand-to-code §1.3).
const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-4 py-3 text-left text-body has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-3 *:[svg]:row-span-2 *:[svg]:translate-y-1 *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border-border-default bg-card text-card-foreground *:[svg]:text-text-secondary",
        destructive:
          "border-red/25 bg-red-soft text-danger-foreground *:data-[slot=alert-description]:text-danger-foreground *:[svg]:text-red",
        success:
          "border-green/25 bg-green-soft text-success-foreground *:data-[slot=alert-description]:text-success-foreground *:[svg]:text-green",
        warning:
          "border-amber/30 bg-amber-soft text-warning-foreground *:data-[slot=alert-description]:text-warning-foreground *:[svg]:text-amber",
        info: "border-primary-border bg-primary-soft text-primary *:data-[slot=alert-description]:text-primary *:[svg]:text-primary",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

/**
 * Static content gets no role. Pass `role="alert"` only for an error that
 * appears after a user action (components.md §7).
 */
function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "text-title font-semibold group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-body text-pretty text-text-secondary group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-4",
        className
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("absolute top-2 right-2", className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
