"use client";

import { clearStoredLookups } from "@/lib/lookup/index-storage";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";

export function SignOutButton() {
  return (
    <form
      action={async () => {
        await clearStoredLookups().catch(() => {});
        await signOut();
      }}
    >
      <Button type="submit" variant="outline" className="h-11">
        登出
      </Button>
    </form>
  );
}
