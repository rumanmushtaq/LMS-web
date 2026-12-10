import type { Metadata } from "next";
import ClassBoardPage from "@/views/classes/board/ClassBoardPage";

export const metadata: Metadata = {
  title: "Class Board | Varona Academy",
  description: "The whiteboard from your class.",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClassBoardPage classId={id} />;
}
