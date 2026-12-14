export const dynamic = "force-dynamic";

// Wake-up check: answers without touching the database (used to wake the free server before 8:30).
export function GET() {
  return new Response("ok", { headers: { "cache-control": "no-store" } });
}
