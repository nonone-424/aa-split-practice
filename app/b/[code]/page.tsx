import { notFound } from "next/navigation";
import { PRACTICE_ROOM_CODE } from "../../../lib/practice-room";
import { JoinTable } from "./JoinTable";

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (code.toUpperCase() !== PRACTICE_ROOM_CODE) notFound();
  return <JoinTable code={PRACTICE_ROOM_CODE} />;
}
