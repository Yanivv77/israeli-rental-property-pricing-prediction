"use client";

import { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";

/**
 * Spinner for the parent <Link>. Moving between two /report searches changes only
 * the query, so the route's loading screen isn't shown and the page looks stuck.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span role="status" className="ms-auto">
      {pending && (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span className="sr-only">טוען</span>
        </>
      )}
    </span>
  );
}
