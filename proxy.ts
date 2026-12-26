import { NextResponse } from "next/server";
import { accessError } from "./lib/access.ts";

export function proxy(request: Request) {
  return accessError(request) ?? NextResponse.next();
}

export const config = { matcher: ["/", "/api/:path*"] };
