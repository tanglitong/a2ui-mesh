/** Shared presentation-only chrome for the single free conversational Host. */
import { Segmented, Select, Space, Typography } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';

type DemoLocale = 'en-US' | 'zh-CN';
type DemoTheme = 'dark' | 'light';

interface DemoShellProps {
  readonly children: ReactNode;
}

/**
 * Owns presentation-only navigation, locale and theme preferences.
 *
 * Conversation and business state stay behind the Host SDK and Gateway boundary.
 */
export function DemoShell({ children }: DemoShellProps) {
  const [locale, setLocale] = useState<DemoLocale>('zh-CN');
  const [theme, setTheme] = useState<DemoTheme>('light');

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset['theme'] = theme;
  }, [locale, theme]);

  return (
    <div className="demo-shell">
      <header className="demo-header">
        <div className="brand-button">
          <span className="brand-mark" aria-hidden="true">
            A2
          </span>
          <span>
            <strong>A2UI Mesh</strong>
            <small>React 业务场景体验</small>
          </span>
        </div>
        <Space wrap>
          <Select<DemoLocale>
            aria-label="Demo locale"
            value={locale}
            options={[
              { label: '简体中文', value: 'zh-CN' },
              { label: 'English', value: 'en-US' },
            ]}
            onChange={setLocale}
          />
          <Segmented<DemoTheme>
            aria-label="Demo theme"
            value={theme}
            options={[
              { label: '浅色', value: 'light' },
              { label: '深色', value: 'dark' },
            ]}
            onChange={setTheme}
          />
        </Space>
      </header>
      <div className="demo-layout demo-layout--single">
        <main className="demo-main">
          <Typography.Text className="demo-eyebrow">A2UI MESH / REACT HOST</Typography.Text>
          {children}
        </main>
      </div>
    </div>
  );
}
