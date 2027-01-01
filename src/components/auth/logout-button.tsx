import { logoutAction } from "@/app/(auth)/auth-actions";
import { Button } from "@/components/ui/button";

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" className="h-8 w-full justify-start px-2">
        Sign out
      </Button>
    </form>
  );
}
