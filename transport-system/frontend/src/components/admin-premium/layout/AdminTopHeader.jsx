/**
 * AdminTopHeader.jsx
 * ---------------------------------------------------------------------------
 * The sticky global header, shared by every admin module.
 *
 *   height 64px (h-16) · frosted white surface · 1px bottom border
 *   default layout
 *     left    : [☰] BT logo → Bihar Transport branding → divider → module badge
 *     centre  : global search
 *     right   : Vehicle Hire | Bookings | Financials · notifications · avatar
 *
 *   workspace layout (full-screen Vehicle Hire)
 *     left    : [☰ overflow menu] BT logo → branding → module name
 *     centre  : global search
 *     right   : Vehicle Hire | Bookings | Financials · bell · avatar
 *     The hamburger opens a compact navigation menu, not a sidebar drawer.
 *
 *   permanentSidebar layout
 *     left    : [☰ on mobile] global search with ⌘K hint
 *     right   : notifications · divider · avatar + name
 *
 * WHY STICKY
 * Every module is a long, dense table. Pinning the header keeps the module name
 * and the notifications bell permanently reachable without costing the page any
 * width — `sticky top-0` is out of flow.
 */

import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Truck,
  X,
} from 'lucide-react';

import { Button } from '../ui/AdminUI';
import { AuthContext } from '../../../contexts/AuthContext';
import { buildNavGroups, resolveNavPath } from './adminNavigation';
import GlobalSearch from '../search/GlobalSearch';

