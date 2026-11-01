"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateDisplayName, type DisplayNameActionState } from "@/lib/auth/actions";

export function DisplayNameForm({ initialName }: { initialName: string | null }) {
  const [state, action, pending] = useActionState<DisplayNameActionState, FormData>(
    updateDisplayName,
    null,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="displayName">顯示名稱</Label>
        <Input
          id="displayName"
          name="displayName"
          defaultValue={initialName ?? ""}
          maxLength={80}
          autoComplete="nickname"
          className="h-11"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "儲存中…" : "儲存"}
        </Button>
        {state?.saved ? (
          <p className="text-sm text-muted-foreground" role="status">
            已儲存
          </p>
        ) : null}
      </div>
      {state?.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
