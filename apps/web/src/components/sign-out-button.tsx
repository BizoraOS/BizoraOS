"use client";

import { Button } from "@stellaros/ui/components/button";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";

export function SignOutButton() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  if (user === null) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() =>
        void signOut().then(() => {
          router.replace("/login");
        })
      }
    >
      Sign out
    </Button>
  );
}
