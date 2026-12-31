import { GalleryVerticalEndIcon } from "lucide-react";
import { PROJECT_NAME } from "@/app/brand";

export function ProjectBrand() {
  return (
    <div className="flex min-w-0 items-center gap-2 font-medium">
      <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <GalleryVerticalEndIcon className="size-4" aria-hidden="true" />
      </div>
      <span className="truncate">{PROJECT_NAME}</span>
    </div>
  );
}
