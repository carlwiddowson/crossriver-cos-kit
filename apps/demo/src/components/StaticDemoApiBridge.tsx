"use client";
import { installStaticDemoApi } from "@/lib/static-demo-api";

// Client modules are evaluated before hydration, so the fetch patch is in
// place before any user interaction can trigger an /api/demo/* request.
// installStaticDemoApi() is a no-op during server prerendering.
if (process.env.NEXT_PUBLIC_STATIC_DEMO === "1") {
  installStaticDemoApi();
}

export function StaticDemoApiBridge() {
  return null;
}
