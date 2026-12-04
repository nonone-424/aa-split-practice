import { Suspense, type ReactNode } from "react";
import { PRACTICE_ROOM_CODE } from "../../../lib/practice-room";

export function generateStaticParams() {
  return [{ code: PRACTICE_ROOM_CODE }];
}

export default function RoomLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}
