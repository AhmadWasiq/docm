import { Helmet } from "react-helmet";
import Layout from "@/components/layout/Layout";
import DashboardStats from "@/components/dashboard/DashboardStats";
import RecentPatients from "@/components/dashboard/RecentPatients";
import UpcomingConsultations from "@/components/dashboard/UpcomingConsultations";
import NotificationsList from "@/components/dashboard/NotificationsList";

export default function Dashboard() {
  return (
    <>
      <Helmet>
        <title>Tableau de Bord | Medical App</title>
      </Helmet>
      
      <Layout>
        <div className="w-full max-w-none space-y-6">
          <h1 className="page-title mb-6">Tableau de bord</h1>
          
          <div className="w-full max-w-none">
            <DashboardStats />
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full max-w-none">
            <UpcomingConsultations />
            <NotificationsList />
          </div>
          
          <div className="w-full max-w-none">
            <RecentPatients />
          </div>
        </div>
      </Layout>
    </>
  );
}
