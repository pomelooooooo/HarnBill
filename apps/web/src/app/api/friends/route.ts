import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  addFriendshipByCode,
  listFriendsForUser,
  removeFriendship,
} from "@/lib/store";

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const friends = await listFriendsForUser(currentUser.id);
  return NextResponse.json({ friends });
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const friendCode =
      typeof body.friendCode === "string" ? body.friendCode.trim() : "";

    if (!friendCode) {
      return NextResponse.json(
        { error: "กรุณากรอกรหัสเพื่อน (เช่น HB-MNT246)" },
        { status: 400 },
      );
    }

    const result = await addFriendshipByCode(currentUser.id, friendCode);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เพิ่มเพื่อนไม่สำเร็จ" },
      { status: 400 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let target =
      req.nextUrl.searchParams.get("friendUserId") ??
      req.nextUrl.searchParams.get("id") ??
      "";

    if (!target) {
      try {
        const body = await req.json();
        target =
          typeof body.friendUserId === "string"
            ? body.friendUserId
            : typeof body.id === "string"
              ? body.id
              : "";
      } catch {
        // no body
      }
    }

    if (!target) {
      return NextResponse.json(
        { error: "friendUserId is required" },
        { status: 400 },
      );
    }

    const friends = await removeFriendship(currentUser.id, target);
    return NextResponse.json({ friends });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ลบเพื่อนไม่สำเร็จ" },
      { status: 500 },
    );
  }
}
