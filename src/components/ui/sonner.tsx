"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheck, Info, TriangleAlert, CircleX, Loader2 } from "lucide-react"

// Light only: the app has no dark mode (brand-to-code §1.4). No richColors:
// sonner's own green/red are off-brand, so icons carry the status colour.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      className="toaster group"
      icons={{
        success: <CircleCheck className="size-4 text-green" strokeWidth={1.75} />,
        info: <Info className="size-4 text-primary" strokeWidth={1.75} />,
        warning: <TriangleAlert className="size-4 text-amber" strokeWidth={1.75} />,
        error: <CircleX className="size-4 text-red" strokeWidth={1.75} />,
        loading: <Loader2 className="size-4 animate-spin text-text-secondary motion-reduce:animate-none" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-lg)",
        } as React.CSSProperties
      }
      containerAriaLabel="Benachrichtigungen"
      toastOptions={{
        closeButtonAriaLabel: "Meldung schließen",
        classNames: {
          toast: "cn-toast font-sans text-table shadow-md",
          description: "text-text-secondary",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
