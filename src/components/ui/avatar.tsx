import { cn } from "@/lib/utils"

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function Avatar({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  return (
    <div
      data-slot="avatar"
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-caption font-semibold text-primary",
        className
      )}
    >
      {initials(name)}
    </div>
  )
}

export { Avatar }
