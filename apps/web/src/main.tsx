import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createAppRouter } from "@/app/router";
import "./app/styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing React root element");
}

const router = createAppRouter();
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
