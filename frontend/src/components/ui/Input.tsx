import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { isRtl } from "@/i18n";

const base =
  "w-full bg-bg-2 border border-line rounded-lg px-3.5 text-sm text-ink placeholder:text-ink-muted/60 transition-colors focus:border-violet/60 focus:outline-none focus:ring-2 focus:ring-violet/25";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...rest }, ref) => <input ref={ref} className={cn(base, "h-10", className)} {...rest} />,
);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...rest }, ref) => <textarea ref={ref} className={cn(base, "py-2.5 min-h-24 resize-y leading-relaxed", className)} {...rest} />,
);
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...rest }, ref) => (
    <select ref={ref} className={cn(base, "h-10 cursor-pointer appearance-none bg-no-repeat pe-8", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23A7A2BC' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundPosition: isRtl() ? "left 12px center" : "right 12px center" }}
      {...rest}
    >
      {children}
    </select>
  ),
);
Select.displayName = "Select";

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-xs font-medium text-ink-muted mb-1.5">
      {children}
      {hint ? <span className="text-ink-muted/60 font-normal"> · {hint}</span> : null}
    </label>
  );
}
