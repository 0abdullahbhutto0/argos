"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, User } from "lucide-react";


interface UsageData {
  authenticated: boolean;
  user: {
    name: string | null;
    email: string | null;
    image: string | null;
  } | null;
}

export function AuthButton() {
  const [usage, setUsage] = useState<UsageData | null>(null);

  useEffect(() => {
    fetch("/api/auth/usage")
      .then((r) => r.json())
      .then(setUsage)
      .catch((error) => console.error("Failed to fetch usage data:", error));
  }, []);

  

  // Loading state
  if (!usage) {
    return (
      <div className="h-9 w-9 rounded-full bg-muted animate-pulse" />
    );
  }

  // Not authenticated — show sign-in button
  if (!usage.authenticated) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href="/login" className="flex items-center gap-1.5">
          <User className="w-4 h-4" />
          <span className="hidden sm:inline">Sign in</span>
        </Link>
      </Button>
    );
  }

  // Authenticated — show avatar dropdown
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-full cursor-pointer"
        >
          {usage.user?.image ? (
            <Image
              src={usage.user.image}
              alt={usage.user.name || "User"}
              width={32}
              height={32}
              className="rounded-full"
            />
          ) : (
            <User className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="text-sm font-medium">{usage.user?.name}</p>
          <p className="text-xs text-muted-foreground">{usage.user?.email}</p>
        </div>
        <DropdownMenuSeparator />
     
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="gap-2 cursor-pointer">
          <Link href="/account">
            <User className="w-3.5 h-3.5" />
            Account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => signOut({ callbackUrl: "/" })}
          className="gap-2 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
