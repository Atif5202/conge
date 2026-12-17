import { createPortal } from 'react-dom';
import { LogOut, Menu, Plus, User, X } from 'lucide-react';
import { NotificationBell } from '../features/leave-requests/components/NotificationBell';
import { useNavigate, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { getMessages } from '../shared/i18n';
import type { UserProfile } from '../shared/types';
import { Button } from '../shared/ui/Button';
import type { NavItemConfig, NavTab } from './navigation';

interface TopHeaderProps {
  user: UserProfile;
  balanceDays: number;
  navItems: NavItemConfig[];
  activeTab: NavTab;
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
  mobileMenuOpen,
  onToggleMobileMenu,
  onSelectTab,
  onJumpToNewRequest,
  onLogout,
}: TopHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const messages = getMessages('fr');
  const activeItem = navItems.find((item) => item.id === activeTab);
  const [userMenuOpen, setUserMenuOpen] = useState<boolean>(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const handleTabClick = (tab: NavTab) => {
    navigate(`/`);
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
    if (!window.confirm('Êtes-vous sûr de vouloir vous déconnecter ?')) {
      return;
    }
    setUserMenuOpen(false);
    setMenuPosition(null);
    onLogout();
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
      <header className="px-4 sm:px-8 pt-5 pb-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label="Menu"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-[26px] leading-tight tracking-tight text-[var(--text-primary)] truncate">
                <span className="font-normal">Gestion </span>
                <span className="font-bold">
                  {activeItem && activeItem.id !== 'my-space'
                    ? `· ${activeItem.label}`
                    : 'des Congés'}
                </span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell onOpenNotifications={() => navigate('/notifications')} />
            <div className="flex items-center gap-3">
              <button
                ref={buttonRef}
                type="button"
                onClick={handleProfileClick}
                aria-expanded={userMenuOpen}
                className="flex items-center gap-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 cursor-pointer hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--text-primary)] text-white">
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
                    className="fixed rounded-xl border border-[var(--border-hairline)] bg-white shadow-lg p-2 z-[60] min-w-[200px]"
                    style={{ top: menuPosition.top, left: menuPosition.left }}
                  >
                    <button
                      type="button"
                      onClick={handleProfileLink}
                      className="w-full text-left px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                    >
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
              <Button variant="danger" size="sm" onClick={onJumpToNewRequest}>
                <Plus className="h-3.5 w-3.5" />
                <span>Créer une demande</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {mobileMenuOpen ? (
        <nav
          aria-label="Navigation mobile"
          className="lg:hidden border-y border-[var(--border-hairline)] bg-white px-4 py-3 flex flex-wrap gap-2"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium cursor-pointer ${active ? 'bg-[#141517] text-white' : 'bg-[#f5f6f8] text-[var(--text-secondary)]'}`}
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
