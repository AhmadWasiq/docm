import { useState, useEffect, useRef } from 'react';
import { Bell, Search, User, LogOut, Video, Settings, CheckCheck, Mail, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import supabaseService, { NotificationRow } from "@/services/api/supabaseService";
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { User as AuthUser } from '@supabase/supabase-js';

export default function Header({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Communication page email search integration
  const [emailSearchCallback, setEmailSearchCallback] = useState<((query: string) => void) | null>(null);

  useEffect(() => {
    const fetchUserAndProfile = async () => {
      // Try to get user from localStorage first to prevent loading flicker
      try {
        const storedUserStr = localStorage.getItem('docm_auth_user');
        const timestamp = localStorage.getItem('docm_auth_timestamp');

        if (storedUserStr && timestamp && Date.now() - parseInt(timestamp) < 5 * 60 * 1000) {
          const storedUser = JSON.parse(storedUserStr);
          setUser(storedUser);
          setAuthLoading(false);

          // Fetch profile in background
          try {
            const fetchedProfile = await supabaseService.getClinicSettings();
            setProfile(fetchedProfile);
          } catch (profileError) {
            console.error("Error fetching user profile:", profileError);
          }
          return; // Exit early if we have cached user
        }
      } catch (error) {
        console.error('Error reading cached user:', error);
      }

      // Fallback to Supabase if no cached user
      setAuthLoading(true);
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      if (session?.user) {
        setUser(session.user);
        try {
          const fetchedProfile = await supabaseService.getClinicSettings();
          setProfile(fetchedProfile);
        } catch (profileError) {
          console.error("Error fetching user profile:", profileError);
        }
      } else {
        setUser(null);
        setProfile(null);
        if (sessionError) {
            console.error("Error getting session:", sessionError);
        }
      }
      setAuthLoading(false);
    };
    fetchUserAndProfile();
  }, []);

  // Sync search query with URL parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const searchParam = urlParams.get('search');
    setSearchQuery(searchParam || '');
  }, [location.search, location.pathname]);

  // Cleanup search timeout on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  const handleSearch = (query: string) => {
    console.log('🔍 Header handleSearch called:', { pathname: location.pathname, query });

    // If on Communications page and email search callback is available, use it
    if (location.pathname === '/communications' && emailSearchCallback) {
      emailSearchCallback(query || '');
      return;
    }

    // For other pages, use URL navigation
    const currentPath = location.pathname;
    if (currentPath === '/communications' || currentPath === '/documents' || currentPath === '/consultations' || currentPath === '/templates' || currentPath === '/patients') {
      if (query.trim()) {
        const newUrl = `${currentPath}?search=${encodeURIComponent(query.trim())}`;
        console.log('🔄 Navigating to:', newUrl);
        navigate(newUrl);
      } else {
        console.log('🔄 Clearing search, navigating to:', currentPath);
        navigate(currentPath); // Clear search parameter when empty
      }
    }
  };

  // Expose email search callback setter globally
  useEffect(() => {
    // Use a timeout to avoid setting window properties during render
    const timeoutId = setTimeout(() => {
      (window as any).setEmailSearchCallback = setEmailSearchCallback;
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      delete (window as any).setEmailSearchCallback;
    };
  }, [setEmailSearchCallback]);

  // Check if search should be disabled on current page (enabled on Communications, Documents, Consultations, Templates, and Patients)
  const isSearchDisabled = location.pathname !== '/communications' && location.pathname !== '/documents' && location.pathname !== '/consultations' && location.pathname !== '/templates' && location.pathname !== '/patients';

  const fetchNotifications = async (isOpen: boolean) => {
    if (!isOpen) return;

    setIsLoadingNotifications(true);
    try {
      const recentNotifs = await supabaseService.getRecentNotifications(10);
      setNotifications(recentNotifs);

      const { count } = await supabaseService.getUnreadNotifications(0);
      setUnreadCount(count);

    } catch (error) {
      console.error("Error fetching notifications:", error);
    } finally {
      setIsLoadingNotifications(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;

    const currentlyUnread = notifications.filter(n => !n.is_read);
    
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    setUnreadCount(0);

    try {
      await supabaseService.markAllNotificationsAsRead();
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
      setNotifications(prev => prev.map(n => currentlyUnread.some(ur => ur.id === n.id) ? { ...n, is_read: false } : n ));
      setUnreadCount(currentlyUnread.length);
    }
  };

  const handleNotificationClick = async (notification: NotificationRow) => {
    console.log("Notification clicked:", notification);
    setIsPopoverOpen(false);

    if (!notification.is_read) {
      setNotifications(prev => prev.map(n => n.id === notification.id ? { ...n, is_read: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
      try {
        await supabaseService.markNotificationAsRead(notification.id);
      } catch (error) {
        console.error(`Error marking notification ${notification.id} as read:`, error);
        setNotifications(prev => prev.map(n => n.id === notification.id ? { ...n, is_read: false } : n));
        setUnreadCount(prev => prev + 1);
      }
    }

    if (notification.related_table_name && notification.related_entity_id) {
      if (notification.patient_id) {
        let targetTab = 'informations';
        // if (notification.related_table_name === 'questionnaire_responses') {  // Hidden for now
        //   targetTab = 'questionnaires';
        // } else 
        if (notification.related_table_name === 'generated_documents') {
          targetTab = 'documents';
        }
        navigate(`/patients/${notification.patient_id}`, { state: { defaultTab: targetTab } });
      } else if (notification.related_table_name === 'generated_documents') {
        navigate(`/documents?view=${notification.related_entity_id}`);
      }
    }
  };

  useEffect(() => {
    const getInitialCount = async () => {
      if (user) {
        try {
          const { count } = await supabaseService.getUnreadNotifications(0);
          setUnreadCount(count);
        } catch (error) {
          console.error("Error fetching initial unread count:", error);
        }
      }
    };
    getInitialCount();
  }, [user]);

  // Temporarily disabled real-time notifications to test if they cause blinking
  // useEffect(() => {
  //   if (!user) return;

  //   const handleNewNotification = (payload: any) => {
  //     console.log('Realtime notification received:', payload);
  //     setUnreadCount(prev => prev + 1);
  //     if (isPopoverOpen) {
  //        fetchNotifications(true);
  //     }
  //   };

  //   const channel = supabase
  //     .channel(`public:notifications:user_id=eq.${user.id}`)
  //     .on(
  //       'postgres_changes',
  //       {
  //         event: 'INSERT',
  //         schema: 'public',
  //         table: 'notifications',
  //         filter: `user_id=eq.${user.id}`
  //       },
  //       handleNewNotification
  //     )
  //     .subscribe((status, err) => {
  //        if (status === 'SUBSCRIBED') {
  //          console.log('Subscribed to notification channel!');
  //        }
  //        if (status === 'CHANNEL_ERROR') {
  //          console.error('Notification channel error:', err);
  //        }
  //        if (status === 'TIMED_OUT') {
  //          console.warn('Notification channel timed out.');
  //        }
  //     });

  //   return () => {
  //     console.log("Unsubscribing from notifications channel");
  //     supabase.removeChannel(channel);
  //   };
  // }, [user, isPopoverOpen]);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Error logging out:", error);
    } else {
      navigate("/login");
    }
  };

  const getInitials = (name: string | undefined | null): string => {
    if (!name) return '?';
    const names = name.split(' ');
    if (names.length === 1) return names[0][0]?.toUpperCase() ?? '?';
    return (names[0][0]?.toUpperCase() ?? '') + (names[names.length - 1][0]?.toUpperCase() ?? '');
  };

  const doctorName = profile?.doctor_name || user?.email || 'Doctor';
  const avatarInitials = getInitials(profile?.doctor_name);
  const avatarUrl = profile?.avatar_url;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-4 sm:static sm:h-auto sm:border-0 sm:bg-transparent sm:px-6 mt-4">
      {/* Compact Search */}
      <div className="relative ml-auto">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          type="text"
          placeholder={isSearchDisabled ? "Recherche désactivée sur cette page..." : location.pathname === '/communications' ? "Rechercher dans les emails..." : location.pathname === '/consultations' ? "Rechercher dans les consultations..." : location.pathname === '/templates' ? "Rechercher dans les modèles..." : location.pathname === '/patients' ? "Rechercher dans les patients..." : "Rechercher..."}
          className="pl-8 pr-8 w-48 transition-all duration-300 focus:w-56"
          value={searchQuery}
          disabled={isSearchDisabled}
          onChange={(e) => {
            if (isSearchDisabled) return;
            
            const value = e.target.value || '';
            setSearchQuery(value);
            
            // For Communications page with email search callback, search in real-time with shorter delay
            if (location.pathname === '/communications' && emailSearchCallback) {
              if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
              }

              searchTimeoutRef.current = setTimeout(() => {
                handleSearch(value);
              }, 300); // Faster for email search
            } else {
              // Regular debounced search for other pages
              if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
              }

              searchTimeoutRef.current = setTimeout(() => {
                handleSearch(value);
              }, 500);
            }
          }}
          onKeyDown={(e) => {
            if (isSearchDisabled) return;
            
            if (e.key === 'Enter') {
              if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
              }
              handleSearch(searchQuery);
            }
            
            // Clear search on Escape for better UX
            if (e.key === 'Escape') {
              setSearchQuery('');
              handleSearch('');
            }
          }}
        />
        {searchQuery && !isSearchDisabled && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-0 top-0 h-full w-8 hover:bg-transparent"
            onClick={() => {
              setSearchQuery('');
              handleSearch('');
            }}
          >
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* Icons Section */}
      <div className="flex items-center gap-4">
        {/* Notifications */}
        <Popover open={isPopoverOpen} onOpenChange={(open) => { setIsPopoverOpen(open); fetchNotifications(open); }}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="overflow-hidden rounded-full relative">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <Badge className="absolute -top-1 -right-1 h-4 w-4 px-1 flex items-center justify-center text-xs" variant="destructive">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Badge>
              )}
              <span className="sr-only">Ouvrir les notifications</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-0" align="end">
            <div className="flex justify-between items-center p-4 border-b">
              <h4 className="font-medium">Notifications</h4>
              {notifications.length > 0 && unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={handleMarkAllRead} disabled={isLoadingNotifications}>
                  <CheckCheck className="h-4 w-4 mr-2" />
                  Marquer tout lu
                </Button>
              )}
            </div>
            <ScrollArea className="h-72">
              <div className="p-4 space-y-4">
                {isLoadingNotifications ? (
                  <p className="text-sm text-muted-foreground text-center">Chargement...</p>
                ) : notifications.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center">Aucune nouvelle notification.</p>
                ) : (
                  notifications.map((notification) => (
                    <div 
                      key={notification.id} 
                      onClick={() => handleNotificationClick(notification)}
                      className={cn(
                        "flex items-start space-x-3 p-2 rounded-md cursor-pointer hover:bg-muted",
                        !notification.is_read && "bg-muted/50 font-medium"
                      )
                    }>
                      {/* Icon can be dynamic based on notification.event_type */}
                      <div className="flex-shrink-0 pt-1">
                        <Mail className={cn("h-4 w-4", !notification.is_read ? "text-primary" : "text-muted-foreground")} /> 
                      </div>
                      <div className="flex-1 space-y-1">
                        <p className="text-sm leading-tight">{notification.message}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true, locale: fr })}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </PopoverContent>
        </Popover>

        {/* Settings Modal Trigger - NEW */}
        <Button
          variant="outline"
          size="icon"
          className="overflow-hidden rounded-full"
          onClick={onOpenSettings}
        >
          <Settings className="h-5 w-5" />
          <span className="sr-only">Ouvrir les paramètres</span>
        </Button>

        {/* User Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="overflow-hidden rounded-full"
            >
              <Avatar className="h-8 w-8">
                 <AvatarImage src={avatarUrl || undefined} alt={doctorName} />
                 <AvatarFallback>{authLoading ? '...' : avatarInitials}</AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{authLoading ? 'Chargement...' : doctorName}</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
