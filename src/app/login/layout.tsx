import { MarketingScripts } from "@/components/marketing-scripts";

// El layout existe solo para colgar la analítica de /login: la página es un componente de
// cliente y MarketingScripts lee headers() en servidor, así que no puede importarse desde
// dentro de ella. /login es donde acaba el embudo comercial de EnUno (el alta de coach vive
// en esa misma pantalla, en modo signup), de ahí que sea la única ruta con sesión que la lleva.
export default function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <MarketingScripts />
      {children}
    </>
  );
}
