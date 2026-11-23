// apps/web/src/main.tsx

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("#root 요소를 찾을 수 없습니다. index.html을 확인하세요.");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
