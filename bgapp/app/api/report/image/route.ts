import { NextRequest } from "next/server";
import { buildPlayReport } from "@/lib/playReport";
import { parseReportOptions } from "@/lib/reportLayout";
import { renderReportImage } from "@/lib/reportImage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The report as a PNG: collage, grid or ranked list, in wide, square or story format. */
export async function GET(req: NextRequest) {
  const options = parseReportOptions(req.nextUrl.searchParams);
  if ("error" in options) return new Response(options.error, { status: 400 });

  const report = await buildPlayReport(options.from, options.to);
  if (report.games.length === 0)
    return new Response("Nessuna partita nel periodo selezionato", { status: 404 });

  return renderReportImage(report, options);
}
