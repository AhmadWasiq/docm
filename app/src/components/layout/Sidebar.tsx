import { Link, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { 
  LayoutDashboard, 
  Users, 
  MessageSquare, 
  FileText, 
  Calendar, 
  Settings, 
  LogOut,
  BrainCircuit,
  BarChart,
  Stethoscope,
  Cog,
  Plus,
  Layers,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";

const sidebarItems = [
  { icon: LayoutDashboard, label: "Tableau de Bord", href: "/dashboard" },
  { icon: Stethoscope, label: "Consultations", href: "/consultations" },
  { icon: Users, label: "Patients", href: "/patients" },
  { icon: Calendar, label: "Rendez-vous", href: "/appointments" },

  { icon: MessageSquare, label: "Communications", href: "/communications" },
  { icon: FileText, label: "Documents", href: "/documents" },
  { icon: Layers, label: "Modèles", href: "/templates" },
  { icon: BarChart, label: "Statistiques", href: "/statistics" },
];

// Add Workflow Studio to the sidebar items
const settingsAndWorkflowItems = [
  // { icon: Settings, label: "Paramètres", href: "/settings" }, // REMOVED
  // { icon: Cog, label: "Procédures Intelligentes", href: "/smart-procedures" }, // Removed Smart Procedures
  // { icon: Plus, label: "Créer Procédure", href: "/smart-agent-builder" }, // Link removed as creation is now modal
];

export function Sidebar() {
  const location = useLocation();
  const pathname = location.pathname;
  const [isCollapsed, setIsCollapsed] = useState(() => {
    const savedSidebarState = localStorage.getItem('sidebar_collapsed');
    return savedSidebarState !== null ? savedSidebarState === 'true' : false;
  });
  const navigate = useNavigate();
  const { toast } = useToast();

  const toggleSidebar = () => {
    const newState = !isCollapsed;
    setIsCollapsed(newState);
    localStorage.setItem('sidebar_collapsed', newState.toString());
  };

  // Logout handler
  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Error logging out:", error);
      toast({
        title: "Erreur de déconnexion",
        description: error.message,
        variant: "destructive",
      });
    } else {
      // Clear potential leftover local storage (optional, signOut should handle session)
      localStorage.clear(); // Consider if a more targeted clear is needed
      // Redirect to login page after logout
      navigate("/login", { replace: true });
    }
  };

  // Function to check if a path is active
  const isPathActive = (path: string) => {
    // Exact match
    if (pathname === path) return true;
    
    // Special case for dashboard
    if (path === "/dashboard") {
      return pathname === "/dashboard" || pathname === "/dashboard/";
    }
    
    // Check if current path starts with nav item path
    return path !== "/dashboard" && pathname.startsWith(`${path}/`);
  };

  return (
    <div className={`hidden sm:flex sm:flex-shrink-0 transition-all duration-300 ease-in-out ${isCollapsed ? 'sm:w-16 md:w-20' : 'sm:w-56 md:w-64'}`}>
      <div className={`flex flex-col ${isCollapsed ? 'w-16 md:w-20' : 'w-56 md:w-64'} transition-all duration-300`}>
        <div className="flex flex-col h-0 flex-1 bg-sidebar text-sidebar-foreground shadow-xl relative rounded-r-2xl">
          {/* Toggle sidebar button */}
          <button 
            onClick={toggleSidebar}
            className="absolute -right-3 top-16 bg-card rounded-full p-1 shadow-md text-primary z-10 hover:bg-muted transition-colors hidden md:block"
          >
            <svg className={`w-4 h-4 md:w-5 md:h-5 transition-transform duration-300 ${isCollapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7"></path>
            </svg>
          </button>

          {/* Logo & Brand - Removed */}
          <div className="flex-1 flex flex-col pt-6 pb-4 overflow-y-auto">
            {/* Removed the inner div containing the logo image */}

            {/* Navigation Links */}
            <nav className="mt-8 md:mt-12 flex-1 px-2 md:px-4 space-y-1.5 md:space-y-2.5">
              {sidebarItems.map((item) => {
                const isActive = isPathActive(item.href);
                
                return (
                      <Link
                    key={item.href}
                    to={item.href}
                    className={`
                      group flex items-center px-2 md:px-3 py-2 md:py-3 text-sm md:text-base font-medium rounded-xl transition-all duration-200 
                      ${
                        isActive
                          ? 'bg-primary/20 text-primary-foreground shadow-md shadow-black/20 translate-x-1'
                          : 'text-sidebar-foreground/80 hover:bg-primary/10 hover:text-sidebar-foreground hover:translate-x-1'
                      }
                      ${isCollapsed ? 'justify-center' : ''}
                    `}
                  >
                      <item.icon className={`w-4 h-4 md:w-5 md:h-5 ${isCollapsed ? '' : 'mr-2 md:mr-3'} ${isActive ? 'text-primary-foreground' : 'text-sidebar-foreground/80'}`} />
                    {!isCollapsed && <span className="truncate text-xs md:text-sm lg:text-base">{item.label}</span>}
                    {!isCollapsed && isActive && (
                      <span className="ml-auto h-2 w-2 rounded-full bg-primary-foreground animate-pulse"></span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Settings & Workflow */}
          <div className="px-2 md:px-4 mb-4 space-y-1 md:space-y-2">
            {settingsAndWorkflowItems.map((item) => {
              const isActive = isPathActive(item.href);
              // Only render if the array isn't empty after removals
              if (!item) return null; 
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  className={`
                    group flex items-center px-2 md:px-3 py-2 md:py-3 text-sm md:text-base font-medium rounded-lg transition-all duration-200 
                    ${
                      isActive
                        ? 'bg-primary/20 text-primary-foreground shadow-md shadow-black/20 translate-x-1'
                        : 'text-sidebar-foreground/80 hover:bg-primary/10 hover:text-sidebar-foreground hover:translate-x-1'
                    }
                    ${isCollapsed ? 'justify-center' : ''}
                  `}
                >
                  <item.icon className={`w-4 h-4 md:w-5 md:h-5 ${isCollapsed ? '' : 'mr-2 md:mr-3'} ${isActive ? 'text-primary-foreground' : 'text-sidebar-foreground/70'}`} />
                  {!isCollapsed && <span className="truncate text-xs md:text-sm lg:text-base">{item.label}</span>}
                  {!isCollapsed && isActive && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-primary-foreground animate-pulse"></span>
                  )}
                </Link>
              );
            })}
          </div>

          {/* ADDING Logout Button Section HERE */}
          <div className="flex-shrink-0 border-t border-primary/20 p-2 md:p-4 mt-auto">
            <button
              onClick={handleLogout}
              className={`group flex items-center w-full ${isCollapsed ? 'justify-center' : ''} p-2 rounded-lg text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-primary/10 transition-all duration-200`}
              aria-label="Déconnexion"
            >
              <LogOut className={`h-4 w-4 md:h-5 md:w-5 ${isCollapsed ? '' : 'mr-2 md:mr-3'} text-sidebar-foreground/70 group-hover:text-sidebar-foreground`} />
              {!isCollapsed && <span className="text-xs md:text-sm lg:text-base font-medium">Déconnexion</span>}
            </button>
          </div>
          {/* End of Added Section */}

        </div> {/* End of flex-col h-0 flex-1 */} 
      </div>
    </div>
  );
}

export default Sidebar;
