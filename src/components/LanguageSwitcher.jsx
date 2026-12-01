import { Dropdown } from 'antd';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

export function LanguageSwitcher({ className = '', dropdownClassName = '' }) {
  const { i18n, t } = useTranslation();
  const current = i18n.language?.startsWith('en') ? 'en' : 'zh';
  const languages = [
    { key: 'zh', label: <span lang="zh-CN">{t('common.chinese')}</span> },
    { key: 'en', label: <span lang="en">{t('common.english')}</span> },
  ];

  return (
    <div className={className}>
      <Dropdown
        placement="bottomRight"
        trigger={['click', 'hover']}
        overlayClassName={dropdownClassName}
        menu={{
          items: languages,
          selectable: true,
          selectedKeys: [current],
          onClick: ({ key }) => i18n.changeLanguage(key),
        }}
      >
        <button type="button" aria-haspopup="menu" aria-label={t('common.language')} title={t('common.language')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm hover:bg-black/5 transition-colors">
          <Globe size={15} aria-hidden="true" />
          <span className="hidden sm:inline">{languages.find(item => item.key === current).label}</span>
        </button>
      </Dropdown>
    </div>
  );
}

export default LanguageSwitcher;
