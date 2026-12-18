import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface SkeletonColumn {
  /** Header text; empty for checkbox or action columns. */
  label?: string;
  /** Bar width, e.g. "w-24"; none = no bar (checkbox/action columns get a small square). */
  bar?: string;
  align?: "right";
  className?: string;
}

/**
 * P3: loading state in the shape of the table: the real header row and
 * column-shaped bars (components.md §4), so the page does not jump when the
 * rows arrive. Below `sm`, where tables become list rows, it shows list bars.
 */
export function TableSkeleton({
  columns,
  rows = 6,
  label,
  flush,
  className,
  containerClassName,
}: {
  columns: SkeletonColumn[];
  rows?: number;
  label: string;
  flush?: boolean;
  className?: string;
  containerClassName?: string;
}) {
  return (
    <div role="status" aria-label={label} className={className}>
      <div className="flex flex-col divide-y divide-border-subtle sm:hidden">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2 px-4 py-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
      <Table flush={flush} containerClassName={cn("max-sm:hidden", containerClassName)} aria-hidden="true">
        <TableHeader>
          <TableRow>
            {columns.map((column, i) => (
              <TableHead key={i} className={cn(column.align === "right" && "text-right", column.className)}>
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: rows }).map((_, r) => (
            <TableRow key={r} className="hover:bg-transparent">
              {columns.map((column, i) => (
                <TableCell key={i} className={column.className}>
                  {column.bar ? (
                    <Skeleton className={cn("h-4", column.bar, column.align === "right" && "ml-auto")} />
                  ) : (
                    <Skeleton className="size-4 rounded-sm opacity-60" />
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
