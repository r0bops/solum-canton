import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6 text-center">
      <div className="max-w-md">
        <p className="font-mono text-[10px] uppercase tracking-[0.13em] text-[var(--accent-text)]">404 · Solum</p>
        <h1 className="mt-4 text-4xl tracking-[-0.05em]">This page is not on the rail.</h1>
        <p className="mt-4 text-sm leading-6 text-[var(--foreground-muted)]">The requested route does not exist.</p>
        <Link href="/" className="button-primary mt-7 h-11 px-5">Return home</Link>
      </div>
    </main>
  );
}
