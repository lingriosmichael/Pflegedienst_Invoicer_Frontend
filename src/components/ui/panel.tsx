import * as React from "react"

import { cn } from "@/lib/utils"

function Panel({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="panel" className={cn("panel", className)} {...props} />
}

export { Panel }
