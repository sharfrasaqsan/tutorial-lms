import type { MetadataRoute } from "next";
import { COLLEGE_NAME } from "@/lib/constants";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${COLLEGE_NAME} LMS`,
    short_name: "Tutorial LMS",
    description: "Class notes, scheduled MCQ exams, and marks tracking.",
    start_url: "/home",
    display: "standalone",
    background_color: "#F2F4F7",
    theme_color: "#C23B1E",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
