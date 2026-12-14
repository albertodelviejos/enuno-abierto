import { ThemeToggle } from "@/components/theme-toggle";
import { LogoutButton } from "@/components/logout-button";
import { AppNav } from "@/components/app-nav";
import { InstallPrompt } from "@/components/install-prompt";
import { getBranding } from "@/lib/branding";

export default async function ClientAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brand = await getBranding();
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <header className="flex items-center justify-between px-4 py-3">
        <span className="flex items-center gap-2 font-semibold">
          {brand.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo del coach (data URL)
            <img
              src={brand.logo}
              alt=""
              className="h-6 w-6 rounded object-contain"
            />
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent" />
          )}
          {brand.name}
        </span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LogoutButton />
        </div>
      </header>
      <main className="flex-1 px-4 pb-8">{children}</main>
      <InstallPrompt />
      <AppNav />
    </div>
  );
}
