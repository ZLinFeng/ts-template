import type { ReactNode } from "react";
import { ProjectBrand } from "@/features/auth/components/project-brand";

export function MainLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="max-w-full self-center">
          <ProjectBrand />
        </div>
        {children}
      </div>
    </main>
  );
}
