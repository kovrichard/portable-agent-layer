import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "../lib/cn";

/** Calibrate's buttons as a segmented control: rounded, and the picked option wears the gradient. */
function ToggleGroup({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-divider p-1 text-[13px] font-semibold leading-none",
        className
      )}
      {...props}
    />
  );
}

function ToggleGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "cursor-pointer rounded-md bg-transparent px-3 py-1.5 text-neutral-600 transition hover:bg-neutral-200 hover:text-ink active:scale-95 data-[state=on]:bg-linear-to-r data-[state=on]:from-accent data-[state=on]:to-cyan data-[state=on]:text-bg",
        className
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
