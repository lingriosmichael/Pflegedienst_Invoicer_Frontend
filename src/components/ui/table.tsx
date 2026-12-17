"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * One table frame for the app (components.md §4, review G3).
 * - `flush`: the table runs to the edges of its panel or card (header
 *   `bg-surface-subtle` `h-10`, a top border, no second bordered box). The
 *   parent's padding comes from `--flush-x` or a Card's `--card-spacing`.
 *   `flush="end"` also reaches the bottom edge of the panel.
 * - `rows="tall"`: every body row is 56 px, for tables where some rows carry a
 *   second line ("inkl. 40,00 € Leistungspaket"), so rows stay even.
 */
function Table({
  className,
  containerClassName,
  flush = false,
  rows = "default",
  ...props
}: React.ComponentProps<"table"> & {
  containerClassName?: string
  flush?: boolean | "end"
  rows?: "default" | "tall"
}) {
  return (
    <div
      data-slot="table-container"
      data-rows={rows}
      className={cn(
        "group/table relative overflow-x-auto",
        flush ? "table-flush" : "w-full",
        flush === "end" && "table-flush-end",
        containerClassName
      )}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-table", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b [&_tr]:border-border-default [&_tr]:bg-surface-subtle", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t border-border-default bg-surface-subtle font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border-subtle transition-colors data-[state=selected]:bg-surface-selected",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-4 text-left align-middle text-label font-medium whitespace-nowrap text-text-secondary [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "h-12 px-4 py-2 align-middle whitespace-nowrap group-data-[rows=tall]/table:h-14 [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-table text-text-secondary", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
