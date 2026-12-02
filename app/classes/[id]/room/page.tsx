import type { Metadata } from "next";
import ClassRoomView from "@/views/classes/ClassRoomView";

export const metadata: Metadata = {
  title: "Class Room | Varona Academy",
  description: "Your live class: see and talk with your tutor or students.",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClassRoomView classId={id} />;
}
