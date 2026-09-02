import { NextResponse } from "next/server";
import { OSM_CATEGORIES } from "@/lib/engines/osmEngine";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    categories: Object.entries(OSM_CATEGORIES).map(([key, label]) => ({
      key,
      label,
    })),
  });
}
