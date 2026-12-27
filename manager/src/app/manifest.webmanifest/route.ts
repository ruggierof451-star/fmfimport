export function GET() {
  return Response.json({ name: "FMF Manager", short_name: "FMF Manager", start_url: "/scansiona", display: "standalone", background_color: "#000000", theme_color: "#000000", icons: [] }, { headers: { "Content-Type": "application/manifest+json" } });
}
