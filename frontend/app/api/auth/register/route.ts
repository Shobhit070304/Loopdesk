import { NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";

export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown; name?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Name, email, and password are required." }, { status: 400 });
  }

  const backendUrl = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
  try {
    const upstream = await fetch(`${backendUrl.replace(/\/$/, "")}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: body.email, password: body.password, name: body.name }),
      cache: "no-store",
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      return NextResponse.json({ detail: payload.detail || "Registration failed." }, { status: upstream.status });
    }

    const sessionToken = payload.session_token;
    const session = readSessionToken(typeof sessionToken === "string" ? sessionToken : null);
    if (!session) {
      return NextResponse.json({ detail: "The authentication service returned an invalid session." }, { status: 502 });
    }

    const response = NextResponse.json({ ok: true, user: payload.user });
    response.cookies.set(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: Math.max(1, session.exp - Math.floor(Date.now() / 1000)),
      path: "/",
    });
    return response;
  } catch {
    return NextResponse.json({ detail: "The authentication service is unavailable. Please try again." }, { status: 502 });
  }
}
