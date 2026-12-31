import { useSyncExternalStore } from "react";

const MOBILE_BREAKPOINT = 768;

function subscribe(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => window.innerWidth < MOBILE_BREAKPOINT);
}
