import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!readSessionToken(token)) {
    return NextResponse.json({ detail: "Sign in to update your profile." }, { status: 401 });
  }

  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Invalid request payload." }, { status: 400 });
  }

  const backendUrl = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
  try {
    const upstream = await fetch(`${backendUrl.replace(/\/$/, "")}/auth/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: body.name }),
      cache: "no-store",
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      return NextResponse.json({ detail: payload.detail || "Profile update failed." }, { status: upstream.status });
    }

    const nextToken = payload.session_token;
    const response = NextResponse.json(payload);
    if (typeof nextToken === "string") {
      const session = readSessionToken(nextToken);
      if (session) {
        response.cookies.set(SESSION_COOKIE, nextToken, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          maxAge: Math.max(1, session.exp - Math.floor(Date.now() / 1000)),
          path: "/",
        });
      }
    }
    return response;
  } catch {
    return NextResponse.json({ detail: "Could not reach authentication service." }, { status: 502 });
  }
}
