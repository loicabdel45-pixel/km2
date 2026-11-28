import { createFileRoute } from "@tanstack/react-router";
import { runPushScan } from "@/lib/push/scan.server";

export const Route = createFileRoute("/api/cron/scan")({
  server: {
    handlers: {
      GET: async () => {
        const result = await runPushScan();
        return Response.json(result);
      },
      POST: async () => {
        const result = await runPushScan();
        return Response.json(result);
      },
    },
  },
});
