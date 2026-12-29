import { createBrowserRouter } from "react-router";
import { LandingPage } from "./pages/LandingPage";
import { NarrativeEvolutionLab } from "./pages/NarrativeEvolutionLab";
import { EvidenceGraphLab } from "./pages/EvidenceGraphLab";
import { ClaimDnaLab } from "./pages/ClaimDnaLab";
import { Dashboard } from "./pages/Dashboard";
import { VerifyClaim } from "./pages/VerifyClaim";
import { History } from "./pages/History";
import { Settings } from "./pages/Settings";
import { TrendingNews } from "./pages/TrendingNews";
import { UrlInvestigation } from "./pages/UrlInvestigation";
import { SectionTransitionLayout } from "./components/SectionTransitionLayout";

export const router = createBrowserRouter([
  {
    path: "/",
    Component: LandingPage,
  },
  {
    Component: SectionTransitionLayout,
    children: [
      {
        path: "/dashboard",
        Component: Dashboard,
      },
      { path: "/claim-dna", Component: ClaimDnaLab },
      { path: "/evidence-graph", Component: EvidenceGraphLab },
      { path: "/narrative-evolution", Component: NarrativeEvolutionLab },
      { path: "/risk-alerts", lazy: async () => ({ Component: (await import("./pages/RiskAlertsLab")).RiskAlertsLab }) },
      {
        path: "/verify",
        Component: VerifyClaim,
      },
      {
        path: "/verify-image",
        Component: VerifyClaim,
      },
      {
        path: "/history",
        Component: History,
      },
      {
        path: "/url-investigation",
        Component: UrlInvestigation,
      },
      {
        path: "/trending",
        Component: TrendingNews,
      },
      {
        path: "/settings",
        Component: Settings,
      },
    ],
  },
]);