export default function AdminTopHeader({
  onMenuClick,
  pendingEnquiries,
  menuOpen = false,
  permanentSidebar = false,
  workspace = false,
  navItems = [],
  activeKey,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useContext(AuthContext) || {};

  const [profileOpen, setProfileOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const profileRef = useRef(null);
  const navMenuRef = useRef(null);
  const searchRef = useRef(null);

  const hasPending = Number.isFinite(pendingEnquiries) && pendingEnquiries > 0;

  const adminName = user?.full_name || user?.first_name || 'System Administrator';
  const adminEmail = user?.email || 'admin@bihartransport.com';
  const adminInitials =
    adminName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'A';

  // Dismiss the profile menu on outside click or Escape.
  useEffect(() => {
    if (!profileOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  // The full-screen workspace has no persistent sidebar. Its hamburger opens
  // this compact overflow menu; outside click and Escape dismiss it.
  useEffect(() => {
    if (!navMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!navMenuRef.current?.contains(event.target)) setNavMenuOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setNavMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [navMenuOpen]);

  // Never leave the menu floating over a new route.
  useEffect(() => {
    setNavMenuOpen(false);
  }, [location.pathname, location.search]);

  const handleLogout = () => {
    setProfileOpen(false);
    setNavMenuOpen(false);
    logout?.();
    navigate('/admin/login', { replace: true });
  };

  const handleWorkspaceNav = (item) => {
    setNavMenuOpen(false);
    const path = resolveNavPath(item);
    if (path) navigate(path);
  };

  const workspaceGroups = useMemo(
    () => (workspace ? buildNavGroups(navItems) : []),
    [workspace, navItems]
  );

  // ⌘K / Ctrl+K focuses the global search, matching the hint in the field.
  useEffect(() => {
    const handleShortcut = (event) => {
      const target = event.target;
      const tagName = target?.tagName?.toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName)) return;
      if ((event.metaKey || event.ctrlKey) && String(event.key).toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select?.();
      }
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const term = searchQuery.trim();
    if (!term) return;

    // The Vehicle Hire workspace is the one global list that already searches
    // orders, customers, routes, vehicles and drivers in one place. Sending the
    // global query there keeps the header honest without inventing a new route.
    navigate(`/admin/vehicle-hire?search=${encodeURIComponent(term)}`);
  };

  // Refined console header control tokens.
  const plainIconButton =
    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-all duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30';
  const borderedIconButton =
    'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 ease-out hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30';
  const navPill =
    'h-9 rounded-[10px] border px-3.5 text-[12.5px] font-medium transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.99] [&>svg]:h-4 [&>svg]:w-4';
  const navPillActive =
    '!border-[#0F172A] !bg-[#0F172A] !text-white !shadow-[0_1px_2px_rgba(15,23,42,0.10)] enabled:hover:!bg-[#1E293B] enabled:hover:!text-white enabled:hover:!shadow-md';
  const navPillIdle =
    '!border-slate-200/80 !bg-slate-50 !text-slate-700 enabled:hover:!border-slate-300 enabled:hover:!bg-slate-100 enabled:hover:!text-slate-900';

  // Map current route to target module label
  const getModuleLabel = (pathname) => {
    if (pathname.startsWith('/admin/bookings')) return 'OPERATIONS';
    if (pathname.startsWith('/admin/vehicle-hire')) return 'VEHICLE HIRE';
    if (pathname.startsWith('/admin/financials')) return 'FINANCIALS';
    if (pathname.startsWith('/admin/trips')) return 'TRIPS';
    if (pathname.startsWith('/admin/enquiries') || pathname.startsWith('/admin/enquiry')) return 'ENQUIRIES';
    if (pathname.startsWith('/admin/dashboard')) return 'DASHBOARD';
    if (pathname.startsWith('/admin/drivers')) return 'DRIVERS';
    if (pathname.startsWith('/admin/vehicles')) return 'VEHICLES';
    if (pathname.startsWith('/admin/owners')) return 'OWNERS';
    if (pathname.startsWith('/admin/clients')) return 'CLIENTS';
    if (pathname.startsWith('/admin/partners')) return 'PARTNERS';
    if (pathname.startsWith('/admin/analytics')) return 'ANALYTICS';
    if (pathname.startsWith('/admin/reports')) return 'REPORTS';
    return 'OPERATIONS';
  };

  const currentModule = getModuleLabel(location.pathname);
  const isVehicleHireActive =
    location.pathname.startsWith('/admin/vehicle-hire') ||
    /^\/admin\/trips\/[^/]+\/(vehicle-hire|vehicle)(\/|$)/.test(location.pathname);
  const isBookingsActive = location.pathname.startsWith('/admin/bookings');
  const isFinancialsActive = location.pathname.startsWith('/admin/financials');

  return (
    <header
      className="sticky top-0 z-40 h-16 w-full border-b border-slate-200/90 bg-white/90 backdrop-blur-md"
      role="banner"
    >
      <div
        className={`flex h-full w-full items-center ${
          permanentSidebar || workspace ? 'gap-2.5 px-4 sm:px-6' : 'gap-2 px-3 sm:px-5 lg:px-6'
        }`}
      >
        {permanentSidebar ? (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            aria-controls="admin-navigation-drawer"
            className={`${plainIconButton} lg:hidden`}
          >
            <Menu className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <div ref={navMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={workspace ? () => setNavMenuOpen((open) => !open) : onMenuClick}
                aria-label="Open navigation menu"
                aria-expanded={workspace ? navMenuOpen : menuOpen}
                aria-haspopup={workspace ? 'menu' : undefined}
                aria-controls={workspace ? 'admin-workspace-nav' : 'admin-navigation-drawer'}
                className={workspace ? `${plainIconButton} bt-workspace-icon` : plainIconButton}
              >
                <Menu className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
              </button>

              {/* Full-screen workspace navigation: a compact overflow menu,
                  never a sidebar and never a reserved column. */}
              {workspace && navMenuOpen ? (
                <div
                  id="admin-workspace-nav"
                  role="menu"
                  aria-label="Admin navigation"
                  className="absolute left-0 top-[calc(100%+12px)] z-[70] max-h-[calc(100vh-92px)] w-[min(320px,calc(100vw-32px))] overflow-y-auto rounded-[16px] border border-[#E4EAF3] bg-white p-2 shadow-[0_24px_60px_-18px_rgba(15,43,85,0.35)]"
                >
                  <div className="flex items-center justify-between px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7C8CA3]">
                      Navigation
                    </p>
                    <button
                      type="button"
                      onClick={() => setNavMenuOpen(false)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7C8CA3] transition-colors hover:bg-[#F4F7FB] hover:text-[#0B2B52]"
                      aria-label="Close navigation"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>

                  {workspaceGroups.map((group) => (
                    <div key={group.title} className="mb-1.5 last:mb-0">
                      <p className="px-3 pb-1 pt-2 text-[9px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                        {group.title}
                      </p>
                      <ul>
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = item.key === activeKey;
                          return (
                            <li key={item.key}>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleWorkspaceNav(item)}
                                aria-current={isActive ? 'page' : undefined}
                                className={[
                                  'flex w-full items-center gap-2.5 rounded-[9px] px-3 py-2 text-left text-[12.5px] transition-colors',
                                  isActive
                                    ? 'bg-[#FFF4DD] font-semibold text-[#92400E]'
                                    : 'font-medium text-[#42526B] hover:bg-[#F5F8FC] hover:text-[#0B2B52]',
                                ].join(' ')}
                              >
                                {Icon ? (
                                  <Icon
                                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#D97706]' : 'text-[#8293A8]'}`}
                                    strokeWidth={1.9}
                                    aria-hidden="true"
                                  />
                                ) : null}
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Brand */}
            <a
              href="/admin"
              className="flex min-w-0 items-center gap-2.5 rounded-xl py-1 pr-1 transition-opacity duration-150 hover:opacity-95"
              aria-label="Bihar Transport admin home"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-[14.5px] font-bold tracking-tight text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_12px_-6px_rgba(15,23,42,0.55)] ring-1 ring-inset ring-white/10"
                aria-hidden="true"
              >
                BT
              </span>
              <div className="hidden min-w-0 flex-col sm:flex">
                <span className="block truncate text-[15px] font-bold leading-[1.15] tracking-[-0.015em] text-slate-900 xl:text-[15.5px]">
                  Bihar Transport
                </span>
                <span className="mt-0.5 block truncate text-[8.5px] font-semibold uppercase tracking-[0.14em] text-slate-500 xl:text-[9px]">
                  OPERATIONS CONSOLE
                </span>
              </div>
            </a>

            <div
              className={`ml-1 hidden h-6 w-px shrink-0 bg-slate-200 ${workspace ? 'lg:block' : 'xl:block'}`}
              aria-hidden="true"
            />

            <span
              className={`ml-1 hidden items-center rounded-md border border-slate-200/90 bg-slate-50 px-2 py-1 text-[10px] font-bold uppercase leading-none tracking-[0.12em] text-slate-600 ${
                workspace ? 'lg:inline-flex' : 'xl:inline-flex'
              }`}
            >
              {currentModule}
            </span>
          </div>
        )}

        {/* ── Global search ── */}
        <div
          className={`flex min-w-0 items-center ${
            permanentSidebar ? 'flex-1' : workspace ? 'ml-2 flex-1 sm:ml-4' : 'ml-2 flex-1 sm:ml-4'
          }`}
        >
          <div
            className={`w-full ${
              permanentSidebar ? 'max-w-[680px]' : workspace ? 'max-w-[500px]' : 'max-w-[560px]'
            }`}
          >
            <GlobalSearch
              placeholder={
                workspace
                  ? 'Search orders...'
                  : 'Search anything across Bihar Transport...'
              }
            />
          </div>
        </div>

        {/* ── Right cluster: quick actions (default), notifications, profile ── */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {!permanentSidebar ? (
            <div className="hidden items-center gap-1.5 xl:flex">
              <Button
                variant="ghost"
                icon={Truck}
                onClick={() => navigate('/admin/vehicle-hire')}
                aria-current={isVehicleHireActive ? 'page' : undefined}
                className={`${navPill} ${
                  isVehicleHireActive
                    ? `${navPillActive} [&>svg]:text-white`
                    : `${navPillIdle} [&>svg]:text-[#4F46E5]`
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  Vehicle Hire
                  {isVehicleHireActive ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#FBBF24] shadow-[0_0_0_2px_rgba(251,191,36,0.18)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </span>
              </Button>
              <Button
                variant="ghost"
                icon={CalendarDays}
                onClick={() => navigate('/admin/bookings')}
                aria-current={isBookingsActive ? 'page' : undefined}
                className={`${navPill} ${
                  isBookingsActive
                    ? `${navPillActive} [&>svg]:text-white`
                    : `${navPillIdle} [&>svg]:text-[#059669]`
                }`}
              >
                Bookings
              </Button>
              <Button
                variant="ghost"
                icon={BarChart3}
                onClick={() => navigate('/admin/financials')}
                aria-current={isFinancialsActive ? 'page' : undefined}
                className={`${navPill} ${
                  isFinancialsActive
                    ? `${navPillActive} [&>svg]:text-white`
                    : `${navPillIdle} [&>svg]:text-[#2563EB]`
                }`}
              >
                Financials
              </Button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => navigate('/admin/enquiries')}
            className={
              permanentSidebar
                ? `${plainIconButton} relative`
                : workspace
                  ? `${plainIconButton} bt-workspace-icon relative`
                  : borderedIconButton
            }
            aria-label={
              hasPending
                ? `${pendingEnquiries} enquir${pendingEnquiries === 1 ? 'y' : 'ies'} awaiting review`
                : 'No enquiries awaiting review'
            }
            title="Enquiries awaiting review"
          >
            <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
            {hasPending && (
              <span
                className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white"
                aria-hidden="true"
              >
                {pendingEnquiries > 99 ? '99+' : pendingEnquiries}
              </span>
            )}
          </button>

          <div className="mx-0.5 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />

          <div ref={profileRef} className="relative block">
            <button
              type="button"
              onClick={() => setProfileOpen((open) => !open)}
              title="System Administrator"
              aria-label="System Administrator"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              className="group inline-flex items-center gap-1.5 rounded-full p-0.5 pr-1 transition-colors duration-150 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-[11.5px] font-bold leading-none text-white shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_2px_6px_rgba(15,23,42,0.14)] ring-2 ring-white"
                aria-hidden="true"
              >
                {adminInitials}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-all duration-150 group-hover:text-slate-600 ${profileOpen ? 'rotate-180' : ''}`}
                strokeWidth={2.2}
                aria-hidden="true"
              />
            </button>

            {profileOpen ? (
              <div
                role="menu"
                aria-label="Profile menu"
                className="absolute right-0 top-[calc(100%+10px)] z-50 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_18px_45px_-16px_rgba(15,43,85,0.35)]"
              >
                <div className="px-3 py-2">
                  <p className="truncate text-[14px] font-semibold text-bt-navy">{adminName}</p>
                  <p className="mt-0.5 truncate text-[12px] text-slate-500">{adminEmail}</p>
                </div>
                <div className="my-1 h-px bg-slate-100" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <LogOut className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
