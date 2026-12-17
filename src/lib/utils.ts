import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// The app's type scale (globals.css, brand-to-code §2.1). Without this,
// tailwind-merge reads `text-label` etc. as colours and drops the real colour
// class next to it (e.g. white text on a small primary button).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "page", "section", "title", "body", "table", "label", "caption", "eyebrow"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

