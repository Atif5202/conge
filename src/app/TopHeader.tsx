import { createPortal } from 'react-dom';
import { LogOut, Menu, Moon, Sun, User, X } from 'lucide-react';
import { NotificationBell } from '../features/leave-requests/components/NotificationBell';
import { useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { getMessages } from '../shared/i18n';
import { applyTheme, getPreferredTheme, setTheme, type ThemeMode } from '../shared/theme';
import type { UserProfile } from '../shared/types';
import { Button } from '../shared/ui/Button';
import { ActionIcon } from '../shared/ui/ActionIcon';
import { getPathForNavTab, type NavItemConfig, type NavTab } from './navigation';

const EXTRA_ROUTE_TITLES: Record<string, string> = {
  '/profil': 'Mon compte',
  '/notifications': 'Notifications',
};

const ROUTES_WITH_PAGE_H1 = new Set([
  '/mes-demandes',
  '/admin',
  '/admin/users',
  '/admin/leave-types',
  '/admin/teams',
  '/admin/entreprise',
  '/admin/audit',
  '/super-admin',
  '/profil',
  '/notifications',
]);

interface TopHeaderProps {
  user: UserProfile;
  balanceDays: number;
  navItems: NavItemConfig[];
  activeTab: NavTab | null;
  pathname: string;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onSelectTab: (tab: NavTab) => void;
  onJumpToNewRequest: () => void;
  onLogout: () => void;
}

export function TopHeader({
  user,
  balanceDays,
  navItems,
  activeTab,
  pathname,
  mobileMenuOpen,
  onToggleMobileMenu,
  onSelectTab,
  onJumpToNewRequest,
  onLogout,
}: TopHeaderProps) {
  const navigate = useNavigate();
  const messages = getMessages('fr');
  const activeItem = activeTab ? navItems.find((item) => item.id === activeTab) : undefined;
  const headerTitle = EXTRA_ROUTE_TITLES[pathname] ?? activeItem?.label ?? messages.app.name;
  const pageHasOwnH1 = ROUTES_WITH_PAGE_H1.has(pathname);
  const [userMenuOpen, setUserMenuOpen] = useState<boolean>(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [theme, setThemeMode] = useState<ThemeMode>(() => (typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : getPreferredTheme()));
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const handleTabClick = (tab: NavTab) => {
    navigate(getPathForNavTab(tab));
    onSelectTab(tab);
  };

  const handleProfileClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!userMenuOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPosition({ top: rect.bottom + 8, left: rect.right - 200 });
    }
    setUserMenuOpen(!userMenuOpen);
  };

  const handleProfileLink = () => {
    navigate('/profil');
    setUserMenuOpen(false);
    setMenuPosition(null);
  };

  const handleLogoutClick = () => {
    setUserMenuOpen(false);
    setMenuPosition(null);
    onLogout();
  };

  const handleThemeToggle = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    setTheme(next);
  };

  // Close user menu when clicking outside (covers both the trigger button and the portal menu)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!userMenuOpen) return;
      const target = event.target as Node | null;
      const isTrigger = buttonRef.current && buttonRef.current.contains(target);
      const isMenu = menuRef.current && menuRef.current.contains(target);
      if (!isTrigger && !isMenu) {
        setUserMenuOpen(false);
        setMenuPosition(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userMenuOpen]);

  return (
    <>
      <header className="app-top-header px-4 sm:px-8 pt-5 pb-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label="Menu"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              {pageHasOwnH1 ? (
                <div className="app-top-header-title text-xl sm:text-[26px] leading-tight tracking-tight text-[var(--text-primary)] truncate">
                  <span className="font-bold">{headerTitle}</span>
                </div>
              ) : (
                <h1 className="app-top-header-title text-xl sm:text-[26px] leading-tight tracking-tight text-[var(--text-primary)] truncate">
                  <span className="font-bold">{headerTitle}</span>
                </h1>
              )}
            </div>
          </div>

          <div className="app-header-actions flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleThemeToggle}
              aria-label={theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-rail-hover)]/10 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <NotificationBell onViewAllNotifications={() => navigate('/notifications')} />
            <div className="flex items-center gap-3">
              <button
                ref={buttonRef}
                type="button"
                onClick={handleProfileClick}
                aria-label="Menu du profil"
                aria-expanded={userMenuOpen}
                className="flex items-center gap-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 cursor-pointer hover:brightness-95 dark:hover:brightness-110 transition-colors"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)]">
                  <User className="h-4 w-4" />
                </div>
                <div className="hidden sm:flex flex-col items-start">
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {user.firstName} {user.lastName}
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    {user.matricule}
                  </span>
                </div>
              </button>

              {userMenuOpen && menuPosition ? (
                createPortal(
                  <div
                    ref={menuRef}
                    className="fixed rounded-lg border border-[var(--border-input-normal)] bg-[var(--bg-surface)] shadow-lg p-2 z-[60] min-w-[200px]"
                    style={{ top: menuPosition.top, left: menuPosition.left }}
                  >
                    <button
                      type="button"
                      onClick={handleProfileLink}
                      className="inline-flex w-full items-center gap-2 text-left px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                    >
                      <User className="h-4 w-4" />
                      Mon profil
                    </button>
                    <div className="h-px bg-[var(--border-hairline)] my-1" />
                    <button
                      type="button"
                      onClick={handleLogoutClick}
                      className="w-full text-left px-3 py-2 text-sm font-medium hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                    >
                      <LogOut className="h-4 w-4 mr-2 text-[var(--status-error)]" />
                      <span className="text-[var(--status-error)]">Se déconnecter</span>
                    </button>
                  </div>,
                  document.body,
                )
              ) : null}
            </div>

            {user.role !== 'admin' && user.role !== 'superadmin' && (
              <Button
                icon={<ActionIcon name="add" />}
                variant="danger"
                size="sm"
                aria-label="Créer une demande"
                title="Créer une demande"
                className="app-create-request-button"
                onClick={onJumpToNewRequest}
              >
                <span className="app-create-request-label">Créer une demande</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {mobileMenuOpen ? (
        <nav
          aria-label="Navigation mobile"
          className="lg:hidden border-y border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap gap-2"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium cursor-pointer ${active ? 'bg-[var(--accent-primary)] text-[var(--bg-canvas)]' : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}
