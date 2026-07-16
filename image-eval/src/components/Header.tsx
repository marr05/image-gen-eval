import Link from "next/link";

// App shell header — sticky, translucent, one accent mark. Server component (no active-link
// state) to stay in the root layout without a client boundary.
export function Header() {
  return (
    <header className="sticky top-0 z-10 border-b border-neutral-200/70 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-neutral-900">
          <span className="text-indigo-600">◆</span> Image Eval
        </Link>
        <nav className="flex items-center gap-5 text-sm text-neutral-600">
          <Link href="/" className="transition hover:text-neutral-900">Prompts</Link>
          <Link href="/methodology" className="transition hover:text-neutral-900">Methodology</Link>
        </nav>
      </div>
    </header>
  );
}
