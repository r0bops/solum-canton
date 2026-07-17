import type { Metadata } from "next";
import { ProductProvider } from "@/components/product/product-provider";
import { ProductShell } from "@/components/product/product-shell";

export const metadata: Metadata = {
  title: "Solum workspace — Private market settlement",
  description: "Explore private fund opportunities and execute participant-scoped settlement workflows.",
};

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ProductProvider>
      <ProductShell>{children}</ProductShell>
    </ProductProvider>
  );
}
