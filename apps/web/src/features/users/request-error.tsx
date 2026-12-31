import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function RequestError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-12">
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden="true" />
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={retry}>
        <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
        重试
      </Button>
    </div>
  );
}
