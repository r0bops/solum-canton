export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    status: "ok",
    service: "solum-web",
    mode: "product-workspace",
    browserSimulation: "closed",
    cantonProofEnabled: process.env.SOLUM_CANTON_DEMO_ENABLED === "true",
  }, {
    headers: { "Cache-Control": "no-store" },
  });
}
