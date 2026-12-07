import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import Preparation from "./Preparation";
import UpdateNotice from "./UpdateNotice";
import "./style.css";
import "./interface.css";
import "./overview.css";
import "./references.css";
import "./access-hours.css";
import "./commercial.css";
import "./forms.css";
const App =
  import.meta.env.MODE === "demo" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    ? lazy(() => import("./LocalApp"))
    : lazy(() => import("./CloudApp"));
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <UpdateNotice />
    <Suspense fallback={<Preparation message="Iniciando Gestão Local…"/>}>
      <App />
    </Suspense>
  </BrowserRouter>,
);
