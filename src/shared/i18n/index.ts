import { frMessages, type MessagesDictionary } from './fr';

export type SupportedLocale = 'fr';

const dictionaries: Record<SupportedLocale, MessagesDictionary> = {
  fr: frMessages,
};

export function getMessages(locale: SupportedLocale = 'fr'): MessagesDictionary {
  return dictionaries[locale];
}

export function formatMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : `{${key}}`;
  });
}
