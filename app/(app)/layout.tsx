import { MenuBar } from "@/components/menu-bar";
import { Dock } from "@/components/dock";
import { WindowFrame } from "@/components/window-frame";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MenuBar />
      <main className="mx-auto max-w-[1280px] px-4 pb-32 pt-12 md:px-8">
        <WindowFrame>{children}</WindowFrame>
      </main>
      <Dock />
    </>
  );
}
