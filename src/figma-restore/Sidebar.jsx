import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import {
  BookOpen, ChevronDown, ChevronRight, Compass, Dumbbell, FolderOpen,
  Gamepad2, GraduationCap, Image, LayoutDashboard, Library, MessageCircle, Mic2, Music, Palette, Settings,
  Sparkles, Star, Users, Package, FileUp,
} from 'lucide-react';
import './Sidebar.css';

const PICTURE_SONG_CREATOR = 'picture_song_creator';

const MenuLink = ({ item, depth = 0, collapsed }) => {
  const { t } = useTranslation();
  const IconComponent = item.icon;
  const location = useLocation();

  if (item.disabled) {
    return (
      <div
        className="sidebar-node sidebar-node-disabled"
        style={{ '--menu-depth': depth }}
        data-depth={depth}
        title={collapsed ? item.label : `${item.label}（${t('sidebar.comingSoon')}）`}
        aria-disabled="true"
      >
        <IconComponent className="sidebar-node-icon" size={14} />
        <span className="sidebar-node-text">{item.label}</span>
        <span className="sidebar-coming-soon">{t('sidebar.comingSoon')}</span>
      </div>
    );
  }

  return (
    <NavLink
      to={item.path}
      state={{ library: item.path }}
      end={item.end}
      title={collapsed ? item.label : undefined}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (location.pathname.replace(/\/+$/, '') === item.path) {
          window.dispatchEvent(new CustomEvent('wellbeing:nav-same-route', { detail: { path: item.path } }));
        }
      }}
      className={({ isActive }) => `sidebar-node ${isActive ? 'active' : ''}`}
      style={{ '--menu-depth': depth }}
      data-depth={depth}
    >
      <IconComponent className="sidebar-node-icon" size={14} />
      <span className="sidebar-node-text">{item.label}</span>
    </NavLink>
  );
};

const hasActiveDescendant = (item, pathname) => (
  item.path === pathname || item.children?.some((child) => hasActiveDescendant(child, pathname))
);

const MenuBranch = ({ item, depth = 0, collapsed, openBranches, onToggle }) => {
  const location = useLocation();
  const isOpen = openBranches.has(item.id) || hasActiveDescendant(item, location.pathname);
  const IconComponent = item.icon;

  return (
    <div className="sidebar-branch">
      <button
        type="button"
        className={`sidebar-node sidebar-branch-trigger ${hasActiveDescendant(item, location.pathname) ? 'has-active-child' : ''}`}
        style={{ '--menu-depth': depth }}
        data-depth={depth}
        title={collapsed ? item.label : undefined}
        aria-expanded={isOpen}
        onClick={() => onToggle(item.id)}
      >
        <IconComponent className="sidebar-node-icon" size={14} />
        <span className="sidebar-node-text">{item.label}</span>
        <ChevronDown className={`sidebar-branch-chevron ${isOpen ? 'open' : ''}`} size={14} />
      </button>
      {isOpen && !collapsed && (
        <div className="sidebar-branch-children">
          {item.children.map((child) => (
            child.children ? (
              <MenuBranch
                key={child.id}
                item={child}
                depth={depth + 1}
                collapsed={collapsed}
                openBranches={openBranches}
                onToggle={onToggle}
              />
            ) : (
              <MenuLink key={child.id} item={child} depth={depth + 1} collapsed={collapsed} />
            )
          ))}
        </div>
      )}
    </div>
  );
};

