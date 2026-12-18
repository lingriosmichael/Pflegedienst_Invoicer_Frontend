import * as React from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

/**
 * One page header for every page (components.md §1).
 * `title` equals the nav label; `actions` holds at most one primary button,
 * ordered least to most important (primary last).
 */
function PageHeader({
  title,
  description,
  actions,
  back,
  className,
  actionsClassName,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  back?: { href: string; label: string }
  className?: string
  actionsClassName?: string
}) {
  return (
    <header data-slot="page-header" className={cn("flex flex-col gap-2", className)}>
      {back && (
        <Link
          href={back.href}
          className={cn(buttonVariants({ variant: "link", size: "sm" }), "h-auto w-fit gap-1 px-0 text-label")}
        >
          <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden="true" />
          {back.label}
        </Link>
      )}
      {/* Title and actions share a row; when both don't fit, the actions wrap below (right-aligned). */}
      {/* items-start + a fixed min height: the title sits at the same y on every page,
          with or without header buttons (review G4). */}
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-x-6">
        <div className="flex max-w-full min-w-0 flex-col gap-1">
          <h1 className="flex min-h-10 items-center font-heading text-[1.5rem] leading-8 font-semibold tracking-[-0.02em] text-text-primary sm:text-page">{title}</h1>
          {description && <p className="max-w-prose text-body text-text-secondary">{description}</p>}
        </div>
        {actions && (
          // Below sm the row is reversed so the primary action (last) comes first.
          <div className={cn("flex flex-row-reverse flex-wrap items-center justify-end gap-2 sm:ml-auto sm:flex-row", actionsClassName)}>
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}

export { PageHeader }
