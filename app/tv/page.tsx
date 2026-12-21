import type { Metadata } from "next";
import TvView from "@/views/tv/TvView";

export const metadata: Metadata = {
  title: "Watch on TV | Varona Academy",
  description: "Show your live class on a TV: type the code from your phone.",
};

export default function Page() {
  return <TvView />;
}