export const Sidebar = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [collapsed, setCollapsed] = React.useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [openBranches, setOpenBranches] = React.useState(() => new Set(['creation-workshop', 'english-plus']));

  const creationWorkshop = {
    type: 'branch', id: 'creation-workshop', label: t('sidebar.creationWorkshop'), icon: Sparkles,
    children: [
      {
        id: 'english-plus', label: t('sidebar.englishPlus'), icon: GraduationCap,
        children: [
          { id: 'art-expression', label: t('sidebar.artExpression'), icon: Palette, path: '/picture-books' },
          { id: 'song-workshop', label: t('sidebar.songWorkshop'), icon: Mic2, path: '/song-writing' },
          { id: 'music-studio', label: t('sidebar.musicStarQuest'), icon: Music, path: '/workshop/music-star-quest' },
          { id: 'scenario-yoga', label: t('sidebar.interactiveYoga'), icon: Dumbbell, path: '/workshop/interactive-yoga' },
          { id: 'spin-speak', label: t('sidebar.spinSpeak'), icon: MessageCircle, path: '/workshop/spin-speak' },
          { id: 'doodle', label: t('sidebar.doodleGame'), icon: Palette, path: '/workshop/doodle' },
          { id: 'move-match', label: t('sidebar.moveMatch'), icon: Gamepad2, path: '/workshop/move-match' },
        ].filter((item) => item.id !== 'song-workshop' || user?.role !== 'viewer'),
      },
      { id:'activity-packs', label:t('sidebar.activityPacks'), icon:Package, path:'/workshop/activity-packs' },
      { id:'import-artifacts', label:t('sidebar.importArtifacts'), icon:FileUp, path:'/workshop/import' },
      { id: 'skills-training', hidden: true, label: t('sidebar.skillsTraining'), icon: GraduationCap, path: '/workshop/skills-training' },
      { id: 'fun-practice', hidden: true, label: t('sidebar.funPractice'), icon: Gamepad2, path: '/workshop/fun-practice' },
      { id: 'complete-course', label: t('sidebar.completeCourse'), icon: BookOpen, path: '/figma-courses' },
      { id: 'themed-activities', hidden: true, label: t('sidebar.themedActivities'), icon: Star, path: '/workshop/themed-activities' },
      { id: 'teaching-materials', hidden: true, label: t('sidebar.teachingMaterials'), icon: Image, path: '/workshop/teaching-materials' },
    ].filter((item) => !item.hidden),
  };

  const fullMenu = [
    { type: 'item', id: 'dashboard', label: t('sidebar.dashboard'), icon: LayoutDashboard, path: '/', end: true },
    creationWorkshop,
    { type: 'item', id: 'my-works', label: t('sidebar.myWorks'), icon: FolderOpen, path: '/my-works' },
    { type: 'item', id: 'inspiration-square', label: t('sidebar.inspirationSquare'), icon: Compass, path: '/course-square' },
    { type: 'item', id: 'textbook-library', label: t('sidebar.textbookLibrary'), icon: Library, path: '/knowledge-base' },
    {
      type: 'branch', id: 'system-management', label: t('sidebar.systemGroup'), icon: Settings,
      children: [
        { id: 'user-manage', label: t('sidebar.userManage'), icon: Users, path: '/accounts' },
        { id: 'settings', label: t('sidebar.systemSettings'), icon: Settings, path: '/super-admin' },
      ],
    },
  ];

  const restrictedCreationWorkshop = {
    ...creationWorkshop,
    children: creationWorkshop.children.filter((item) => ['english-plus','activity-packs','import-artifacts'].includes(item.id)),
  };
  const menuItems = user?.role === PICTURE_SONG_CREATOR ? [restrictedCreationWorkshop] : fullMenu;

  const toggleBranch = (id) => {
    if (collapsed) {
      setCollapsed(false);
      setOpenBranches((current) => new Set(current).add(id));
      return;
    }
    setOpenBranches((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside
      className={`sidebar ${collapsed ? 'collapsed' : ''}`}
      onClick={(event) => {
        if (window.matchMedia('(max-width: 900px)').matches && event.target.closest('a')) {
          setCollapsed(true);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && window.matchMedia('(max-width: 900px)').matches) {
          setCollapsed(true);
        }
      }}
    >
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <div className="logo-icon"><Sparkles size={16} /></div>
          <span className="logo-text">{t('common.appName')}</span>
        </div>
        <nav className="sidebar-menu" aria-label={t('sidebar.navigation')}>
          {menuItems.map((item) => (
            item.type === 'branch' ? (
              <MenuBranch key={item.id} item={item} collapsed={collapsed} openBranches={openBranches} onToggle={toggleBranch} />
            ) : (
              <MenuLink key={item.id} item={item} collapsed={collapsed} />
            )
          ))}
        </nav>
      </div>
      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
        >
          <ChevronRight className="sidebar-footer-icon" size={14} />
        </button>
      </div>
    </aside>
  );
};
