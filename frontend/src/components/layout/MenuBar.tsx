import { useDialogStore } from '../../store/dialogStore';
import { useState, useRef, useEffect } from 'react';
import { useWindowStore, MODULE_REGISTRY, type ModuleKey } from '../../store/windowStore';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useNavigate } from 'react-router-dom';

interface MenuItem {
  label: string;
  action?: () => void;
  shortcut?: string;
  separator?: boolean;
  disabled?: boolean;
}

interface Menu { label: string; items: MenuItem[]; }

export default function MenuBar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const { openWindow, windows, cascadeWindows, tileHorizontal, tileVertical, closeAll } = useWindowStore();
  const { logout, user } = useAuthStore();
  const { settings } = useSettingsStore();
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  const getWsSize = () => {
    const ws = document.querySelector('[data-mdi-workspace]') as HTMLElement;
    return ws ? { w: ws.clientWidth, h: ws.clientHeight } : { w: 1200, h: 700 };
  };

  const menus: Menu[] = [
    {
      label: 'File',
      items: [
        ...(user?.modules?.includes('pos') ? [{ label: 'New Sale', shortcut: 'F5', action: () => openWindow('pos') }] : []),
        ...(user?.modules?.includes('products') ? [{ label: 'New Product', action: () => openWindow('products') }] : []),
        { separator: true, label: '' },
        { label: 'Sign Out', action: () => { logout(); navigate('/login'); } },
      ]
    },
    {
      label: 'View',
      items: (Object.keys(MODULE_REGISTRY) as ModuleKey[]).filter(key => user?.modules?.includes(key)).map(key => ({
        label: MODULE_REGISTRY[key].title,
        action: () => { openWindow(key); setOpenMenu(null); },
      }))
    },
    {
      label: 'Window',
      items: [
        { label: 'Cascade', action: () => { cascadeWindows(); setOpenMenu(null); } },
        { label: 'Tile Horizontal', action: () => { const s = getWsSize(); tileHorizontal(s.w, s.h); setOpenMenu(null); } },
        { label: 'Tile Vertical', action: () => { const s = getWsSize(); tileVertical(s.w, s.h); setOpenMenu(null); } },
        { separator: true, label: '' },
        { label: 'Close All', action: () => { closeAll(); setOpenMenu(null); } },
        ...(windows.length > 0 ? [{ separator: true, label: '' }] : []),
        ...windows.map(w => ({
          label: (w.isMinimized ? '– ' : '◈ ') + w.title,
          action: () => {
            if (w.isMinimized) useWindowStore.getState().restoreWindow(w.id);
            else useWindowStore.getState().focusWindow(w.id);
            setOpenMenu(null);
          }
        }))
      ]
    },
    {
      label: 'Help',
      items: [
        { label: 'About Enterprise POS', action: () => useDialogStore.getState().alert('About', 'Enterprise POS v1.0.0') },
      ]
    }
  ];

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div
      ref={ref}
      className="relative flex items-center shrink-0 select-none bg-white z-[200] shadow-sm"
      style={{
        height: 28,
        paddingLeft: 12,
        borderBottom: '1px solid rgba(0,0,0,0.06)',
      }}
    >
      {/* Brand mark */}
      <div
        className="flex items-center gap-1.5 mr-4 pr-4"
        style={{ borderRight: '1px solid rgba(0,0,0,0.08)' }}
      >
        {settings.company_logo ? (
          <img
            src={settings.company_logo}
            alt={settings.company_name || 'QOA'}
            className="h-5 max-w-[90px] object-contain"
          />
        ) : (
          <>
            <div
              style={{
                width: 16, height: 16, borderRadius: 4,
                background: '#26316C',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 8, fontWeight: 900, color: 'white',
              }}
            >Q</div>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#475569', letterSpacing: '0.05em' }}>
              QOA
            </span>
          </>
        )}
      </div>

      {/* Menu items */}
      {menus.map(menu => (
        <div key={menu.label} className="relative h-full flex items-center">
          <button
            style={{
              height: 28, padding: '0 12px',
              fontSize: 11, fontWeight: 600,
              color: openMenu === menu.label ? '#26316C' : '#64748B',
              background: openMenu === menu.label ? 'rgba(38,49,108,0.06)' : 'transparent',
              border: 'none', cursor: 'pointer',
              borderRadius: '4px', transition: 'all 0.1s ease',
              fontFamily: 'inherit',
            }}
            onMouseEnter={e => {
              if (openMenu) setOpenMenu(menu.label);
              (e.currentTarget as HTMLElement).style.color = '#26316C';
              if (!openMenu) (e.currentTarget as HTMLElement).style.background = 'rgba(0,0,0,0.04)';
            }}
            onMouseLeave={e => {
              if (openMenu !== menu.label) {
                (e.currentTarget as HTMLElement).style.color = '#64748B';
                (e.currentTarget as HTMLElement).style.background = 'transparent';
              }
            }}
            onClick={() => setOpenMenu(openMenu === menu.label ? null : menu.label)}
          >
            {menu.label}
          </button>

          {openMenu === menu.label && (
            <div
              className="absolute top-full left-0 fade-in-up"
              style={{
                marginTop: 3, minWidth: 200, zIndex: 9999,
                background: 'rgba(255,255,255,0.97)',
                backdropFilter: 'blur(20px)',
                borderRadius: 10,
                border: '1px solid rgba(38,49,108,0.1)',
                boxShadow: '0 12px 40px rgba(38,49,108,0.18), 0 2px 8px rgba(0,0,0,0.08)',
                padding: '4px',
              }}
            >
              {menu.items.map((item, i) =>
                item.separator ? (
                  <div key={i} style={{ height: 1, background: 'rgba(38,49,108,0.07)', margin: '3px 8px' }} />
                ) : (
                  <button
                    key={i}
                    className="w-full flex items-center justify-between text-left disabled:opacity-40"
                    style={{
                      padding: '6px 12px', fontSize: 11, fontWeight: 500,
                      color: '#26316C', borderRadius: 7, border: 'none',
                      background: 'transparent', cursor: 'pointer', width: '100%',
                      fontFamily: 'inherit', transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(38,49,108,0.07)'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                    disabled={item.disabled}
                    onClick={() => { item.action?.(); setOpenMenu(null); }}
                  >
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <span style={{ fontSize: 9, color: '#aaa', background: 'rgba(0,0,0,0.05)', padding: '1px 5px', borderRadius: 4 }}>
                        {item.shortcut}
                      </span>
                    )}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
