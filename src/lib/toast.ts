import { toast as sonnerToast } from "sonner"

// Same API as sonner's `toast`, except that error toasts stay until the user
// dismisses them (components.md §7) and get a close button. Import `toast`
// from here, not from "sonner".
const error: typeof sonnerToast.error = (message, data) =>
  sonnerToast.error(message, { duration: Infinity, closeButton: true, ...data })

export const toast: typeof sonnerToast = Object.assign(
  (...args: Parameters<typeof sonnerToast>) => sonnerToast(...args),
  sonnerToast,
  { error },
)
