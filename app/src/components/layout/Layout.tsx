import React, { useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import { useLocation } from 'react-router-dom';
import SettingsModal from "@/components/settings/SettingsModal";

type LayoutProps = {
  children: React.ReactNode;
};

const Layout = React.memo(({ children }: LayoutProps) => {
  const location = useLocation();
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Layout component is now memoized to prevent unnecessary re-renders

  return (
    <div className="flex h-screen w-full bg-background pattern-bg anti-blink stable-layout">
      <Sidebar />
      <div className="flex flex-col flex-1 w-full overflow-hidden anti-blink">
        <Header onOpenSettings={() => setIsSettingsModalOpen(true)} />
        <main className="flex-1 w-full overflow-y-auto !overflow-y-auto p-2 sm:p-4 md:p-6 lg:p-8 pb-4 sm:pb-8 anti-blink">
          <div className="w-full max-w-none mx-auto fade-in animate-fadeIn anti-blink stable-layout">
            {children}
          </div>
        </main>
      </div>
      {isSettingsModalOpen && (
        <SettingsModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
        />
      )}
    </div>
  );
});

// Set display name for debugging
Layout.displayName = 'Layout';

export default Layout;
